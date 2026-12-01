/**
 * sources/novelfire.js - Built-in Source for Novel Fire (novelfire.net)
 */

(function() {
  const isNode = typeof module !== 'undefined' && module.exports;
  const BaseSourcePlugin = isNode ? require('./base_plugin').BaseSourcePlugin : window.BaseSourcePlugin;

  class NovelFirePlugin extends BaseSourcePlugin {
    constructor() {
      super({
        id: 'novelfire',
        name: 'Novel Fire',
        site: 'https://novelfire.net',
        version: '2.0.0',
        icon: 'https://novelfire.net/favicon.ico'
      });
    }

    matches(url) {
      if (!url) return false;
      return /novelfire\.(?:net|com|org)/i.test(url);
    }

    async getNovelDetails(url) {
      const fetchHtml = (window.WebNovelImporter && window.WebNovelImporter.fetchHtml) || null;
      if (!fetchHtml) throw new Error('HTML fetcher not initialized');

      const desktopUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
      const nfHeaders = { 'Referer': 'https://novelfire.net/', 'User-Agent': desktopUa };
      const bookUrl = url.trim().replace(/\/chapter[-/].*$/i, '').replace(/\/chapters$/i, '');

      const html = await fetchHtml(bookUrl, { headers: nfHeaders });
      const doc = new DOMParser().parseFromString(html, 'text/html');

      const title = this.decodeHtml(doc.querySelector('h1.novel-title, h1, .book-title')?.textContent?.trim() || 'NovelFire Novel');
      const author = this.decodeHtml(doc.querySelector('.author a, .author span, a[href*="/author/"]')?.textContent?.trim() || 'NovelFire Author');
      const cover = doc.querySelector('.novel-cover img, figure.novel-cover img, .cover img')?.getAttribute('src') || '';
      const fullCover = cover.startsWith('http') ? cover : (cover ? `https://novelfire.net${cover}` : '');
      const summary = this.decodeHtml(doc.querySelector('.description .content, .description, #info')?.textContent?.trim() || '');

      // Parse chapters from novel page or chapter list
      const chapters = [];
      const seen = new Set();
      doc.querySelectorAll('ul.chapter-list li a, .chapters-list li a, a[href*="/chapter/"], a[href*="/book/"][href*="-chapter-"]').forEach((a, idx) => {
        const href = a.getAttribute('href') || '';
        if (!href) return;
        const fullUrl = href.startsWith('http') ? href : `https://novelfire.net${href}`;
        if (seen.has(fullUrl)) return;
        seen.add(fullUrl);
        const chapterTitle = this.decodeHtml(a.textContent?.trim() || `Chapter ${idx + 1}`);
        chapters.push({
          title: chapterTitle,
          url: fullUrl,
          order: idx + 1
        });
      });

      // Total count check from .header-stats
      const statsMatch = html.match(/(\d[\d,]*)\s*<\/(?:strong|b|span)>\s*<small>Chapters<\/small>/i) ||
                         html.match(/(\d[\d,]*)\s*Chapters/i) ||
                         html.match(/class=["']header-stats["'][\s\S]*?<strong>(\d[\d,]*)<\/strong>/i);
      let totalCount = statsMatch ? parseInt(statsMatch[1].replace(/,/g, ''), 10) : 0;
      if (!totalCount) {
        const sEl = doc.querySelector('.header-stats strong, .novel-stats strong');
        if (sEl && /^\d+$/.test(sEl.textContent.trim())) totalCount = parseInt(sEl.textContent.trim(), 10);
      }

      if (totalCount > chapters.length) {
        for (let i = chapters.length + 1; i <= totalCount; i++) {
          chapters.push({
            title: `Chapter ${i}`,
            url: `${bookUrl}/chapter-${i}`,
            order: i
          });
        }
      } else if (chapters.length === 0) {
        chapters.push({
          title: title || 'Chapter 1',
          url: `${bookUrl}/chapter-1`,
          order: 1
        });
      }

      return {
        id: 'nf_' + (url.match(/\/book\/([^\/]+)/)?.[1] || Date.now()),
        title,
        author,
        cover: fullCover,
        summary,
        status: 'Ongoing',
        chapters,
        sourceUrl: bookUrl
      };
    }

    async getChapter(chapterUrl, options = {}) {
      const fetchHtml = (window.WebNovelImporter && window.WebNovelImporter.fetchHtml) || null;
      if (!fetchHtml) throw new Error('HTML fetcher not initialized');

      const desktopUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
      const nfHeaders = { 'Referer': 'https://novelfire.net/', 'User-Agent': desktopUa };

      const html = await fetchHtml(chapterUrl, { headers: nfHeaders });
      const doc = new DOMParser().parseFromString(html, 'text/html');

      const rawNovelTitle = this.decodeHtml(doc.querySelector('a.booktitle, .booktitle')?.textContent?.trim() || options.novelTitle || '');
      const h1El = doc.querySelector('h1.chapter-title, h1');
      let titleText = doc.querySelector('span.chapter-title, .chapter-title, .chapter-name')?.textContent?.trim() || '';
      if (!titleText && h1El) {
        const h1Clone = h1El.cloneNode(true);
        h1Clone.querySelectorAll('.booktitle, .words, small, span[hidden]').forEach(el => el.remove());
        titleText = h1Clone.textContent?.trim() || '';
      }
      const rawTitle = this.decodeHtml(titleText || options.title || 'Chapter');
      const title = (typeof window !== 'undefined' && typeof window.cleanChapterTitle === 'function')
        ? window.cleanChapterTitle(rawTitle, rawNovelTitle)
        : rawTitle;
      const contentEl = doc.querySelector('.d-chapter-content, #chapter-container, #chapter-article, div#content, .chapter-content, #chapter-content, .content-inner') || doc.body;

      // Strip ad banners, comments, scripts, and duplicated opening heading lines
      contentEl.querySelectorAll('script, style, iframe, .ads, .ad, .ad-container, [id*="ad_"], .chapter-nav, .cmt, .box-notice, .chapternav, .nf-ads, #chapter-nav').forEach(el => el.remove());
      for (let hi = 0; hi < 2 && contentEl.firstElementChild; hi++) {
        const firstTxt = (contentEl.firstElementChild.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^(?:chapter|ch\.?)\s*\d+/i.test(firstTxt) || (rawNovelTitle && firstTxt.toLowerCase().startsWith(rawNovelTitle.toLowerCase()) && /\bchapter\s*\d+/i.test(firstTxt))) {
          contentEl.firstElementChild.remove();
        } else {
          break;
        }
      }

      const cleanHtmlFn = (window.WebNovelImporter && window.WebNovelImporter.cleanChapterHtmlWithImages) || null;
      const content = cleanHtmlFn ? cleanHtmlFn(contentEl.innerHTML || contentEl.textContent || '') : (contentEl.textContent || '').trim();
      const rawClean = content.replace(/<[^>]+>/g, '').trim();

      if (rawClean.length < 35) {
        throw new Error(`NovelFire chapter returned empty/truncated body (${rawClean.length}c)`);
      }

      return {
        title,
        content: content.trim(),
        originalTitle: title
      };
    }

    async search(query) {
      if (!query || !query.trim()) return [];
      const fetchHtml = (typeof window !== 'undefined' && window.WebNovelImporter && window.WebNovelImporter.fetchHtml) || null;
      if (!fetchHtml) return [];

      try {
        const url = `https://novelfire.net/search?keyword=${encodeURIComponent(query.trim())}`;
        const html = await fetchHtml(url, { headers: { 'Referer': 'https://novelfire.net/' } });
        if (!html) return [];

        const results = [];
        const itemMatches = [...html.matchAll(/<li class="novel-item">([\s\S]*?)<\/li>/gi)];

        for (const m of itemMatches) {
          const block = m[1];
          const linkM = block.match(/<a title="([^"]+)"\s+href="([^"]+)"/i) || block.match(/<a\s+href="([^"]+)"\s+title="([^"]+)"/i);
          if (!linkM) continue;

          const rawTitle = linkM[1].includes('/book/') ? linkM[2] : linkM[1];
          const rawHref = linkM[1].includes('/book/') ? linkM[1] : linkM[2];

          const title = this.decodeHtml(rawTitle.replace(/<[^>]*>/g, '').trim());
          const bookUrl = rawHref.startsWith('http') ? rawHref : `https://novelfire.net${rawHref}`;

          const coverM = block.match(/<img[^>]+src="([^"]+)"/i);
          let cover = coverM ? coverM[1] : '';
          if (cover && !cover.startsWith('http')) cover = `https://novelfire.net${cover}`;

          const chM = block.match(/(\d[\d,]*)\s*Chapters/i);
          const chapters = chM ? `${chM[1]} chapters` : '';

          const rankM = block.match(/icon-crown[^>]*><\/i>\s*([^<]+)/i);
          const rank = rankM ? this.decodeHtml(rankM[1].replace(/<[^>]*>/g, '').trim()) : '';

          results.push({
            id: 'nf_' + (bookUrl.match(/\/book\/([^\/]+)/)?.[1] || Math.random().toString(36).slice(2)),
            name: title,
            title,
            url: bookUrl,
            path: bookUrl,
            cover,
            author: 'NovelFire Author',
            chapters,
            rating: rank,
            source: 'Novel Fire',
            sourceId: 'novelfire'
          });
        }

        return results;
      } catch (err) {
        console.warn('[NovelFirePlugin] Search error:', err);
        return [];
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { NovelFirePlugin };
  } else if (typeof window !== 'undefined') {
    window.NovelFirePlugin = NovelFirePlugin;
  }
})();
