// ══════════════════════════════════════════════════════════════════════
// GEMINI TRANSLATOR - MODULAR SITE SOURCE CRAWLERS & SCRAPERS
// Supports: WitchCult, AO3, RoyalRoad, Syosetu, NovelFull, NovelBin,
// NovelFire, Lofter, Pixiv, NovelBuddy, Lnori, WuxiaBox, WtrLab,
// FuckNovelPia & Universal Fallback Scraper
// ══════════════════════════════════════════════════════════════════════
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WebNovelScrapers = factory();
  }
}(typeof self !== 'undefined' ? self : this, function() {
  'use strict';

  const fetchHtml = (url, opts) => (window.WebNovelImporter?.fetchHtml ? window.WebNovelImporter.fetchHtml(url, opts) : (window.fetchHtml ? window.fetchHtml(url, opts) : window.fetch(url, opts).then(r => r.text())));
  const cleanChapterHtmlWithImages = (html, baseUrl) => (window.cleanChapterHtmlWithImages ? window.cleanChapterHtmlWithImages(html, baseUrl) : (window.WebNovelImporter?.cleanChapterHtmlWithImages ? window.WebNovelImporter.cleanChapterHtmlWithImages(html, baseUrl) : html));
  const getBestImageUrl = (img, baseUrl) => (window.getBestImageUrl ? window.getBestImageUrl(img, baseUrl) : (window.WebNovelImporter?.getBestImageUrl ? window.WebNovelImporter.getBestImageUrl(img, baseUrl) : ''));
  const decodeHtmlEntities = (text) => (window.decodeHtmlEntities ? window.decodeHtmlEntities(text) : text);
  const ChameleonExtractor = (typeof window !== 'undefined' && window.ChameleonExtractor) ? window.ChameleonExtractor : (typeof window !== 'undefined' && window.WebNovelImporter?.ChameleonExtractor) ? window.WebNovelImporter.ChameleonExtractor : null;
  const AdaptiveSpeedController = (typeof window !== 'undefined' && window.AdaptiveSpeedController) ? window.AdaptiveSpeedController : (typeof window !== 'undefined' && window.WebNovelImporter?.AdaptiveSpeedController) ? window.WebNovelImporter.AdaptiveSpeedController : null;
  const extractPageCover = (doc, baseUrl, customCover) => {
    if (typeof window !== 'undefined') {
      if (typeof window.extractPageCover === 'function') return window.extractPageCover(doc, baseUrl, customCover);
      if (typeof window.WebNovelImporter?.extractPageCover === 'function') return window.WebNovelImporter.extractPageCover(doc, baseUrl, customCover);
    }
    return customCover || '';
  };
  const isBlockOrChallenge = (text) => {
    if (typeof window !== 'undefined') {
      if (typeof window.isBlockOrChallenge === 'function') return window.isBlockOrChallenge(text);
      if (typeof window.WebNovelImporter?.isBlockOrChallenge === 'function') return window.WebNovelImporter.isBlockOrChallenge(text);
    }
    return false;
  };
  const detectBlockOrChallenge = (html) => {
    if (typeof window !== 'undefined') {
      if (typeof window.detectBlockOrChallenge === 'function') return window.detectBlockOrChallenge(html);
      if (typeof window.WebNovelImporter?.detectBlockOrChallenge === 'function') return window.WebNovelImporter.detectBlockOrChallenge(html);
    }
    return { blocked: false, type: null };
  };
  const crawlChapterPool = (...args) => {
    if (typeof window !== 'undefined') {
      if (typeof window.crawlChapterPool === 'function') return window.crawlChapterPool(...args);
      if (typeof window.WebNovelImporter?.crawlChapterPool === 'function') return window.WebNovelImporter.crawlChapterPool(...args);
    }
    throw new Error('crawlChapterPool engine not initialized');
  };
  const importEpubBuffer = (...args) => {
    if (typeof window !== 'undefined') {
      if (typeof window.importEpubBuffer === 'function') return window.importEpubBuffer(...args);
      if (typeof window.WebNovelImporter?.importEpubBuffer === 'function') return window.WebNovelImporter.importEpubBuffer(...args);
    }
    throw new Error('importEpubBuffer engine not initialized');
  };

  try {
    if (typeof window !== 'undefined' && !window.activeCrawlController) {
      Object.defineProperty(window, 'activeCrawlController', {
        get: () => (window.WebNovelImporter?.getActiveController ? window.WebNovelImporter.getActiveController() : null),
        configurable: true
      });
    }
  } catch (_) {}

    // Helper: Pure JS CMap-based PDF text extractor for official PDF IF releases (Ayamatsu IF)
    function extractPdfText(bufferOrArrayBuffer) {
        try {
            const bytes = new Uint8Array(bufferOrArrayBuffer);
            let binary = '';
            for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);

            const fflateLib = (typeof window !== 'undefined' && window.fflate) ? window.fflate : (typeof fflate !== 'undefined' ? fflate : null);
            const zlibLib = (typeof require === 'function') ? (function() { try { return require('zlib'); } catch(_) { return null; } })() : null;

            const decompress = (u8) => {
                if (zlibLib && typeof zlibLib.inflateSync === 'function') {
                    try { return zlibLib.inflateSync(Buffer.from(u8)); } catch(_) {}
                }
                if (fflateLib && typeof fflateLib.unzlibSync === 'function') {
                    try { return fflateLib.unzlibSync(u8); } catch(_) {}
                }
                if (fflateLib && typeof fflateLib.inflateSync === 'function') {
                    try { return fflateLib.inflateSync(u8); } catch(_) {}
                }
                return null;
            };

            const cmaps = {};
            [218, 223, 228, 233].forEach(id => {
                const re = new RegExp(`${id}\\s+0\\s+obj[\\s\\S]*?stream\\r?\\n([\\s\\S]*?)\\r?\\nendstream`);
                const m = binary.match(re);
                if (m) {
                    try {
                        const raw = m[1];
                        const u8 = new Uint8Array(raw.length);
                        for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
                        const decomp = decompress(u8);
                        if (decomp) {
                            let uStr = '';
                            if (typeof Buffer !== 'undefined' && Buffer.isBuffer(decomp)) {
                                uStr = decomp.toString('utf-8');
                            } else {
                                uStr = new TextDecoder('utf-8').decode(decomp);
                            }
                            const cmap = {};
                            const bfMatches = [...uStr.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)];
                            for (const bf of bfMatches) {
                                cmap[bf[1].toLowerCase()] = String.fromCharCode(parseInt(bf[2], 16));
                            }
                            cmaps[id] = cmap;
                        }
                    } catch (_) {}
                }
            });

            const fontToCmap = {
                'F1': cmaps[223] || {},
                'F2': cmaps[228] || {},
                'F3': cmaps[233] || {},
                'F4': cmaps[218] || {}
            };

            const pageRegex = /\/Type\s*\/Page\b[\s\S]*?\/Contents\s+(\d+)\s+(\d+)\s+R/g;
            const contentObjIds = [];
            let pMatch;
            while ((pMatch = pageRegex.exec(binary)) !== null) {
                contentObjIds.push(pMatch[1]);
            }

            const pages = [];
            for (const cId of contentObjIds) {
                const objRegex = new RegExp(`${cId}\\s+0\\s+obj[\\s\\S]*?stream\\r?\\n([\\s\\S]*?)\\r?\\nendstream`);
                const streamM = binary.match(objRegex);
                if (!streamM) continue;

                try {
                    const raw = streamM[1];
                    const u8 = new Uint8Array(raw.length);
                    for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
                    const decomp = decompress(u8);
                    if (!decomp) continue;

                    let streamText = '';
                    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(decomp)) {
                        streamText = decomp.toString('utf-8');
                    } else {
                        streamText = new TextDecoder('utf-8').decode(decomp);
                    }

                    let pageText = '';
                    let activeFont = 'F1';

                    const lines = streamText.split(/\r?\n/);
                    for (const line of lines) {
                        const fontM = line.match(/\/([A-Z0-9]+)\s+[\d.]+\s+Tf/);
                        if (fontM && fontToCmap[fontM[1]]) {
                            activeFont = fontM[1];
                        }

                        const cmap = fontToCmap[activeFont] || fontToCmap['F1'];

                        if (line.includes('TJ')) {
                            const arrM = line.match(/\[(.*?)\]\s*TJ/);
                            if (arrM) {
                                let lineStr = '';
                                const hexParts = [...arrM[1].matchAll(/<([0-9a-fA-F]+)>/g)];
                                for (const h of hexParts) {
                                    const hex = h[1];
                                    for (let i = 0; i < hex.length; i += 2) {
                                        const code = hex.slice(i, i + 2).toLowerCase();
                                        lineStr += cmap[code] !== undefined ? cmap[code] : '';
                                    }
                                }
                                if (lineStr.trim()) pageText += lineStr + '\n';
                            }
                        } else if (line.includes('Tj')) {
                            const hexM = line.match(/<([0-9a-fA-F]+)>\s*Tj/);
                            if (hexM) {
                                let lineStr = '';
                                const hex = hexM[1];
                                for (let i = 0; i < hex.length; i += 2) {
                                    const code = hex.slice(i, i + 2).toLowerCase();
                                    lineStr += cmap[code] !== undefined ? cmap[code] : '';
                                }
                                if (lineStr.trim()) pageText += lineStr + ' ';
                            }
                        }
                    }
                    if (pageText.trim()) pages.push(pageText.trim());
                } catch (_) {}
            }

            return pages.join('\n\n');
        } catch (e) {
            console.warn('PDF text extraction error:', e);
            return '';
        }
    }

    // --- A. WITCH CULT TRANSLATIONS (Re:Zero Web Novel Pipeline) ---
    function cleanWitchCultChapter(rawHtml) {
        let content = rawHtml || '';

        // 1. Strip WordPress comments and response forms
        content = content.replace(/<(?:div|section)\b[^>]*\bid=["']comments["'][\s\S]*$/gi, '');
        content = content.replace(/<(?:div|section)\b[^>]*\bclass=["'][^"']*\b(?:comments-area|comment-respond|comment-list|comments)\b[^"']*["'][\s\S]*$/gi, '');
        content = content.replace(/<div\b[^>]*\bid=["']respond["'][\s\S]*$/gi, '');

        // 2. Strip legacy the-artifice.com translator avatars and broken markdown artifacts
        content = content.replace(/<p[^>]*>\s*<img[^>]*the-artifice\.com[^>]*>\s*<\/p>/gi, '');
        content = content.replace(/<img[^>]*the-artifice\.com[^>]*>/gi, '');
        content = content.replace(/!\[.*?\]\([^\)]*the-artifice\.com[^\)]*\)/gi, '');
        content = content.replace(/!\([^\)]*the-artifice\.com[^\)]*\)/gi, '');

        // 3. Strip decorative WCT website logos and pins
        content = content.replace(/<p[^>]*>\s*<img[^>]*(?:wct_logo|Satella_Pin|Emilia_Pin|Pin\.png|pin\.png)[^>]*>\s*<\/p>/gi, '');
        content = content.replace(/<img[^>]*(?:wct_logo|Satella_Pin|Emilia_Pin|Pin\.png|pin\.png)[^>]*>/gi, '');

        // 4. Strip language flag icons (jp.png, France-Flag, br.png, etc.)
        content = content.replace(/<p[^>]*>\s*<a[^>]*>\s*<img[^>]*(?:jp\.png|France-Flag|flag)[^>]*>\s*<\/a>\s*<\/p>/gi, '');
        content = content.replace(/<a[^>]*>\s*<img[^>]*(?:jp\.png|France-Flag|flag)[^>]*>\s*<\/a>/gi, '');
        content = content.replace(/<img[^>]*(?:jp\.png|France-Flag|flag)[^>]*>/gi, '');

        // 5. Strip the credit/disclaimer boilerplate header at the top of the chapter
        content = content.replace(/(?:<p[^>]*>\s*[※　*#_\-△▼\s]{3,}\s*<\/p>[\s\S]*?){1,5}<p[^>]*>\s*[※　*#_\-△▼\s]{3,}\s*<\/p>/i, (match) => {
            if (/translated\s+by|proofread|proofreaders?|all\s+rights\s+belong|japanese\s+web\s+novel\s+source|art\s+sources?|archbishop|snuser/i.test(match)) {
                return '';
            }
            return match;
        });

        // 6. Strip bottom post navigation and donation prompts
        content = content.replace(/<p[^>]*>\s*(?:&lt;&lt;|\<\<|&gt;&gt;|\>\>|Previous|Next|Table of Contents)[\s\S]*?<\/p>/gi, '');
        content = content.replace(/<p[^>]*>\s*(?:Previous Chapter|Next Chapter|Next Post|Previous Post)[\s\S]*?<\/p>/gi, '');
        content = content.replace(/<p[^>]*>\s*(?:Support us on|Donate via|Patreon|PayPal|Ko-fi)[\s\S]*?<\/p>/gi, '');
        content = content.replace(/<div\b[^>]*\bclass=["'][^"']*\b(?:sharedaddy|wpcnt|jp-relatedposts|nav-links|post-navigation|likes-widget|ads|advertisement)\b[^"']*["'][\s\S]*?<\/div>/gi, '');

        return cleanChapterHtmlWithImages(content);
    }

    function formatCanonicalWctChapterTitle(rawTitle, arcName) {
        if (!rawTitle) return 'Chapter';
        let t = decodeHtmlEntities(rawTitle).trim();

        // 1. Strip site branding suffixes
        t = t.replace(/\s*[\-\|–—]\s*(?:Witch\s*Cult\s*Translations|Translation\s*Chicken|Eminent\s*Translations|Rem\s*on\s*Water).*$/i, '');
        t = t.replace(/\s*\(Originally translated.*?\)/i, '');

        // 2. Strip redundant series prefixes (e.g., "Re:Zero (WN) Arc 2 | Chapter 1" or "Re: Ayamatsu IF")
        t = t.replace(/^(?:Re:\s*Zero\s*(?:\([^\)]+\)|\[[^\]]+\])?\s*[\-\|–—:]*\s*)/i, '');
        t = t.replace(/^Re:\s+/i, '');

        // 3. Strip redundant Arc prefix from start of title if it matches current arc or generic Arc
        if (arcName && arcName !== 'Side Content' && arcName !== 'IF Stories') {
            t = t.replace(new RegExp(`^(?:${arcName})[\\s,:–—\\-\\|\\/]+`, 'i'), '');
        }
        t = t.replace(/^(?:Arc\s*\d+|Volume\s*\d+|Vol\.?\s*\d+)[\s,:–—\-\|\/]+/i, '');

        // 4. Strip any leading commas, colons, or punctuation
        t = t.replace(/^[\s,:–—\-\|\/]+/, '').trim();

        // 5. Standardize "Vol 3 Ch 1" or "Ch 1"
        t = t.replace(/^Vol\.?\s*\d+\s*Ch\.?\s*(\d+)[:\s–—-]*/i, 'Chapter $1: ');
        t = t.replace(/^Ch\.?\s*(\d+)[:\s–—-]*/i, 'Chapter $1: ');

        return t.trim() || rawTitle.trim();
    }

    function normalizeWctArc(rawHeading) {
        if (!rawHeading) return 'Arc 1';
        const m = rawHeading.match(/Arc\s*(\d+)/i);
        if (m) return `Arc ${m[1]}`;
        if (/Side\s*Content/i.test(rawHeading)) return 'Side Content';
        if (/IF\s*Stories/i.test(rawHeading)) return 'IF Stories';
        if (/EX\s*Novel/i.test(rawHeading)) return 'EX Novels';
        if (/Tanpenshuu/i.test(rawHeading)) return 'Short Stories';
        return rawHeading.trim();
    }

    function getWctSortKey(item) {
        const text = (item.text || item.title || '').toLowerCase();
        const href = (item.href || item.url || '').toLowerCase();
        if (text.includes('prologue') || href.includes('prologue')) return -1;
        if (text.includes('appendix') || href.includes('appendix')) return 90000;
        if (text.includes('epilogue') || href.includes('epilogue')) return 99999;

        const m = text.match(/(?:Chapter|Ch\.?)\s*(\d+)(?:\s*part\s*(\d+))?/i) ||
                  href.match(/chapter[_-](\d+)(?:[_-]part[_-](\d+))?/i);
        if (m) {
            const chNum = parseInt(m[1], 10);
            const partNum = m[2] ? parseInt(m[2], 10) : 0;
            return chNum * 100 + partNum;
        }
        const intM = text.match(/Interlude\s*([IVXLCDM]+|\d+)?/i);
        if (intM) {
            return 80000 + (parseInt(intM[1], 10) || 1);
        }
        return 70000;
    }

    function extractNextJsRscText(html) {
        if (!html || typeof html !== 'string') return '';
        const pushes = [...html.matchAll(/self\.__next_f\.push\(\[1,\s*"([\s\S]*?)"\]\)/g)];
        const extractedParas = [];
        for (const m of pushes) {
            let unescaped = m[1];
            try {
                unescaped = JSON.parse(`"${unescaped}"`);
            } catch(e) {
                unescaped = unescaped.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
            }
            const textMatches = [...unescaped.matchAll(/"text":\s*"([^"]+)"/g)];
            for (const tm of textMatches) {
                let t = tm[1];
                try { t = JSON.parse(`"${t}"`); } catch(_) {}
                t = t.trim();
                if (t && !t.startsWith('http') && t !== 'Previous' && t !== 'Next' && !/^Chapter\s*\d+:/i.test(t)) {
                    extractedParas.push(t);
                }
            }
        }
        if (extractedParas.length > 0) {
            return extractedParas.map(p => `<p>${p}</p>`).join('\n\n');
        }
        return '';
    }

    function normalizeEminentUrl(url) {
        if (!url || typeof url !== 'string' || !url.includes('eminenttranslations.com')) return url;
        const m = url.match(/(?:arc-2.*chapter-|volume-2\/chapter-)(\d+)/i) || url.match(/chapter-(\d+)/i);
        if (m && (url.includes('arc-2') || url.includes('volume-2'))) {
            return `https://eminenttranslations.com/reader/rezero-starting-life-in-another-world-wn/volume-2/chapter-${m[1]}`;
        }
        return url;
    }

    async function crawlWitchCult(url, progressCb, options = {}) {
        progressCb?.('Connecting to Witch Cult Translations...', 5);
        const cleanUrl = url.replace(/^http:\/\//i, 'https://');
        const targetSlug = cleanUrl.replace(/\/$/, '').split('/').filter(Boolean).pop();
        const isArcSpecific = /\/arc-\d+/i.test(cleanUrl);
        const specificArcMatch = cleanUrl.match(/\/arc-(\d+)/i);
        const specificArcName = specificArcMatch ? `Arc ${specificArcMatch[1]}` : '';

        progressCb?.(' Indexing Table of Contents from Witch Cult Translations...', 10);
        let chapterList = [];
        const defaultCover = 'https://witchculttranslation.com/wp-content/uploads/2024/09/png-echidna-beatrice-2-editado-2.jpg';
        let cover = defaultCover;

        try {
            // Always fetch master Table of Contents page for complete structure
            const targetHtml = await fetchHtml('https://witchculttranslation.com/table-of-content/');

            try {
                const doc = new DOMParser().parseFromString(targetHtml, 'text/html');
                const extractedCover = extractPageCover(doc, cleanUrl);
                if (extractedCover && !extractedCover.includes('wct_logo') && !extractedCover.includes('Pin')) {
                    cover = extractedCover;
                }
            } catch (_) {}

            // Isolate entry content to strip WordPress sidebar, widgets ("Recent Posts", etc.), and footer
            let contentHtml = targetHtml;
            const entryMatch = targetHtml.match(/<div[^>]*class="[^"]*entry-content[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<!--/i) ||
                               targetHtml.match(/<div[^>]*class="[^"]*entry-content[^"]*"[^>]*>([\s\S]*?)<\/article>/i);
            if (entryMatch) {
                contentHtml = entryMatch[1];
            } else {
                contentHtml = targetHtml.split(/<(?:aside|footer|div[^>]*class="[^"]*(?:sidebar|widget-area))/i)[0];
            }

            const parts = contentHtml.split(/<(?:h1|h2)[^>]*>/i);
            let currentArc = 'Arc 1';
            const allLinks = [];
            const seenHref = new Set();

            for (const part of parts) {
                const headingMatch = part.match(/^([\s\S]*?)<\/(?:h1|h2)>/i);
                if (headingMatch) {
                    let rawHeading = decodeHtmlEntities(headingMatch[1].replace(/<[^>]+>/g, '').trim());
                    if (/Arc\s*\d+|Side\s*Content|EX\s*Novel|Tanpenshuu|IF\s*Stories/i.test(rawHeading)) {
                        currentArc = normalizeWctArc(rawHeading);
                    }
                }

                const linkMatches = [...part.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                for (const m of linkMatches) {
                    let href = m[1].replace(/\/$/, '') + '/';
                    if (href.startsWith('http://')) href = href.replace('http://', 'https://');
                    let rawText = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '').trim());

                    if (href.includes('eminenttranslations.com')) {
                        href = normalizeEminentUrl(href);
                    }

                    const isPdfLink = href.toLowerCase().endsWith('.pdf') || href.toLowerCase().includes('.pdf?') || href.toLowerCase().includes('.pdf/');
                    const isTranslatorHome = href === 'https://eminenttranslations.com/' || 
                                             href === 'https://kagurojp.wordpress.com/' || 
                                             href === 'https://translationchicken.com/' ||
                                             href === 'https://witchculttranslation.com/';

                    const isGarbage = href.includes('rezerodb.com') ||
                                      href.includes('twitter.com') ||
                                      href.includes('x.com') ||
                                      href.includes('discord.com') ||
                                      href.includes('discord.gg') ||
                                      href.includes('mega.nz') ||
                                      href.includes('/category/') ||
                                      href.includes('/tag/') ||
                                      href.includes('cut-content') ||
                                      href.includes('trelling.php') ||
                                      (!isPdfLink && href.includes('wp-content/uploads')) ||
                                      rawText.toLowerCase().includes('cut content') ||
                                      rawText.toLowerCase().includes('mega archive') ||
                                      rawText.toLowerCase().includes('side content+') ||
                                      rawText.toLowerCase().includes('progress monitor') ||
                                      rawText.toLowerCase().includes('anniversary space');

                    const isAllowedDomain = href.includes('witchculttranslation.com/20') ||
                                            href.includes('witchculttranslation.com/arc-') ||
                                            href.includes('eminenttranslations.com') ||
                                            href.includes('kagurojp.wordpress.com') ||
                                            href.includes('remonwater.wordpress.com') ||
                                            (isPdfLink && href.includes('witchculttranslation.com/wp-content/uploads'));

                    if (isAllowedDomain && !isTranslatorHome && !isGarbage && rawText.length > 0 && !seenHref.has(href)) {
                        seenHref.add(href);
                        rawText = rawText.replace(/\s*\(Originally translated.*?\)/i, '').trim();

                        allLinks.push({
                            href,
                            text: rawText,
                            arc: currentArc,
                            volume: currentArc
                        });
                    }
                }
            }

            // Step 1: Supplement KaguroJP Arc 3 chapters if missing
            const arc3Count = allLinks.filter(l => l.arc === 'Arc 3').length;
            if (arc3Count < 10) {
                try {
                    progressCb?.(' Checking Arc 3 KaguroJP chapters...', 12);
                    const kaguroHtml = await fetchHtml('https://kagurojp.wordpress.com/');
                    const kMatches = [...kaguroHtml.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                    const kaguroItems = [];
                    for (const km of kMatches) {
                        const kHref = km[1].replace(/\/$/, '') + '/';
                        let kText = decodeHtmlEntities(km[2].replace(/<[^>]+>/g, '').trim());
                        if (kHref.includes('kagurojp.wordpress.com/20') && /vol\.?\s*3/i.test(kText) && !seenHref.has(kHref)) {
                            seenHref.add(kHref);
                            const cleanKText = kText.replace(/^Vol\.?\s*3\.?\s*Ch\.?\s*(\d+)[:：\s]*/i, 'Chapter $1: ');
                            kaguroItems.push({
                                href: kHref,
                                text: cleanKText,
                                arc: 'Arc 3',
                                volume: 'Arc 3'
                            });
                        }
                    }
                    if (kaguroItems.length > 0) {
                        const arc3Idx = allLinks.findIndex(l => l.arc === 'Arc 3');
                        const insertIdx = arc3Idx !== -1 ? arc3Idx : allLinks.length;
                        allLinks.splice(insertIdx, 0, ...kaguroItems);
                    }
                } catch (kErr) {
                    console.warn('KaguroJP fetch error:', kErr);
                }
            }

            // Step 2: Supplement Arc 4 chapters from Translation Chicken archive (WCT only provides PDFs)
            const arc4Count = allLinks.filter(l => l.arc === 'Arc 4').length;
            if (arc4Count < 5) {
                let tcAdded = 0;
                try {
                    progressCb?.(' Indexing Arc 4 chapters from Translation Chicken archive...', 14);
                    const tcHtml = await fetchHtml('https://translationchicken.com/2016/09/21/rezero-web-novel-fan-translation-table-of-contents/');
                    const tcMatches = [...tcHtml.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                    let lastArc3Idx = -1;
                    for (let i = allLinks.length - 1; i >= 0; i--) {
                        if (allLinks[i].arc === 'Arc 3') {
                            lastArc3Idx = i;
                            break;
                        }
                    }
                    const insertIdx = lastArc3Idx !== -1 ? lastArc3Idx + 1 : allLinks.length;
                    const tcItems = [];

                    for (const m of tcMatches) {
                        const href = m[1].replace(/\/$/, '') + '/';
                        let rawText = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '').trim());
                        if (href.includes('translationchicken.com/20') && /arc-4/i.test(href) && !href.includes('#') && !seenHref.has(href)) {
                            seenHref.add(href);
                            if (rawText.startsWith('http') || rawText.length < 5) {
                                const slug = href.replace(/^.*\/([^\/]+)\/?$/, '$1');
                                rawText = slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
                            }
                            tcItems.push({
                                href,
                                text: rawText,
                                arc: 'Arc 4',
                                volume: 'Arc 4'
                            });
                        }
                    }
                    if (tcItems.length > 0) {
                        allLinks.splice(insertIdx, 0, ...tcItems);
                        tcAdded = tcItems.length;
                    }
                } catch (tcErr) {
                    console.warn('Translation Chicken TOC fetch error:', tcErr);
                }

                // Resilient fallback: If Translation Chicken remote TOC timed out, load pre-indexed manifest
                if (tcAdded < 5) {
                    const fallbackManifest = (typeof window !== 'undefined' && window.TRANSLATION_CHICKEN_ARC4_MANIFEST) ||
                                             (typeof require === 'function' ? (function() { try { return require('./sources/rezero_manifest'); } catch(_) { return null; } })() : null);
                    if (Array.isArray(fallbackManifest)) {
                        let lastArc3Idx = -1;
                        for (let i = allLinks.length - 1; i >= 0; i--) {
                            if (allLinks[i].arc === 'Arc 3') {
                                lastArc3Idx = i;
                                break;
                            }
                        }
                        const insertIdx = lastArc3Idx !== -1 ? lastArc3Idx + 1 : allLinks.length;
                        const fallbackItems = [];
                        for (const item of fallbackManifest) {
                            if (!seenHref.has(item.href)) {
                                seenHref.add(item.href);
                                fallbackItems.push({
                                    href: item.href,
                                    text: item.title,
                                    arc: 'Arc 4',
                                    volume: 'Arc 4'
                                });
                            }
                        }
                        if (fallbackItems.length > 0) {
                            allLinks.splice(insertIdx, 0, ...fallbackItems);
                        }
                    }
                }
            }

            // Step 3: Supplement Arc 6 missing chapters (Chapter 33 & 34 from dedicated arc-6 page)
            try {
                const arc6Html = await fetchHtml('https://witchculttranslation.com/arc-6/');
                const a6Matches = [...arc6Html.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                for (const m of a6Matches) {
                    let href = m[1].replace(/\/$/, '') + '/';
                    if (href.startsWith('http://')) href = href.replace('http://', 'https://');
                    const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '').trim());
                    if (/witchculttranslation\.com\/20/i.test(href) && /chapter\s*(?:33|34)/i.test(text) && !seenHref.has(href)) {
                        seenHref.add(href);
                        allLinks.push({
                            href,
                            text: text.replace(/\s*\(Originally translated.*?\)/i, '').trim(),
                            arc: 'Arc 6',
                            volume: 'Arc 6'
                        });
                    }
                }
            } catch (a6Err) {
                console.warn('Arc 6 missing chapters fetch error:', a6Err);
            }

            // Step 4: Re:Zero IF Stories & Special Side Content
            try {
                const ifWidgetMatch = targetHtml.match(/Re:\s*Zero\s*IF\s*Stories[\s\S]*?<\/section>/i) ||
                                      targetHtml.match(/id=["']text-2["'][\s\S]*?<\/section>/i);
                const ifHtml = ifWidgetMatch ? ifWidgetMatch[0] : '';
                const ifMatches = [...ifHtml.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                for (const im of ifMatches) {
                    let href = im[1].trim();
                    if (href.startsWith('/')) href = 'https://witchculttranslation.com' + href;
                    if (href.startsWith('http://')) href = href.replace('http://', 'https://');
                    let rawText = decodeHtmlEntities(im[2].replace(/<[^>]+>/g, '').trim());
                    if (href.includes('/category/') || !rawText) continue;

                    // Normalize Ayamatsu IF PDF link from WCT uploads
                    if (/ayamatsu.*\.pdf/i.test(href)) {
                        href = 'https://witchculttranslation.com/wp-content/uploads/2019/02/ayamatsu-april-fools-2017.pdf';
                        rawText = 'Ayamatsu IF (Pride Route)';
                    } else if (href.endsWith('.pdf')) {
                        continue;
                    }

                    if (!seenHref.has(href)) {
                        seenHref.add(href);
                        allLinks.push({
                            href,
                            text: rawText.replace(/^Re:\s*/i, '').trim(),
                            arc: 'IF Stories',
                            volume: 'IF Stories'
                        });
                    }
                }
            } catch (ifErr) {
                console.warn('IF Stories discovery error:', ifErr);
            }

            // Step 4b: Harvest Eminent Translations Side Stories and IF Routes (62 special chapters)
            try {
                progressCb?.(' Indexing Eminent Translations side stories & IF routes...', 14);
                const emHtml = await fetchHtml('https://eminenttranslations.com/reader/rezero-starting-life-in-another-world-wn/volume-2/chapter-1');
                const emOptions = [...emHtml.matchAll(/<option\s+value="([^"]+)"[^>]*>([\s\S]*?)<\/option>/gi)];
                for (const o of emOptions) {
                    const val = o[1];
                    const rawText = decodeHtmlEntities(o[2].replace(/<[^>]+>/g, '').trim());
                    if (val.includes('-heading') || !val.includes('rezero-starting-life-in-another-world-wn/')) continue;
                    if (val.includes('/volume-')) continue; // Skip main volumes
                    const emHref = `https://eminenttranslations.com/reader/${val}`;
                    if (!seenHref.has(emHref)) {
                        seenHref.add(emHref);
                        const isIf = val.includes('/if-stories/');
                        const arcName = isIf ? 'IF Stories' : 'Side Content';
                        allLinks.push({
                            href: emHref,
                            text: rawText,
                            arc: arcName,
                            volume: arcName
                        });
                    }
                }
            } catch (emErr) {
                console.warn('Eminent side stories discovery error:', emErr);
            }

            // Step 4c: Harvest Remonwater Sloth IF / Rem IF
            try {
                const remonHtml = await fetchHtml('https://remonwater.wordpress.com/2017/06/04/reif-starting-life-in-a-different-world-prologue-the-beginning/');
                const rMatches = [...remonHtml.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                for (const m of rMatches) {
                    let rHref = m[1].replace(/\/$/, '') + '/';
                    const rText = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '').trim());
                    const isJunkRemon = rHref.includes('#') || rHref.includes('/tag/') || rHref.includes('/category/') || rHref.includes('share=') ||
                                       /^(?:\d+\s+comments?|\d+\s+[a-z]+\s+\d+|share\s+on|like\s+this)/i.test(rText) ||
                                       !/(?:chapter|ch\.?|part|prologue|epilogue|interlude|fragment|section|beginning|reif)/i.test(rText);
                    if (rHref.includes('remonwater.wordpress.com/20') && !seenHref.has(rHref) && !isJunkRemon && rText.length > 4) {
                        seenHref.add(rHref);
                        allLinks.push({
                            href: rHref,
                            text: `Rem IF — ${rText}`,
                            arc: 'IF Stories',
                            volume: 'IF Stories'
                        });
                    }
                }
            } catch (remonErr) {
                console.warn('Remonwater IF discovery error:', remonErr);
            }

            // Step 4d: Harvest WCT Side Content posts (Azamuku Supplement, Otto Suwen Sidestory, Julius Birthday, etc.)
            try {
                const wctSideHtml = await fetchHtml('https://witchculttranslation.com/side-content/');
                const wsMatches = [...wctSideHtml.matchAll(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
                for (const m of wsMatches) {
                    let wsHref = m[1].replace(/\/$/, '') + '/';
                    const wsText = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '').trim());
                    if (wsHref.includes('witchculttranslation.com/20') && !seenHref.has(wsHref) && wsText.length > 3 && !wsHref.includes('/category/')) {
                        seenHref.add(wsHref);
                        const isIf = wsText.toLowerCase().includes('if') || wsHref.includes('if');
                        const arcName = isIf ? 'IF Stories' : 'Side Content';
                        allLinks.push({
                            href: wsHref,
                            text: wsText,
                            arc: arcName,
                            volume: arcName
                        });
                    }
                }
            } catch (wsErr) {
                console.warn('WCT side content discovery error:', wsErr);
            }

            // Step 5: Sort chapters numerically within each Arc to ensure 100% chronological order
            const byArc = new Map();
            for (const ch of allLinks) {
                if (!byArc.has(ch.arc)) byArc.set(ch.arc, []);
                byArc.get(ch.arc).push(ch);
            }

            const arcOrderWeight = (arcName) => {
                const m = String(arcName || '').match(/Arc\s*(\d+)/i);
                if (m) return parseInt(m[1], 10);
                if (/EX/i.test(arcName)) return 100;
                if (/Short\s*Stories/i.test(arcName)) return 110;
                if (/Side\s*Content/i.test(arcName)) return 120;
                if (/IF\s*Stories/i.test(arcName)) return 130;
                return 999;
            };

            const sortedArcKeys = [...byArc.keys()].sort((a, b) => arcOrderWeight(a) - arcOrderWeight(b));
            const sortedChapters = [];
            for (const arcName of sortedArcKeys) {
                const arcChapters = byArc.get(arcName) || [];
                arcChapters.sort((a, b) => getWctSortKey(a) - getWctSortKey(b));
                sortedChapters.push(...arcChapters);
            }

            // Filter if user specifically crawled a single arc (e.g., /arc-5/)
            let targetList = sortedChapters;
            if (isArcSpecific && specificArcName) {
                const arcFiltered = sortedChapters.filter(c => c.arc.toLowerCase() === specificArcName.toLowerCase());
                if (arcFiltered.length > 0) targetList = arcFiltered;
            } else if (targetSlug && targetSlug !== 'table-of-content' && !cleanUrl.includes('witchculttranslation.com/arc')) {
                // If user entered a direct chapter URL, start from that chapter onwards
                const foundIdx = sortedChapters.findIndex(l => l.href.includes(targetSlug));
                if (foundIdx !== -1) targetList = sortedChapters.slice(foundIdx);
            }

            for (let i = 0; i < targetList.length; i++) {
                const canonicalTitle = formatCanonicalWctChapterTitle(targetList[i].text, targetList[i].arc);
                chapterList.push({
                    url: targetList[i].href,
                    title: canonicalTitle || `Chapter ${i + 1}`,
                    arc: targetList[i].arc,
                    volume: targetList[i].volume || targetList[i].arc
                });
            }
        } catch (tocErr) {
            console.warn('Witch Cult TOC discovery error:', tocErr);
        }

        if (chapterList.length === 0) chapterList = [{ url, title: 'Re:Zero Chapter' }];

        const isFullToc = !isArcSpecific && (!targetSlug || targetSlug === 'table-of-content');
        const title = isFullToc
            ? 'Re:Zero Starting Life in Another World — Web Novel Complete Edition'
            : (isArcSpecific ? `Re:Zero Web Novel — ${specificArcName}` : `Re:Zero Web Novel — ${chapterList[0]?.title || 'Arc Edition'}`);

        if (activeCrawlController?.tocOnly) {
            return {
                title,
                author: 'Tappei Nagatsuki (Witch Cult Translations)',
                summary: `Re:Zero Starting Life in Another World Web Novel. ${chapterList.length} complete chapters from Witch Cult Translations.`,
                cover,
                tags: ['Re:Zero', 'Witch Cult Translations', 'Web Novel', 'Complete Edition'],
                chapters: [],
                chapterList,
                totalChapterCount: chapterList.length,
                isEpub: false,
                sourceUrl: url
            };
        }

        progressCb?.(` Discovered ${chapterList.length} chapters! Launching continuous streaming pipeline...`, 15);

        const { chapters, totalWords, totalImages } = await crawlChapterPool(
            chapterList,
            async (item) => {
                if (item.url.endsWith('.pdf') || item.url.includes('.pdf')) {
                    try {
                        const res = await fetch(item.url);
                        const buf = await res.arrayBuffer();
                        const txt = extractPdfText(buf);
                        return { title: item.title, text: txt, arc: item.arc, volume: item.volume };
                    } catch (pdfErr) {
                        console.warn('PDF chapter extract error:', pdfErr);
                    }
                }
                const html = await fetchHtml(item.url);
                let contentHtml = '';
                if (item.url.includes('eminenttranslations.com') || html.includes('self.__next_f.push')) {
                    const rscText = extractNextJsRscText(html);
                    if (rscText) contentHtml = rscText;
                }
                if (!contentHtml && typeof DOMParser !== 'undefined') {
                    try {
                        const doc = new DOMParser().parseFromString(html, 'text/html');
                        const contentEl = doc.querySelector('.entry-content, .post-content, article .content, article, main');
                        if (contentEl) {
                            const garbage = contentEl.querySelectorAll('.sharedaddy, .jp-relatedposts, .navigation, .post-navigation, script, style, header, footer, .widget-area');
                            garbage.forEach(g => g.remove());
                            contentHtml = contentEl.innerHTML;
                        }
                    } catch (_) {}
                }
                if (!contentHtml) {
                    let cMatch = html.match(/<div[^>]*class="[^"]*(?:entry-content|post-content)[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<!--/i) ||
                                 html.match(/<div[^>]*class="[^"]*(?:entry-content|post-content)[^"]*"[^>]*>([\s\S]*?)<\/article>/i) ||
                                 html.match(/<div[^>]*class="[^"]*(?:entry-content|post-content)[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
                    contentHtml = cMatch ? cMatch[1] : html;
                }
                const txt = cleanWitchCultChapter(contentHtml);
                const words = (txt || '').trim().split(/\s+/).filter(Boolean).length;
                if (words < 25 && /(?:announcement|coming soon|will be translated|tba|placeholder|page not found)/i.test(txt)) {
                    return null;
                }
                return { title: item.title, text: txt, arc: item.arc, volume: item.volume };
            },
            12,
            progressCb,
            { title, author: 'Tappei Nagatsuki (Witch Cult Translations)', summary: `Re:Zero Starting Life in Another World Web Novel. ${chapterList.length} complete chapters.`, cover, chapterList },
            options
        );

        progressCb?.(` Compiled ${chapters.length} Re:Zero chapters with ${totalImages} illustrations! (~${totalWords.toLocaleString()} words)`, 100);

        return {
            title,
            author: 'Tappei Nagatsuki (Witch Cult Translations)',
            summary: `Re:Zero Starting Life in Another World Web Novel. ${chapters.length} complete chapters (~${totalWords.toLocaleString()} words, ${totalImages} illustrations) starting from ${chapterList[0]?.title}.`,
            cover,
            tags: ['Re:Zero', 'Witch Cult Translations', 'Web Novel', 'Complete Edition'],
            chapters: chapters.map(c => ({ title: c.title, text: c.text, url: c.url, arc: c.arc, volume: c.volume })),
            chapterList,
            totalChapterCount: chapterList.length,
            isEpub: false,
            sourceUrl: url
        };
    }


    // --- B. AO3 (Archive of Our Own - 1-Shot Official EPUB & Full Work Engine) ---
    const normalizeImportedChapterForDedup = (text) => String(text || '')
        .replace(/!\[Illustration\]\([^)]*\)/gi, '![illustration]')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase();

    const appendUniqueImportedChapter = (chapters, chapter, seenKeys) => {
        if (!chapter || !chapter.text || chapter.text.length <= 30) return;
        const stripFn = (typeof window !== 'undefined' && window.stripLeadingTitleFromContent) ? window.stripLeadingTitleFromContent : null;
        if (typeof stripFn === 'function' && chapter.title) {
            chapter.text = stripFn(chapter.text, chapter.title, chapter.originalTitle);
        }
        const key = normalizeImportedChapterForDedup(chapter.text);
        if (!key || seenKeys.has(key)) return;
        seenKeys.add(key);
        chapters.push(chapter);
    };

    async function crawlAO3(url, progressCb, options = {}) {
        progressCb?.('Analyzing AO3 work URL...', 10);
        const match = url.match(/works\/(\d+)/);
        if (!match) throw new Error('Invalid AO3 URL. Could not find work ID.');
        const workId = match[1];

        // 1-Shot Official EPUB
        progressCb?.('Fetching full work EPUB from AO3...', 25);
        const epubUrl = `https://download.archiveofourown.org/downloads/${workId}/work.epub`;
        try {
            if (window.NativeBridge && window.NativeBridge.downloadBinary) {
                const buffer = await window.NativeBridge.downloadBinary(epubUrl);
                if (buffer && buffer.byteLength > 1000) {
                    progressCb?.('Parsing official AO3 EPUB package...', 60);
                    return await importEpubBuffer(buffer, `AO3_${workId}.epub`, progressCb);
                }
            }
        } catch (epubErr) {
            console.warn('Direct AO3 EPUB fetch failed, falling back to full-work HTML:', epubErr);
        }

        // Adult Full Work HTML
        progressCb?.('Fetching complete work HTML from AO3 (Adult Bypass)...', 40);
        const fullWorkUrl = `https://archiveofourown.org/works/${workId}?view_full_work=true&view_adult=true`;
        const html = await fetchHtml(fullWorkUrl);

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const title = doc.querySelector('h2.title, .title.heading')?.textContent?.trim() || `AO3 Work ${workId}`;
        const author = doc.querySelector('a[rel="author"]')?.textContent?.trim() || 'AO3 Author';
        const summary = doc.querySelector('.summary .userstuff')?.textContent?.trim() || '';
        
        const tags = [];
        doc.querySelectorAll('dd.fandom a, dd.rating a, dd.warning a, dd.relationship a, dd.character a, dd.freeform a').forEach(a => {
            if (a.textContent?.trim()) tags.push(a.textContent.trim());
        });

        // AO3 full-work pages expose the same body through nested `.userstuff`
        // elements. Only consume top-level chapter wrappers; combining those
        // with direct `.userstuff` nodes duplicates the authored chapter.
        let chapterNodes = Array.from(doc.querySelectorAll('#chapters > .chapter'));
        if (chapterNodes.length === 0) chapterNodes = Array.from(doc.querySelectorAll('#chapters .chapter'));
        const chapters = [];
        const seenChapterKeys = new Set();

        if (chapterNodes.length > 0) {
            chapterNodes.forEach((cn, idx) => {
                const heading = cn.querySelector('h3.title, h3.heading, h2.title, h1.title, .title.heading')?.textContent?.trim() || `Chapter ${idx + 1}`;
                const contentEl = cn.querySelector('.userstuff') || cn.querySelector('div[role="article"]') || cn;
                const text = cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '');
                appendUniqueImportedChapter(chapters, { title: heading, text }, seenChapterKeys);
            });
        } else {
            const contentEl = doc.querySelector('#chapters .userstuff, .userstuff[role="article"], .work.meta .userstuff') || doc.body;
            appendUniqueImportedChapter(chapters, { title, text: cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '') }, seenChapterKeys);
        }

        const cover = extractPageCover(doc, url);
        progressCb?.(`Loaded ${chapters.length} chapters from AO3!`, 100);
        return { title, author, summary, cover, tags, chapters, isEpub: false, sourceUrl: url };
    }

    // --- C. ROYAL ROAD & SCRIBBLEHUB TEMPLATE ---
    async function crawlRoyalRoad(url, progressCb, options = {}) {
        progressCb?.('Fetching novel info from RoyalRoad...', 15);
        const html = await fetchHtml(url);
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const title = doc.querySelector('h1')?.textContent?.trim() || 'RoyalRoad Novel';
        const author = doc.querySelector('.fic-header h4 a, a[href*="/profile/"]')?.textContent?.trim() || 'Author';
        const summary = doc.querySelector('.description .hidden-content, .description')?.textContent?.trim() || '';
        const cover = extractPageCover(doc, 'https://www.royalroad.com');

        const tags = [];
        doc.querySelectorAll('.tags .tag, .fiction-tag').forEach(t => {
            const txt = t.textContent?.trim();
            if (txt) tags.push(txt);
        });

        // Fast-path: Single chapter URL ingestion
        const isSingleChapterUrl = url.includes('/chapter/');
        const chapterContentEl = doc.querySelector('.chapter-inner, .chapter-content');
        if (isSingleChapterUrl && chapterContentEl) {
            chapterContentEl.querySelectorAll('[style*="display: none"], [style*="display:none"], [style*="opacity: 0"], [style*="opacity:0"], [style*="font-size: 0"], .hidden, .d-none').forEach(el => el.remove());

            const authorNotes = Array.from(doc.querySelectorAll('.author-note-portlet'));
            let topNoteHtml = '';
            let bottomNoteHtml = '';
            if (authorNotes.length > 0) {
                authorNotes.forEach(an => {
                    const noteBody = an.querySelector('.author-note, .portlet-body');
                    if (!noteBody) return;
                    const isBefore = (chapterContentEl.compareDocumentPosition(an) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
                    const noteCleaned = cleanChapterHtmlWithImages(noteBody.innerHTML || noteBody.textContent || '', url);
                    if (noteCleaned) {
                        const formattedNote = '\n\n> **Author\'s Note:**\n> ' + noteCleaned.split('\n').join('\n> ') + '\n\n';
                        if (isBefore) topNoteHtml += formattedNote;
                        else bottomNoteHtml += formattedNote;
                    }
                });
            }

            let txt = cleanChapterHtmlWithImages(chapterContentEl.innerHTML || chapterContentEl.textContent || '', url);
            if (topNoteHtml) txt = topNoteHtml.trim() + '\n\n' + txt;
            if (bottomNoteHtml) txt = txt + '\n\n' + bottomNoteHtml.trim();

            const trapCleaner = (typeof window !== 'undefined' && window.stripInvisibleTrapsAndWatermarks) ? window.stripInvisibleTrapsAndWatermarks : (typeof stripInvisibleTrapsAndWatermarks === 'function' ? stripInvisibleTrapsAndWatermarks : null);
            if (typeof trapCleaner === 'function') txt = trapCleaner(txt);

            const chTitle = doc.querySelector('h1')?.textContent?.trim() || 'Chapter 1';
            const fictionEl = doc.querySelector('h2 a[href*="/fiction/"], .fic-header h2 a, a[href*="/fiction/"]:not([href*="/chapter/"])');
            const novelTitle = fictionEl?.textContent?.trim() || title;

            const stripFn = (typeof window !== 'undefined' && window.stripLeadingTitleFromContent) ? window.stripLeadingTitleFromContent : null;
            if (typeof stripFn === 'function' && chTitle) {
                txt = stripFn(txt, chTitle);
            }

            const chObj = { title: chTitle, text: txt, url, words: txt.split(/\s+/).filter(Boolean).length };
            progressCb?.(`Loaded RoyalRoad chapter: ${chTitle}!`, 100);
            return {
                title: novelTitle,
                author,
                summary,
                cover,
                tags,
                chapters: [chObj],
                chapterList: [{ url, title: chTitle }],
                totalChapterCount: 1,
                isEpub: false,
                sourceUrl: url
            };
        }

        const chapterLinks = [];
        const seenUrls = new Set();

        // 1. Check for Royal Road redesign window.chapters script (contains complete TOC across all volumes)
        const scriptMatch = html.match(/(?:window\.)?chapters\s*=\s*(\[\s*\{[\s\S]*?\}\s*\])\s*(?:;|<\/script>|\n)/i) ||
                            html.match(/(?:window\.)?chapters\s*=\s*(\[\s*\{[\s\S]*?\}\s*\])/i);
        if (scriptMatch) {
            try {
                const parsed = JSON.parse(scriptMatch[1]);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    parsed.forEach((c, idx) => {
                        if (!c || !c.url) return;
                        if (c.subscriptionTiers && c.subscriptionTiers.length > 0 && !c.isUnlocked) return;
                        const fullUrl = c.url.startsWith('http') ? c.url : ('https://www.royalroad.com' + (c.url.startsWith('/') ? '' : '/') + c.url);
                        if (seenUrls.has(fullUrl)) return;
                        seenUrls.add(fullUrl);
                        chapterLinks.push({
                            title: (c.title ? c.title.trim() : `Chapter ${idx + 1}`),
                            url: fullUrl
                        });
                    });
                }
            } catch (e) {
                console.warn('[RoyalRoad] Failed to parse embedded window.chapters JSON:', e);
            }
        }

        // 2. Fallback to DOM table parsing if window.chapters is absent
        if (chapterLinks.length === 0) {
            // Target chapter title link: td:not(.text-right) a[href*="/chapter/"] to avoid matching date columns (<time>7 years ago</time>)
            doc.querySelectorAll('table#chapters tbody tr, tr.chapter-row').forEach(tr => {
                const a = tr.querySelector('td:not(.text-right) a[href*="/chapter/"]') || tr.querySelector('a[href*="/chapter/"]');
                const dataUrl = tr.getAttribute('data-url');
                const href = a?.getAttribute('href') || dataUrl;
                if (!href) return;
                const fullUrl = href.startsWith('http') ? href : new URL(href, 'https://www.royalroad.com').href;
                if (seenUrls.has(fullUrl)) return;

                let linkText = a?.textContent?.trim() || tr.querySelector('td:not(.text-right)')?.textContent?.trim() || '';
                if (/^\d+\s+(?:years?|months?|weeks?|days?|hours?|mins?|minutes?|seconds?)\s+ago$/i.test(linkText)) {
                    return;
                }
                if (!linkText) linkText = `Chapter ${chapterLinks.length + 1}`;
                seenUrls.add(fullUrl);
                chapterLinks.push({ url: fullUrl, title: linkText });
            });
        }

        // Fallback for non-table RoyalRoad themes
        if (chapterLinks.length === 0) {
            doc.querySelectorAll('a[href*="/chapter/"]').forEach(a => {
                const href = a.getAttribute('href');
                if (!href) return;
                const fullUrl = href.startsWith('http') ? href : new URL(href, 'https://www.royalroad.com').href;
                if (seenUrls.has(fullUrl)) return;
                const txt = a.textContent?.trim() || '';
                if (/^\d+\s+(?:years?|months?|weeks?|days?|hours?|mins?|minutes?|seconds?)\s+ago$/i.test(txt)) return;
                if (!txt || txt.toLowerCase().includes('read latest') || txt.toLowerCase().includes('next chapter')) return;
                seenUrls.add(fullUrl);
                chapterLinks.push({ url: fullUrl, title: txt });
            });
        }

        if (chapterLinks.length === 0) {
            chapterLinks.push({ url, title: 'Chapter 1' });
        }

        // Fast-path: Return TOC metadata immediately without crawling full chapter pool
        if (options.tocOnly || activeCrawlController?.tocOnly) {
            return {
                title,
                author,
                summary,
                cover,
                tags,
                chapters: [],
                chapterList: chapterLinks,
                totalChapterCount: chapterLinks.length,
                isEpub: false,
                sourceUrl: url
            };
        }

        progressCb?.(`Found ${chapterLinks.length} chapters on RoyalRoad! Fetching in parallel...`, 25);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                const chHtml = await fetchHtml(item.url);
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const contentEl = chDoc.querySelector('.chapter-inner, .chapter-content') || chDoc.body;

                // 1. Remove anti-scraper traps & hidden elements from content DOM
                if (contentEl) {
                    contentEl.querySelectorAll('[style*="display: none"], [style*="display:none"], [style*="opacity: 0"], [style*="opacity:0"], [style*="font-size: 0"], .hidden, .d-none').forEach(el => el.remove());
                }

                // 2. Extract Author's Notes (Top and Bottom portlets)
                const authorNotes = Array.from(chDoc.querySelectorAll('.author-note-portlet'));
                let topNoteHtml = '';
                let bottomNoteHtml = '';
                if (authorNotes.length > 0 && contentEl) {
                    authorNotes.forEach(an => {
                        const noteBody = an.querySelector('.author-note, .portlet-body');
                        if (!noteBody) return;
                        const isBefore = (contentEl.compareDocumentPosition(an) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
                        const noteCleaned = cleanChapterHtmlWithImages(noteBody.innerHTML || noteBody.textContent || '', item.url);
                        if (noteCleaned) {
                            const formattedNote = '\n\n> **Author\'s Note:**\n> ' + noteCleaned.split('\n').join('\n> ') + '\n\n';
                            if (isBefore) {
                                topNoteHtml += formattedNote;
                            } else {
                                bottomNoteHtml += formattedNote;
                            }
                        }
                    });
                }

                let txt = cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '', item.url);
                if (topNoteHtml) txt = topNoteHtml.trim() + '\n\n' + txt;
                if (bottomNoteHtml) txt = txt + '\n\n' + bottomNoteHtml.trim();

                const stripFn = (typeof window !== 'undefined' && window.stripLeadingTitleFromContent) ? window.stripLeadingTitleFromContent : null;
                if (typeof stripFn === 'function' && item.title) {
                    txt = stripFn(txt, item.title);
                }

                return { title: item.title, text: txt };
            },
            options.concurrency || 4,
            progressCb,
            { title, author, summary, cover, chapterList: chapterLinks },
            { delayMs: options.delayMs !== undefined ? options.delayMs : 120 }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, cover, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length} RoyalRoad chapters (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover, tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
    }

    function isCloudflareChallenge(html) {
        if (!html || typeof html !== 'string' || html.length < 80) return false;
        const res = detectBlockOrChallenge(html);
        return res.blocked && (res.type === 'turnstile' || res.type === 'rate_limit' || res.type === 'waf_block');
    }

    // --- D. SYOSETU (小説家になろう) & KAKUYOMU (カクヨム) & HAMELN (ハーメルン) ---
    async function crawlSyosetu(url, progressCb, options = {}) {
        progressCb?.('Connecting to Syosetu / Kakuyomu / Hameln...', 15);
        let html;
        try {
            html = await fetchHtml(url);
        } catch (err) {
            if (url.includes('syosetu.org') || err.message?.includes('403') || err.message?.includes('Cloudflare')) {
                if (window.NativeBridge?.resolveCloudflare) {
                    progressCb?.('Syosetu.org (Hameln) requires Cloudflare verification. Complete in Android window...', 10);
                    const cfRes = await window.NativeBridge.resolveCloudflare(url);
                    progressCb?.('Verification complete! Reading table of contents...', 15);
                    if (cfRes && cfRes.html && !isCloudflareChallenge(cfRes.html)) {
                        html = cfRes.html;
                    } else {
                        html = await fetchHtml(url);
                    }
                } else {
                    throw new Error('syosetu.org (Hameln) is protected by Cloudflare bot detection. On Android, this can be solved automatically via the built-in browser solver; desktop browsers are blocked by Cloudflare.');
                }
            } else {
                throw err;
            }
        }

        if (html && isCloudflareChallenge(html)) {
            if (window.NativeBridge?.resolveCloudflare) {
                progressCb?.('Solving Cloudflare challenge for Syosetu.org...', 10);
                const cfRes = await window.NativeBridge.resolveCloudflare(url);
                if (cfRes && cfRes.html && !isCloudflareChallenge(cfRes.html)) {
                    html = cfRes.html;
                } else {
                    html = await fetchHtml(url);
                }
            } else {
                throw new Error('syosetu.org (Hameln) is protected by Cloudflare bot detection. On Android, this can be solved automatically via the built-in browser solver; desktop browsers are blocked by Cloudflare.');
            }
        }

        const doc = new DOMParser().parseFromString(html, 'text/html');

        const title = doc.querySelector('.p-novel__title, .novel_title, h1, .widget-toc-main-header, #novel_header h1')?.textContent?.trim() || 'Japanese Web Novel';
        const author = doc.querySelector('.p-novel__author, .novel_writername, .writer, .partialGiftWidget_authorName, #novel_header a[href*="/user/"], a[href*="/user/"]')?.textContent?.replace(/作者：/g, '')?.trim() || 'Author';
        const summary = doc.querySelector('#novel_ex, .p-novel__summary, .widget-toc-workIntroduction, #novel_synopsis')?.textContent?.trim() || '';
        const cover = extractPageCover(doc, url);

        const indexLinks = [];
        const baseUrl = url.replace(/\/index\.html.*$/, '/').replace(/\?.*$/, '').replace(/\/+$/, '') + '/';
        const isHameln = /syosetu\.org/i.test(url);
        const hamelnNovelId = isHameln ? (url.match(/novel\/(\d+)/) || [])[1] : null;

        if (isHameln) {
            const seenNums = new Set();
            const seenUrls = new Set();
            const hamelnLinks = [];

            doc.querySelectorAll('a[href]').forEach(a => {
                const href = a.getAttribute('href');
                if (!href) return;
                let fullUrl;
                try {
                    fullUrl = href.startsWith('http') ? href : new URL(href, baseUrl).href;
                } catch (e) {
                    return;
                }

                try {
                    const u = new URL(fullUrl);
                    if (!u.hostname.includes('syosetu.org')) return;
                    const pathRegex = hamelnNovelId
                        ? new RegExp(`^/novel/${hamelnNovelId}/(\\d+)(?:\\.html)?$`, 'i')
                        : /^\/novel\/\d+\/(\d+)(?:\.html)?$/i;
                    const m = u.pathname.match(pathRegex);
                    if (m) {
                        const chNum = parseInt(m[1], 10);
                        const cleanUrl = u.origin + u.pathname;
                        if (!seenNums.has(chNum) && !seenUrls.has(cleanUrl)) {
                            seenNums.add(chNum);
                            seenUrls.add(cleanUrl);
                            const rawText = a.textContent?.trim() || '';
                            const chTitle = rawText || `Chapter ${chNum}`;
                            hamelnLinks.push({
                                url: cleanUrl,
                                title: chTitle,
                                order: chNum
                            });
                        }
                    }
                } catch (e) {}
            });

            if (hamelnLinks.length > 0) {
                hamelnLinks.sort((a, b) => a.order - b.order);
                hamelnLinks.forEach(item => {
                    indexLinks.push({ url: item.url, title: item.title });
                });
            }
        }

        if (indexLinks.length === 0) {
            doc.querySelectorAll('.p-eplist__sublist a, .p-eplist__subtitle a, .novel_sublist2 .subtitle a, .novel_sublist2 a, .index_box a, .widget-toc-items a, .widget-toc-episode a, table.table-striped tr td a, table tr td a[href*="/novel/"], table tr td a[href$=".html"], table tr td a[href^="./"], table tr td a[href^="/novel/"]').forEach(a => {
                const href = a.getAttribute('href');
                if (href) {
                    const fullUrl = href.startsWith('http') ? href : new URL(href, baseUrl).href;
                    if (!indexLinks.some(l => l.url === fullUrl)) {
                        indexLinks.push({ url: fullUrl, title: a.textContent?.trim() || `Chapter ${indexLinks.length + 1}` });
                    }
                }
            });
        }

        if (indexLinks.length === 0) {
            if (isCloudflareChallenge(html) || isCloudflareChallenge(doc.body?.textContent)) {
                if (window.NativeBridge?.resolveCloudflare) {
                    progressCb?.('Cloudflare challenge detected. Please solve challenge in window...', 10);
                    const cfRes = await window.NativeBridge.resolveCloudflare(url);
                    if (cfRes && cfRes.html && !isCloudflareChallenge(cfRes.html)) {
                        return crawlSyosetu(url, progressCb, options);
                    }
                }
                throw new Error('Syosetu.org Cloudflare verification was not completed. Please solve the verification prompt.');
            }
            const isExplicitChapter = /\/\d+\.html/.test(url) || /\/n\d+[a-z]+\/\d+\/?$/i.test(url);
            const specificBody = doc.querySelector('.p-novel__body .p-novel__text:not([class*="p-novel__text--"]), .p-novel__body, #novel_honbun, .novel_honbun, #honbun, .honbun, .widget-episodeBody');

            if (!isExplicitChapter && !specificBody && isHameln) {
                throw new Error('Could not find chapter links on this Syosetu.org (Hameln) page. If the page is protected or requires verification, please open it once in the built-in browser.');
            }

            const body = specificBody || doc.body;
            return {
                title,
                author,
                summary,
                cover,
                tags: ['Syosetu', 'Web Novel'],
                chapters: [{ title, text: cleanChapterHtmlWithImages(body.innerHTML || body.textContent || '', url) }],
                isEpub: false,
                sourceUrl: url
            };
        }

        if (options?.tocOnly || activeCrawlController?.tocOnly) {
            return { title, author, summary, cover, tags: ['Syosetu', 'Japanese Light Novel'], chapters: [], chapterList: indexLinks, totalChapterCount: indexLinks.length, isEpub: false, sourceUrl: url };
        }

        progressCb?.(`Found ${indexLinks.length} Syosetu chapters! Fetching in parallel...`, 25);

        const poolConcurrency = isHameln ? 1 : 8;
        const poolDelay = isHameln ? 800 : 50;

        let cfSharedPromise = null;
        const resolveCfOnce = (targetUrl) => {
            if (!window.NativeBridge?.resolveCloudflare) return Promise.resolve(null);
            if (!cfSharedPromise) {
                cfSharedPromise = window.NativeBridge.resolveCloudflare(targetUrl).finally(() => {
                    setTimeout(() => { cfSharedPromise = null; }, 15000);
                });
            }
            return cfSharedPromise;
        };

        const { chapters, totalWords } = await crawlChapterPool(
            indexLinks,
            async (item) => {
                let chHtml = '';
                try {
                    chHtml = await fetchHtml(item.url);
                } catch (err) {
                    if (isHameln && window.NativeBridge?.resolveCloudflare) {
                        const cfRes = await resolveCfOnce(item.url);
                        if (cfRes && cfRes.html && !isCloudflareChallenge(cfRes.html)) {
                            chHtml = cfRes.html;
                        } else {
                            try { chHtml = await fetchHtml(item.url); } catch (_) {}
                        }
                    }
                    if (!chHtml) throw err;
                }
                if (chHtml && isCloudflareChallenge(chHtml) && window.NativeBridge?.resolveCloudflare) {
                    const cfRes = await resolveCfOnce(item.url);
                    if (cfRes && cfRes.html && !isCloudflareChallenge(cfRes.html)) chHtml = cfRes.html;
                }
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                let chapterText = '';
                const honbun = chDoc.querySelector('#honbun');
                if (honbun) {
                    const mae = chDoc.querySelector('#mae');
                    const ato = chDoc.querySelector('#ato');
                    const parts = [mae?.textContent?.trim() ? mae.innerHTML : '', honbun.innerHTML, ato?.textContent?.trim() ? ato.innerHTML : ''].filter(Boolean);
                    chapterText = cleanChapterHtmlWithImages(parts.join('<br/><br/>'), item.url);
                } else {
                    const chBody = chDoc.querySelector('.p-novel__body .p-novel__text:not([class*="p-novel__text--"]), .p-novel__body, #novel_honbun, .novel_honbun, #honbun, .honbun, .widget-episodeBody, .ss') || chDoc.body;
                    chapterText = cleanChapterHtmlWithImages(chBody.innerHTML || chBody.textContent || '', item.url);
                }
                return { title: item.title, text: chapterText };
            },
            poolConcurrency,
            progressCb,
            { title, author, summary, cover, chapterList: indexLinks },
            { delayMs: poolDelay }
        );

        progressCb?.(` Loaded ${chapters.length} Syosetu chapters (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover, tags: ['Syosetu', 'Japanese Light Novel'], chapters, chapterList: indexLinks, totalChapterCount: indexLinks.length, isEpub: false, sourceUrl: url };
    }

    // --- E. NOVELFULL & BOXNOVEL & READLIGHTNOVEL TEMPLATE ---
    async function crawlNovelFull(url, progressCb, options = {}) {
        progressCb?.('Connecting to NovelFull / BoxNovel...', 15);
        const html = await fetchHtml(url);
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const title = doc.querySelector('h3.title, .books .desc h3, .novel-title')?.textContent?.trim() || 'Novel';
        const author = (window.safeQuerySelector ? window.safeQuerySelector(doc, '.info div:has(h3:contains("Author")) a, .author a, .info a[href*="/author/"]') : doc.querySelector('.author a, .info a[href*="/author/"]'))?.textContent?.trim() || 'Author';
        const summary = doc.querySelector('.desc-text, #tab-description, .summary')?.textContent?.trim() || '';
        const cover = extractPageCover(doc, url);

        const tags = [];
        doc.querySelectorAll('.info a[href*="/genre/"], .tags a').forEach(t => {
            if (t.textContent?.trim()) tags.push(t.textContent.trim());
        });

        let chapterLinks = [];
        const novelId = (html.match(/data-novel-id=["'](\d+)["']/i) || html.match(/novelId\s*=\s*['"]?(\d+)['"]?/i) || [])[1];

        if (novelId) {
            progressCb?.('Fetching complete chapter index from AJAX archive...', 25);
            try {
                const origin = new URL(url).origin;
                const archiveHtml = await fetchHtml(`${origin}/ajax/chapter-archive?novelId=${novelId}&_t=${Date.now()}`, {
                    headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
                });
                const aDoc = new DOMParser().parseFromString(archiveHtml, 'text/html');
                aDoc.querySelectorAll('ul.list-chapter li a, a[href*="/chapter"]').forEach(a => {
                    const href = a.getAttribute('href');
                    if (href) {
                        const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                        chapterLinks.push({ url: fullUrl, title: a.textContent?.trim() || a.getAttribute('title') });
                    }
                });
            } catch (e) {
                console.warn('NovelFull AJAX archive error:', e);
            }
        }

        if (chapterLinks.length === 0) {
            const origin = new URL(url).origin;
            doc.querySelectorAll('.list-chapter li a, .panel-chapter a, a[href*="/chapter-"]').forEach(a => {
                const href = a.getAttribute('href');
                if (href) {
                    const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                    if (!chapterLinks.some(l => l.url === fullUrl)) {
                        chapterLinks.push({ url: fullUrl, title: a.textContent?.trim() });
                    }
                }
            });
        }

        if (chapterLinks.length === 0) chapterLinks = [{ url, title: 'Chapter 1' }];

        progressCb?.(`Found ${chapterLinks.length} chapters! Fetching in parallel...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                const chHtml = await fetchHtml(item.url);
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const contentEl = chDoc.querySelector('#chapter-content, .chapter-content, #chr-content, .chr-c') || chDoc.body;
                return { title: item.title, text: cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '') };
            },
            12,
            progressCb,
            { title, author, summary, cover, chapterList: chapterLinks }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, cover, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, source: 'NovelFull', sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length} chapters (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover, tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, source: 'NovelFull', sourceUrl: url };
    }

    // --- E1. NOVELBIN & MVLEMPYR TEMPLATE (novel-bin.com, novelbin.me, mvlempyr.com) ---
    async function crawlNovelBin(url, progressCb, options = {}) {
        progressCb?.('Connecting to NovelBin...', 15);
        const origin = new URL(url).origin;
        
        let bookUrl = url.trim().replace(/\/chapter[-/].*$/i, '');
        if (bookUrl.endsWith('/chapters')) {
            bookUrl = bookUrl.replace(/\/chapters$/, '');
        }

        const html = await fetchHtml(bookUrl);
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const title = doc.querySelector('meta[property="og:novel:novel_name"]')?.getAttribute('content')?.trim() ||
                      doc.querySelector('h3.title, .books .desc h3, .novel-title, h1')?.textContent?.trim() || 'NovelBin Novel';
        const author = doc.querySelector('meta[property="og:novel:author"]')?.getAttribute('content')?.trim() ||
                       (window.safeQuerySelector ? window.safeQuerySelector(doc, '.info li:has(h3) a, .info a[href*="/author/"], .author a') : doc.querySelector('.author a, .info a[href*="/author/"]'))?.textContent?.trim() || 'Author';
        const summary = doc.querySelector('.desc-text, #tab-description, .summary')?.textContent?.trim() || '';
        const cover = extractPageCover(doc, origin);

        const tags = [];
        doc.querySelectorAll('.info a[href*="/genre/"], .tags a').forEach(t => {
            const txt = t.textContent?.trim();
            if (txt && !tags.includes(txt)) tags.push(txt);
        });

        // Check if TOC is already known from resume session
        let chapterLinks = [];
        const allowReuseTOC = !activeCrawlController?.tocOnly && !activeCrawlController?.refreshToc && !activeCrawlController?.isUpdate && activeCrawlController?.reuseToc;
        const existingTOC = allowReuseTOC ? (activeCrawlController?.chapterList || activeCrawlController?.novelMeta?.chapterList) : null;
        if (existingTOC && Array.isArray(existingTOC) && existingTOC.length > 5) {
            console.log(`[NovelBin] Reusing pre-indexed TOC (${existingTOC.length} chapters) for resume session.`);
            chapterLinks = [...existingTOC];
        } else {
            // First check if novel has AJAX chapter archive (NovelBin backend — supports both numeric IDs and string slugs)
            const novelId = (
                doc.querySelector('[data-novel-id]')?.getAttribute('data-novel-id') ||
                html.match(/data-novel-id=["']([^"']+)["']/i)?.[1] ||
                html.match(/novelId\s*=\s*['"]([^'"]+)['"]/i)?.[1] ||
                html.match(/id=["']novel_id["'][^>]*value=["']([^"']+)["']/i)?.[1] ||
                ''
            ).trim();
            const collectNovelBinLinks = (rootDoc) => {
                const seen = new Set();
                rootDoc.querySelectorAll('ul.list-chapter li a, option[value], a[href*="/chapter"]').forEach(el => {
                    const href = el.tagName === 'OPTION' ? el.getAttribute('value') : el.getAttribute('href');
                    if (href && !seen.has(href)) {
                        seen.add(href);
                        const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                        const chTitle = (el.getAttribute('title') || el.textContent || '').trim();
                        chapterLinks.push({ url: fullUrl, title: chTitle, _origIdx: chapterLinks.length });
                    }
                });
            };
            if (novelId) {
                progressCb?.('Fetching complete chapter index from AJAX archive...', 25);
                for (const ep of ['chapter-archive', 'chapter-option']) {
                    if (chapterLinks.length > 0) break;
                    try {
                        const archiveHtml = await fetchHtml(`${origin}/ajax/${ep}?novelId=${encodeURIComponent(novelId)}&_t=${Date.now()}`, {
                            headers: { 'Referer': bookUrl, 'X-Requested-With': 'XMLHttpRequest', 'Cache-Control': 'no-cache' },
                            context: 'NovelBin TOC'
                        });
                        collectNovelBinLinks(new DOMParser().parseFromString(archiveHtml, 'text/html'));
                    } catch (ajaxErr) {
                        console.warn(`NovelBin ${ep} fallback:`, ajaxErr);
                    }
                }
            }

            // If not found via AJAX, extract from page DOM (.list-chapter or a[href*="/chapter-"])
            if (chapterLinks.length === 0) {
                const seen = new Set();
                const aTags = Array.from(doc.querySelectorAll('.list-chapter a, ul.list-chapter li a, a[href*="/chapter-"]'));
                for (const a of aTags) {
                    if (a.closest('header, footer, nav, #header')) continue;
                    const href = a.getAttribute('href');
                    if (href && !seen.has(href)) {
                        seen.add(href);
                        const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                        const chTitle = a.getAttribute('title') || a.querySelector('.nchr-text')?.textContent?.trim() || a.textContent?.trim();
                        chapterLinks.push({ url: fullUrl, title: chTitle, _origIdx: chapterLinks.length });
                    }
                }
            }

            // Preserve canonical archive order (flip only if reversed); fallback cleanly via _origIdx
            if (chapterLinks.length > 1) {
                const extractNum = (item) => {
                    const m = (item.title || '').match(/(?:chapter|ch\.?|ep\.?|part)\s*(\d+(?:\.\d+)?)/i) || (item.url || '').match(/\/c?chapter[-_](\d+(?:\.\d+)?)/i);
                    return m ? parseFloat(m[1]) : null;
                };
                const firstNum = extractNum(chapterLinks[0]);
                const lastNum = extractNum(chapterLinks[chapterLinks.length - 1]);
                if (firstNum !== null && lastNum !== null && firstNum > lastNum) {
                    chapterLinks.reverse();
                    chapterLinks.forEach((it, i) => { it._origIdx = i; });
                } else {
                    const getChWeight = (item) => {
                        const t = (item.title || '').trim().toLowerCase();
                        if (/^(prologue|preface|intro|foreword|序章|序)\b/i.test(t)) return -999999 + (item._origIdx || 0) * 0.001;
                        if (/^(epilogue|afterword|postscript|终章|尾声)\b/i.test(t) && !/chapter\s*\d+/i.test(t)) return 999999 + (item._origIdx || 0) * 0.001;
                        const num = extractNum(item);
                        return num !== null ? num : (item._origIdx ?? 0);
                    };
                    let outOfOrder = false;
                    for (let i = 1; i < chapterLinks.length; i++) {
                        if (getChWeight(chapterLinks[i]) < getChWeight(chapterLinks[i - 1])) { outOfOrder = true; break; }
                    }
                    if (outOfOrder) chapterLinks.sort((a, b) => getChWeight(a) - getChWeight(b));
                }
                chapterLinks.forEach(it => { delete it._origIdx; });
            }
        }

        if (chapterLinks.length === 0) chapterLinks = [{ url, title: 'Chapter 1' }];

        progressCb?.(`Found ${chapterLinks.length} chapters on NovelBin! Ingesting in parallel...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                const chHtml = await fetchHtml(item.url, { headers: { 'Referer': bookUrl }, context: 'NovelBin' });
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const contentEl = chDoc.querySelector('#chr-content, .chr-c, #chapter-content, .chapter-content, #chapter-c, .chapter-c');
                if (!contentEl) {
                    const err = new Error('NovelBin missing_chapter_body on ' + item.url);
                    err.httpStatus = 503;
                    throw err;
                }

                contentEl.querySelectorAll('script, style, iframe, noscript, .ads, .ad, [class*="advertisement"], .report-chapter, .desc-text, .unlock-buttons, .chr-nav, .alert').forEach(e => e.remove());

                const firstChild = contentEl.firstElementChild;
                if (firstChild && /^\s*chapter\s+\d+/i.test(firstChild.textContent.trim())) {
                    firstChild.remove();
                }

                const chTitle = chDoc.querySelector('.chr-title, .chapter-title, h2')?.textContent?.trim() || item.title;
                return { title: chTitle, text: cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '') };
            },
            3,
            progressCb,
            { title, author, summary, cover, chapterList: chapterLinks },
            { delayMs: 320 }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, cover, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, source: 'NovelBin', sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length}/${chapterLinks.length} chapters from NovelBin (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover, tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, source: 'NovelBin', sourceUrl: url };
    }

    // --- F. NOVELFIRE TEMPLATE (novelfire.net) ---
    async function crawlNovelFire(url, progressCb, options = {}) {
        progressCb?.('Connecting to NovelFire...', 15);
        const origin = new URL(url).origin;
        const isNative = typeof window !== 'undefined' && window.NativeBridge && window.NativeBridge.fetchNative;
        const nfHeaders = isNative ? { 'Referer': 'https://novelfire.net/' } : {
            'Referer': 'https://novelfire.net/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        };
        const bookUrl = url.trim().replace(/\/chapter[-/].*$/i, '').replace(/\/chapters$/i, '');

        const fetchNf = async (targetUrl) => {
            let resHtml = null;
            try {
                resHtml = await fetchHtml(targetUrl, { headers: nfHeaders });
            } catch (err) {
                if (window.NativeBridge?.resolveCloudflare) {
                    const cf = await window.NativeBridge.resolveCloudflare(targetUrl);
                    if (cf?.html && !isBlockOrChallenge(cf.html)) return cf.html;
                }
                throw err;
            }
            if (resHtml && isBlockOrChallenge(resHtml) && window.NativeBridge?.resolveCloudflare) {
                const cf = await window.NativeBridge.resolveCloudflare(targetUrl);
                if (cf?.html && !isBlockOrChallenge(cf.html)) return cf.html;
            }
            return resHtml;
        };

        let html = await fetchNf(bookUrl);

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const rawTitle = doc.querySelector('h1.novel-title, h1, .book-title')?.textContent?.trim() || 'NovelFire Novel';
        const cleanBookFn = (typeof cleanBookTitle === 'function') ? cleanBookTitle : ((typeof window !== 'undefined' && window.cleanBookTitle) ? window.cleanBookTitle : (t => String(t || '').replace(/\s*[-|–—:•~]\s*(?:Novel\s*Fire|Novelfire).*$/i, '').trim()));
        const title = cleanBookFn(rawTitle) || 'NovelFire Novel';
        const author = doc.querySelector('span[itemprop="author"], .author a, a[href*="/author/"]')?.textContent?.trim() || 'Author';
        const summary = doc.querySelector('.description, .summary, .synopsis, #tab-description')?.textContent?.trim() || '';
        const cover = extractPageCover(doc, origin);
        const tags = Array.from(doc.querySelectorAll('a[href*="/genre/"], a[href*="/tag/"], .categories a')).map(t => t.textContent?.trim()).filter(Boolean);

        // Fast Total Chapter Count from .header-stats or page content
        const statsMatch = html.match(/(\d[\d,]*)\s*<\/(?:strong|b|span)>\s*<small>Chapters<\/small>/i) ||
                           html.match(/(\d[\d,]*)\s*Chapters/i) ||
                           html.match(/class=["']header-stats["'][\s\S]*?<strong>(\d[\d,]*)<\/strong>/i);
        let totalOnlineCount = statsMatch ? parseInt(statsMatch[1].replace(/,/g, ''), 10) : 0;
        if (!totalOnlineCount) {
            const sEl = doc.querySelector('.header-stats strong, .novel-stats strong');
            if (sEl && /^\d+$/.test(sEl.textContent.trim())) totalOnlineCount = parseInt(sEl.textContent.trim(), 10);
        }

        const isTocOnly = Boolean(options.tocOnly || activeCrawlController?.tocOnly);
        const makeStubs = (count) => Array.from({ length: count }, (_, i) => ({ url: `${bookUrl}/chapter-${i + 1}`, title: `Chapter ${i + 1}` }));

        if (isTocOnly && totalOnlineCount > 0) {
            const stubs = makeStubs(totalOnlineCount);
            progressCb?.(`Discovered ${stubs.length} online chapters on NovelFire!`, 100);
            return { title, author, summary, cover, tags, chapters: [], chapterList: stubs, totalChapterCount: stubs.length, isEpub: false, sourceUrl: bookUrl };
        }

        let chapterLinks = [];
        const allowReuseTOC = !isTocOnly && !activeCrawlController?.refreshToc && !activeCrawlController?.isUpdate && activeCrawlController?.reuseToc;
        const existingTOC = allowReuseTOC ? (activeCrawlController?.chapterList || activeCrawlController?.novelMeta?.chapterList) : null;
        if (existingTOC?.length > 5) {
            chapterLinks = [...existingTOC];
        } else {
            const rangeOpt = options.chapterRange || activeCrawlController?.chapterRange || null;
            const hasRange = Boolean(rangeOpt && typeof rangeOpt.start === 'number' && rangeOpt.start > 0);
            const rangeStart = hasRange ? rangeOpt.start : 1;
            const rangeEnd = (hasRange && typeof rangeOpt.end === 'number' && rangeOpt.end > 0) ? rangeOpt.end : (totalOnlineCount || 0);

            const startPage = hasRange ? Math.max(1, Math.ceil(rangeStart / 100)) : 1;
            const maxPage = totalOnlineCount > 0 ? Math.ceil(totalOnlineCount / 100) : 999;
            const endPage = (hasRange && rangeEnd > 0) ? Math.min(maxPage, Math.ceil(rangeEnd / 100)) : maxPage;

            if (hasRange) {
                const totalNeeded = Math.max(totalOnlineCount || 0, rangeEnd, 1);
                chapterLinks = makeStubs(totalNeeded);
            }

            const seenUrls = new Set();
            let pageNum = startPage;
            progressCb?.(hasRange ? `Scanning chapters for requested range (p.${startPage}-${endPage})...` : 'Scanning NovelFire chapter archive...', 20);

            while (pageNum <= endPage) {
                if (activeCrawlController?.isPaused || activeCrawlController?.isCancelled) break;
                try {
                    progressCb?.(`Scanning NovelFire chapters (Page ${pageNum}${endPage < 999 ? '/' + endPage : ''})...`, Math.min(28, 20 + pageNum));
                    await new Promise(r => setTimeout(r, 600));
                    const pUrl = pageNum === 1 ? `${bookUrl}/chapters` : `${bookUrl}/chapters?page=${pageNum}`;
                    const chPageHtml = await fetchNf(pUrl);

                    if (!totalOnlineCount && chPageHtml) {
                        const m = chPageHtml.match(/href=["'][^"']*\/chapter-(\d+)["'][^>]*>Latest Release/i) || chPageHtml.match(/page=(\d+)[^>]*>Last<\/a>/i);
                        if (m) {
                            totalOnlineCount = parseInt(m[1], 10);
                            if (hasRange && totalOnlineCount > chapterLinks.length) {
                                const extra = makeStubs(totalOnlineCount);
                                for (let k = chapterLinks.length; k < extra.length; k++) chapterLinks.push(extra[k]);
                            }
                        }
                    }

                    if (isTocOnly && totalOnlineCount > 0) {
                        const stubs = makeStubs(totalOnlineCount);
                        progressCb?.(`Discovered ${stubs.length} online chapters on NovelFire!`, 100);
                        return { title, author, summary, cover, tags, chapters: [], chapterList: stubs, totalChapterCount: stubs.length, isEpub: false, sourceUrl: bookUrl };
                    }

                    const pDoc = new DOMParser().parseFromString(chPageHtml, 'text/html');
                    let aTags = Array.from(pDoc.querySelectorAll('#chpagedlist ul.chapter-list li a, ul.chapter-list li a, .list-chapter li a, .chapter-list a, .chapters-list a'));
                    if (aTags.length === 0) aTags = Array.from(pDoc.querySelectorAll('a[href*="/chapter-"]')).filter(a => !a.closest('header, footer, nav, .latest, .filters, #header'));

                    let pageFound = 0;
                    for (const a of aTags) {
                        const href = a.getAttribute('href');
                        if (!href) continue;
                        const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                        const rawChTitle = a.getAttribute('title') || a.querySelector('.chapter-title')?.textContent?.trim() || a.textContent?.trim();
                        const cleanChFn = (typeof cleanChapterTitle === 'function') ? cleanChapterTitle : ((typeof window !== 'undefined' && window.cleanChapterTitle) ? window.cleanChapterTitle : ((t, n) => String(t || '').replace(/\s*[-|–—:•~]\s*(?:Novel\s*Fire|Novelfire).*$/i, '').trim()));
                        const chTitle = cleanChFn(rawChTitle, title);
                        if (hasRange) {
                            const numM = fullUrl.match(/\/chapter-(\d+(?:\.\d+)?)/i) || (chTitle || '').match(/(?:chapter|ch\.?)\s*(\d+(?:\.\d+)?)/i);
                            const num = numM ? Math.round(parseFloat(numM[1])) : null;
                            if (num && num >= 1 && num <= chapterLinks.length) {
                                chapterLinks[num - 1] = { url: fullUrl, title: chTitle };
                            }
                        } else if (!seenUrls.has(href)) {
                            seenUrls.add(href);
                            chapterLinks.push({ url: fullUrl, title: chTitle });
                        }
                        pageFound++;
                    }

                    if (pageFound === 0) break;
                    pageNum++;
                } catch (e) {
                    console.warn(`NovelFire page ${pageNum} error:`, e);
                    break;
                }
            }

            if (chapterLinks.length === 0 && totalOnlineCount > 0) {
                chapterLinks = makeStubs(totalOnlineCount);
            } else if (chapterLinks.length === 0) {
                chapterLinks = [{ url: `${bookUrl}/chapter-1`, title: 'Chapter 1' }];
            }

            // Natural ordering for non-ranged crawls
            if (!hasRange && chapterLinks.length > 2) {
                const getW = (it, idx) => {
                    const m = (it.title || '').match(/(?:chapter|ch\.?|ep\.?|part)\s*(\d+(?:\.\d+)?)/i) || (it.url || '').match(/\/chapter-(\d+(?:\.\d+)?)/i);
                    return m ? parseFloat(m[1]) : idx;
                };
                if (getW(chapterLinks[0], 0) > getW(chapterLinks[1], 1) && getW(chapterLinks[0], 0) > 20) {
                    chapterLinks.sort((a, b) => getW(a, 0) - getW(b, 0));
                }
            }
        }

        if (isTocOnly) {
            progressCb?.(`Discovered ${chapterLinks.length} online chapters on NovelFire!`, 100);
            return { title, author, summary, cover, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: bookUrl };
        }

        progressCb?.(`Found ${chapterLinks.length} chapters on NovelFire! Fetching chapters...`, 30);
        const concurrency = Math.min(options.concurrency || 3, 4);
        const delayMs = options.delayMs !== undefined ? options.delayMs : 150;

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                let chHtml = await fetchNf(item.url);
                if (chHtml && isBlockOrChallenge(chHtml) && window.NativeBridge?.resolveCloudflare) {
                    const cfRes = await window.NativeBridge.resolveCloudflare(item.url);
                    if (cfRes?.html && !isBlockOrChallenge(cfRes.html)) {
                        chHtml = cfRes.html;
                    }
                }

                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const contentEl = chDoc.querySelector('.d-chapter-content, #chapter-container, #chapter-article, div#content, .chapter-content, #chr-content, .chr-c') || chDoc.body;

                contentEl.querySelectorAll('.ads, .ad, [class*="advertisement"], script, style, .report-chapter, .desc-text, .cmt, .box-notice, .chapternav, .nf-ads, #chapter-nav').forEach(e => e.remove());
                for (let hi = 0; hi < 2 && contentEl.firstElementChild; hi++) {
                    const firstTxt = (contentEl.firstElementChild.textContent || '').replace(/\s+/g, ' ').trim();
                    if (/^(?:chapter|ch\.?)\s*\d+/i.test(firstTxt) || (title && firstTxt.toLowerCase().startsWith(title.toLowerCase()) && /\bchapter\s*\d+/i.test(firstTxt))) contentEl.firstElementChild.remove();
                    else break;
                }

                const cleanChFn = (typeof cleanChapterTitle === 'function') ? cleanChapterTitle : ((typeof window !== 'undefined' && window.cleanChapterTitle) ? window.cleanChapterTitle : ((t, n) => String(t || '').trim()));
                let rawChTitle = chDoc.querySelector('span.chapter-title, .chapter-title, .chapter-name')?.textContent?.trim() || '';
                if (!rawChTitle) {
                    const h1El = chDoc.querySelector('h1.chapter-title, h1');
                    if (h1El) { const cl = h1El.cloneNode(true); cl.querySelectorAll('.booktitle, .words, small, span[hidden]').forEach(e => e.remove()); rawChTitle = cl.textContent?.trim() || ''; }
                }
                if (!rawChTitle) rawChTitle = item.title;
                let chTitle = cleanChFn(rawChTitle, title);
                let cleanedText = cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '');
                let words = cleanedText.split(/\s+/).filter(Boolean).length;
                let rawClean = cleanedText.replace(/<[^>]+>/g, '').trim();

                if ((words < 5 || rawClean.length < 35) && ChameleonExtractor) {
                    try {
                        const chamResult = ChameleonExtractor.extractArticle(chDoc, item.url);
                        if (chamResult && chamResult.text && chamResult.text.length > 50) {
                            cleanedText = chamResult.text;
                            if (chamResult.title) chTitle = cleanChFn(chamResult.title, title);
                            words = cleanedText.split(/\s+/).filter(Boolean).length;
                            rawClean = cleanedText.replace(/<[^>]+>/g, '').trim();
                        }
                    } catch (chamErr) {
                        console.warn('[NovelFire] Chameleon fallback error:', chamErr);
                    }
                }

                if (words < 5 || rawClean.length < 35) {
                    throw new Error(`NovelFire chapter ${item.title || ''} returned empty/truncated body (${words}w, ${rawClean.length}c)`);
                }

                return { title: chTitle, text: cleanedText };
            },
            concurrency,
            progressCb,
            { title, author, summary, cover, chapterList: chapterLinks },
            { delayMs }
        );

        progressCb?.(`Downloaded ${chapters.length} NovelFire chapters!`, 100);
        return { title, author, summary, cover, tags, chapters, totalWords, isEpub: false, source: 'NovelFire', sourceUrl: bookUrl };
    }

    // --- F. LOFTER (WITH HIGH-RES ARTWORK) ---
    async function crawlLofter(url, progressCb, options = {}) {
        if (typeof window !== 'undefined' && window.LofterPlugin && typeof window.LofterPlugin.crawl === 'function') {
            return await window.LofterPlugin.crawl(url, progressCb, options);
        }
        const plugin = (typeof LofterPlugin !== 'undefined') ? LofterPlugin : null;
        if (plugin && typeof plugin.crawl === 'function') {
            return await plugin.crawl(url, progressCb, options);
        }
        throw new Error('Lofter plugin is not loaded');
    }

    // --- G. UNIVERSAL HEURISTIC SCRAPER (FALLBACK ENGINE) ---
    // Pixiv exposes novel text and ordered series entries through its AJAX endpoints.
    async function fetchPixivJson(endpoint) {
        const endpointName = endpoint.includes('/series_content/') ? 'series chapter index' : endpoint.includes('/series/') ? 'series details' : 'novel content';
        const options = {
            timeout: 30000,
            headers: { Accept: 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest', Referer: 'https://www.pixiv.net/' },
            userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/122.0.0.0 Mobile Safari/537.36'
        };
        // fetchUrlNative is the Android path that can reuse WebView cookies after verification.
        let raw;
        if (window.NativeBridge?.fetchUrl) {
            const response = await window.NativeBridge.fetchUrl(endpoint, options);
            if (!response?.ok) throw new Error(`Pixiv ${endpointName} returned HTTP ${response?.status || 'error'}.`);
            raw = await response.text();
        } else {
            raw = await fetchHtml(endpoint, options);
        }
        let payload;
        try { payload = JSON.parse(raw); } catch (e) {
            throw new Error(`Pixiv ${endpointName} request did not return JSON. It may require a logged-in browser session, VPN, or Android network access.`);
        }
        if (payload?.error) throw new Error(payload.message || 'Pixiv rejected the request.');
        return payload?.body ?? payload;
    }

    function cleanPixivContent(content) {
        if (!content) return '';
        const value = String(content).replace(/\r\n?/g, '\n').trim();
        return /<[^>]+>/.test(value) ? cleanChapterHtmlWithImages(value) : value
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
    }

    async function crawlPixiv(url, progressCb, options = {}) {
        const parsed = new URL(url);
        const novelId = parsed.pathname.match(/\/novel\/show\.php$/i) ? parsed.searchParams.get('id') : null;
        const seriesId = parsed.pathname.match(/\/novel\/series\/(\d+)/i)?.[1] || null;
        if (!novelId && !seriesId) throw new Error('Pixiv URL must be a novel or novel series URL.');

        progressCb?.('Connecting to Pixiv...', 8);
        let firstNovel = null;
        let resolvedSeriesId = seriesId;
        let pixivVerified = false;
        if (novelId) {
            try {
                firstNovel = await fetchPixivJson(`https://www.pixiv.net/ajax/novel/${novelId}?lang=en`);
            } catch (firstError) {
                if (!window.NativeBridge?.resolveCloudflare) throw firstError;
                progressCb?.('Pixiv requires verification. Complete the check in the Android window...', 10);
                await window.NativeBridge.resolveCloudflare(`https://www.pixiv.net/novel/show.php?id=${encodeURIComponent(novelId)}`);
                pixivVerified = true;
                progressCb?.('Verification complete. Retrying Pixiv...', 12);
                firstNovel = await fetchPixivJson(`https://www.pixiv.net/ajax/novel/${novelId}?lang=en`);
            }
            resolvedSeriesId = firstNovel?.seriesNavData?.seriesId || firstNovel?.seriesId || null;
        }

        let seriesInfo = null;
        const chapterList = [];
        if (resolvedSeriesId) {
            try {
                seriesInfo = await fetchPixivJson(`https://www.pixiv.net/ajax/novel/series/${resolvedSeriesId}?lang=en`);
            } catch (seriesError) {
                if (pixivVerified || !window.NativeBridge?.resolveCloudflare) throw seriesError;
                progressCb?.('Pixiv requires verification. Complete the check in the Android window...', 10);
                await window.NativeBridge.resolveCloudflare(`https://www.pixiv.net/novel/series/${encodeURIComponent(resolvedSeriesId)}`);
                pixivVerified = true;
                progressCb?.('Verification complete. Retrying Pixiv...', 12);
                seriesInfo = await fetchPixivJson(`https://www.pixiv.net/ajax/novel/series/${resolvedSeriesId}?lang=en`);
            }
            progressCb?.('Reading Pixiv series chapter index...', 15);
            const seen = new Set();
            // Pixiv currently rejects series_content requests above 30 items.
            const limit = 30;
            let lastOrder = 0;
            for (let page = 0; page < 100; page++) {
                const data = await fetchPixivJson(`https://www.pixiv.net/ajax/novel/series_content/${resolvedSeriesId}?limit=${limit}&last_order=${lastOrder}&order_by=asc&lang=en`);
                const items = data?.page?.seriesContents || data?.seriesContents || [];
                if (!Array.isArray(items) || !items.length) break;
                for (const item of items) {
                    const id = String(item.id || item.novelId || item.novel_id || '');
                    if (!id || seen.has(id) || item.available === false) continue;
                    seen.add(id);
                    chapterList.push({ id, title: item.title || item.name || `Chapter ${chapterList.length + 1}`, order: Number(item.order ?? item.seriesOrder ?? chapterList.length) });
                }
                const nextOrder = Number(items[items.length - 1]?.order ?? items[items.length - 1]?.seriesOrder ?? (lastOrder + items.length));
                if (items.length < limit || nextOrder <= lastOrder) break;
                lastOrder = nextOrder;
                progressCb?.(`Found ${chapterList.length} Pixiv chapters...`, Math.min(28, 15 + page * 3));
            }
        }
        if (!chapterList.length && novelId) chapterList.push({ id: String(novelId), title: firstNovel?.title || 'Chapter 1', order: 0 });
        if (!chapterList.length) throw new Error('No readable chapters were found in this Pixiv series.');
        const title = seriesInfo?.title || firstNovel?.seriesNavData?.title || firstNovel?.title || 'Pixiv Novel';
        const author = seriesInfo?.userName || firstNovel?.userName || 'Pixiv Author';
        let cover = seriesInfo?.cover?.urls?.original ||
                    seriesInfo?.cover?.urls?.['1200x1200'] ||
                    seriesInfo?.cover?.urls?.regular ||
                    seriesInfo?.cover?.urls?.['480mw'] ||
                    seriesInfo?.firstEpisode?.url ||
                    seriesInfo?.coverUrl ||
                    firstNovel?.coverUrl ||
                    firstNovel?.cover?.urls?.original ||
                    firstNovel?.cover?.urls?.regular ||
                    firstNovel?.url || '';
        if (cover && cover.includes('i.pximg.net')) {
            cover = cover.replace('i.pximg.net', 'i.pixiv.re');
        }
        const summary = seriesInfo?.caption || firstNovel?.description || 'Imported from Pixiv';
        const meta = { title, author, summary, cover };

        if (activeCrawlController) {
            activeCrawlController.novelMeta = { ...(activeCrawlController.novelMeta || {}), ...meta };
        }

        chapterList.sort((a, b) => a.order - b.order);
        progressCb?.(`Found ${chapterList.length} Pixiv chapters. Downloading all chapters...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(chapterList, async (item) => {
            const detail = item.id === String(novelId) && firstNovel ? firstNovel : await fetchPixivJson(`https://www.pixiv.net/ajax/novel/${item.id}?lang=en`);
            return { title: item.title || detail?.title, text: cleanPixivContent(detail?.content || detail?.novel?.content || '') };
        }, 8, progressCb, meta);

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, cover, tags: ['Pixiv', 'Web Novel'], chapters: [], chapterList, totalChapterCount: chapterList.length, isEpub: false, sourceUrl: url };
        }
        if (!chapters.length) throw new Error('Pixiv chapters were found, but their content could not be read.');
        progressCb?.(`Loaded ${chapters.length}/${chapterList.length} Pixiv chapters (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover, tags: ['Pixiv', 'Web Novel'], chapters, chapterList, totalChapterCount: chapterList.length, isEpub: false, sourceUrl: url };
    }

    // --- G. NOVELBUDDY TEMPLATE (novelbuddy.me / novelbuddy.com) ---
    async function crawlNovelBuddy(url, progressCb, options = {}) {
        progressCb?.('Connecting to NovelBuddy...', 15);
        let bookUrl = url.trim().replace(/\/chapter[-/].*$/i, '');
        const origin = new URL(url).origin;

        let html;
        try {
            html = await fetchHtml(bookUrl, { headers: { 'Referer': 'https://novelbuddy.me/' } });
        } catch (err) {
            if (err.isCloudflare || err.message?.includes('403') || err.message?.includes('Cloudflare') || err.message?.includes('Turnstile') || err.message?.includes('Firewall')) {
                if (window.NativeBridge?.resolveCloudflare) {
                    progressCb?.('NovelBuddy security verification required. Opening solver in Android...', 10);
                    const cfRes = await window.NativeBridge.resolveCloudflare(bookUrl);
                    if (cfRes && cfRes.html && !isBlockOrChallenge(cfRes.html)) {
                        html = cfRes.html;
                    } else {
                        html = await fetchHtml(bookUrl, { headers: { 'Referer': 'https://novelbuddy.me/' } });
                    }
                } else {
                    throw err;
                }
            } else {
                throw err;
            }
        }

        if (html && isBlockOrChallenge(html)) {
            if (window.NativeBridge?.resolveCloudflare) {
                progressCb?.('Solving NovelBuddy security challenge in Android...', 10);
                const cfRes = await window.NativeBridge.resolveCloudflare(bookUrl);
                if (cfRes && cfRes.html && !isBlockOrChallenge(cfRes.html)) {
                    html = cfRes.html;
                } else {
                    html = await fetchHtml(bookUrl, { headers: { 'Referer': 'https://novelbuddy.me/' } });
                }
            }
        }

        const doc = new DOMParser().parseFromString(html, 'text/html');

        let nextData = null;
        try {
            const nextMatch = html.match(/<script\s+id=["']__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/i);
            if (nextMatch) nextData = JSON.parse(nextMatch[1]);
        } catch (_) {}

        const manga = nextData?.props?.pageProps?.initialManga || {};
        const apiUrl = nextData?.props?.pageProps?.siteConfig?.apiUrl || 'https://api.novelbuddy.me';
        const mangaId = manga.id || (html.match(/["'](?:mangaId|id)["']\s*:\s*["']([a-zA-Z0-9_-]{6,16})["']/i) || [])[1];

        const title = manga.name || doc.querySelector('h1')?.textContent?.trim() || 'NovelBuddy Novel';
        const author = Array.isArray(manga.authors) ? manga.authors.map(a => a.name).filter(Boolean).join(', ') : (doc.querySelector('.authors, .author')?.textContent?.trim() || 'NovelBuddy Author');
        const summary = manga.summary || doc.querySelector('.summary, .description, #summary')?.textContent?.trim() || '';
        const tags = (manga.genres || []).map(g => g.name || g).concat(['NovelBuddy', 'Web Novel']);
        const cover = manga.cover || extractPageCover(doc, origin);

        // Check if TOC is already known from resume session or update options
        let chapterLinks = [];
        const allowReuseTOC = !options.tocOnly && !activeCrawlController?.tocOnly && !options.refreshToc && !activeCrawlController?.refreshToc && !options.isUpdate && !activeCrawlController?.isUpdate && (options.reuseToc || activeCrawlController?.reuseToc);
        const existingTOC = allowReuseTOC ? (options.chapterList || activeCrawlController?.chapterList || activeCrawlController?.novelMeta?.chapterList) : null;
        if (existingTOC && Array.isArray(existingTOC) && existingTOC.length > 5) {
            console.log(`[NovelBuddy] Reusing pre-indexed TOC (${existingTOC.length} chapters) for resume session.`);
            chapterLinks = [...existingTOC];
        } else if (options.chapterList && Array.isArray(options.chapterList) && options.chapterList.length > 0 && (options.isUpdate || activeCrawlController?.isUpdate)) {
            console.log(`[NovelBuddy] Using verified update TOC (${options.chapterList.length} chapters).`);
            chapterLinks = [...options.chapterList];
        } else if (mangaId) {
            // Paginated REST API fetch (handles >500 chapters and servers ignoring page param via seen-set dedupe)
            try {
                progressCb?.('Fetching complete chapter index from NovelBuddy API...', 25);
                const seenKeys = new Set();
                const baseSlug = manga.slug || 'novel';
                for (let page = 1; page <= 20; page++) {
                    const resText = await fetchHtml(`${apiUrl}/titles/${mangaId}/chapters?limit=500&page=${page}&_t=${Date.now()}`, {
                        headers: { 'Referer': bookUrl, 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
                        context: 'NovelBuddy TOC'
                    });
                    const resJson = JSON.parse(resText);
                    const chItems = resJson?.data?.chapters || (Array.isArray(resJson?.data) ? resJson.data : []);
                    if (!Array.isArray(chItems) || chItems.length === 0) break;
                    let added = 0;
                    for (const c of chItems) {
                        const key = String(c.id || c.url || c.slug || '');
                        if (key && seenKeys.has(key)) continue;
                        if (key) seenKeys.add(key);
                        const rawHref = c.url ? c.url : (c.slug ? `/${baseSlug}/${c.slug}` : '');
                        const fullUrl = rawHref ? (rawHref.startsWith('http') ? rawHref : new URL(rawHref, origin).href) : '';
                        const numVal = Number(c.number);
                        chapterLinks.push({
                            id: c.id,
                            mangaId: mangaId,
                            title: c.name || (Number.isFinite(numVal) ? `Chapter ${numVal}` : `Chapter ${chapterLinks.length + 1}`),
                            number: (c.number !== null && c.number !== undefined && c.number !== '' && Number.isFinite(numVal)) ? numVal : null,
                            url: fullUrl,
                            _origIdx: chapterLinks.length
                        });
                        added++;
                    }
                    const meta = resJson?.data?.pagination || resJson?.meta || {};
                    const lastPage = Number(meta.last_page || meta.total_pages || meta.totalPages || 0);
                    if (added === 0 || (lastPage > 0 && page >= lastPage)) break;
                }
            } catch (apiErr) {
                console.warn('NovelBuddy API chapter list error, fallback to page props:', apiErr);
            }
        }

        // Fallback to initialManga.chapters or page DOM if API was unavailable
        if (chapterLinks.length === 0 && Array.isArray(manga.chapters) && manga.chapters.length > 0) {
            chapterLinks = manga.chapters.map((c, idx) => {
                const numVal = Number(c.number);
                return {
                    id: c.id,
                    mangaId: mangaId,
                    title: c.name || (Number.isFinite(numVal) ? `Chapter ${numVal}` : `Chapter ${idx + 1}`),
                    number: (c.number !== null && c.number !== undefined && c.number !== '' && Number.isFinite(numVal)) ? numVal : null,
                    url: c.slug ? `${origin}/${manga.slug || 'novel'}/${c.slug}` : '',
                    _origIdx: idx
                };
            });
        }
        if (chapterLinks.length === 0) {
            const seen = new Set();
            doc.querySelectorAll('a[href*="/chapter-"], .chapter-list a, ul.chapters a').forEach(a => {
                const href = a.getAttribute('href');
                if (href && !seen.has(href)) {
                    seen.add(href);
                    const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                    const chTitle = a.textContent?.trim() || a.getAttribute('title') || `Chapter ${chapterLinks.length + 1}`;
                    chapterLinks.push({ url: fullUrl, title: chTitle, _origIdx: chapterLinks.length });
                }
            });
        }

        // Deterministic chronological sort (only compare numeric values when finite; fallback to _origIdx)
        if (chapterLinks.length > 1) {
            const getWeight = (item) => {
                if (typeof item.number === 'number' && Number.isFinite(item.number)) return item.number;
                const m = (item.title || '').match(/(?:chapter|ch\.?|ep\.?)\s*(\d+(?:\.\d+)?)/i) || (item.url || '').match(/chapter-(\d+(?:\.\d+)?)/i);
                return m ? parseFloat(m[1]) : (item._origIdx ?? 0);
            };
            chapterLinks.sort((a, b) => getWeight(a) - getWeight(b));
            chapterLinks.forEach(it => { delete it._origIdx; });
        }

        if (chapterLinks.length === 0) chapterLinks = [{ url, title: 'Chapter 1' }];

        if (options.tocOnly || activeCrawlController?.tocOnly) {
            progressCb?.(` Table of contents verified: ${chapterLinks.length} remote chapters found.`, 100);
            return { title, author, summary, cover, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
        }

        progressCb?.(`Found ${chapterLinks.length} chapters on NovelBuddy! Ingesting in parallel...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                let lastApiErr = null;
                if (item.mangaId && item.id) {
                    try {
                        const chRes = await fetchHtml(`${apiUrl}/titles/${item.mangaId}/chapters/${item.id}`, {
                            headers: { 'Referer': item.url || bookUrl },
                            context: 'NovelBuddy API'
                        });
                        const chJson = JSON.parse(chRes);
                        const chObj = chJson?.data?.chapter || chJson?.data;
                        const contentHtml = chObj?.content;
                        if (contentHtml && contentHtml.length > 50) {
                            return { title: chObj.name || item.title, text: cleanChapterHtmlWithImages(contentHtml) };
                        }
                    } catch (apiErr) {
                        lastApiErr = apiErr;
                        const st = Number(apiErr?.httpStatus || 0);
                        if (!item.url && (apiErr?.isCloudflare || apiErr?.challengeType === 'rate_limit' || st === 429 || st === 503)) {
                            throw apiErr;
                        }
                    }
                }
                if (!item.url) {
                    throw lastApiErr || Object.assign(new Error('NovelBuddy missing_chapter_url'), { httpStatus: 503 });
                }

                // SSR __NEXT_DATA__ or HTML DOM fallback
                let chHtml;
                try {
                    chHtml = await fetchHtml(item.url, { headers: { 'Referer': bookUrl }, context: 'NovelBuddy HTML' });
                } catch (htmlErr) {
                    throw lastApiErr || htmlErr;
                }
                const chNext = chHtml.match(/<script\s+id=["']__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/i);
                if (chNext) {
                    try {
                        const chJson = JSON.parse(chNext[1]);
                        const initCh = chJson?.props?.pageProps?.initialChapter;
                        if (initCh?.content && initCh.content.length > 50) {
                            return { title: initCh.name || item.title, text: cleanChapterHtmlWithImages(initCh.content) };
                        }
                    } catch (_) {}
                }

                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const contentEl = chDoc.querySelector('#chapter-article, .chapter-content, .content-inner, .reading-content, .novel-tts-content, #chr-content, .chapter__content');
                if (!contentEl) {
                    throw lastApiErr || Object.assign(new Error('NovelBuddy missing_chapter_body on ' + item.url), { httpStatus: 503 });
                }
                contentEl.querySelectorAll('.ads, .ad, [class*="advertisement"], script, style, iframe, noscript, .report-chapter, .desc-text').forEach(e => e.remove());
                const chTitle = chDoc.querySelector('h1, h2, .chapter-title')?.textContent?.trim() || item.title;
                return { title: chTitle, text: cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '') };
            },
            5,
            progressCb,
            { title, author, summary, cover, source: 'NovelBuddy', chapterList: chapterLinks },
            { delayMs: 80 }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, cover, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, source: 'NovelBuddy', sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length}/${chapterLinks.length} chapters from NovelBuddy (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover, tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, source: 'NovelBuddy', sourceUrl: url };
    }

    // --- H. LNORI TEMPLATE (lnori.org / lnori.com - Single Book & Multi-Volume Series) ---
    async function crawlLnori(url, progressCb, options = {}) {
        progressCb?.('Connecting to Lnori...', 15);
        let origin = 'https://lnori.org';
        try { origin = new URL(url).origin; } catch (e) {}
        const isSeries = url.includes('/series/');

        if (!options.tocOnly) {
            try {
                await window.NativeBridge?.acquireWakeLock?.('Ingesting Lnori Light Novel', 'Downloading volumes & illustrations in background');
            } catch (e) {}
        }

        try {
            function parseChaptersFromBookHtml(bookHtml, bookPageUrl, volIndex = null) {
            if (!bookHtml || typeof bookHtml !== 'string') return [];
            let bDoc = null;
            try {
                bDoc = new DOMParser().parseFromString(bookHtml, 'text/html');
            } catch (dpErr) {
                console.warn('DOMParser failed on bookHtml:', dpErr);
                return [];
            }
            if (!bDoc || !bDoc.body) return [];
            
            // 1. Primary Strategy: Check Lnori Table of Contents navigation (<nav class="toc-view" ...> <a href="#pageXX">)
            const tocAnchors = Array.from(bDoc.querySelectorAll('nav.toc-view a[href*="#page"], nav a[href*="#page"], #toc-list a[href*="#page"]'));
            const toc = [];
            const seenPages = new Set();
            for (const a of tocAnchors) {
                const href = a.getAttribute('href') || '';
                const m = href.match(/#(page\d+)/i);
                if (m) {
                    const pageId = m[1];
                    const rawTitle = a.getAttribute('title') || a.textContent || '';
                    const title = rawTitle.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
                    if (title && !seenPages.has(pageId)) {
                        seenPages.add(pageId);
                        toc.push({ pageId, title });
                    }
                }
            }

            // Fallback: regex search on bookHtml for TOC links if querySelectorAll missed
            if (toc.length === 0) {
                const tocRegex = /<a\s+[^>]*href=["']#(page\d+)["'][^>]*>([\s\S]*?)<\/a>/gi;
                let match;
                while ((match = tocRegex.exec(bookHtml)) !== null) {
                    const pageId = match[1];
                    const title = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
                    if (title && !seenPages.has(pageId)) {
                        seenPages.add(pageId);
                        toc.push({ pageId, title });
                    }
                }
            }

            // Extract all section[id^="page"] elements in DOM order
            const pageSections = Array.from(bDoc.querySelectorAll('section[id^="page"]'));
            const sectionMap = new Map();
            pageSections.forEach(sec => {
                sectionMap.set(sec.id, sec.innerHTML);
            });

            // If we have TOC entries and page sections, group pages by TOC ranges!
            if (toc.length > 0 && sectionMap.size > 0) {
                const allPageIds = Array.from(sectionMap.keys());
                const assembled = [];
                for (let i = 0; i < toc.length; i++) {
                    const currentToc = toc[i];
                    const nextToc = toc[i + 1];
                    const startIdx = allPageIds.indexOf(currentToc.pageId);
                    const endIdx = nextToc ? allPageIds.indexOf(nextToc.pageId) : allPageIds.length;

                    const includedPages = (startIdx !== -1)
                        ? allPageIds.slice(startIdx, endIdx !== -1 ? endIdx : allPageIds.length)
                        : [currentToc.pageId];

                    let combinedHtml = '';
                    for (const pid of includedPages) {
                        const secHtml = sectionMap.get(pid);
                        if (secHtml) combinedHtml += '\n\n' + secHtml;
                    }

                    const cleaned = cleanChapterHtmlWithImages(combinedHtml, bookPageUrl);
                    if (cleaned.length > 5 || /!\[.*?\]\(/i.test(cleaned)) {
                        let finalTitle = currentToc.title;
                        if (volIndex !== null) {
                            finalTitle = `Volume ${volIndex} - ${finalTitle}`;
                        }
                        assembled.push({
                            title: finalTitle,
                            text: cleaned,
                            url: `${bookPageUrl}#${currentToc.pageId}`
                        });
                    }
                }
                if (assembled.length > 0) {
                    window.AppLogger?.log('info', 'Lnori', `Extracted ${assembled.length} TOC-grouped chapters from ${bookPageUrl}`);
                    return assembled;
                }
            }

            // 2. Secondary Strategy: Individual page sections without article wrapper (CRITICAL: NEVER select <article> as a chapter!)
            let sections = Array.from(bDoc.querySelectorAll('section.chapter, section[id^="page"], div.chapter-content, div.reading-content'));

            // 3. Fallback: SSR __NEXT_DATA__ JSON
            if (sections.length === 0) {
                const nextDataMatch = bookHtml.match(/<script\s+id=["']__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/i);
                if (nextDataMatch) {
                    try {
                        const json = JSON.parse(nextDataMatch[1]);
                        const pageProps = json?.props?.pageProps;
                        const book = pageProps?.book || pageProps?.initialBook || pageProps;
                        const chaptersData = book?.chapters || pageProps?.chapters || [];
                        if (Array.isArray(chaptersData) && chaptersData.length > 0) {
                            window.AppLogger?.log('info', 'Lnori', `Found ${chaptersData.length} chapters in SSR __NEXT_DATA__ JSON`);
                            return chaptersData.map((ch, idx) => {
                                let title = ch.name || ch.title || `Chapter ${idx + 1}`;
                                if (volIndex !== null) title = `Volume ${volIndex} - ${title}`;
                                return {
                                    title,
                                    text: cleanChapterHtmlWithImages(ch.content || ch.html || '', bookPageUrl),
                                    url: `${bookPageUrl}#${ch.id || idx}`
                                };
                            });
                        }
                    } catch (e) {
                        window.AppLogger?.log('warn', 'Lnori', `Failed to parse __NEXT_DATA__: ${e.message}`);
                    }
                }

                // Fallback 4: Parse main body container directly ONLY if nothing else matched
                const mainBody = bDoc.querySelector('#chapter-article, .book-content, article.content-body, main');
                if (mainBody) {
                    sections = [mainBody];
                }
            }

            const extracted = [];
            sections.forEach((sec, idx) => {
                const titleEl = sec.querySelector('.chapter-title, h1, h2, h3, h4');
                let chTitle = titleEl?.textContent?.trim();
                if (!chTitle) {
                    const imgAlt = sec.querySelector('img')?.getAttribute('alt');
                    if (imgAlt) {
                        chTitle = imgAlt.replace(/\s*-\s*\d+$/, '').trim();
                    } else {
                        chTitle = idx === 0 ? 'Cover' : `Part ${idx + 1}`;
                    }
                }
                if (volIndex !== null) chTitle = `Volume ${volIndex} - ${chTitle}`;
                const cleaned = cleanChapterHtmlWithImages(sec.innerHTML, bookPageUrl);
                if (cleaned.length > 15 || /!\[.*?\]\(/i.test(cleaned)) {
                    extracted.push({
                        title: chTitle,
                        text: cleaned,
                        url: `${bookPageUrl}#${sec.id || idx}`
                    });
                }
            });

            window.AppLogger?.log('info', 'Lnori', `Extracted ${extracted.length} chapters/parts from ${bookPageUrl}`);
            return extracted;
        }

        if (!isSeries) {
            // Single Book / Volume page (/book/{id}/{slug})
            progressCb?.('Ingesting entire Lnori book volume...', 25);
            window.AppLogger?.log('info', 'Lnori', `Fetching Lnori URL: ${url}`);
            const html = await fetchHtml(url, { headers: { 'Referer': origin + '/' } });
            if (!html || typeof html !== 'string') {
                throw new Error('Failed to fetch book content from Lnori. Remote server returned empty response.');
            }
            const doc = new DOMParser().parseFromString(html, 'text/html');

            const title = doc.querySelector('meta[property="og:title"]')?.getAttribute('content')?.replace(/\s*[-|]\s*Lnori\s*$/i, '').trim() ||
                          doc.querySelector('title')?.textContent?.replace(/\s*[-|]\s*Lnori\s*$/i, '').trim() ||
                          doc.querySelector('h1')?.textContent?.trim() || 'Lnori Book';
            const author = doc.querySelector('meta[name="author"]')?.getAttribute('content')?.trim() ||
                           doc.querySelector('.author')?.textContent?.trim() || 'Lnori Author';
            const summary = doc.querySelector('meta[name="description"]')?.getAttribute('content') || 'Imported from Lnori';
            const tags = ['Lnori', 'Light Novel', 'Illustrated', 'English'];
            const bookId = (url.match(/\/book\/(\d+)/i) || [])[1] || '';
            const seriesId = (url.match(/\/series\/(\d+)/i) || [])[1] || '';
            let cover = (bookId ? `https://cdn.lnori.com/volume/${bookId}.jpg` : '') ||
                        (seriesId ? `https://cdn.lnori.com/series/${seriesId}.jpg` : '') ||
                        doc.querySelector('.cover img, .book-cover img, img[alt*="Cover" i], img[src*="/cover/"]')?.getAttribute('src') ||
                        doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
                        doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ||
                        doc.querySelector('link[rel="image_src"]')?.getAttribute('href') || '';
            if (cover && cover.startsWith('/')) cover = 'https://lnori.com' + cover;
            if (cover && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-(?:01|1)\./i.test(cover)) {
                cover = cover.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-(?:01|1)\.[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
            }

            const bookChapters = parseChaptersFromBookHtml(html, url);
            if (activeCrawlController?.tocOnly) {
                progressCb?.(` Found ${bookChapters.length} chapters in Lnori volume.`, 100);
                return {
                    title,
                    author,
                    cover,
                    language: 'en',
                    summary,
                    tags,
                    chapters: [],
                    chapterList: bookChapters.map(c => ({ url: c.url, title: c.title })),
                    totalChapterCount: bookChapters.length,
                    isEpub: false,
                    sourceUrl: url
                };
            }
            const totalWords = bookChapters.reduce((sum, c) => sum + (c.text.trim().split(/\s+/).filter(Boolean).length || 0), 0);
            progressCb?.(`Parsed ${bookChapters.length} illustrated chapters from Lnori volume (~${totalWords.toLocaleString()} words)!`, 100);

            return {
                title,
                author,
                cover,
                language: 'en',
                summary,
                tags,
                chapters: bookChapters,
                chapterList: bookChapters.map(c => ({ url: c.url, title: c.title })),
                totalChapterCount: bookChapters.length,
                isEpub: false,
                sourceUrl: url
            };
        } else {
            // Series page (/series/{id}/{slug})
            progressCb?.('Reading Lnori series volume index...', 20);
            const html = await fetchHtml(url, { headers: { 'Referer': origin + '/' } });
            if (!html || typeof html !== 'string') {
                throw new Error('Failed to fetch series index from Lnori. Remote server returned empty response.');
            }
            const doc = new DOMParser().parseFromString(html, 'text/html');

            let title = doc.querySelector('meta[property="og:title"]')?.getAttribute('content')?.replace(/\s*[-|]\s*Lnori\s*$/i, '').trim() ||
                        doc.querySelector('h1, title')?.textContent?.replace(/\s*[-|]\s*Lnori\s*$/i, '').trim() || 'Lnori Series';
            let author = doc.querySelector('meta[name="author"]')?.getAttribute('content')?.trim() ||
                         doc.querySelector('.author')?.textContent?.trim() || 'Lnori Author';
            const summary = doc.querySelector('.description, .synopsis, meta[name="description"]')?.textContent?.trim() || 'Imported from Lnori Series';
            const tags = ['Lnori', 'Light Novel Series', 'Illustrated'];

            // Find all book / volume links
            const bookUrls = [];
            const seen = new Set();
            doc.querySelectorAll('a[href*="/book/"]').forEach(a => {
                const href = a.getAttribute('href');
                if (href && !seen.has(href)) {
                    seen.add(href);
                    const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                    const bookTitle = a.textContent?.trim() || `Volume ${bookUrls.length + 1}`;
                    bookUrls.push({ url: fullUrl, title: bookTitle });
                }
            });

            if (bookUrls.length === 0) throw new Error('No readable volumes found for this Lnori series.');

            const seriesId = (url.match(/\/series\/(\d+)/i) || [])[1] || '';
            let seriesCover = (seriesId ? `https://cdn.lnori.com/series/${seriesId}.jpg` : '') ||
                              doc.querySelector('.cover img, .book-cover img, img[alt*="Cover" i], img[src*="/cover/"]')?.getAttribute('src') ||
                              doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
                              doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ||
                              doc.querySelector('link[rel="image_src"]')?.getAttribute('href') || '';
            if (seriesCover && seriesCover.startsWith('/')) seriesCover = 'https://lnori.com' + seriesCover;
            if (seriesCover && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-(?:01|1)\./i.test(seriesCover)) {
                seriesCover = seriesCover.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-(?:01|1)\.[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
            }

            if (activeCrawlController?.tocOnly) {
                progressCb?.(` Found ${bookUrls.length} volumes in Lnori series.`, 100);
                return {
                    title,
                    author,
                    cover: seriesCover,
                    summary,
                    tags,
                    chapters: [],
                    chapterList: bookUrls,
                    totalChapterCount: bookUrls.length,
                    volumeCount: bookUrls.length,
                    isLnoriSeries: true,
                    isEpub: false,
                    sourceUrl: url
                };
            }

            progressCb?.(`Found ${bookUrls.length} volumes in Lnori series! Ingesting volumes...`, 30);

            // Resume support: check if existing chapters from active session can be reused
            const initialChapters = options.initialChapters || (options.resumeSession ? (options.resumeSession.downloadedChapters || options.resumeSession.chapters || options.resumeSession.rawChapters) : []) || [];
            let allChapters = [];

            for (let i = 0; i < bookUrls.length; i++) {
                if (activeCrawlController?.isPaused || activeCrawlController?.isCancelled) break;
                const bItem = bookUrls[i];
                const volNum = i + 1;
                const pct = Math.min(95, Math.round(15 + ((i / bookUrls.length) * 80)));

                // Check if this volume was already fetched in initialChapters
                const alreadyFetched = initialChapters.filter(c => c.url && c.url.startsWith(bItem.url));
                if (alreadyFetched.length > 0) {
                    allChapters = allChapters.concat(alreadyFetched);
                    progressCb?.(`Volume ${volNum}/${bookUrls.length} already loaded (${allChapters.length} chapters so far)`, pct);
                    window.sendTelemetry?.('CHAPTER_OK', `Volume ${volNum}/${bookUrls.length} restored from session cache`);
                    if (options.onChapterDone) {
                        options.onChapterDone(
                            { title: `Volume ${volNum}: ${bItem.title}`, url: bItem.url },
                            allChapters,
                            {
                                current: volNum,
                                total: bookUrls.length,
                                completedCount: allChapters.length,
                                title,
                                author,
                                cover: seriesCover,
                                summary,
                                chapterList: bookUrls
                            }
                        );
                    }
                    continue;
                }

                progressCb?.(`Fetching Lnori Volume ${volNum}/${bookUrls.length}: ${bItem.title.slice(0, 35)}...`, pct);
                window.NativeBridge?.showProgressNotification?.('Gemini Web Importer', `Fetching Lnori Volume ${volNum}/${bookUrls.length} (${pct}%)`, pct, true);

                try {
                    const bHtml = await fetchHtml(bItem.url, { headers: { 'Referer': url } });
                    if (bHtml && typeof bHtml === 'string') {
                        if (volNum === 1 || !author || author === 'Lnori Author' || author === 'Author' || author === 'Unknown') {
                            try {
                                const vDoc = new DOMParser().parseFromString(bHtml, 'text/html');
                                const vAuthor = vDoc.querySelector('meta[name="author"]')?.getAttribute('content')?.trim() ||
                                                vDoc.querySelector('.author')?.textContent?.trim();
                                if (vAuthor && vAuthor !== 'Lnori Author') author = vAuthor;
                                if (!title || title === 'Lnori Series' || title === 'Web Novel') {
                                    const vTitle = vDoc.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
                                                    vDoc.querySelector('title')?.textContent?.replace(/\s*[-|]\s*Lnori\s*$/i, '') || '';
                                    const cleanVTitle = vTitle.replace(/:\s*Volume\s*\d+.*$/i, '').replace(/:\s*Vol\.\s*\d+.*$/i, '').trim();
                                    if (cleanVTitle) title = cleanVTitle;
                                }
                            } catch (_) {}
                        }
                        const volChapters = parseChaptersFromBookHtml(bHtml, bItem.url, volNum);
                        if (volChapters.length > 0) {
                            allChapters = allChapters.concat(volChapters);
                            window.sendTelemetry?.('CHAPTER_OK', `Saved Lnori Volume ${volNum}/${bookUrls.length}: ${bItem.title} (+${volChapters.length} chapters, ${allChapters.length} total)`);
                        }
                    }
                } catch (bErr) {
                    console.warn(`Failed to fetch Lnori volume ${bItem.url}:`, bErr);
                }

                // Breathing room for Garbage Collection on mobile WebView between heavy volumes
                await new Promise(r => setTimeout(r, 150));

                // Fire onChapterDone callback after each volume so React UI updates live and persists to IndexedDB
                if (options.onChapterDone) {
                    options.onChapterDone(
                        { title: `Volume ${volNum}: ${bItem.title}`, url: bItem.url },
                        allChapters,
                        {
                            current: volNum,
                            total: bookUrls.length,
                            completedCount: allChapters.length,
                            title,
                            author,
                            cover: seriesCover,
                            summary,
                            chapterList: bookUrls
                        }
                    );
                }
            }

            // Sync controller expected count to actual extracted individual chapters so ingestion finishes 100%
            if (activeCrawlController) {
                activeCrawlController.totalChapterCount = allChapters.length;
                activeCrawlController.chapterList = allChapters.map(c => ({ url: c.url, title: c.title }));
            }

            window.sendTelemetry?.('CRAWL_DONE', `Lnori series ingestion completed: ${allChapters.length} chapters across ${bookUrls.length} volumes downloaded and saved.`);
            window.NativeBridge?.showProgressNotification?.('Gemini Web Importer', `Lnori series complete! (${allChapters.length} chapters)`, 100, false);

            const totalWords = allChapters.reduce((sum, c) => sum + (c.text.trim().split(/\s+/).filter(Boolean).length || 0), 0);
            progressCb?.(` Loaded ${allChapters.length} chapters across ${bookUrls.length} Lnori volumes (~${totalWords.toLocaleString()} words)!`, 100);
            let cover = seriesCover ||
                          (seriesId ? `https://cdn.lnori.com/series/${seriesId}.jpg` : '') ||
                          doc.querySelector('.cover img, .book-cover img, img[alt*="Cover" i], img[src*="/cover/"]')?.getAttribute('src') ||
                          doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
                          doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') || '';
            if (cover && cover.startsWith('/')) cover = 'https://lnori.com' + cover;
            if (cover && /(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-(?:01|1)\./i.test(cover)) {
                cover = cover.replace(/(?:https?:)?\/\/img\.lnori\.(?:com|org)\/(\d+)-(?:01|1)\.[^#?]*/i, 'https://cdn.lnori.com/volume/$1.jpg');
            }

            return {
                title,
                author,
                cover,
                language: 'en',
                summary,
                tags,
                chapters: allChapters,
                chapterList: allChapters.map(c => ({ url: c.url, title: c.title })),
                totalChapterCount: allChapters.length,
                volumeCount: bookUrls.length,
                isLnoriSeries: true,
                isEpub: false,
                sourceUrl: url
            };
        }
        } finally {
            if (!activeCrawlController?.isPaused && !options.tocOnly) {
                try { window.NativeBridge?.releaseWakeLock?.(); } catch (e) {}
            }
        }
    }

    // --- I. WUXIA BOX TEMPLATE (wuxiabox.com / wuxiap.com / wuxiaclick.com) ---
    async function crawlWuxiaBox(url, progressCb, options = {}) {
        progressCb?.('Connecting to Wuxia Box...', 15);
        let bookUrl = url.trim().replace(/_\d+\.html$/i, '.html');
        const origin = new URL(url).origin;

        const html = await fetchHtml(bookUrl, { headers: { 'Referer': 'https://www.wuxiabox.com/' } });
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const title = doc.querySelector('h1, .novel-title')?.textContent?.trim() || 'Wuxia Box Novel';
        const author = doc.querySelector('a[href*="/author/"], .author, meta[property="books:author"]')?.textContent?.trim() || 
                       html.match(/Author[：:]\s*<a[^>]*>([\s\S]*?)<\/a>/i)?.[1]?.trim() || 
                       html.match(/Author[：:]\s*([^<\n]+)/i)?.[1]?.trim() || 'Wuxia Box Author';
        const summary = doc.querySelector('#intro, .intro, .synopsis, .description')?.textContent?.trim() || '';
        const tags = ['Wuxia Box', 'Web Novel'];

        // Check if TOC is already known
        let chapterLinks = [];
        const allowReuseTOC = !activeCrawlController?.tocOnly && !activeCrawlController?.refreshToc && !activeCrawlController?.isUpdate && activeCrawlController?.reuseToc;
        const existingTOC = allowReuseTOC ? (activeCrawlController?.chapterList || activeCrawlController?.novelMeta?.chapterList) : null;
        if (existingTOC && Array.isArray(existingTOC) && existingTOC.length > 5) {
            console.log(`[WuxiaBox] Reusing pre-indexed TOC (${existingTOC.length} chapters) for resume session.`);
            chapterLinks = [...existingTOC];
        } else {
            const seen = new Set();
            doc.querySelectorAll('a[href*="_"]').forEach(a => {
                const href = a.getAttribute('href');
                const m = href?.match(/_(\d+)\.html/);
                if (m && !seen.has(href)) {
                    seen.add(href);
                    const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                    const chTitle = a.querySelector('small')?.textContent?.trim() || a.textContent?.replace(/\s+/g, ' ').trim() || `Chapter ${m[1]}`;
                    chapterLinks.push({ url: fullUrl, title: chTitle, order: parseInt(m[1], 10) });
                }
            });
            chapterLinks.sort((a, b) => a.order - b.order);
        }

        if (chapterLinks.length === 0) chapterLinks = [{ url, title: 'Chapter 1' }];

        progressCb?.(`Found ${chapterLinks.length} chapters on Wuxia Box! Ingesting in parallel...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                const chHtml = await fetchHtml(item.url, { headers: { 'Referer': bookUrl } });
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const contentEl = chDoc.querySelector('section.page-in.content-wrap, #chapter-article section.page-in, #chapter-article, #content, .chapter-content') || chDoc.body;
                
                contentEl.querySelectorAll('.chapter-header, .recommends, .control-action, .ads, .ad, script, style, .report-chapter').forEach(e => e.remove());
                const chTitle = chDoc.querySelector('.titles h2, .chapter-header h2, h2, h1')?.textContent?.trim() || item.title;
                return { title: chTitle, text: cleanChapterHtmlWithImages(contentEl.innerHTML || contentEl.textContent || '') };
            },
            8,
            progressCb,
            { title, author, summary, chapterList: chapterLinks },
            { delayMs: 100 }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length}/${chapterLinks.length} chapters from Wuxia Box (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
    }

    // --- J. WTR-LAB TEMPLATE (wtr-lab.com - High-Speed Clean AI JSON API) ---
    async function crawlWtrLab(url, progressCb, options = {}) {
        progressCb?.('Connecting to WTR-LAB...', 15);
        let bookUrl = url.trim().replace(/\/chapter[-/].*$/i, '');
        const origin = 'https://wtr-lab.com';

        const html = await fetchHtml(bookUrl, { headers: { 'Referer': 'https://wtr-lab.com/' } });
        let nextData = null;
        try {
            const nextMatch = html.match(/<script\s+id=["']__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/i);
            if (nextMatch) nextData = JSON.parse(nextMatch[1]);
        } catch (_) {}

        const serieData = nextData?.props?.pageProps?.serie?.serie_data || {};
        const rawId = serieData.raw_id || serieData.id || (bookUrl.match(/\/novel\/(\d+)/i) || [])[1];

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const title = serieData.data?.title || serieData.title || doc.querySelector('h1')?.textContent?.trim() || 'WTR-LAB Novel';
        const author = serieData.data?.author || serieData.author || 'WTR-LAB Author';
        const summary = serieData.data?.description || doc.querySelector('.description, .synopsis')?.textContent?.trim() || '';
        const tags = (serieData.tags || []).map(t => String(t)).concat(['WTR-LAB', 'Web Novel']);

        // Check if TOC is already known
        let chapterLinks = [];
        const allowReuseTOC = !activeCrawlController?.tocOnly && !activeCrawlController?.refreshToc && !activeCrawlController?.isUpdate && activeCrawlController?.reuseToc;
        const existingTOC = allowReuseTOC ? (activeCrawlController?.chapterList || activeCrawlController?.novelMeta?.chapterList) : null;
        if (existingTOC && Array.isArray(existingTOC) && existingTOC.length > 5) {
            console.log(`[WTR-LAB] Reusing pre-indexed TOC (${existingTOC.length} chapters) for resume session.`);
            chapterLinks = [...existingTOC];
        } else if (rawId) {
            try {
                progressCb?.('Fetching complete chapter index from WTR-LAB API...', 25);
                const listText = await fetchHtml(`https://wtr-lab.com/api/chapters/${rawId}?_t=${Date.now()}`, {
                    headers: { 'Referer': bookUrl, 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
                });
                const listJson = JSON.parse(listText);
                const chList = listJson.chapters || [];
                chList.sort((a, b) => (a.order || 0) - (b.order || 0));
                chapterLinks = chList.map(ch => ({
                    id: ch.id,
                    rawId: rawId,
                    order: ch.order,
                    title: ch.title || ch.name || `Section ${ch.order}`,
                    url: `https://wtr-lab.com/en/novel/${rawId}/${serieData.slug || 'novel'}/chapter-${ch.order}`
                }));
            } catch (apiErr) {
                console.warn('WTR-LAB chapters API error:', apiErr);
            }
        }

        if (chapterLinks.length === 0) chapterLinks = [{ url, title: 'Chapter 1' }];

        progressCb?.(`Found ${chapterLinks.length} chapters on WTR-LAB! Ingesting via reader API...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                // Direct POST /api/reader/get API call for pristine paragraph text
                try {
                    const resText = await fetchHtml('https://wtr-lab.com/api/reader/get', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Referer': item.url || bookUrl
                        },
                        body: JSON.stringify({
                            translate: 'ai',
                            language: 'en',
                            raw_id: item.rawId,
                            chapter_no: item.order
                        })
                    });
                    const resJson = JSON.parse(resText);
                    const bodyLines = resJson?.data?.data?.body;
                    if (Array.isArray(bodyLines) && bodyLines.length > 0) {
                        const chTitle = resJson?.chapter?.title || item.title;
                        const bodyHtml = bodyLines.map(line => `<p>${line}</p>`).join('\n');
                        return { title: chTitle, text: cleanChapterHtmlWithImages(bodyHtml) };
                    }
                } catch (_) {}

                // Fallback to chapter page HTML
                const chHtml = await fetchHtml(item.url, { headers: { 'Referer': bookUrl } });
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const bodyEl = chDoc.querySelector('.chapter-body, .reader-body, main, article') || chDoc.body;
                bodyEl.querySelectorAll('script, style, nav, footer, header, .ads').forEach(e => e.remove());
                const chTitle = chDoc.querySelector('h1, h2, .chapter-title')?.textContent?.trim() || item.title;
                return { title: chTitle, text: cleanChapterHtmlWithImages(bodyEl.innerHTML || bodyEl.textContent || '') };
            },
            6,
            progressCb,
            { title, author, summary, chapterList: chapterLinks },
            { delayMs: 150 }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length}/${chapterLinks.length} chapters from WTR-LAB (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
    }

    // --- K. FUCKNOVELPIA TEMPLATE (fucknovelpia.com - WAF Referer Protected) ---
    async function crawlFuckNovelPia(url, progressCb, options = {}) {
        progressCb?.('Connecting to FuckNovelPia...', 15);
        let bookUrl = url.trim().replace(/\/chapter\.php.*$/i, '');
        const origin = 'https://fucknovelpia.com';

        const html = await fetchHtml(bookUrl, { headers: { 'Referer': 'https://fucknovelpia.com/' } });
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const title = doc.querySelector('h1')?.textContent?.trim() || 'FuckNovelPia Novel';
        const author = doc.querySelector('.author, .byline, meta[name="author"]')?.getAttribute?.('content') || doc.querySelector('.author, .byline')?.textContent?.trim() || 'FuckNovelPia Author';
        const summary = doc.querySelector('.synopsis, .description, meta[name="description"]')?.getAttribute?.('content') || doc.querySelector('.synopsis, .description')?.textContent?.trim() || '';
        const tags = ['FuckNovelPia', 'Korean Web Novel'];

        // Check if TOC is already known
        let chapterLinks = [];
        const allowReuseTOC = !activeCrawlController?.tocOnly && !activeCrawlController?.refreshToc && !activeCrawlController?.isUpdate && activeCrawlController?.reuseToc;
        const existingTOC = allowReuseTOC ? (activeCrawlController?.chapterList || activeCrawlController?.novelMeta?.chapterList) : null;
        if (existingTOC && Array.isArray(existingTOC) && existingTOC.length > 5) {
            console.log(`[FuckNovelPia] Reusing pre-indexed TOC (${existingTOC.length} chapters) for resume session.`);
            chapterLinks = [...existingTOC];
        } else {
            const seen = new Set();
            doc.querySelectorAll('a[href*="chapter.php"], a[href*="/chapter-"]').forEach(a => {
                const href = a.getAttribute('href');
                if (href && !seen.has(href)) {
                    seen.add(href);
                    const fullUrl = href.startsWith('http') ? href : new URL(href, origin).href;
                    const chTitle = a.textContent?.replace(/\s+/g, ' ').trim() || `Chapter ${chapterLinks.length + 1}`;
                    chapterLinks.push({ url: fullUrl, title: chTitle });
                }
            });

            // Natural sort by chapter number
            if (chapterLinks.length > 1) {
                chapterLinks.sort((a, b) => {
                    const mA = a.url.match(/ch=(\d+)/i) || a.title.match(/(?:chapter|ch\.?)\s*(\d+)/i);
                    const mB = b.url.match(/ch=(\d+)/i) || b.title.match(/(?:chapter|ch\.?)\s*(\d+)/i);
                    const nA = mA ? parseInt(mA[1], 10) : 0;
                    const nB = mB ? parseInt(mB[1], 10) : 0;
                    return nA - nB;
                });
            }
        }

        if (chapterLinks.length === 0) chapterLinks = [{ url, title: 'Chapter 1' }];

        progressCb?.(`Found ${chapterLinks.length} chapters on FuckNovelPia! Ingesting in parallel...`, 30);

        const { chapters, totalWords } = await crawlChapterPool(
            chapterLinks,
            async (item) => {
                const chHtml = await fetchHtml(item.url, { headers: { 'Referer': bookUrl } });
                const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');
                const readerEl = chDoc.querySelector('.reader-wrap .reader, .reader, #reader') || chDoc.body;
                
                readerEl.querySelectorAll('.control-group, .control-action, script, style, .ads, .ad').forEach(e => e.remove());
                const chTitle = readerEl.querySelector('h1')?.textContent?.trim() || item.title;
                return { title: chTitle, text: cleanChapterHtmlWithImages(readerEl.innerHTML || readerEl.textContent || '') };
            },
            6,
            progressCb,
            { title, author, summary, cover: extractPageCover(chDoc, bookUrl), chapterList: chapterLinks },
            { delayMs: 120 }
        );

        if (activeCrawlController?.tocOnly) {
            return { title, author, summary, cover: extractPageCover(doc, bookUrl), tags, chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
        }

        progressCb?.(` Loaded ${chapters.length}/${chapterLinks.length} chapters from FuckNovelPia (~${totalWords.toLocaleString()} words)!`, 100);
        return { title, author, summary, cover: extractPageCover(doc, bookUrl), tags, chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
    }

    async function crawlUniversal(url, progressCb, options = {}) {
        progressCb?.('Analyzing web page structure with Universal Readability Engine (@mozilla/readability)...', 20);
        const html = await fetchHtml(url);
        const doc = new DOMParser().parseFromString(html, 'text/html');

        const ReadabilityLib = (typeof window !== 'undefined' && window.Readability)
            ? window.Readability
            : (typeof Readability !== 'undefined' ? Readability : null);

        let parsedMeta = null;
        if (ReadabilityLib) {
            try {
                // Clone doc so Readability's mutations don't destroy DOM for chapter link extraction
                const docClone = doc.cloneNode(true);
                const reader = new ReadabilityLib(docClone, { keepClasses: true });
                parsedMeta = reader.parse();
            } catch (e) {
                console.warn('[Readability] Meta parse failed:', e);
            }
        }

        const title = (parsedMeta?.title?.trim()) || doc.querySelector('title, h1, .title, meta[property="og:title"]')?.textContent?.trim() || 'Web Novel';
        const author = (parsedMeta?.byline?.trim()) || doc.querySelector('meta[name="author"], .author, .byline')?.getAttribute('content') || doc.querySelector('.author, .byline')?.textContent?.trim() || 'Author';
        const cover = extractPageCover(doc, url);

        doc.querySelectorAll('script, style, nav, footer, header, .advertisement, .ads, .comment').forEach(el => el.remove());

        const chapterLinks = [];
        const baseUrl = url.endsWith('/') ? url : url + '/';
        doc.querySelectorAll('a[href*="chapter"], a[href*="ch-"], .chapter-list a, .toc a').forEach(a => {
            const href = a.getAttribute('href');
            const linkText = a.textContent?.trim();
            if (href && linkText && linkText.length < 100 && /\b(?:chapter|ch|episode|act|part|第)\b/i.test(linkText)) {
                const fullUrl = href.startsWith('http') ? href : new URL(href, baseUrl).href;
                if (!chapterLinks.some(l => l.url === fullUrl)) {
                    chapterLinks.push({ url: fullUrl, title: linkText });
                }
            }
        });

        if (chapterLinks.length > 3) {
            progressCb?.(`Discovered TOC with ${chapterLinks.length} chapters! Ingesting with Readability...`, 35);
            const { chapters } = await crawlChapterPool(
                chapterLinks,
                async (item) => {
                    const chHtml = await fetchHtml(item.url);
                    const chDoc = new DOMParser().parseFromString(chHtml, 'text/html');

                    let chapterText = '';
                    let chapterTitle = item.title;

                    if (ReadabilityLib) {
                        try {
                            const chDocClone = chDoc.cloneNode(true);
                            const reader = new ReadabilityLib(chDocClone, { keepClasses: true });
                            const article = reader.parse();
                            if (article && article.content) {
                                chapterText = cleanChapterHtmlWithImages(article.content);
                                if (article.title && article.title.length > 2 && article.title.length < 120) {
                                    chapterTitle = article.title;
                                }
                            }
                        } catch (reErr) {
                            console.warn('[Readability] Chapter parse failed, falling back to CSS selectors:', reErr);
                        }
                    }

                    // Fallback to ChameleonExtractor if Readability returned empty or sparse prose
                    if (!chapterText || chapterText.length < 50) {
                        try {
                            const chamResult = ChameleonExtractor.extractArticle(chDoc, item.url);
                            if (chamResult && chamResult.text && chamResult.text.length > 50) {
                                chapterText = chamResult.text;
                                if (!chapterTitle || chapterTitle === item.title) {
                                    chapterTitle = chamResult.title || chapterTitle;
                                }
                            }
                        } catch (chamErr) {
                            console.warn('[ChameleonExtractor] Chapter fallback failed:', chamErr);
                        }
                    }

                    // Final fallback to CSS selectors if still sparse
                    if (!chapterText || chapterText.length < 30) {
                        chDoc.querySelectorAll('script, style, nav, footer, header, .ads').forEach(el => el.remove());
                        const el = chDoc.querySelector('article, main, .post-content, .entry-content, #content, .content') || chDoc.body;
                        chapterText = cleanChapterHtmlWithImages(el.innerHTML || el.textContent || '');
                    }

                    return { title: chapterTitle, text: chapterText };
                },
                12,
                progressCb,
                { title, author, summary: `Imported from ${url}`, cover, chapterList: chapterLinks }
            );
            if (activeCrawlController?.tocOnly) {
                return { title, author, summary: `Imported from ${url}`, cover, tags: ['Web Novel'], chapters: [], chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
            }
            return { title, author, summary: `Imported from ${url}`, cover, tags: ['Web Novel'], chapters, chapterList: chapterLinks, totalChapterCount: chapterLinks.length, isEpub: false, sourceUrl: url };
        }

        // Single article / chapter extraction
        let text = '';
        if (parsedMeta && parsedMeta.content) {
            text = cleanChapterHtmlWithImages(parsedMeta.content);
        }
        if (!text || text.length < 50) {
            try {
                const chamResult = ChameleonExtractor.extractArticle(doc, url);
                if (chamResult && chamResult.text && chamResult.text.length > 50) {
                    text = chamResult.text;
                    if (!title || title === 'Web Novel' || title === 'Web Article') {
                        title = chamResult.title || title;
                    }
                }
            } catch (chamErr) {
                console.warn('[ChameleonExtractor] Single article fallback failed:', chamErr);
            }
        }
        if (!text || text.length < 30) {
            const articleEl = doc.querySelector('article, main, .post-content, .entry-content, #content, .content, .post') || doc.body;
            text = cleanChapterHtmlWithImages(articleEl.innerHTML || articleEl.textContent || '');
        }

        progressCb?.(`Extracted article with Readability (${text.length} characters)`, 100);
        return {
            title,
            author,
            summary: (parsedMeta?.excerpt?.trim()) || text.substring(0, 250) + '...',
            cover,
            tags: ['Web Article'],
            chapters: [{ title, text }],
            isEpub: false,
            sourceUrl: url
        };
    }


  return {
    extractPdfText,
    cleanWitchCultChapter,
    formatCanonicalWctChapterTitle,
    normalizeWctArc,
    getWctSortKey,
    extractNextJsRscText,
    normalizeEminentUrl,
    crawlWitchCult,
    normalizeImportedChapterForDedup,
    appendUniqueImportedChapter,
    crawlAO3,
    crawlRoyalRoad,
    isCloudflareChallenge,
    crawlSyosetu,
    crawlNovelFull,
    crawlNovelBin,
    crawlNovelFire,
    crawlLofter,
    fetchPixivJson,
    cleanPixivContent,
    crawlPixiv,
    crawlNovelBuddy,
    crawlLnori,
    crawlWuxiaBox,
    crawlWtrLab,
    crawlFuckNovelPia,
    crawlUniversal
  };
}));
