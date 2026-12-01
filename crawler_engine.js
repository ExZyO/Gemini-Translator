/**
 * Gemini EPUB Translator - Web Novel Crawler & EPUB Engine
 * Module: crawler_engine.js
 * 
 * Provides:
 * - searchNovels: Unified multi-source & plugin novel search with deduplication and source fallback
 * - startCrawl: Initiates or resumes multi-chapter crawl with wake lock, throttled persistence, error handling
 * - pauseCrawl: Pauses active crawl, releases wake lock, persists state
 * - cancelCrawl: Cancels active crawl, releases wake lock
 * - exportCleanLnoriEpub: Direct exporter for clean EPUB packaging with hierarchical TOC and embedded media
 * - directEpubDownload: 1-click one-shot download or library export for web novels
 * - resumeCrawlFromSession: Hydrates session and resumes crawl
 * - dismissCrawlSession: Clears active crawl session
 */

(function (global) {
  'use strict';

  function safeToast(callbacks, msg, type) {
    if (typeof callbacks?.toast === 'function') {
      callbacks.toast(msg, type);
    } else if (typeof global !== 'undefined' && typeof global.toast === 'function') {
      global.toast(msg, type);
    } else if (typeof window !== 'undefined' && typeof window.toast === 'function') {
      window.toast(msg, type);
    } else {
      console.log(`[${type || 'info'}] ${msg}`);
    }
  }

  function safeGetNovelFolderOptions(options, novelData) {
    if (typeof options?.getNovelFolderOptions === 'function') {
      return options.getNovelFolderOptions(novelData);
    }
    if (typeof window !== 'undefined' && window.MoonReaderEngine?.getNovelFolderOptions) {
      return window.MoonReaderEngine.getNovelFolderOptions(novelData);
    }
    return {};
  }

  function safeGetCustomTitle(options, idOrUrl) {
    if (typeof options?.getCustomTitle === 'function') {
      return options.getCustomTitle(idOrUrl);
    }
    if (typeof window !== 'undefined' && window.LibraryEngine?.getCustomTitle) {
      return window.LibraryEngine.getCustomTitle(idOrUrl);
    }
    return '';
  }

  function safeCleanBookTitle(options, title, fallbackChs) {
    if (typeof options?.cleanBookTitle === 'function') {
      return options.cleanBookTitle(title, fallbackChs);
    }
    if (typeof window !== 'undefined' && typeof window.cleanBookTitle === 'function') {
      return window.cleanBookTitle(title, fallbackChs);
    }
    return title || 'Web Novel';
  }

  function safeCleanBookAuthor(options, author) {
    if (typeof options?.cleanBookAuthor === 'function') {
      return options.cleanBookAuthor(author);
    }
    if (typeof window !== 'undefined' && typeof window.cleanBookAuthor === 'function') {
      return window.cleanBookAuthor(author);
    }
    return author || 'Unknown Author';
  }

  function safeGetEpubOptions(options, extraOpts) {
    if (typeof options?.getEpubOptions === 'function') {
      return options.getEpubOptions(extraOpts);
    }
    if (typeof window !== 'undefined' && typeof window.getEpubOptions === 'function') {
      return window.getEpubOptions(extraOpts);
    }
    return {};
  }

  function safeGetEpubFileName(options, title, count, isPartial) {
    if (typeof options?.getEpubFileName === 'function') {
      return options.getEpubFileName(title, count, isPartial);
    }
    if (typeof window !== 'undefined' && typeof window.getEpubFileName === 'function') {
      return window.getEpubFileName(title, count, isPartial);
    }
    const clean = (title || 'Novel').replace(/[\\/:*?"<>|]+/g, '_').trim();
    return isPartial ? `${clean}_incomplete_${count}chs.epub` : `${clean}_${count}chs.epub`;
  }

  function safeFlushCrawlPersistence(session, options, callbacks, isFinal = false) {
    if (!session) return;
    try {
      if (typeof localStorage !== 'undefined') {
        // Strip heavy chapter prose when saving to localStorage to prevent QuotaExceededError
        const lightweight = {
          ...session,
          chapters: (session.chapters || []).map(c => ({
            idx: c.idx,
            title: c.title,
            url: c.url,
            arc: c.arc,
            volume: c.volume
          }))
        };
        localStorage.setItem('gemini_active_crawl_session', JSON.stringify(lightweight));
      }
    } catch (e) {}

    // Authoritative Single Source of Truth: Guarantee complete chapters are committed to GeminiNovelDB (IndexedDB)
    if (typeof window !== 'undefined' && window.GeminiNovelDB && typeof window.GeminiNovelDB.saveNovel === 'function') {
      window.GeminiNovelDB.saveNovel(session).catch((err) => {
        console.warn('[crawler_engine] Error committing crawl progress to GeminiNovelDB:', err);
      });
    }

    if (isFinal) {
      if (typeof callbacks?.saveNovelToHistory === 'function') {
        callbacks.saveNovelToHistory(session);
      } else if (typeof options?.saveNovelToHistory === 'function') {
        options.saveNovelToHistory(session);
      } else if (typeof window !== 'undefined' && window.LibraryEngine?.saveNovelToHistory) {
        window.LibraryEngine.saveNovelToHistory(session);
      }
    }
  }

  function deriveSourceLabel(url, explicitSource = '') {
    let host = '';
    try {
      host = url ? new URL(url).hostname.replace(/^www\./, '') : '';
    } catch (_) {}
    if (explicitSource && host && !explicitSource.toLowerCase().includes(host.toLowerCase())) {
      return `${explicitSource} (${host})`;
    }
    if (explicitSource) return explicitSource;
    const h = host.toLowerCase();
    if (h.includes('novelbuddy') || h.includes('novel-buddy')) return `NovelBuddy (${host})`;
    if (h.includes('novelfull') || h.includes('boxnovel') || h.includes('readnovelfull') || h.includes('freewebnovel') || h.includes('lightnovelpub')) return `NovelFull (${host})`;
    if (h.includes('novelfire')) return `NovelFire (${host})`;
    if (h.includes('novelbin') || h.includes('novel-bin') || h.includes('mvlempyr')) return `NovelBin (${host})`;
    if (h.includes('royalroad')) return `RoyalRoad (${host})`;
    if (h.includes('lnori')) return `Lnori (${host})`;
    return host || 'Web';
  }

  /**
   * Start or resume a web novel crawl
   */
  async function startCrawl({ targetUrl, isResume = false, resumeSessionData = null, autoExportEpub = false, options = {}, callbacks = {} } = {}) {
    const targetSession = isResume ? (resumeSessionData || options.activeCrawlSession || null) : (resumeSessionData || null);
    const resolvedUrl = (targetUrl || targetSession?.url || targetSession?.sourceUrl || options.webImportUrl || '').trim();

    if (!resolvedUrl) {
      safeToast(callbacks, 'Please enter a novel URL to fetch.', 'warning');
      return;
    }

    const activeSourceLabel = deriveSourceLabel(resolvedUrl);
    callbacks.setIsFetchingUrl?.(true);
    callbacks.setIsFetchingPaused?.(false);
    callbacks.setWebImportError?.(null);
    callbacks.setWebImportStatus?.(isResume ? `Resuming from ${activeSourceLabel}…` : `Connecting to ${activeSourceLabel}…`);

    if (typeof window !== 'undefined') {
      window.__scrapeImages = options.scrapeImages !== undefined ? options.scrapeImages : true;
      try {
        window.NativeBridge?.acquireWakeLock?.('Gemini Web Importer', isResume ? 'Resuming novel crawl...' : 'Starting novel download...');
      } catch (e) {}
    }

    const initialChapters = targetSession?.chapters || targetSession?.rawChapters || [];
    const novelId = targetSession?.id || ('novel_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));

    let lastPersistTime = 0;
    let pendingSaveTimer = null;
    let latestSessionSnapshot = null;

    const flushSession = (sess, isFinal = false) => safeFlushCrawlPersistence(sess, options, callbacks, isFinal);

    try {
      if (!window.WebNovelImporter || typeof window.WebNovelImporter.importUrl !== 'function') {
        throw new Error('WebNovelImporter module is not available.');
      }

      const data = await window.WebNovelImporter.importUrl(resolvedUrl, (status, pct) => {
        callbacks.setWebImportStatus?.(status);
        callbacks.onProgress?.(status, pct);
      }, {
        initialChapters,
        crawlerSpeedMode: options.crawlerSpeedMode || (typeof window !== 'undefined' && localStorage.getItem('gemini_crawler_speed_mode')) || 'builtin',
        ...options,
        onChapterDone: (newChapterObj, allChapters, stats) => {
          const totalChs = stats.total || stats.totalCount || targetSession?.totalChapterCount || (stats.chapterList ? stats.chapterList.length : 0);
          const currentTotal = totalChs > 0 ? totalChs : Math.max(allChapters.length + 1, targetSession?.totalChapterCount || 0);
          const isIncomplete = totalChs > 0 ? (allChapters.length < totalChs) : true;

          const existingFolder = safeGetNovelFolderOptions(options, { id: novelId, title: stats.title || targetSession?.title, sourceUrl: resolvedUrl });
          const customTitle = targetSession?.customTitle ||
            safeGetCustomTitle(options, resolvedUrl) ||
            safeGetCustomTitle(options, novelId) ||
            (targetSession?.title !== stats.title ? targetSession?.title : null);

          let resolvedCover = stats.cover || targetSession?.cover || '';
          if (!resolvedCover && resolvedUrl.includes('lnori.')) {
            const sm = resolvedUrl.match(/\/series\/(\d+)/i);
            const bm = resolvedUrl.match(/\/book\/(\d+)/i);
            if (sm) resolvedCover = `https://cdn.lnori.com/series/${sm[1]}.jpg`;
            else if (bm) resolvedCover = `https://cdn.lnori.com/volume/${bm[1]}.jpg`;
          }
          if (resolvedCover && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-/i.test(resolvedCover)) {
            resolvedCover = resolvedCover.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
          }

          const sessionObj = {
            id: novelId,
            url: resolvedUrl,
            sourceUrl: resolvedUrl,
            source: deriveSourceLabel(resolvedUrl, stats.source || targetSession?.source),
            title: customTitle || stats.title || targetSession?.title || 'Web Novel',
            customTitle: customTitle || undefined,
            originalSourceTitle: stats.title || targetSession?.originalSourceTitle || targetSession?.title || undefined,
            author: stats.author || targetSession?.author || 'Unknown',
            summary: stats.summary || targetSession?.summary || '',
            cover: resolvedCover,
            chapters: [...allChapters].sort((a, b) => (a.idx !== undefined && b.idx !== undefined) ? (a.idx - b.idx) : 0),
            chapterList: stats.chapterList || targetSession?.chapterList || [],
            completedCount: allChapters.length,
            totalChapterCount: currentTotal,
            isIncomplete: isIncomplete,
            folderTreeUri: targetSession?.folderTreeUri || existingFolder.treeUri || '',
            folderPath: targetSession?.folderPath || existingFolder.folderPath || '',
            inSavedSpace: targetSession?.inSavedSpace !== undefined ? targetSession.inSavedSpace : undefined,
            timestamp: new Date().toISOString()
          };
          latestSessionSnapshot = sessionObj;

          // Smooth 2.5s throttled persistence to IndexedDB & localStorage so UI stays 60fps
          const now = Date.now();
          if (now - lastPersistTime > 2500) {
            lastPersistTime = now;
            callbacks.setActiveCrawlSession?.(sessionObj);
            callbacks.setWebImportData?.(sessionObj);
            flushSession(sessionObj);
          } else {
            if (pendingSaveTimer) clearTimeout(pendingSaveTimer);
            pendingSaveTimer = setTimeout(() => {
              if (latestSessionSnapshot) {
                callbacks.setActiveCrawlSession?.(latestSessionSnapshot);
                callbacks.setWebImportData?.(latestSessionSnapshot);
                flushSession(latestSessionSnapshot);
              }
            }, 1800);
          }

          callbacks.setWebImportStatus?.(`Chapter ${stats.current || stats.completedCount || allChapters.length}/${currentTotal}: ${(newChapterObj.title || '').substring(0, 32)}…`);
          callbacks.onChapterDone?.(newChapterObj, allChapters, stats);
        }
      });

      // Flush any pending save immediately upon completion/pause
      if (pendingSaveTimer) clearTimeout(pendingSaveTimer);
      if (latestSessionSnapshot) {
        flushSession(latestSessionSnapshot);
      }

      const ctrl = window.WebNovelImporter?.getActiveController?.();
      if (ctrl?.isPaused) {
        callbacks.setIsFetchingPaused?.(true);
        callbacks.setIsFetchingUrl?.(false);
        const finalSession = latestSessionSnapshot || (data?.chapters ? { ...targetSession, chapters: [...data.chapters].sort((a, b) => (a.idx !== undefined && b.idx !== undefined) ? (a.idx - b.idx) : 0) } : null);
        if (finalSession) {
          callbacks.setActiveCrawlSession?.(finalSession);
          callbacks.setWebImportData?.(finalSession);
          flushSession(finalSession, true);
        }
        if (ctrl.circuitBreakerTripped) {
          callbacks.setWebImportError?.({
            message: ctrl.pauseReason || '3 consecutive chapters unreachable. Crawl auto-paused to protect novel data.',
            isCircuitBreaker: true,
            targetUrl: resolvedUrl,
            partialCount: finalSession?.chapters?.length || initialChapters.length,
            totalCount: finalSession?.totalChapterCount || 0
          });
        }
        safeToast(callbacks, ctrl.pauseReason ? `⏸ ${ctrl.pauseReason}` : `⏸ Fetch paused. ${finalSession?.chapters?.length || data?.chapters?.length || initialChapters.length} chapters saved to Library.`, 'info');
        callbacks.onPaused?.(finalSession, ctrl);
        return finalSession;
      }

      if (ctrl?.isCancelled) {
        callbacks.setIsFetchingPaused?.(false);
        callbacks.setIsFetchingUrl?.(false);
        if (latestSessionSnapshot) {
          callbacks.setActiveCrawlSession?.(latestSessionSnapshot);
          callbacks.setWebImportData?.(latestSessionSnapshot);
        }
        safeToast(callbacks, 'Fetch cancelled. Progress preserved in Library.', 'warning');
        callbacks.onCancelled?.(latestSessionSnapshot);
        return latestSessionSnapshot;
      }

      // Fetch completed or returned
      if (data) {
        if (data.isPlaylist || data.isUserLists) {
          callbacks.setIsFetchingUrl?.(false);
          callbacks.setIsFetchingPaused?.(false);
          callbacks.setWebImportStatus?.('');
          callbacks.setActiveCrawlSession?.(null);
          callbacks.setWebImportData?.(data);
          if (data.isPlaylist && typeof callbacks.setNovelSearchResults === 'function') {
            callbacks.setNovelSearchResults(data.stories || []);
          }
          safeToast(callbacks, data.isPlaylist ? `Loaded reading list "${data.title}" (${data.stories?.length || 0} stories)!` : `Found ${data.lists?.length || 0} reading lists for ${data.username}!`, 'success');
          return data;
        }

        const totalExpected = data.totalChapterCount || (data.chapterList ? data.chapterList.length : (data.chapters ? data.chapters.length : (latestSessionSnapshot?.totalChapterCount || targetSession?.totalChapterCount || 0)));
        const isActuallyFinished = totalExpected > 0 ? (data.chapters.length >= totalExpected || (data.chapterList && data.chapterList.length > 0 && data.chapters.length >= data.chapterList.length)) : true;

        data.id = novelId;
        data.sourceUrl = data.sourceUrl || resolvedUrl;
        data.source = deriveSourceLabel(resolvedUrl, data.source);
        const completedCustomTitle = targetSession?.customTitle ||
          safeGetCustomTitle(options, resolvedUrl) ||
          safeGetCustomTitle(options, novelId) ||
          targetSession?.title;
        if (completedCustomTitle) {
          data.title = completedCustomTitle;
          data.customTitle = completedCustomTitle;
        }
        let finalCover = data.cover || targetSession?.cover || latestSessionSnapshot?.cover || '';
        const chkUrl = data.sourceUrl || resolvedUrl;
        if (!finalCover && chkUrl && chkUrl.includes('lnori.')) {
          const sm = chkUrl.match(/\/series\/(\d+)/i);
          const bm = chkUrl.match(/\/book\/(\d+)/i);
          if (sm) finalCover = `https://cdn.lnori.com/series/${sm[1]}.jpg`;
          else if (bm) finalCover = `https://cdn.lnori.com/volume/${bm[1]}.jpg`;
        }
        if (finalCover && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-/i.test(finalCover)) {
          finalCover = finalCover.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
        }
        data.cover = finalCover;
        const existingFolder = safeGetNovelFolderOptions(options, data);
        data.folderTreeUri = data.folderTreeUri || targetSession?.folderTreeUri || latestSessionSnapshot?.folderTreeUri || existingFolder.treeUri || '';
        data.folderPath = data.folderPath || targetSession?.folderPath || latestSessionSnapshot?.folderPath || existingFolder.folderPath || '';
        data.isIncomplete = !isActuallyFinished;
        data.totalChapterCount = totalExpected || data.chapters.length;
        callbacks.setWebImportData?.(data);
        flushSession(data, true);

        if (isActuallyFinished) {
          try {
            if (typeof localStorage !== 'undefined') localStorage.removeItem('gemini_active_crawl_session');
          } catch (e) {}
          callbacks.setActiveCrawlSession?.(null);
          callbacks.setIsFetchingPaused?.(false);
          callbacks.setIsFetchingUrl?.(false);
          callbacks.setWebImportStatus?.('');
          callbacks.setWebImportError?.(null);
          if (!data.isEpub && (window.WebNovelImporter?.detectType?.(resolvedUrl) === 'universal' || !window.WebNovelImporter?.detectType)) {
            const hasRecipe = window.SiteRecipeEngine?.findForUrl ? !!window.SiteRecipeEngine.findForUrl(resolvedUrl) : false;
            const foundCount = (data.chapterList?.length || data.chapters?.length || 0);
            if (!hasRecipe && foundCount <= 1) {
              callbacks.setWebImportError?.({
                message: 'Only one chapter was found on this site. If that looks wrong, you can set this site up manually.',
                targetUrl: resolvedUrl,
                isLowQuality: true,
                partialCount: data.chapters?.length || 0,
                totalCount: 1
              });
            }
          }
          safeToast(callbacks, `Imported "${data.title}" — ${data.chapters.length} chapters!`, 'success');
          try {
            window.NativeBridge?.clearProgressNotification?.(true);
            window.NativeBridge?.showCompletionNotification?.('Novel Import Complete!', `Imported "${data.title}" (${data.chapters.length} chapters).`);
          } catch (e) {}
          if (autoExportEpub && data.chapters && data.chapters.length > 0) {
            if (typeof callbacks.exportCleanLnoriEpub === 'function') {
              callbacks.exportCleanLnoriEpub(data);
            } else {
              exportCleanLnoriEpub(data, options, callbacks);
            }
          }
          callbacks.onComplete?.(data);
          return data;
        } else {
          // Not finished (e.g. rate limit, partial pause, or network interrupt) — retain active session
          try {
            window.NativeBridge?.clearProgressNotification?.(false);
            window.NativeBridge?.showCompletionNotification?.('Novel Ingestion Paused', `Saved ${data.chapters.length}/${totalExpected} chapters. Tap to resume.`);
          } catch (e) {}
          const partialSession = {
            ...latestSessionSnapshot,
            ...data,
            id: novelId,
            isIncomplete: true,
            totalChapterCount: totalExpected,
            completedCount: data.chapters.length,
            folderTreeUri: data.folderTreeUri || latestSessionSnapshot?.folderTreeUri || existingFolder.treeUri || '',
            folderPath: data.folderPath || latestSessionSnapshot?.folderPath || existingFolder.folderPath || ''
          };
          callbacks.setActiveCrawlSession?.(partialSession);
          flushSession(partialSession);
          callbacks.setIsFetchingPaused?.(true);
          callbacks.setIsFetchingUrl?.(false);
          safeToast(callbacks, `Partial import: Saved ${data.chapters.length}/${totalExpected} chapters. Click "Resume Fetch" to continue.`, 'warning');
          callbacks.onPaused?.(partialSession, ctrl);
          return partialSession;
        }
      }
    } catch (err) {
      if (pendingSaveTimer) clearTimeout(pendingSaveTimer);
      if (latestSessionSnapshot) flushSession(latestSessionSnapshot);

      const ctrl = window.WebNovelImporter?.getActiveController?.();
      try { window.NativeBridge?.clearProgressNotification?.(false); } catch (e) {}
      if (ctrl?.isPaused) {
        callbacks.setIsFetchingPaused?.(true);
        try { window.NativeBridge?.showCompletionNotification?.('Novel Ingestion Paused', 'Fetch paused. Progress saved.'); } catch (e) {}
        safeToast(callbacks, ctrl?.pauseReason || 'Fetch paused. Progress saved.', 'info');
        callbacks.onPaused?.(latestSessionSnapshot, ctrl);
      } else if (ctrl?.isCancelled) {
        callbacks.setIsFetchingPaused?.(false);
        safeToast(callbacks, 'Fetch cancelled.', 'warning');
        callbacks.onCancelled?.(latestSessionSnapshot);
      } else {
        console.error('Fetch novel error:', err);
        const partialCount = latestSessionSnapshot?.chapters?.length || targetSession?.chapters?.length || 0;
        const totalCount = latestSessionSnapshot?.totalChapterCount || targetSession?.totalChapterCount || 0;
        if (partialCount > 0) {
          callbacks.setIsFetchingPaused?.(true);
        }
        const errObj = {
          message: err.message || 'Failed to fetch remote novel.',
          isCloudflare: !!err.isCloudflare,
          challengeType: err.challengeType || null,
          targetUrl: err.targetUrl || resolvedUrl,
          partialCount,
          totalCount
        };
        callbacks.setWebImportError?.(errObj);
        if (err.isCloudflare) {
          safeToast(callbacks, 'Remote site has Cloudflare verification active.', 'warning');
        } else {
          safeToast(callbacks, 'Failed to fetch URL: ' + err.message, 'error');
        }
        callbacks.onError?.(err, errObj);
      }
    } finally {
      callbacks.setIsFetchingUrl?.(false);
      const ctrl = window.WebNovelImporter?.getActiveController?.();
      if (!ctrl?.isPaused) {
        try { window.NativeBridge?.releaseWakeLock?.(); } catch (e) {}
        try { window.WebNovelImporter?.resetCrawlController?.(); } catch (e) {}
      }
    }
  }

  /**
   * Pause the active crawl
   */
  function pauseCrawl(callbacks = {}) {
    try { window.WebNovelImporter?.pause?.(); } catch (e) {}
    try {
      window.NativeBridge?.clearProgressNotification?.(false);
      window.NativeBridge?.showCompletionNotification?.('Novel Ingestion Paused', 'Fetch paused. Current progress saved.');
      window.NativeBridge?.releaseWakeLock?.();
    } catch (e) {}
    callbacks.setIsFetchingPaused?.(true);
    callbacks.setIsFetchingUrl?.(false);
    callbacks.setWebImportStatus?.('Pausing… progress saved.');
    safeToast(callbacks, 'Pausing fetch… current progress has been saved.', 'info');
    callbacks.onPaused?.();
  }

  /**
   * Cancel the active crawl
   */
  function cancelCrawl(callbacks = {}) {
    try { window.WebNovelImporter?.cancel?.(); } catch (e) {}
    try { window.WebNovelImporter?.resetCrawlController?.(); } catch (e) {}
    try {
      window.NativeBridge?.clearProgressNotification?.(false);
      window.NativeBridge?.releaseWakeLock?.();
    } catch (e) {}
    callbacks.setIsFetchingPaused?.(false);
    callbacks.setIsFetchingUrl?.(false);
    callbacks.setWebImportStatus?.('');
    safeToast(callbacks, 'Cancelled fetch. Progress has been preserved in Library.', 'warning');
    callbacks.onCancelled?.();
  }

  /**
   * Export clean EPUB directly from downloaded novel chapters
   */
  async function exportCleanLnoriEpub(novelData, options = {}, callbacks = {}) {
    if (!novelData || !novelData.chapters || novelData.chapters.length === 0) {
      safeToast(callbacks, 'No chapters downloaded to export.', 'warning');
      return;
    }
    const chs = novelData.chapters;
    const novelTitle = safeCleanBookTitle(options, novelData.title, chs).replace(/\s*[-|]\s*Lnori\s*$/i, '').trim();
    const novelAuthor = safeCleanBookAuthor(options, novelData.author).replace(/\s*[-|]\s*Lnori\s*$/i, '').trim();
    let coverUrl = novelData.cover || '';
    if (coverUrl && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-/i.test(coverUrl)) {
      coverUrl = coverUrl.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
    }
    const novelSrc = novelData.sourceUrl || novelData.url || '';
    if ((!coverUrl || /(?:https?:)?\/\/img\.lnori\.(?:com|org)\//i.test(coverUrl)) && novelSrc) {
      const bookIdMatch = novelSrc.match(/\/book\/(\d+)/i);
      const seriesIdMatch = novelSrc.match(/\/series\/(\d+)/i);
      if (bookIdMatch) coverUrl = `https://cdn.lnori.com/volume/${bookIdMatch[1]}.jpg`;
      else if (seriesIdMatch) coverUrl = `https://cdn.lnori.com/series/${seriesIdMatch[1]}.jpg`;
    }
    if (coverUrl && /https?:\/\/cdn\.lnori\.com\/cover\/(\d+)\.webp/i.test(coverUrl)) {
      coverUrl = coverUrl.replace(/https?:\/\/cdn\.lnori\.com\/cover\/(\d+)\.webp/i, 'https://cdn.lnori.com/series/$1.jpg');
    }
    if (!coverUrl) {
      const ch1Img = (chs[0]?.content?.match(/!\[.*?\]\((https?:\/\/[^\s\)]+)\)/)?.[1]) || (chs[0]?.text?.match(/!\[.*?\]\((https?:\/\/[^\s\)]+)\)/)?.[1]) || '';
      if (ch1Img && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-/i.test(ch1Img)) {
        coverUrl = ch1Img.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
      } else {
        coverUrl = ch1Img;
      }
    }

    try {
      const opts = safeGetEpubOptions(options, {
        novelId: novelData.id || novelData.sourceUrl || novelTitle,
        sourceUrl: novelSrc,
        sources: novelData.sources,
        title: novelTitle
      });
      opts.hierarchicalToc = true;
      opts.cleanWebArtifacts = true;
      opts.includeImages = true;
      if (coverUrl) opts.coverUrl = coverUrl;

      const generateEpubFn = options.generateEpubFromChapters || (typeof window !== 'undefined' ? window.generateEpubFromChapters : null);
      if (typeof generateEpubFn !== 'function') {
        throw new Error('EPUB generator (generateEpubFromChapters) is not available.');
      }

      const blob = await generateEpubFn(chs, novelTitle, novelAuthor, 'en', (status, pct, elapsed) => {
        callbacks.setEpubPackagingModal?.({ title: novelTitle, status, pct, elapsed });
        callbacks.onProgress?.(status, pct, elapsed);
      }, opts);

      const isInc = novelData.isIncomplete || (novelData.totalChapterCount && chs.length < novelData.totalChapterCount);
      const epubFileName = safeGetEpubFileName(options, novelTitle, chs.length, isInc);
      const folderOpts = safeGetNovelFolderOptions(options, novelData);

      const saveUniversalBlobFn = options.saveUniversalBlob || (typeof window !== 'undefined' ? window.saveUniversalBlob : null);
      if (typeof saveUniversalBlobFn !== 'function') {
        throw new Error('saveUniversalBlob is not available.');
      }

      await saveUniversalBlobFn(blob, epubFileName, 'application/epub+zip', false, folderOpts);
      safeToast(callbacks, `Clean Lnori EPUB downloaded! (${chs.length} chapters)`, 'success');
      callbacks.onSuccess?.(blob, epubFileName);
      return blob;
    } catch (e) {
      safeToast(callbacks, 'EPUB export error: ' + e.message, 'error');
      callbacks.onError?.(e);
    } finally {
      callbacks.setEpubPackagingModal?.(null);
    }
  }

  /**
   * 1-Click clean EPUB direct downloader
   */
  async function directEpubDownload({ targetUrl, url: urlParam, webImportUrl, currentData, history, options = {}, callbacks = {} } = {}) {
    const url = (targetUrl || urlParam || webImportUrl || options.webImportUrl || '').trim();
    if (!url) {
      safeToast(callbacks, 'Please enter an Lnori URL', 'warning');
      return;
    }
    if (url !== webImportUrl) {
      callbacks.setWebImportUrl?.(url);
    }

    // Automatically ensure illustrations are enabled
    callbacks.setScrapeImages?.(true);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem('scrapeImages', 'true'); } catch (e) {}
    if (typeof window !== 'undefined') window.__scrapeImages = true;
    callbacks.setEpubIncludeImages?.(true);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem('epubIncludeImages', 'true'); } catch (e) {}

    // Check if novel data is already loaded in memory
    const activeSession = options.activeCrawlSession;
    const importData = options.webImportData;
    const memoryData = currentData || ((activeSession?.chapters?.length >= (importData?.chapters?.length || 0)) ? activeSession : (importData || activeSession));

    if (memoryData && memoryData.chapters && memoryData.chapters.length > 0 &&
        (!url || memoryData.sourceUrl === url || memoryData.url === url || url === webImportUrl)) {
      safeToast(callbacks, 'Novel already loaded — packaging clean EPUB…', 'info');
      if (typeof callbacks.exportCleanLnoriEpub === 'function') {
        return callbacks.exportCleanLnoriEpub(memoryData);
      }
      return exportCleanLnoriEpub(memoryData, options, callbacks);
    }

    // Check if novel already exists in Library history
    const historyList = history || options.webImportHistory || [];
    const existingInHistory = historyList.find(h => (h.sourceUrl && h.sourceUrl === url) || (h.url && h.url === url));
    if (existingInHistory) {
      try {
        const loadFullNovelFn = options.loadFullNovel || callbacks.loadFullNovel || (typeof window !== 'undefined' ? window.LibraryEngine?.loadFullNovel : null);
        const full = (typeof loadFullNovelFn === 'function') ? await loadFullNovelFn(existingInHistory) : existingInHistory;
        if (full && full.chapters && full.chapters.length > 0 && !full.isIncomplete) {
          safeToast(callbacks, 'Loaded from Library — packaging clean EPUB…', 'info');
          if (typeof callbacks.exportCleanLnoriEpub === 'function') {
            return callbacks.exportCleanLnoriEpub(full);
          }
          return exportCleanLnoriEpub(full, options, callbacks);
        }
      } catch (_) {}
    }

    safeToast(callbacks, 'Starting 1-click download for clean Lnori EPUB…', 'info');
    return startCrawl({
      targetUrl: url,
      isResume: false,
      resumeSessionData: null,
      autoExportEpub: true,
      options,
      callbacks
    });
  }

  /**
   * Mass download all stories in a playlist as EPUBs
   */
  async function massDownloadPlaylistEpubs({ playlist, stories, options = {}, callbacks = {} } = {}) {
    const list = stories || playlist?.stories || [];
    if (!list || list.length === 0) {
      safeToast(callbacks, 'No stories found in playlist to download.', 'warning');
      return;
    }

    const playlistTitle = playlist?.title || 'Wattpad Playlist';
    safeToast(callbacks, `Starting mass EPUB download for ${list.length} stories…`, 'info');

    let completedCount = 0;
    let failedCount = 0;

    try {
      window.NativeBridge?.acquireWakeLock?.(`Mass Downloading ${playlistTitle}`, `Downloading ${list.length} stories as EPUBs...`);
    } catch (_) {}

    try {
      for (let i = 0; i < list.length; i++) {
        const story = list[i];
        const progressPct = Math.round((i / list.length) * 100);

        callbacks.setEpubPackagingModal?.({
          title: `${playlistTitle} (${i + 1}/${list.length})`,
          status: `Fetching "${story.title}"…`,
          pct: progressPct
        });

        try {
          const isWattpad = Boolean(story.url && story.url.includes('wattpad.com'));
          const novelData = await window.WebNovelImporter.importUrl(story.url, (msg, pct) => {
            callbacks.setEpubPackagingModal?.({
              title: `${playlistTitle} (${i + 1}/${list.length})`,
              status: `${story.title}: ${msg}`,
              pct: Math.min(95, progressPct + Math.round((pct || 0) / list.length))
            });
          }, {
            ...options,
            scrapeImages: true,
            concurrency: isWattpad ? 2 : 6,
            delayMs: isWattpad ? 150 : 40
          });

          if (!novelData || !novelData.chapters || novelData.chapters.length === 0) {
            console.warn(`[MassDownload] Skipping empty story: ${story.title}`);
            failedCount++;
            continue;
          }

          const cleanBookTitleFn = options.cleanBookTitle || (typeof window !== 'undefined' ? window.cleanBookTitle : null);
          const cleanBookAuthorFn = options.cleanBookAuthor || (typeof window !== 'undefined' ? window.cleanBookAuthor : null);
          const novelTitle = (typeof cleanBookTitleFn === 'function' ? cleanBookTitleFn(novelData.title, novelData.chapters) : (novelData.title || story.title)).replace(/\s*[-|]\s*Lnori\s*$/i, '').trim();
          const novelAuthor = (typeof cleanBookAuthorFn === 'function' ? cleanBookAuthorFn(novelData.author) : (novelData.author || story.author || 'Author')).replace(/\s*[-|]\s*Lnori\s*$/i, '').trim();

          const generateEpubFn = options.generateEpubFromChapters || (typeof window !== 'undefined' ? window.generateEpubFromChapters : null);
          const saveUniversalBlobFn = options.saveUniversalBlob || (typeof window !== 'undefined' ? window.saveUniversalBlob : null);

          if (typeof generateEpubFn === 'function' && typeof saveUniversalBlobFn === 'function') {
            const getEpubOptionsFn = options.getEpubOptions || (typeof window !== 'undefined' ? window.getEpubOptions : null);
            const baseEpubOpts = (typeof getEpubOptionsFn === 'function')
              ? getEpubOptionsFn({ novelId: novelData.id || story.id, coverUrl: novelData.cover || story.cover || '' })
              : { coverUrl: novelData.cover || story.cover || '' };
            const epubOpts = {
              ...baseEpubOpts,
              includeImages: true
            };

            const blob = await generateEpubFn(novelData.chapters, novelTitle, novelAuthor, 'en', (status, pct, elapsed) => {
              callbacks.setEpubPackagingModal?.({
                title: `${playlistTitle} (${i + 1}/${list.length})`,
                status: `Packaging "${novelTitle}": ${status}`,
                pct: Math.min(99, progressPct + Math.round((pct || 0) / list.length)),
                elapsed
              });
            }, epubOpts);

            const getEpubFileNameFn = options.getEpubFileName || (typeof window !== 'undefined' ? window.getEpubFileName : null);
            const epubFileName = getEpubFileNameFn ? getEpubFileNameFn(novelTitle, novelData.chapters.length, false) : `${novelTitle}.epub`;
            const getNovelFolderOptionsFn = options.getNovelFolderOptions || (typeof window !== 'undefined' ? window.getNovelFolderOptions : null);
            const baseFolderOpts = (typeof getNovelFolderOptionsFn === 'function') ? getNovelFolderOptionsFn(novelData) : {};
            const folderOpts = {
              ...baseFolderOpts,
              suppressModal: true,
              skipSuccessModal: true
            };

            await saveUniversalBlobFn(blob, epubFileName, 'application/epub+zip', false, folderOpts);
          }

          if (typeof callbacks.saveNovelToHistory === 'function') {
            callbacks.saveNovelToHistory({
              ...novelData,
              id: novelData.id || story.id,
              title: novelTitle,
              author: novelAuthor,
              cover: novelData.cover || story.cover,
              chapterCount: novelData.chapters.length,
              sourceUrl: story.url
            });
          }

          completedCount++;
          safeToast(callbacks, `Downloaded (${completedCount}/${list.length}): "${novelTitle}"`, 'info');
        } catch (err) {
          console.warn(`[MassDownload] Error on ${story.title}:`, err);
          failedCount++;
        }
      }

      callbacks.setEpubPackagingModal?.(null);
      safeToast(callbacks, `Mass download complete! ${completedCount} EPUBs saved to your Library and device.${failedCount > 0 ? ` (${failedCount} skipped)` : ''}`, 'success');
    } finally {
      try { window.NativeBridge?.releaseWakeLock?.(); } catch (_) {}
      callbacks.setEpubPackagingModal?.(null);
    }
  }

  /**
   * Resume crawl from an existing session or novel object
   */
  async function resumeCrawlFromSession(sessionOrNovel, options = {}, callbacks = {}) {
    if (typeof options === 'object' && options && !callbacks && (options.setActiveTab || options.handleStartFetch)) {
      callbacks = options;
      options = {};
    }
    callbacks.setActiveTab?.('web_importer');
    let full = sessionOrNovel;
    if (!full.rawChapters && !full.chapters) {
      const loadFullNovelFn = options.loadFullNovel || callbacks.loadFullNovel || (typeof window !== 'undefined' ? window.LibraryEngine?.loadFullNovel : null);
      if (typeof loadFullNovelFn === 'function') {
        const loaded = await loadFullNovelFn(sessionOrNovel);
        if (loaded) full = loaded;
      }
    }
    const chs = full.rawChapters || full.chapters || [];
    const sessionData = {
      id: full.id,
      url: full.sourceUrl || full.url,
      sourceUrl: full.sourceUrl || full.url,
      title: full.title,
      author: full.author,
      summary: full.summary,
      chapters: chs,
      chapterList: full.chapterList || [],
      totalChapterCount: full.totalChapterCount || full.chapterList?.length || chs.length,
      isIncomplete: true
    };
    callbacks.setWebImportUrl?.(sessionData.url || '');
    callbacks.setActiveCrawlSession?.(sessionData);
    callbacks.setWebImportData?.(sessionData);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('gemini_active_crawl_session', JSON.stringify(sessionData));
      }
    } catch (e) {}

    if (typeof callbacks.handleStartFetch === 'function') {
      return callbacks.handleStartFetch(true, sessionData);
    }
    return startCrawl({
      targetUrl: sessionData.url,
      isResume: true,
      resumeSessionData: sessionData,
      autoExportEpub: false,
      options,
      callbacks
    });
  }

  /**
   * Dismiss the active crawl session
   */
  function dismissCrawlSession(callbacks = {}) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('gemini_active_crawl_session');
      }
    } catch (e) {}
    callbacks.setActiveCrawlSession?.(null);
    callbacks.setIsFetchingPaused?.(false);
    safeToast(callbacks, 'Crawl session dismissed.', 'info');
    callbacks.onDismissed?.();
  }

  /**
   * Unified Novel Search across scrapers and plugin registries
   */
  async function searchNovels(queryOrUrl, sourceOverride = 'all', callbacks = {}) {
    const target = (queryOrUrl || '').trim();
    if (!target || target === 'https://novelbuddy.me' || target === 'https://www.royalroad.com' || target === 'https://novelfire.net' || target === 'https://lnori.com/' || target === 'https://lnori.com' || target === 'https://witchculttranslation.com/table-of-content/') {
      safeToast(callbacks, 'Please enter a novel title or keyword to search', 'warning');
      return [];
    }

    // If user pasted a direct novel chapter or book URL, initiate crawl directly
    if (/^https?:\/\//i.test(target) && !target.includes('/search') && !target.includes('?q=') && !target.includes('?s=')) {
      safeToast(callbacks, 'Direct novel URL detected. Starting novel fetch…', 'info');
      if (typeof callbacks?.onDirectUrl === 'function') {
        return callbacks.onDirectUrl(target);
      }
      return [];
    }

    if (sourceOverride === 'all') {
      callbacks?.onFilterFallback?.('all');
    }

    callbacks?.onStart?.();
    safeToast(callbacks, 'Searching novel sources and installed plugins…', 'info');

    try {
      try { window.WebNovelImporter?.resetCrawlController?.(); } catch (e) {}
      const q = target.replace(/^https?:\/\/[^\/]+\/(?:search|fictions\/search)\?[^=]+=/i, '');

      let unifiedResults = [];
      const existingUrls = new Set();

      const emitUnified = () => {
        const copy = [...unifiedResults];
        const qLower = (q || target).toLowerCase();
        copy.sort((a, b) => {
          const aTitle = (a.title || '').toLowerCase();
          const bTitle = (b.title || '').toLowerCase();
          const aExact = aTitle === qLower ? 3 : (aTitle.startsWith(qLower) ? 2 : (aTitle.includes(qLower) ? 1 : 0));
          const bExact = bTitle === qLower ? 3 : (bTitle.startsWith(qLower) ? 2 : (bTitle.includes(qLower) ? 1 : 0));
          if (bExact !== aExact) return bExact - aExact;
          const aCover = a.cover ? 1 : 0;
          const bCover = b.cover ? 1 : 0;
          return bCover - aCover;
        });
        callbacks?.onResults?.(copy);
      };

      const addItems = (items) => {
        if (!Array.isArray(items) || items.length === 0) return;
        let added = false;
        for (const p of items) {
          const pUrl = (p.url || p.path || '').replace(/\/$/, '');
          if (pUrl && !existingUrls.has(pUrl)) {
            existingUrls.add(pUrl);
            unifiedResults.push({
              id: p.id || pUrl,
              title: p.title || p.name || 'Untitled Novel',
              author: p.author || '',
              url: p.url || p.path,
              cover: p.cover || '',
              summary: p.summary || '',
              chapters: p.chapters || '',
              rating: p.rating || '',
              status: p.status || '',
              source: p.source || 'Source Plugin'
            });
            added = true;
          }
        }
        if (added) {
          emitUnified();
        }
      };

      // Search scraper and plugins in parallel, streaming partial results
      const scraperPromise = (async () => {
        if (typeof window !== 'undefined' && window.WebNovelImporter?.searchNovels && sourceOverride !== 'plugins_only') {
          try {
            return await window.WebNovelImporter.searchNovels(q || target, sourceOverride || 'all', (partial) => {
              addItems(partial);
            });
          } catch (sErr) {
            console.warn('[searchNovels] Scraper search error:', sErr);
          }
        }
        return [];
      })();

      const pluginPromise = (async () => {
        const reg = (typeof window !== 'undefined' ? (window.sourceRegistry || window.SourceRegistry) : null) || global.sourceRegistry || global.SourceRegistry;
        if (reg) {
          try {
            const normOverride = (sourceOverride || 'all').replace(/[\s\-_]+/g, '').toLowerCase();
            if (normOverride !== 'all' && normOverride !== 'plugins' && normOverride !== 'plugins_only') {
              if (typeof reg.searchPlugin === 'function') {
                return await reg.searchPlugin(sourceOverride, q || target);
              }
            } else if (typeof reg.searchAll === 'function') {
              return await reg.searchAll(q || target, (partial) => {
                addItems(partial);
              });
            }
          } catch (pErr) {
            console.warn('[searchNovels] Plugin search failed:', pErr);
          }
        }
        return [];
      })();

      const [scraperResults, rawPluginResults] = await Promise.all([scraperPromise, pluginPromise]);

      addItems(scraperResults);
      addItems(rawPluginResults);

      // Enforce strict source lock when a specific source was requested (never silently swap to another host)
      const requestedNorm = (sourceOverride || 'all').replace(/[\s\-_]+/g, '').toLowerCase();
      if (requestedNorm !== 'all' && requestedNorm !== 'plugins' && requestedNorm !== 'plugins_only') {
        unifiedResults = unifiedResults.filter(item => {
          const itemSrc = (item.source || '').replace(/[\s\-_]+/g, '').toLowerCase();
          return itemSrc === requestedNorm || itemSrc.includes(requestedNorm);
        });
      }

      emitUnified();
      if (unifiedResults.length === 0) {
        if (requestedNorm !== 'all' && requestedNorm !== 'plugins' && requestedNorm !== 'plugins_only') {
          safeToast(callbacks, `No results found on ${sourceOverride}. Switch to All Sources to search other sites.`, 'warning');
        } else {
          safeToast(callbacks, `No novels found matching "${target}". Try different keywords or browse installed plugins!`, 'info');
        }
      } else {
        safeToast(callbacks, requestedNorm !== 'all' ? `Found ${unifiedResults.length} match(es) on ${sourceOverride}.` : `Found ${unifiedResults.length} novels across supported sources & plugins!`, 'success');
      }
      return unifiedResults;
    } catch (e) {
      callbacks?.onError?.(e);
      safeToast(callbacks, 'Novel search error: ' + (e?.message || e), 'error');
      return [];
    } finally {
      callbacks?.onEnd?.();
    }
  }

  /**
   * Computes a sorting weight for a chapter based on its title and original index.
   */
  function parseChapterWeight(titleOrRaw, idx = 0) {
    const raw = (typeof titleOrRaw === 'string' ? titleOrRaw : (titleOrRaw?.title || '')).trim().toLowerCase();
    const safeIdx = typeof idx === 'number' ? idx : 0;

    // 1. Prologue / Preface / Intro / 序
    if (/^(prologue|preface|intro|introduction|foreword|序章|序)\b/i.test(raw)) {
      return -999999 + safeIdx * 0.001;
    }

    // 2. Epilogue / Afterword / 终章 / 尾声 (only if not an explicitly numbered chapter)
    if (/^(epilogue|afterword|postscript|终章|尾声|后记)\b/i.test(raw) && !/chapter\s*\d+/i.test(raw)) {
      return 999999 + safeIdx * 0.001;
    }

    // 3. Volume + Chapter match: "Volume 2 Chapter 15", "Vol. 1 - Ch. 5", "v3:c10"
    const volChMatch = raw.match(/(?:volume|vol|v)\.?\s*(\d+)\s*[-_.:\s]\s*(?:chapter|ch|c)\.?\s*(\d+(?:\.\d+)?)/i) ||
                       raw.match(/vol(?:ume)?\.?\s*(\d+).*?ch(?:apter)?\.?\s*(\d+(?:\.\d+)?)/i);
    if (volChMatch) {
      return parseFloat(volChMatch[1]) * 100000 + parseFloat(volChMatch[2]);
    }

    // 4. Volume match alone or Volume + Chapter detected separately
    const volMatch = raw.match(/(?:volume|vol\.?|book|v)\s*(\d+)/i);

    // 5. Standard chapter match: "Chapter 123", "Ch. 123", "c123", "第123章", or leading number
    const chMatch = raw.match(/(?:chapter|ch\.?|ep\.?|episode|c|part)\s*(\d+(?:\.\d+)?)/i) ||
                    raw.match(/第\s*(\d+)\s*[章话話集]/) ||
                    raw.match(/^(\d+(?:\.\d+)?)\b/);

    if (chMatch) {
      const chVal = parseFloat(chMatch[1]);
      if (volMatch) {
        return parseFloat(volMatch[1]) * 100000 + chVal;
      }
      return chVal;
    }

    if (volMatch) {
      return parseFloat(volMatch[1]) * 100000;
    }

    // If no explicit number, keep original relative index
    return safeIdx;
  }

  /**
   * Sorts chapters chronologically using parseChapterWeight and original index fallback.
   */
  function autoSortChapters(chapters) {
    if (!Array.isArray(chapters) || chapters.length <= 1) {
      return Array.isArray(chapters) ? [...chapters] : [];
    }

    const chaptersWithWeights = chapters.map((c, originalIdx) => ({
      chapter: c,
      weight: parseChapterWeight(typeof c === 'string' ? c : (c?.title || ''), originalIdx),
      originalIdx
    }));

    chaptersWithWeights.sort((a, b) => {
      if (a.weight !== b.weight) return a.weight - b.weight;
      return a.originalIdx - b.originalIdx;
    });

    return chaptersWithWeights.map(x => x.chapter);
  }

  /**
   * Reverses chapter order (1 <-> N).
   */
  function reverseChapters(chapters) {
    if (!Array.isArray(chapters)) return [];
    return [...chapters].reverse();
  }

  /**
   * Uses Gemini or DeepSeek AI to intelligently analyze chapter titles and reading order.
   */
  async function aiReorderChapters({
    chapters,
    provider = 'gemini',
    apiKey,
    model = 'gemini-3.7-flash',
    customModel,
    useCustomModel,
    customDeepseekModel,
    useCustomDeepseekModel,
    callbacks = {}
  } = {}) {
    if (!Array.isArray(chapters) || chapters.length <= 1) {
      return { success: true, chapters: Array.isArray(chapters) ? [...chapters] : [] };
    }

    if (!apiKey) {
      throw new Error('API key is required for AI Reorder.');
    }

    const fetchFn = (typeof window !== 'undefined' && window.fetchRetry) ? window.fetchRetry : fetch;

    try {
      const titleItems = chapters.map((c, i) => {
        const t = (typeof c === 'string' ? c : (c?.title || `Chapter ${i + 1}`)).replace(/"/g, "'");
        return `${i}: "${t}"`;
      });
      const systemPrompt = "You are an expert novel editor and reading order analyzer. The user will provide a list of chapter titles with their 0-based indices from an imported web novel. Some chapters may be out of chronological reading order (such as a latest release teaser or side story placed at the top, or prologue out of place).\\n\\nOutput a valid JSON array of the original integer indices arranged in their proper, chronological reading order (from first chapter to last chapter).\\nInclude every single index from 0 to N-1 exactly once. Output ONLY the raw JSON array (e.g. [1, 2, 3, 0]), with NO extra commentary or markdown backticks.";
      const userPrompt = `Reorder these ${chapters.length} chapter titles into proper chronological reading order:\\n${titleItems.join('\\n')}`;

      let jsonStr = '';
      if (provider === 'deepseek') {
        const actualDeepseekModel = (useCustomDeepseekModel && customDeepseekModel) ? customDeepseekModel : 'deepseek-chat';
        const r = await fetchFn('https://api.deepseek.com/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: actualDeepseekModel,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ],
            stream: false
          })
        });
        if (!r.ok) {
          const b = await r.text().catch(() => '');
          throw new Error(`API error ${r.status}: ${b.substring(0, 150)}`);
        }
        const j = await r.json();
        jsonStr = j.choices?.[0]?.message?.content || '';
      } else {
        const actualGeminiModel = (useCustomModel && customModel) ? customModel : (model || (typeof localStorage !== 'undefined' ? localStorage.getItem('geminiModel') : null) || 'gemini-3.7-flash');
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${actualGeminiModel}:generateContent?key=${apiKey}`;
        const r = await fetchFn(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 8192
            }
          })
        });
        if (!r.ok) {
          const b = await r.text().catch(() => '');
          throw new Error(`Gemini API error ${r.status}: ${b.substring(0, 150)}`);
        }
        const j = await r.json();
        const candidateParts = j?.candidates?.[0]?.content?.parts || [];
        const actualParts = candidateParts.filter(p => !p.thought);
        jsonStr = actualParts.length > 0 ? actualParts.map(p => p.text || '').join('') : candidateParts.map(p => p.text || '').join('');
      }

      const cleanJson = jsonStr.replace(/```json/gi, '').replace(/```/g, '').trim();
      const matchArray = cleanJson.match(/\[[\s\d,]+\]/);
      let orderArray = null;
      if (matchArray) {
        try { orderArray = JSON.parse(matchArray[0]); } catch(e) {}
      }
      if (!orderArray) {
        const bracketMatch = cleanJson.match(/\[([^\]]+)\]/);
        if (bracketMatch) {
          const nums = bracketMatch[1].match(/\d+/g);
          if (nums) orderArray = nums.map(Number);
        }
      }
      if (!orderArray || !Array.isArray(orderArray)) {
        throw new Error('Could not parse index array from AI response.');
      }

      if (orderArray.length !== chapters.length) {
        throw new Error(`AI returned ${orderArray.length} items (expected ${chapters.length}). Using Auto-Sort.`);
      }

      const indexSet = new Set(orderArray);
      if (indexSet.size !== chapters.length) {
        throw new Error('AI returned duplicate indices. Using Auto-Sort.');
      }

      const reordered = orderArray.map(idx => chapters[idx]);
      return { success: true, chapters: reordered };
    } catch (aiErr) {
      if (callbacks.onError) callbacks.onError(aiErr);
      const fallback = autoSortChapters(chapters);
      return { success: false, fallback: true, error: aiErr, chapters: fallback };
    }
  }

  const Controller = {
    startFetch(params = {}) {
      const {
        isResume = false,
        resumeSessionData = null,
        autoExportEpub = false,
        overrideUrl = null,
        targetUrl = null,
        options = {},
        callbacks = {}
      } = params;
      const effectiveUrl = overrideUrl || targetUrl;
      return startCrawl({
        targetUrl: effectiveUrl,
        isResume,
        resumeSessionData,
        autoExportEpub,
        options,
        callbacks
      });
    },

    pauseFetch(params = {}) {
      const cbs = params.callbacks || params;
      return pauseCrawl(cbs);
    },

    cancelFetch(params = {}) {
      const cbs = params.callbacks || params;
      return cancelCrawl(cbs);
    },

    directEpubDownload(params = {}) {
      return directEpubDownload(params);
    },

    resumeCrawl(sessionOrNovelOrParams, options = {}, callbacks = {}) {
      if (sessionOrNovelOrParams && typeof sessionOrNovelOrParams === 'object' && ('sessionOrNovel' in sessionOrNovelOrParams || 'novel' in sessionOrNovelOrParams || 'session' in sessionOrNovelOrParams)) {
        const novel = sessionOrNovelOrParams.sessionOrNovel || sessionOrNovelOrParams.novel || sessionOrNovelOrParams.session;
        const opts = sessionOrNovelOrParams.options || options;
        const cbs = sessionOrNovelOrParams.callbacks || callbacks;
        return resumeCrawlFromSession(novel, opts, cbs);
      }
      return resumeCrawlFromSession(sessionOrNovelOrParams, options, callbacks);
    },

    dismissCrawl(params = {}) {
      const cbs = params.callbacks || params;
      return dismissCrawlSession(cbs);
    },

    searchNovels(queryOrUrl, sourceOverride = 'all', callbacks = {}) {
      return searchNovels(queryOrUrl, sourceOverride, callbacks);
    },

    massDownloadPlaylistEpubs(params = {}) {
      return massDownloadPlaylistEpubs(params);
    }
  };

  const ChapterList = {
    syncSession(chapters, setActiveCrawlSession) {
      if (typeof setActiveCrawlSession === 'function') {
        setActiveCrawlSession(prev => {
          if (!prev) return null;
          const nextSession = { ...prev, chapters };
          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem('gemini_active_crawl_session', JSON.stringify(nextSession));
            }
          } catch (_) {}
          return nextSession;
        });
      } else {
        try {
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem('gemini_active_crawl_session');
            if (raw) {
              const s = JSON.parse(raw);
              s.chapters = chapters;
              localStorage.setItem('gemini_active_crawl_session', JSON.stringify(s));
            }
          }
        } catch (_) {}
      }
    },

    removeChapter(idx, params = {}) {
      const {
        webImportData,
        activeCrawlSession,
        setWebImportData,
        syncSession,
        confirmAction = (typeof window !== 'undefined' ? window.confirmAction : null)
      } = params;

      const targetChapter = (webImportData?.chapters && webImportData.chapters[idx]) ||
                            (activeCrawlSession?.chapters && activeCrawlSession.chapters[idx]) || null;
      const chTitle = targetChapter?.title ? `"${targetChapter.title}"` : `Chapter ${idx + 1}`;
      const doRemove = () => {
        if (typeof setWebImportData === 'function') {
          setWebImportData(prev => {
            const base = prev || activeCrawlSession;
            if (!base || !base.chapters) return prev;
            const chapters = base.chapters.filter((_, i) => i !== idx);
            if (typeof syncSession === 'function') {
              syncSession(chapters);
            }
            return { ...base, chapters };
          });
        }
      };

      if (typeof confirmAction === 'function') {
        confirmAction(`Remove ${chTitle} from the chapter list?`, doRemove);
      } else if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (window.confirm(`Remove ${chTitle} from the chapter list?`)) {
          doRemove();
        }
      } else {
        doRemove();
      }
    },

    moveChapter(idx, dir, params = {}) {
      const {
        webImportData,
        activeCrawlSession,
        setWebImportData,
        syncSession
      } = params;

      if (typeof setWebImportData === 'function') {
        setWebImportData(prev => {
          const base = prev || activeCrawlSession;
          if (!base || !base.chapters) return prev;
          const chapters = [...base.chapters];
          const j = idx + dir;
          if (j < 0 || j >= chapters.length) return prev;
          [chapters[idx], chapters[j]] = [chapters[j], chapters[idx]];
          if (typeof syncSession === 'function') {
            syncSession(chapters);
          }
          return { ...base, chapters };
        });
      }
    },

    moveChapterToEdge(idx, edge, params = {}) {
      const {
        webImportData,
        activeCrawlSession,
        setWebImportData,
        syncSession,
        toast = (typeof window !== 'undefined' ? window.toast : console.log)
      } = params;

      if (typeof setWebImportData === 'function') {
        setWebImportData(prev => {
          const base = prev || activeCrawlSession;
          if (!base || !base.chapters || base.chapters.length <= 1) return prev;
          const chapters = [...base.chapters];
          const [target] = chapters.splice(idx, 1);
          if (edge === 'top') {
            chapters.unshift(target);
          } else {
            chapters.push(target);
          }
          if (typeof syncSession === 'function') {
            syncSession(chapters);
          }
          return { ...base, chapters };
        });
      }
      if (typeof toast === 'function') {
        toast(edge === 'top' ? 'Moved chapter to start.' : 'Moved chapter to end.', 'info');
      }
    },

    autoSort(params = {}) {
      const {
        webImportData,
        activeCrawlSession,
        setWebImportData,
        syncSession,
        toast = (typeof window !== 'undefined' ? window.toast : console.log)
      } = params;

      if (typeof setWebImportData === 'function') {
        setWebImportData(prev => {
          const base = prev || activeCrawlSession;
          if (!base || !base.chapters || base.chapters.length <= 1) return prev;
          const sorted = autoSortChapters(base.chapters);
          if (typeof syncSession === 'function') {
            syncSession(sorted);
          }
          return { ...base, chapters: sorted };
        });
      }
      if (typeof toast === 'function') {
        toast('Chapters auto-sorted chronologically!', 'success');
      }
    },

    reverse(params = {}) {
      const {
        webImportData,
        activeCrawlSession,
        setWebImportData,
        syncSession,
        toast = (typeof window !== 'undefined' ? window.toast : console.log)
      } = params;

      if (typeof setWebImportData === 'function') {
        setWebImportData(prev => {
          const base = prev || activeCrawlSession;
          if (!base || !base.chapters || base.chapters.length <= 1) return prev;
          const chapters = reverseChapters(base.chapters);
          if (typeof syncSession === 'function') {
            syncSession(chapters);
          }
          return { ...base, chapters };
        });
      }
      if (typeof toast === 'function') {
        toast('Chapters order reversed (1 ↔ N).', 'info');
      }
    },

    async aiReorder(options = {}, callbacks = {}) {
      const merged = { ...options, ...callbacks };
      const {
        webImportData,
        activeCrawlSession,
        provider = 'gemini',
        apiKey,
        getActiveApiKey,
        geminiModel,
        customModel,
        useCustomModel,
        customDeepseekModel,
        useCustomDeepseekModel,
        setIsAiSorting = () => {},
        setWebImportData = () => {},
        syncSession = () => {},
        autoSort: fallbackAutoSort,
        toast = (typeof window !== 'undefined' ? window.toast : console.log)
      } = merged;

      const currentData = webImportData || activeCrawlSession;
      if (!currentData || !currentData.chapters || currentData.chapters.length <= 1) {
        if (typeof toast === 'function') toast('No chapters to reorder.', 'info');
        return;
      }

      const key = apiKey || (typeof getActiveApiKey === 'function' ? (getActiveApiKey('gemini') || getActiveApiKey(provider)) : null);
      if (!key) {
        if (typeof toast === 'function') toast('Please add an API key in Settings for AI Reorder, or use Auto-Sort.', 'error');
        return;
      }

      if (typeof setIsAiSorting === 'function') setIsAiSorting(true);
      if (typeof toast === 'function') toast('AI analyzing chapter reading order...', 'info');

      try {
        const res = await aiReorderChapters({
          chapters: currentData.chapters,
          provider,
          apiKey: key,
          model: geminiModel,
          customModel,
          useCustomModel,
          customDeepseekModel,
          useCustomDeepseekModel,
          callbacks: {
            onError: (err) => console.warn('AI Reorder error:', err)
          }
        });

        if (res?.chapters) {
          if (typeof setWebImportData === 'function') {
            setWebImportData(prev => {
              const base = prev || activeCrawlSession;
              if (!base || !base.chapters) return prev;
              if (typeof syncSession === 'function') {
                syncSession(res.chapters);
              }
              return { ...base, chapters: res.chapters };
            });
          }

          if (res.success) {
            if (typeof toast === 'function') toast('AI successfully reorganized chapters in reading order!', 'success');
            try {
              if (typeof window !== 'undefined') {
                window.NativeBridge?.showCompletionNotification?.('Chapters Sorted!', `Successfully reorganized ${res.chapters.length} chapters into reading order.`);
              }
            } catch(e) {}
          } else {
            if (typeof toast === 'function') toast('AI sort notice: ' + (res.error?.message || 'Using Auto-Sort fallback.'), 'warn');
          }
        }
        return res;
      } catch (aiErr) {
        console.warn('AI Reorder error:', aiErr);
        if (typeof toast === 'function') toast('AI sort notice: ' + aiErr.message + '. Running instant Auto-Sort instead.', 'warn');
        if (typeof fallbackAutoSort === 'function') {
          fallbackAutoSort();
        } else {
          ChapterList.autoSort({ webImportData, activeCrawlSession, setWebImportData, syncSession, toast });
        }
      } finally {
        if (typeof setIsAiSorting === 'function') setIsAiSorting(false);
      }
    }
  };

  const WebNovelCrawlerEngine = {
    searchNovels,
    startCrawl,
    pauseCrawl,
    cancelCrawl,
    exportCleanLnoriEpub,
    directEpubDownload,
    resumeCrawlFromSession,
    dismissCrawlSession,
    parseChapterWeight,
    autoSortChapters,
    reverseChapters,
    aiReorderChapters,
    ChapterList,
    Controller
  };

  global.WebNovelCrawlerEngine = WebNovelCrawlerEngine;
  if (typeof window !== 'undefined') {
    window.WebNovelCrawlerEngine = WebNovelCrawlerEngine;
    window.WebNovelCrawlerEngine.Controller = Controller;
    window.WebNovelCrawlerEngine.ChapterList = ChapterList;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WebNovelCrawlerEngine;
  }
})(typeof window !== 'undefined' ? window : this);
