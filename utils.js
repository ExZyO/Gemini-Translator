(function() {
    if (typeof window === 'undefined' && typeof global !== 'undefined') {
        global.window = global;
    }

function escapeXml(unsafe) {
    if (unsafe === null || unsafe === undefined) return '';
    return String(unsafe)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}
window.escapeXml = escapeXml;

function escapeRegExp(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
window.escapeRegExp = escapeRegExp;

// Utility functions for Gemini Translator & EPUB Studio

function sanitizeFilename(name) {
    if (!name) return "Unknown";
    return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").trim() || "Unknown";
}

const sanitize = sanitizeFilename;

// Defensive String Sanitization (Chimanew section 4.5 Parity)
// Rejects literal "null", "undefined", "N/A", or empty strings to prevent broken UI labels
function cleanLabel(val, fallback = '') {
    if (val === null || val === undefined) return fallback;
    const s = String(val).trim();
    if (!s || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined' || s.toUpperCase() === 'N/A' || s === 'None') {
        return fallback;
    }
    return s;
}
window.cleanLabel = cleanLabel;

function setSmartTitle(opfDoc, title) {
    let dcTitle = opfDoc.getElementsByTagName("dc:title")[0] || opfDoc.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "title")[0];
    if (dcTitle) {
        dcTitle.textContent = title;
    } else {
        const metadata = opfDoc.getElementsByTagName("metadata")[0];
        if (metadata) {
            const newTitle = opfDoc.createElementNS("http://purl.org/dc/elements/1.1/", "dc:title");
            newTitle.textContent = title;
            metadata.appendChild(newTitle);
        }
    }
}

function forceNewIdentifier(opfDoc) {
    let identifier = opfDoc.getElementsByTagName("dc:identifier")[0] || opfDoc.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "identifier")[0];
    const uuid = 'urn:uuid:' + crypto.randomUUID();
    
    if (identifier) {
        identifier.textContent = uuid;
    } else {
        const metadata = opfDoc.getElementsByTagName("metadata")[0];
        if (metadata) {
            const newId = opfDoc.createElementNS("http://purl.org/dc/elements/1.1/", "dc:identifier");
            newId.setAttribute("id", "uuid_id");
            newId.textContent = uuid;
            metadata.appendChild(newId);
        }
    }
}

// Activity Console Logger for EPUB Studio
function logMsg(msg) {
    const logEl = document.getElementById('status-log');
    if (logEl) {
        const div = document.createElement('div');
        div.className = "text-slate-300";
        div.textContent = `> ${msg}`;
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
    }
    console.log(`[EPUB Studio] ${msg}`);
}

// Global Toast Dispatcher
function showToast(msg, type = 'success') {
    // Dispatch custom event for React toast listener
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app-toast', { detail: { msg, type } }));
    }
}

// Export History Tracker
function addExportEntry(title, type, details) {
    try {
        const history = JSON.parse(localStorage.getItem('exportHistory') || '[]');
        history.unshift({
            id: Date.now().toString(36) + Math.random().toString(36).slice(2),
            title: title || 'Untitled Book',
            type: type || 'export',
            details: details || '',
            ts: new Date().toISOString()
        });
        localStorage.setItem('exportHistory', JSON.stringify(history.slice(0, 50)));
    } catch (e) {
        console.warn('Failed to save export history entry:', e);
    }
}



// Universal Native & Browser Blob Saver
async function saveUniversalBlob(blob, fileName, mimeType = 'application/epub+zip', openChooser = false, options = {}) {
    try {
        // 1. Native Android Bridge (Custom SAF Folder or Downloads)
        if (window.NativeBridge && window.NativeBridge.saveBlob) {
            const res = await window.NativeBridge.saveBlob(blob, fileName, mimeType, openChooser, options);
            const folderName = options?.folderPath || (options?.subDir ? options.subDir : 'Downloads');
            if (window.__setDownloadModal && !options?.suppressModal && !options?.skipSuccessModal) {
                window.__setDownloadModal({ fileName, path: res?.path || (folderName + '/' + fileName), mimeType });
            }
            if (typeof showToast === 'function') {
                showToast(`Saved "${fileName}"!`, 'success');
            }
            try {
                window.NativeBridge?.showCompletionNotification?.('File Saved!', `Saved "${fileName}".`);
            } catch(e) {}
            return res;
        }

        // 2. Browser Custom Directory Handle (if saved per novel)
        if (options?.dirHandle && typeof options.dirHandle.getFileHandle === 'function') {
            try {
                const fileHandle = await options.dirHandle.getFileHandle(fileName, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(blob);
                await writable.close();
                if (typeof showToast === 'function') {
                    showToast(`Saved "${fileName}" to ${options.folderPath || 'folder'}!`, 'success');
                }
                return;
            } catch (err) {
                console.warn('dirHandle write failed, falling back:', err);
            }
        }

        // 2. Desktop Browser Native File System Access API
        if (typeof window !== 'undefined' && window.showSaveFilePicker) {
            try {
                const ext = fileName.split('.').pop();
                const handle = await window.showSaveFilePicker({
                    suggestedName: fileName,
                    types: [{
                        description: `${ext.toUpperCase()} File`,
                        accept: { [mimeType]: ['.' + ext] }
                    }]
                });
                const writable = await handle.createWritable();
                await writable.write(blob);
                await writable.close();
                if (typeof showToast === 'function') {
                    showToast(`Saved "${fileName}"!`, 'success');
                }
                try {
                    window.NativeBridge?.showCompletionNotification?.('File Saved!', `Saved "${fileName}".`);
                } catch(e) {}
                return;
            } catch (err) {
                if (err.name === 'AbortError') return;
                console.warn('showSaveFilePicker fallback:', err);
            }
        }

        // 3. Standard Browser Blob Anchor Download
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
        }, 2000);
        if (typeof showToast === 'function') {
            showToast(` Downloading "${fileName}"...`, 'success');
        }
        try {
            window.NativeBridge?.showCompletionNotification?.('File Downloaded!', `Downloaded "${fileName}".`);
        } catch(e) {}
    } catch (e) {
        console.error('saveUniversalBlob failed:', e);
        if (typeof showToast === 'function') {
            showToast('Download error: ' + e.message, 'error');
        }
    }
}
window.saveUniversalBlob = saveUniversalBlob;
window.escapeXml = escapeXml;


// ── Semantic Title Decomposition & Heading Deduplication Utilities ──

function parseChapterTitleComponents(str) {
    if (!str) return { number: null, name: '', rawName: '', raw: '' };
    let s = String(str).trim();
    if (typeof decodeHtmlEntities === 'function') s = decodeHtmlEntities(s);

    // Strip BBCode tags (opening and closing: [center], [/center], [b], [/b], etc.)
    s = s.replace(/\[\/?(?:b|i|u|s|center|right|left)\]|\[\/?(?:color|size|font|align)(?:=[^\]]*)?\]/gi, '');
    // Strip HTML tags: <center>, </center>, <p...>, </p>, <b>, </b>, etc.
    s = s.replace(/<\/?[a-z0-9]+[^>]*>/gi, '');
    // Strip leading markdown headings: ###
    s = s.replace(/^#{1,6}\s+/, '');
    // Strip leading and trailing markdown formatting: **, *, __, _, ~~, `, etc.
    s = s.replace(/^[*_~`]+|[*_~`]+$/g, '').trim();

    // Strip volume / book / arc prefix if present (e.g. "Volume 1 Chapter 29", "Vol. 1 -", "Book 2")
    s = s.replace(/^(?:volume|vol\.?|book|v\.?)\s*\d+[\s:–—-]*(?:chapter|ch\.?|ep\.?|episode|part|section|act)?\s*\d*[\s:–—-]*/i, '');

    let number = null;
    let name = s;

    // 1. Chapter/Episode/Part prefix: "Chapter 29: Title", "Ch. 29 - Title", "Episode 29 Title"
    const prefixMatch = s.match(/^(?:chapter|ch\.?|ep\.?|episode|part|section|act)\s*(\d+|[ivxlcdm]+)[\s:–—.-]*(.*)$/i);
    if (prefixMatch) {
        number = prefixMatch[1];
        name = prefixMatch[2];
    } else {
        // 2. CJK chapter markers: "第29章 Title", "第29节 Title", "第29话 Title"
        const cjkMatch = s.match(/^第\s*([0-9零一二三四五六七八九十百千万]+)\s*[章回卷节篇话話][\s:–—.-]*(.*)$/i);
        if (cjkMatch) {
            number = cjkMatch[1];
            name = cjkMatch[2];
        } else {
            // 3. Numeric prefix: "29. Title", "29 - Title", "29: Title", "29 Title", "#29 Title", "# 29: Title"
            const numMatch = s.match(/^#?\s*(\d+)[\s:–—.-]+(.*)$/i);
            if (numMatch) {
                number = numMatch[1];
                name = numMatch[2];
            } else {
                // 4. Standalone chapter number/label: "Chapter 29", "Chapter 001", "29.", "#29", "29"
                const pureNumMatch = s.match(/^(?:(?:chapter|ch\.?|ep\.?|episode|part)\s*)?(\d+)\.?$/i);
                if (pureNumMatch) {
                    number = pureNumMatch[1];
                    name = '';
                }
            }
        }
    }

    const normName = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
    const numVal = number !== null ? parseInt(number, 10) : null;

    return {
        number: isNaN(numVal) ? (number ? String(number).toLowerCase() : null) : numVal,
        name: normName,
        rawName: name.trim(),
        raw: s
    };
}

function normalizeTextForComparison(str) {
    if (!str) return '';
    const parsed = parseChapterTitleComponents(str);
    return parsed.name;
}

function getWordStems(str) {
    if (!str) return [];
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'does', 'not', 'no', 'this', 'that']);
    return str
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .split(/\s+/)
        .filter(w => w.length > 1 && !stopWords.has(w))
        .map(w => w.length > 4 ? w.slice(0, 4) : w);
}

function isSimilarToTitle(candidate, title) {
    if (!candidate || !title) return false;
    const cNorm = normalizeTextForComparison(candidate);
    const tNorm = normalizeTextForComparison(title);
    if (!cNorm || !tNorm) return false;

    // Exact match
    if (cNorm === tNorm) return true;

    // Stem overlap
    const cStems = getWordStems(candidate);
    const tStems = getWordStems(title);
    if (cStems.length === 0 || tStems.length === 0) return false;

    const tSet = new Set(tStems);
    let common = 0;
    for (const stem of cStems) {
        if (tSet.has(stem)) common++;
    }

    const minLen = Math.min(cStems.length, tStems.length);
    const maxLen = Math.max(cStems.length, tStems.length);
    if (maxLen > minLen * 2.5 && maxLen > 6) return false;

    const ratio = common / minLen;
    return ratio >= 0.5 || (common >= 2 && minLen <= 4);
}

function isTitleEcho(line, title, originalTitle) {
    if (!line) return false;
    const cleanLine = line.trim();
    if (!cleanLine) return false;

    // Never strip illustrations or image tags at the beginning of a chapter
    if (/^!\[|^<img|^<div\b[^>]*class=["'][^"']*illustration/i.test(cleanLine)) {
        return false;
    }

    // Check special notes that must NEVER be stripped
    if (/^(?:author'?s?\s*note|translator'?s?\s*note|editor'?s?\s*note|t\/n|a\/n|synopsis|summary|foreword|preface|prologue|epilogue|afterword|interlude|warning|content\s*warning)\b/i.test(cleanLine.replace(/^#{1,6}\s*/, '').replace(/^(?:\[center\]|<center>|<p[^>]*>)\s*/i, '').trim())) {
        return false;
    }

    const headingMatch = cleanLine.match(/^(#{1,6})\s+(.+)$/);
    const isMarkdownHeading = Boolean(headingMatch);

    // If it is NOT a markdown heading, protect full prose sentences that end in period
    if (!isMarkdownHeading) {
        if (cleanLine.length > 140) return false;
        if (/[.!?]$/.test(cleanLine) && !/[.!?]$/.test(title || '')) {
            const cNorm = normalizeTextForComparison(cleanLine);
            const tNorm = normalizeTextForComparison(title);
            if (!cNorm || cNorm !== tNorm) return false;
        }
    }

    // 0. Template placeholder leak check e.g. "Chapter [number]: [Name]", "[number]: [Name]", "---Page End ---"
    if (/\[(?:number|\d+|name|title)\]/i.test(cleanLine) || /---\s*page\s*end\s*---/i.test(cleanLine)) {
        return true;
    }

    // 1. Semantic decomposition of line and chapter title
    const candParsed = parseChapterTitleComponents(cleanLine);
    const titleParsed = parseChapterTitleComponents(title);

    // 1a. Standalone chapter number/label matching chapter title number (e.g. "Chapter 001" or "29." vs "1. Good Morning Brother")
    if (!candParsed.name && candParsed.number !== null) {
        if (titleParsed.number !== null && candParsed.number === titleParsed.number) {
            return true;
        }
        // Standalone chapter label line without title text
        if (/^(?:(?:chapter|ch\.?|ep\.?|episode|part)\s*)?\d+\.?$/i.test(candParsed.raw)) {
            return true;
        }
    }

    // 1b. Exact normalized name match (e.g. "The Hunters and the Hunted" vs "29. The Hunters and the Hunted")
    if (candParsed.name && titleParsed.name && candParsed.name === titleParsed.name) {
        return true;
    }

    // 1c. Substring containment match for substantial names (>= 4 characters)
    if (candParsed.name && titleParsed.name && candParsed.name.length >= 4) {
        if (titleParsed.name.includes(candParsed.name) || candParsed.name.includes(titleParsed.name)) {
            return true;
        }
    }

    // 1d. Stem similarity match
    if (candParsed.name && titleParsed.name && isSimilarToTitle(candParsed.name, titleParsed.name)) {
        return true;
    }

    // 2. Direct match with original title (e.g. Japanese / Chinese source)
    if (originalTitle && originalTitle.trim()) {
        const origParsed = parseChapterTitleComponents(originalTitle);
        if (candParsed.name && origParsed.name) {
            if (candParsed.name === origParsed.name || candParsed.name.includes(origParsed.name) || origParsed.name.includes(candParsed.name)) {
                return true;
            }
        }
    }

    // 3. Standalone chapter heading patterns (e.g. "### Chapter 1", "Chapter 1: ...", "第1章")
    if (/^(?:第[0-9零一二三四五六七八九十百千万]+[章回卷节篇话話]|chapter\s*(?:\d+|\[(?:number|\d+)\])(?:\s*[:\-–—]\s*(?:\[(?:name|title)\]|.+))?|ch\.?\s*\d+|\[(?:chapter|number|name|title)\])/i.test(candParsed.raw)) {
        return true;
    }

    // 4. If it's an explicit markdown heading at the start of the chapter (< 120 chars)
    if (isMarkdownHeading && candParsed.raw.length < 120) {
        return true;
    }

    return false;
}

function stripLeadingTitleFromContent(content, title, originalTitle) {
    if (!content || typeof content !== 'string') return '';
    const lines = content.split(/\r?\n/);
    let startIdx = 0;

    while (startIdx < lines.length) {
        const line = lines[startIdx].trim();
        if (!line) {
            startIdx++;
            continue;
        }

        if (isTitleEcho(line, title, originalTitle)) {
            startIdx++;
            continue;
        }
        break;
    }

    return lines.slice(startIdx).join('\n').trim();
}

const NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    mdash: '\u2014', ndash: '\u2013', hellip: '\u2026',
    ldquo: '\u201c', rdquo: '\u201d', lsquo: '\u2018', rsquo: '\u2019',
    laquo: '\u00ab', raquo: '\u00bb', bull: '\u2022',
    cent: '\u00a2', pound: '\u00a3', yen: '\u00a5', euro: '\u20ac',
    copy: '\u00a9', reg: '\u00ae', deg: '\u00b0', plusmn: '\u00b1',
    times: '\u00d7', divide: '\u00f7'
};

function decodeHtmlEntities(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/&(?:#x([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z]+));/g, (match, hex, dec, named) => {
        if (hex) {
            const code = parseInt(hex, 16);
            return (code > 0 && code <= 0x10ffff) ? String.fromCodePoint(code) : match;
        }
        if (dec) {
            const code = parseInt(dec, 10);
            return (code > 0 && code <= 0x10ffff) ? String.fromCodePoint(code) : match;
        }
        if (named) {
            const lower = named.toLowerCase();
            if (NAMED_ENTITIES[lower]) return NAMED_ENTITIES[lower];
        }
        return match;
    });
}
window.decodeHtmlEntities = decodeHtmlEntities;

function stripHtml(str) {
    if (!str) return '';
    return decodeHtmlEntities(String(str).replace(/<[^>]+>/g, '')).trim();
}
window.stripHtml = stripHtml;

const AI_REFUSAL_PATTERNS = [
    /cannot provide a direct translation/i,
    /cannot provide a translation/i,
    /unable to provide a (?:direct )?translation/i,
    /not able to translate (?:this|the) (?:text|excerpt|work|passage|material)/i,
    /cannot translate this (?:text|passage|excerpt|work|chapter)/i,
    /verbatim excerpt from a copyrighted/i,
    /verbatim excerpt/i,
    /objective summary of the events/i,
    /offer an objective summary/i,
    /provide an objective summary/i,
    /fanfiction or novel content/i,
    /copyrighted (?:work|novel|text|content|material|book|story|fanfiction|piece|publication)/i,
    /copyright (?:restrictions|policy|infringement|reasons|concerns)/i,
    /(?:cannot|unable to) fulfill this request\s+(?:due to|because of|under|as it violates)/i,
    /as an ai language model/i,
    /(?:i'm sorry|i apologize),?\s*but i cannot\s+(?:translate|provide|generate|comply|fulfill|process)/i,
    /violates (?:our )?(?:content|safety|copyright) policy/i,
    /(?:as an ai|i am an ai|i'm an ai)[^.!?\n]*(?:cannot|unable|prohibited|policy|guideline|language model)/i
];

function isAiRefusal(text) {
    if (!text || typeof text !== 'string') return false;
    const t = text.trim();
    if (!t) return false;
    for (let i = 0; i < AI_REFUSAL_PATTERNS.length; i++) {
        if (AI_REFUSAL_PATTERNS[i].test(t)) return true;
    }
    return false;
}

function stripAiRefusalDisclaimers(text) {
    if (!text || typeof text !== 'string') return '';
    const paras = text.split(/\r?\n/);
    const kept = [];
    for (let i = 0; i < paras.length; i++) {
        const p = paras[i].trim();
        if (p && isAiRefusal(p)) {
            continue;
        }
        kept.push(paras[i]);
    }
    return kept.join('\n');
}

function cleanNovelProse(text) {
    if (!text || typeof text !== 'string') return '';
    // Strip any AI refusal / copyright disclaimers
    text = stripAiRefusalDisclaimers(text);
    // Mask out protected tokens (Markdown illustrations, HTML images, and raw URLs) so prose typography never corrupts them
    const placeholders = [];
    let t = text.replace(/(?:!\[[^\]]*\]\([^\)]+\)|<img\b[^>]*>|https?:\/\/[^\s<>"'()]+)/gi, (match) => {
        const ph = `__PROTECTED_TOKEN_${placeholders.length}__`;
        placeholders.push(match);
        return ph;
    });

    t = decodeHtmlEntities(t);
    t = t.replace(/\u00a0/g, ' ');
    // Clean standalone markdown italic sound effects like *Rip!*, *Crack!*, *Whoosh!*
    t = t.replace(/^(\s*)\*([A-Za-z0-9!?,.\s'-]{1,30})\*(\s*)$/gm, '$1$2$3');
    // Strip residual web navigation artifacts
    t = t.replace(/^\s*(?:Previous Chapter|Next Chapter|Table of Contents|Prev|Next|TOC|Back to Top|Share this:?|Like this:?|Related|Loading\.\.\.|Leave a (?:Reply|Comment)|Click here to .+)\s*$/gim, '');
    // Strip prompt template / placeholder hallucinations like "Chapter [number]: [Name]", "[number]: [Name]", etc.
    t = t.replace(/^\s*(?:#{1,6}\s*)?Chapter\s*\[(?:number|\d+)\](?:\s*[:\-–—]\s*\[(?:name|title)\])?\s*$/gim, '');
    t = t.replace(/^\s*(?:#{1,6}\s*)?\[(?:chapter|number)\](?:\s*[:\-–—]\s*\[(?:name|title)\])?\s*$/gim, '');
    t = t.replace(/^\s*(?:#{1,6}\s*)?\[(?:Chapter\s*Name|Chapter\s*Title|Name|Title)\]\s*$/gim, '');
    t = t.replace(/^\s*---\s*Page\s*End\s*---\s*$/gim, '');
    // Strip residual WordPress / Tumblr / social widget lines
    t = t.replace(/^\s*(?:Advertisements?|Sponsored|Share on (?:Facebook|Twitter|Reddit)|Follow us on .+|Join our Discord.+|Support (?:us|me) on .+|Donate .+|Patreon .+|Buy me a coffee.+)\s*$/gim, '');
    // Strip residual BBCode alignment and formatting tags that should not appear as raw text in prose
    t = t.replace(/\[\/?(?:b|i|u|s|color|size|font|align)[^\]]*\]/gi, '');
    t = t.replace(/(?<!\[center\][\s\S]*?)\[\/center\]/gi, '');
    t = t.replace(/\*{4,}/g, '**');
    t = t.replace(/\*\*&gt;\s*/g, '**').replace(/\*\*>\s*/g, '**');
    t = t.replace(/__&gt;\s*/g, '__').replace(/__>\s*/g, '__');
    // Strip orphaned HTML tags (preserve markdown ![]() and html img if needed)
    t = t.replace(/<\/?(?:div|span|br|a|script|style|iframe|button|input|form|nav|header|footer|aside|section|figure|figcaption)[^>]*>/gi, '');
    // Normalize double+ blank lines into single blank line
    t = t.replace(/\n{3,}/g, '\n\n');
    // Fix broken hyphenation from OCR/web scrape (e.g. "trans-\nlation" -> "translation")
    t = t.replace(/(\w)-\s*\n\s*(\w)/g, '$1$2');
    // Normalize straight quotes to smart quotes
    t = t.replace(/"([^"]*?)"/g, '\u201c$1\u201d');
    t = t.replace(/(\w)'(\w)/g, '$1\u2019$2');
    // Normalize dashes and ellipsis
    t = t.replace(/---?/g, '\u2014');
    t = t.replace(/\.{3,}/g, '\u2026');
    // Remove accidental whitespace after opening quotation marks and at line edges.
    t = t.replace(/([\u201c\u2018"])\s+(?=[A-Za-z])/g, '$1');
    t = t.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n');
    // Restore spaces lost when a model or chunk boundary joins sentences.
    t = t.replace(/([.!?\u2026]+)(["'\u201d\u2019)]?)(?=[A-Za-z])/g, '$1$2 ');

    // Restore protected tokens exactly as originally formatted
    placeholders.forEach((token, idx) => {
        t = t.replace(`__PROTECTED_TOKEN_${idx}__`, () => token);
    });

    return t.trim();
}

function cleanRawChapterTitle(title) {
    if (!title || typeof title !== 'string') return '';
    let s = title.trim();

    // 1. Strip trailing reader subtitle / word count / chapter count stats
    s = s.replace(/\s*Chapter\s*\d+\s*of\s*\d+.*$/i, '');
    s = s.replace(/\s*[·•\-]\s*~?[\d,]+\s*words.*$/i, '');

    // 2. Strip brackets that contain publication dates, revision tags, or timestamps:
    // e.g. (改：2026/10/05 06:01), （改稿：2026/02/01 12:00）, (2024/12/30), (改), （改稿）
    s = s.replace(/\s*[\(（][^()（）]*(?:\d{4}[年\/\-]|改|改稿|Edited|Updated)[^()（）]*[\)）]\s*$/gi, '');

    // 3. Strip trailing timestamp/date with optional revision tag (glued or space-separated):
    // e.g. 逆ソクラテス2024/12/30 08:00 (改：2026/10/05 06:01)
    s = s.replace(/([^\d\s])\s*\d{4}[年\/\-]\d{1,2}[月\/\-]\d{1,2}(?:日)?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*(?:[\(（][^()（）]*[\)）])?.*$/i, '$1');

    // 4. Strip standalone trailing dates
    s = s.replace(/\s*\d{4}[年\/\-]\d{1,2}[月\/\-]\d{1,2}(?:日)?(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?.*$/i, '');

    // 5. Strip any leftover revision tags
    s = s.replace(/\s*[\(（][^()（）]*(?:改|改稿|Edited|Updated)[^()（）]*[\)）]\s*$/gi, '');

    // 6. Strip any trailing unbalanced opening bracket
    s = s.replace(/\s*[\(（\[]\s*$/g, '');

    // 7. Strip common footnote / translation notes
    s = s.replace(/\s*(?:\[\d+\])?\s*[-—–]+\s*FOOTNOTES?\s*[-—–]+[\s\S]*/i, '');
    s = s.replace(/\s*\[\s*(?:TL|TN|Note|Translator'?s?\s*Note)[:\s][^\]]*\]\s*$/i, '');
    s = s.replace(/\s*\[[0-9¹²³⁴⁵⁶⁷⁸⁹]+\]\s*$/g, '');
    s = s.replace(/[¹²³⁴⁵⁶⁷⁸⁹]+$/g, '');
    s = s.replace(/^["'“”‘’](.*)["'“”‘’]$/, '$1');

    return s.trim() || title.trim();
}

function sanitizeChapterTitle(title) {
    return cleanRawChapterTitle(title);
}

window.cleanRawChapterTitle = cleanRawChapterTitle;
window.sanitizeChapterTitle = sanitizeChapterTitle;

// ═══════════════════════════════════════
// GLOBAL CONSTANTS
// ═══════════════════════════════════════
const MAX_PAYLOAD = 12000;
const PROMPT_OVERHEAD = 800;
const MAX_HISTORY = 20;
const DEFAULT_CONCURRENCY = 3;

// Site Recipe Constants
const SITE_RECIPE_SHARE_PREFIX = 'GTRECIPE1:';
const SITE_RECIPE_MAX_NEXT_HOPS = 5000;
const SITE_RECIPE_MAX_TOC_PAGES = 200;
const SITE_RECIPE_MAX_DELAY_MS = 10000;
const SITE_RECIPE_MIN_CONTENT_CHARS = 35;
const SITE_RECIPE_PREVIEW_CHARS = 1500;

const LANGUAGES = [
    'Auto-detect', 'English', 'Spanish', 'French', 'German', 'Italian', 'Portuguese',
    'Chinese (Simplified)', 'Chinese (Traditional)', 'Japanese', 'Korean', 'Russian',
    'Arabic', 'Hindi', 'Bengali', 'Urdu', 'Vietnamese', 'Turkish', 'Polish', 'Dutch',
    'Swedish', 'Norwegian', 'Danish', 'Finnish', 'Greek', 'Hebrew', 'Thai', 'Indonesian',
    'Malay', 'Filipino', 'Romanian', 'Hungarian', 'Czech', 'Slovak', 'Bulgarian',
    'Serbian', 'Croatian', 'Ukrainian', 'Lithuanian', 'Latvian', 'Estonian', 'Slovenian',
    'Catalan', 'Basque', 'Galician'
];
const TARGET_LANGUAGES = LANGUAGES.filter(l => l !== 'Auto-detect');

const DEEPL_LANG_MAP = {
    'English': 'EN', 'Spanish': 'ES', 'French': 'FR', 'German': 'DE', 'Italian': 'IT',
    'Portuguese': 'PT', 'Chinese (Simplified)': 'ZH', 'Chinese (Traditional)': 'ZH',
    'Japanese': 'JA', 'Korean': 'KO', 'Russian': 'RU', 'Arabic': 'AR', 'Hindi': 'HI',
    'Vietnamese': 'VI', 'Turkish': 'TR', 'Polish': 'PL', 'Dutch': 'NL', 'Swedish': 'SV',
    'Norwegian': 'NB', 'Danish': 'DA', 'Finnish': 'FI', 'Greek': 'EL', 'Hebrew': 'HE',
    'Indonesian': 'ID', 'Romanian': 'RO', 'Hungarian': 'HU', 'Czech': 'CS', 'Slovak': 'SK',
    'Bulgarian': 'BG', 'Serbian': 'SR', 'Croatian': 'HR', 'Ukrainian': 'UK', 'Lithuanian': 'LT',
    'Latvian': 'LV', 'Estonian': 'ET', 'Slovenian': 'SL'
};

const LIBRE_LANG_MAP = {
    'English': 'en', 'Spanish': 'es', 'French': 'fr', 'German': 'de', 'Italian': 'it',
    'Portuguese': 'pt', 'Chinese (Simplified)': 'zh', 'Chinese (Traditional)': 'zt',
    'Japanese': 'ja', 'Korean': 'ko', 'Russian': 'ru', 'Arabic': 'ar', 'Hindi': 'hi',
    'Vietnamese': 'vi', 'Turkish': 'tr', 'Polish': 'pl', 'Dutch': 'nl', 'Swedish': 'sv',
    'Norwegian': 'nb', 'Danish': 'da', 'Finnish': 'fi', 'Greek': 'el', 'Hebrew': 'he',
    'Indonesian': 'id', 'Filipino': 'tl', 'Romanian': 'ro', 'Hungarian': 'hu', 'Czech': 'cs',
    'Slovak': 'sk', 'Bulgarian': 'bg', 'Serbian': 'sr', 'Croatian': 'hr', 'Ukrainian': 'uk'
};

const DEFAULT_GEMINI_MODELS = [
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (Official Flagship · Fast & High Quota)' },
    { id: 'gemini-3.7-flash', name: 'Gemini 3.7 Flash (Flagship Hybrid & Fast)' },
    { id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash (Legacy Preview · 20 Req/Day Limit)' },
    { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash (Ultra Fast)' },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite (Highest Free Quota)' },
    { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite (High Quota & Fast)' },
    { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro (Deep Literary Reasoning)' },
    { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash (Preview)' }
];

const DEFAULT_DEEPSEEK_MODELS = [
    { id: 'deepseek-chat', name: 'DeepSeek V3 / V4 Chat (Ultra Fast & Cheap)' },
    { id: 'deepseek-reasoner', name: 'DeepSeek R1 / V4 Pro (Deep Reasoning)' }
];

// ═══════════════════════════════════════
// METRICS, MATH & STRING HELPERS
// ═══════════════════════════════════════
const estimateTokens = (text) => {
    if (!text) return 0;
    const cjkMatch = text.match(/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/g) || [];
    const nonCjk = text.replace(/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/g, '');
    const words = nonCjk.trim().split(/\s+/).filter(Boolean);
    return Math.ceil(cjkMatch.length * 1.2 + words.length * 1.3);
};

const estimateCost = (tokens, modelId = 'gemini-3.7-flash', provider = 'gemini') => {
    let perMillion = 0.075;
    if (provider === 'deepseek') {
        if (modelId === 'deepseek-reasoner') perMillion = 0.55;
        else perMillion = 0.14;
    } else {
        if (modelId.includes('3.1-pro') || modelId.includes('pro')) perMillion = 1.25;
        else if (modelId.includes('flash-lite') || modelId.includes('8b')) perMillion = 0.0375;
        else if (modelId.includes('3.7-flash') || modelId.includes('3.6-flash') || modelId.includes('3.5-flash') || modelId.includes('3-flash')) perMillion = 0.075;
    }
    return ((tokens / 1000000) * perMillion).toFixed(4);
};

const calculateRealCost = (promptTokens, outputTokens, modelId = 'gemini-3.7-flash', provider = 'gemini') => {
    let inPerM = 0.075;
    let outPerM = 0.30;
    if (provider === 'deepseek') {
        if (modelId === 'deepseek-reasoner') {
            inPerM = 0.55;
            outPerM = 2.19;
        } else {
            inPerM = 0.14;
            outPerM = 0.28;
        }
    } else {
        if (modelId.includes('3.1-pro') || modelId.includes('pro')) {
            inPerM = 1.25;
            outPerM = 5.00;
        } else if (modelId.includes('flash-lite') || modelId.includes('8b')) {
            inPerM = 0.0375;
            outPerM = 0.15;
        } else {
            inPerM = 0.075;
            outPerM = 0.30;
        }
    }
    const cost = ((promptTokens / 1000000) * inPerM) + ((outputTokens / 1000000) * outPerM);
    return cost < 0.0001 && cost > 0 ? '$0.0001' : `$${cost.toFixed(4)}`;
};

const formatDuration = (ms) => {
    if (!ms || ms <= 0) return '0.0s';
    const totalSec = ms / 1000;
    if (totalSec < 1) {
        return `${totalSec.toFixed(2)}s`;
    }
    if (totalSec < 60) {
        return `${totalSec.toFixed(1)}s`;
    }
    const totalMin = Math.floor(totalSec / 60);
    const remSec = Math.floor(totalSec % 60);
    if (totalMin < 60) {
        return `${totalMin}m ${remSec}s`;
    }
    const totalHours = Math.floor(totalMin / 60);
    const remMin = totalMin % 60;
    if (totalHours < 24) {
        return `${totalHours}h ${remMin}m ${remSec}s`;
    }
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return `${days}d ${remHours}h ${remMin}m`;
};

const wordCount = (t) => {
    if (!t) return 0;
    let count = 0;
    let inWord = false;
    for (let i = 0; i < t.length; i++) {
        const code = t.charCodeAt(i);
        if ((code >= 0x4e00 && code <= 0x9fa5) ||
            (code >= 0x3040 && code <= 0x30ff) ||
            (code >= 0xac00 && code <= 0xd7af)) {
            if (inWord) inWord = false;
            count++;
        } else if (
            (code >= 48 && code <= 57) ||
            (code >= 65 && code <= 90) ||
            (code >= 97 && code <= 122) ||
            code === 95 ||
            (code > 127 && /\w/.test(t[i]))
        ) {
            if (!inWord) {
                inWord = true;
                count++;
            }
        } else {
            inWord = false;
        }
    }
    return count;
};

const charCount = t => (t ? t.length : 0);
const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

const cleanText = t => {
    if (!t || typeof t !== 'string') return '';
    let c = t.replace(/\r\n|\r/g, '\n');
    c = c.replace(/[ \t]{2,}/g, ' ');
    c = c.replace(/(\n\s*){2,}/g, '\n\n');
    return c.trim();
};

const cleanTranslatedTitle = t => {
    if (!t || typeof t !== 'string') return '';
    return String(t)
        .replace(/\.[^/.]+$/, '')
        .replace(/\s*\((?:Translated|Translation)\)/gi, '')
        .replace(/\s*[-|]\s*Lnori\s*$/i, '')
        .trim();
};

const cleanChapterTitle = (t, novelTitle = '') => {
    if (!t) return '';
    let s = String(t).replace(/\s+/g, ' ').trim();
    // 0. Strip trailing NovelFire/reader word-count badges like "[ 1,234 words ]" or "(1234 words)"
    s = s.replace(/\s*[\[\(]\s*[\d,.]+\s*words?\s*[\]\)]\s*$/i, '').trim();

    // 1. Strip website branding suffixes (e.g., " - Novel Fire", " - Novelfire", " [Novel Fire]", etc.)
    const brandingRegex = /(?:[\(\[]\s*(?:Novel\s*Fire|Novelfire|Novel\s*Buddy|Novelbuddy|Light\s*Novel\s*Pub|Lightnovelpub|Wuxia\s*World|Wuxiaworld|Royal\s*Road|Royalroad|Lnori)\s*[\)\]]|\s*[-|–—:•~]\s*(?:Novel\s*Fire(?:\.net)?|Novelfire(?:\.net)?|Novel\s*Buddy(?:\.com|\.me)?|Novelbuddy(?:\.com|\.me)?|Light\s*Novel\s*Pub|Lightnovelpub|Lightnovelworld|Wuxia\s*World|Wuxiaworld|Royal\s*Road|Royalroad|Lnori(?:\.com)?|Read\s+Novel\s+Online|Read\s+Free\s+Novel|Free\s+Web\s+Novel|All\s*Novel\s*Updates)(?:\s*[-|–—:•~].*)?)$/i;
    s = s.replace(brandingRegex, '').trim();
    s = s.replace(/\s*[-|–—:•~]\s*$/, '').trim();

    // 2. Strip novel title prefix (handles both separator punctuation and whitespace-only concatenation from NovelFire H1)
    if (novelTitle) {
        const cleanNovel = String(novelTitle).replace(brandingRegex, '').replace(/\s+/g, ' ').trim();
        if (cleanNovel && cleanNovel.length > 2) {
            const normChars = (v) => String(v || '').replace(/[\u2018\u2019\u201C\u201D]/g, (ch) => (ch === '\u2018' || ch === '\u2019' ? "'" : '"'));
            const normS = normChars(s);
            const normN = normChars(cleanNovel);
            const escaped = normN.replace(/[\^$*+?.()|[\]{}\\]/g, '\\$&');
            const prefixRegex = new RegExp('^' + escaped + '(?:\\s*[-–—:|~]\\s*|\\s+(?=(?:Chapter|Ch\\.?|Episode|Ep\\.?|Part|Volume|Vol\\.?|Book|Act|Prologue|Epilogue|Interlude|Side\\s*Story)\\b))', 'i');
            const stripped = normS.replace(prefixRegex, '').trim();
            if (stripped) s = stripped;
        }
    }

    // 3. Strip generic novel name prefix before Chapter / Episode / Part / Volume / Prologue / Epilogue
    // e.g. "Example Novel - Chapter 221..." -> "Chapter 221..."
    const genericPrefix = /^.+?\s*[-–—:|~]\s*((?:Chapter|Ch\.?|Episode|Ep\.?|Part|Volume|Vol\.?|Book|Act|Prologue|Epilogue|Interlude|Side\s*Story)\b.*)$/i;
    const m = s.match(genericPrefix);
    if (m && m[1]) {
        // Protect "Volume X - Chapter Y" from losing the Volume component
        if (!/^(?:Volume|Vol\.?|Book)\s*\d+/i.test(s)) {
            s = m[1].trim();
        }
    }

    // 4. Collapse duplicated chapter numbers (e.g. "Chapter 1 - 1: Subtitle" or "Chapter 12 - Chapter 12: Subtitle")
    const dupMatch = s.match(/^(Chapter|Ch\.?|Episode|Ep\.?)\s*(\d+(?:\.\d+)?)\s*[-–—:|]\s*(?:(?:Chapter|Ch\.?|Episode|Ep\.?)\s*)?\2(?:\s*[-–—:|]\s*(.*))?$/i);
    if (dupMatch) {
        const labelWord = /^ep/i.test(dupMatch[1]) ? 'Episode' : 'Chapter';
        const sub = (dupMatch[3] || '').trim();
        s = sub ? `${labelWord} ${dupMatch[2]}: ${sub}` : `${labelWord} ${dupMatch[2]}`;
    }

    return s;
};

const normalizeTitleKey = t => cleanTranslatedTitle(t).toLowerCase();

const copyText = async t => {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(t);
    }
};

const generateJobId = (text, isFile = false) => {
    let hash = 0; const s = isFile ? text : (text ? text.substring(0, 1000) : '');
    for (let i = 0; i < s.length; i++) { hash = ((hash << 5) - hash) + s.charCodeAt(i); hash |= 0; }
    return `job_${Math.abs(hash)}`;
};

// ═══════════════════════════════════════
// NETWORKING & PARALLELISM
// ═══════════════════════════════════════
const fetchRetry = async (url, opts, retries = 3, timeoutMs = 75000) => {
    let delay = 1500;
    for (let i = 0; i < retries; i++) {
        if (opts?.signal?.aborted) {
            const err = new Error('Translation paused.');
            err.name = 'AbortError';
            throw err;
        }

        const attemptController = new AbortController();
        let timeoutId = setTimeout(() => {
            attemptController.abort(new Error(`Request timed out (${Math.round(timeoutMs / 1000)}s).`));
        }, timeoutMs);

        const onParentAbort = () => {
            clearTimeout(timeoutId);
            attemptController.abort(opts.signal?.reason || new Error('Translation paused.'));
        };

        if (opts?.signal) {
            opts.signal.addEventListener('abort', onParentAbort, { once: true });
        }

        try {
            const fetchOpts = { ...opts, signal: attemptController.signal };
            const r = await fetch(url, fetchOpts);
            clearTimeout(timeoutId);
            if (opts?.signal) opts.signal.removeEventListener('abort', onParentAbort);

            if (r.status === 429) {
                const errText = await r.text().catch(() => '');
                const err = new Error(`Rate limit (429): ${errText.substring(0, 150)}`);
                err.status = 429;
                throw err;
            }
            if (r.status >= 500 && i < retries - 1) {
                if (opts?.signal?.aborted) {
                    const err = new Error('Translation paused.');
                    err.name = 'AbortError';
                    throw err;
                }
                const msg = r.status === 503
                    ? `Google server high demand (503). Retrying in ${(delay / 1000).toFixed(1)}s... (${i + 1}/${retries})`
                    : `API Error ${r.status}. Retrying in ${(delay / 1000).toFixed(1)}s... (${i + 1}/${retries})`;
                console.warn(msg);

                await new Promise((resolve, reject) => {
                    const timer = setTimeout(resolve, delay);
                    if (opts?.signal) {
                        const onAbort = () => {
                            clearTimeout(timer);
                            const err = new Error('Translation paused.');
                            err.name = 'AbortError';
                            reject(err);
                        };
                        opts.signal.addEventListener('abort', onAbort, { once: true });
                    }
                });
                delay *= 1.5;
                continue;
            }
            return r;
        } catch (e) {
            clearTimeout(timeoutId);
            if (opts?.signal) opts.signal.removeEventListener('abort', onParentAbort);

            if (opts?.signal?.aborted || (e.name === 'AbortError' && opts?.signal?.aborted)) {
                const err = new Error('Translation paused.');
                err.name = 'AbortError';
                throw err;
            }

            if (e.status === 429 || (e.message || '').includes('429')) {
                throw e;
            }

            if (i === retries - 1) throw e;
            const msg = e.message?.includes('timed out')
                ? `Request timed out. Retrying in ${(delay / 1000).toFixed(1)}s... (${i + 1}/${retries})`
                : `Connection busy. Retrying in ${(delay / 1000).toFixed(1)}s... (${i + 1}/${retries})`;
            console.warn(msg);

            await new Promise((resolve, reject) => {
                const timer = setTimeout(resolve, delay);
                if (opts?.signal) {
                    const onAbort = () => {
                        clearTimeout(timer);
                        const err = new Error('Translation paused.');
                        err.name = 'AbortError';
                        reject(err);
                    };
                    opts.signal.addEventListener('abort', onAbort, { once: true });
                }
            });
            delay *= 1.5;
        }
    }
};

const batchParallel = async (items, fn, concurrency = 3, signal = null) => {
    if (!items || items.length === 0) return [];
    const results = new Array(items.length);
    let nextIndex = 0;
    let fatalError = null;
    const numWorkers = Math.max(1, Math.min(concurrency, items.length));

    const workers = Array.from({ length: numWorkers }, async (_, workerId) => {
        if (workerId > 0) {
            await new Promise(r => setTimeout(r, workerId * 350));
        }
        while (nextIndex < items.length) {
            if (signal?.aborted) {
                const err = new Error('Translation paused.');
                err.name = 'AbortError';
                throw err;
            }
            if (fatalError) {
                throw fatalError;
            }
            const currentIndex = nextIndex++;
            const item = items[currentIndex];
            try {
                const res = await fn(item, currentIndex, workerId);
                results[currentIndex] = res;
            } catch (err) {
                if (signal?.aborted || err.name === 'AbortError') throw err;
                const msg = err?.message || '';
                const isFatal = msg.includes('429') || msg.includes('quota') || msg.includes('billing') || msg.includes('Strict Model') || msg.includes('403') || msg.includes('denied access') || msg.includes('PERMISSION_DENIED');
                if (isFatal) {
                    fatalError = err;
                    throw err;
                }
                results[currentIndex] = { error: msg || 'Unknown error' };
            }
        }
    });

    await Promise.all(workers);
    return results;
};

const CHUNK_PAYLOAD_MAP = {
    turbo: 4500,
    large: 3800,
    medium: 2800,
    small: 1800
};

const splitChunks = (text, effectiveTermLength = 0, smartGlossary = false, preset = null) => {
    if (!text || typeof text !== 'string') return [];
    const activePreset = preset || (typeof localStorage !== 'undefined' ? localStorage.getItem('chunkSizePreset') : null) || 'turbo';
    const basePayload = CHUNK_PAYLOAD_MAP[activePreset] || 4500;
    const glossaryLen = typeof effectiveTermLength === 'number' ? effectiveTermLength : 0;
    const effectiveGlossaryLen = smartGlossary ? Math.min(glossaryLen, 1500) : glossaryLen;
    const promptOverhead = typeof PROMPT_OVERHEAD !== 'undefined' ? PROMPT_OVERHEAD : 800;
    let max = basePayload - Math.min(promptOverhead + effectiveGlossaryLen, 1800);
    if (max > 3500) max = 3500;
    if (max <= 0) max = 1800;
    const chunks = []; let rem = text;
    while (rem.length > 0) {
        if (rem.length <= max) { chunks.push(rem); break; }
        let sp = max;
        // Priority 1: Paragraph break (\n\n)
        let idx = rem.lastIndexOf('\n\n', max);
        if (idx !== -1 && idx >= max * 0.4) {
            sp = idx + 2;
        } else {
            // Priority 2: Single newline (\n)
            idx = rem.lastIndexOf('\n', max);
            if (idx !== -1 && idx >= max * 0.4) {
                sp = idx + 1;
            } else {
                // Priority 3: Sentence terminators
                const punctIndices = [
                    rem.lastIndexOf('。\n', max),
                    rem.lastIndexOf('。', max),
                    rem.lastIndexOf('！\n', max),
                    rem.lastIndexOf('！', max),
                    rem.lastIndexOf('？\n', max),
                    rem.lastIndexOf('？', max),
                    rem.lastIndexOf('”\n', max),
                    rem.lastIndexOf('”', max),
                    rem.lastIndexOf('…\n', max),
                    rem.lastIndexOf('…', max),
                    rem.lastIndexOf('.\n', max),
                    rem.lastIndexOf('.', max),
                    rem.lastIndexOf('!\n', max),
                    rem.lastIndexOf('!', max),
                    rem.lastIndexOf('?\n', max),
                    rem.lastIndexOf('?', max)
                ].filter(i => i >= max * 0.3);

                if (punctIndices.length > 0) {
                    sp = Math.max(...punctIndices) + 1;
                } else {
                    // Priority 4: Fallback to any newline or period in the first half rather than cutting mid-sentence
                    const anyPunct = [
                        rem.lastIndexOf('\n\n', max),
                        rem.lastIndexOf('\n', max),
                        rem.lastIndexOf('。', max),
                        rem.lastIndexOf('.', max)
                    ].filter(i => i > 0);
                    if (anyPunct.length > 0) {
                        sp = Math.max(...anyPunct) + 1;
                    }
                }
            }
        }
        if (sp <= 0) sp = max;
        chunks.push(rem.substring(0, sp));
        rem = rem.substring(sp);
    }
    return chunks;
};

// ═══════════════════════════════════════
// BACKGROUND WEB WORKER BRIDGE
// ═══════════════════════════════════════
let appWorker = null;
let workerMsgId = 0;
const workerCallbacks = new Map();

const initAppWorker = () => {
    try {
        if (typeof window !== 'undefined' && window.Worker && !appWorker) {
            appWorker = new Worker('./worker.js');
            appWorker.onmessage = (e) => {
                const { id, success, error, ...rest } = e.data || {};
                if (workerCallbacks.has(id)) {
                    const { resolve, reject } = workerCallbacks.get(id);
                    workerCallbacks.delete(id);
                    if (success) resolve(rest);
                    else reject(new Error(error || 'Worker operation failed'));
                }
            };
            appWorker.onerror = (err) => {
                console.warn('Worker error:', err);
            };
        }
    } catch (e) {
        console.warn('Web Worker not available, falling back seamlessly to main thread:', e);
    }
};

const callWorker = (type, payload) => {
    return new Promise((resolve, reject) => {
        try {
            if (!appWorker) initAppWorker();
            if (!appWorker) return resolve(null);
            const id = ++workerMsgId;
            workerCallbacks.set(id, { resolve, reject });
            appWorker.postMessage({ id, type, payload });
        } catch (e) {
            resolve(null);
        }
    });
};

// ═══════════════════════════════════════
// INFO TOOLTIP (Responsive & Touch-Friendly)
// ═══════════════════════════════════════
const InfoTooltip = ({ title, text, tip }) => {
    const ReactObj = (typeof window !== 'undefined' && window.React) || (typeof React !== 'undefined' ? React : null);
    if (!ReactObj) return null;
    const { useState, useEffect, useRef, createElement: h } = ReactObj;
    const ic = (typeof window !== 'undefined' && window.ic) || ((Icon, size, className) => h('span', { className }));
    const Info = (typeof window !== 'undefined' && window.Info) || 'Info';
    const X = (typeof window !== 'undefined' && window.X) || 'X';

    const [show, setShow] = useState(false);
    const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth < 640 : false);
    const [placement, setPlacement] = useState('top');
    const btnRef = useRef(null);

    useEffect(() => {
        const handleResize = () => setIsMobile(typeof window !== 'undefined' ? window.innerWidth < 640 : false);
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', handleResize, { passive: true });
            return () => window.removeEventListener('resize', handleResize);
        }
    }, []);

    const checkPlacement = () => {
        if (btnRef.current) {
            const rect = btnRef.current.getBoundingClientRect();
            if (rect.top < 240) {
                setPlacement('bottom');
            } else {
                setPlacement('top');
            }
        }
    };

    const handleOpen = () => {
        checkPlacement();
        setShow(true);
    };

    const isBottom = placement === 'bottom';

    return h('span', { className: 'relative inline-flex items-center ml-1' },
        h('button', {
            ref: btnRef,
            type: 'button',
            onClick: (e) => { e.preventDefault(); e.stopPropagation(); checkPlacement(); setShow(p => !p); },
            onMouseEnter: () => { if (!isMobile) handleOpen(); },
            onMouseLeave: () => { if (!isMobile) setShow(false); },
            className: 'text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 p-1 rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-indigo-500/40 min-w-[24px] min-h-[24px]',
            'aria-label': `${title} information`
        }, ic(Info, 14)),

        // Mobile Centered Modal Popover with Backdrop
        show && isMobile && h('div', {
            className: 'fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 animate-fade-in',
            onClick: (e) => { e.stopPropagation(); setShow(false); }
        },
            h('div', {
                className: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-5 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-sm max-h-[85vh] overflow-y-auto space-y-3 relative',
                onClick: (e) => e.stopPropagation()
            },
                h('div', { className: 'flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5' },
                    h('div', { className: 'font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-2 text-sm' },
                        ic(Info, 16),
                        title
                    ),
                    h('button', {
                        type: 'button',
                        onClick: () => setShow(false),
                        className: 'p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer',
                        'aria-label': 'Close info'
                    }, ic(X, 16))
                ),
                h('p', { className: 'text-slate-600 dark:text-slate-300 text-xs leading-relaxed' }, text),
                tip && h('div', { className: 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 p-2.5 rounded-xl text-[11px] text-indigo-800 dark:text-indigo-300' },
                    h('strong', { className: 'font-semibold text-indigo-900 dark:text-indigo-200' }, 'Tip: '), tip
                ),
                h('button', {
                    type: 'button',
                    onClick: () => setShow(false),
                    className: 'w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-all cursor-pointer'
                }, 'Got it')
            )
        ),

        // Desktop Sleek Popover
        show && !isMobile && h('div', {
            className: `absolute ${isBottom ? 'top-full mt-2' : 'bottom-full mb-2'} left-1/2 -translate-x-1/2 w-80 max-w-[calc(100vw-32px)] p-3.5 bg-slate-900 dark:bg-slate-900 text-white text-xs rounded-xl shadow-2xl border border-slate-700 z-50 transition-all pointer-events-none`
        },
            h('div', { className: 'font-bold text-indigo-300 mb-1 flex items-center gap-1.5' },
                ic(Info, 13),
                title
            ),
            h('p', { className: 'text-slate-200 leading-relaxed mb-1.5' }, text),
            tip && h('p', { className: 'text-slate-400 border-t border-slate-700 pt-1.5 text-[11px]' },
                h('strong', { className: 'text-indigo-300' }, 'Tip: '), tip
            )
        )
    );
};

window.decodeHtmlEntities = decodeHtmlEntities;
window.cleanNovelProse = cleanNovelProse;
window.sanitizeChapterTitle = sanitizeChapterTitle;

window.parseChapterTitleComponents = parseChapterTitleComponents;
window.normalizeTextForComparison = normalizeTextForComparison;
window.isSimilarToTitle = isSimilarToTitle;
window.isTitleEcho = isTitleEcho;
window.stripLeadingTitleFromContent = stripLeadingTitleFromContent;

window.sanitizeFilename = sanitizeFilename;
window.sanitize = sanitize;
window.setSmartTitle = setSmartTitle;
window.forceNewIdentifier = forceNewIdentifier;
window.logMsg = logMsg;
window.showToast = showToast;
window.addExportEntry = addExportEntry;
window.saveUniversalBlob = saveUniversalBlob;

window.DEFAULT_GEMINI_MODELS = DEFAULT_GEMINI_MODELS;
window.DEFAULT_DEEPSEEK_MODELS = DEFAULT_DEEPSEEK_MODELS;
window.LANGUAGES = LANGUAGES;
window.TARGET_LANGUAGES = TARGET_LANGUAGES;
window.DEEPL_LANG_MAP = DEEPL_LANG_MAP;
window.LIBRE_LANG_MAP = LIBRE_LANG_MAP;
window.MAX_PAYLOAD = MAX_PAYLOAD;
window.PROMPT_OVERHEAD = PROMPT_OVERHEAD;
window.MAX_HISTORY = MAX_HISTORY;
window.DEFAULT_CONCURRENCY = DEFAULT_CONCURRENCY;

window.SITE_RECIPE_SHARE_PREFIX = SITE_RECIPE_SHARE_PREFIX;
window.SITE_RECIPE_MAX_NEXT_HOPS = SITE_RECIPE_MAX_NEXT_HOPS;
window.SITE_RECIPE_MAX_TOC_PAGES = SITE_RECIPE_MAX_TOC_PAGES;
window.SITE_RECIPE_MAX_DELAY_MS = SITE_RECIPE_MAX_DELAY_MS;
window.SITE_RECIPE_MIN_CONTENT_CHARS = SITE_RECIPE_MIN_CONTENT_CHARS;
window.SITE_RECIPE_PREVIEW_CHARS = SITE_RECIPE_PREVIEW_CHARS;

window.estimateTokens = estimateTokens;
window.estimateCost = estimateCost;
window.calculateRealCost = calculateRealCost;
window.formatDuration = formatDuration;
window.wordCount = wordCount;
window.charCount = charCount;
window.genId = genId;
window.cleanText = cleanText;
window.cleanTranslatedTitle = cleanTranslatedTitle;
window.cleanChapterTitle = cleanChapterTitle;
window.normalizeTitleKey = normalizeTitleKey;
window.copyText = copyText;
window.generateJobId = generateJobId;
window.isAiRefusal = isAiRefusal;
window.stripAiRefusalDisclaimers = stripAiRefusalDisclaimers;
window.AI_REFUSAL_PATTERNS = AI_REFUSAL_PATTERNS;

// ═══════════════════════════════════════
// THUMBHASH DECODER & RESILIENT IMAGE FALLBACKS
// ═══════════════════════════════════════
const thumbHashToBytes = (str) => {
    if (!str || typeof str !== 'string') return new Uint8Array(0);
    const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
    const pad = (4 - (normalized.length % 4)) % 4;
    const binStr = (typeof atob === 'function')
        ? atob(normalized + "=".repeat(pad))
        : (typeof Buffer !== 'undefined' ? Buffer.from(normalized + "=".repeat(pad), 'base64').toString('binary') : '');
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    return bytes;
};

const thumbHashToRgba = (bytes, maxDim = 600) => {
    if (!bytes || bytes.length < 5) return { width: 0, height: 0, rgba: new Uint8Array(0) };
    const { PI, min, max, cos, round } = Math;
    const c = bytes[0] | bytes[1] << 8 | bytes[2] << 16;
    const l = bytes[3] | bytes[4] << 8;
    const s = (c & 63) / 63;
    const f = ((c >> 6) & 63) / 31.5 - 1;
    const u = ((c >> 12) & 63) / 31.5 - 1;
    const h = ((c >> 18) & 31) / 31;
    const d = c >> 23;
    const g = ((l >> 3) & 63) / 63;
    const i = ((l >> 9) & 63) / 63;
    const m = l >> 15;
    const y = max(3, m ? (d ? 5 : 7) : (7 & l));
    const b = max(3, m ? (7 & l) : (d ? 5 : 7));
    const A = d ? (15 & bytes[5]) / 15 : 1;
    const p = (bytes[5] >> 4) / 15;
    const w = d ? 6 : 5;
    let D = 0;
    const coeff = (nX, nY, scale) => {
        const out = [];
        for (let ay = 0; ay < nY; ay++) {
            for (let ax = ay ? 0 : 1; ax * nY < nX * (nY - ay); ax++) {
                out.push(((bytes[w + (D >> 1)] >> ((1 & D++) << 2) & 15) / 7.5 - 1) * scale);
            }
        }
        return out;
    };
    const L = coeff(y, b, h);
    const T = coeff(3, 3, 1.25 * g);
    const k = coeff(3, 3, 1.25 * i);
    const v = d && coeff(5, 5, p);
    const ratio = y / b;
    const I = round(ratio > 1 ? maxDim : maxDim * ratio);
    const R = round(ratio > 1 ? maxDim / ratio : maxDim);
    const rgba = new Uint8Array(I * R * 4);
    const nLX = max(y, d ? 5 : 3);
    const nLY = max(b, d ? 5 : 3);
    const fx = new Float32Array(I * nLX);
    const fy = new Float32Array(R * nLY);
    for (let x = 0; x < I; x++) {
        const ox = x * nLX;
        const px = PI / I * (x + 0.5);
        for (let j = 0; j < nLX; j++) fx[ox + j] = cos(px * j);
    }
    for (let yPos = 0; yPos < R; yPos++) {
        const oy = yPos * nLY;
        const py = PI / R * (yPos + 0.5);
        for (let j = 0; j < nLY; j++) fy[oy + j] = cos(py * j);
    }
    for (let yPos = 0, px = 0; yPos < R; yPos++) {
        const fyRow = yPos * nLY;
        for (let x = 0; x < I; x++, px += 4) {
            const fxRow = x * nLX;
            let lr = s, lg = f, lb = u, la = A;
            for (let j = 0, idx = 0; j < b; j++) {
                const fyVal = 2 * fy[fyRow + j];
                for (let kx = j ? 0 : 1; kx * b < y * (b - j); kx++, idx++) {
                    lr += L[idx] * fx[fxRow + kx] * fyVal;
                }
            }
            for (let j = 0, idx = 0; j < 3; j++) {
                const fyVal = 2 * fy[fyRow + j];
                for (let kx = j ? 0 : 1; kx < 3 - j; kx++, idx++) {
                    const fxVal = fx[fxRow + kx] * fyVal;
                    lg += T[idx] * fxVal;
                    lb += k[idx] * fxVal;
                }
            }
            if (d) {
                for (let j = 0, idx = 0; j < 5; j++) {
                    const fyVal = 2 * fy[fyRow + j];
                    for (let kx = j ? 0 : 1; kx < 5 - j; kx++, idx++) {
                        la += v[idx] * fx[fxRow + kx] * fyVal;
                    }
                }
            }
            const bCh = lr - (2 / 3) * lg;
            const rCh = (3 * lr - bCh + lb) / 2;
            const gCh = rCh - lb;
            rgba[px] = max(0, 255 * min(1, rCh));
            rgba[px + 1] = max(0, 255 * min(1, gCh));
            rgba[px + 2] = max(0, 255 * min(1, bCh));
            rgba[px + 3] = max(0, 255 * min(1, la));
        }
    }
    return { width: I, height: R, rgba };
};

const rgbaToBmp = (width, height, rgba) => {
    if (!rgba || width <= 0 || height <= 0) return null;
    const rowSize = Math.floor((24 * width + 31) / 32) * 4;
    const pixelArraySize = rowSize * height;
    const fileSize = 54 + pixelArraySize;
    const buf = new Uint8Array(fileSize);
    const view = new DataView(buf.buffer);

    // Bitmap file header (14 bytes)
    buf[0] = 0x42; // 'B'
    buf[1] = 0x4D; // 'M'
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 54, true); // Offset to image bits

    // DIB header (BITMAPINFOHEADER - 40 bytes)
    view.setUint32(14, 40, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true); // 24 bits per pixel (BGR)
    view.setUint32(30, 0, true);
    view.setUint32(34, pixelArraySize, true);

    for (let y = 0; y < height; y++) {
        const srcY = height - 1 - y;
        const rowOffset = 54 + y * rowSize;
        for (let x = 0; x < width; x++) {
            const srcIdx = (srcY * width + x) * 4;
            const dstIdx = rowOffset + x * 3;
            buf[dstIdx] = rgba[srcIdx + 2];     // B
            buf[dstIdx + 1] = rgba[srcIdx + 1]; // G
            buf[dstIdx + 2] = rgba[srcIdx];     // R
        }
    }
    return buf;
};

const rgbaToPng = (width, height, rgba) => {
    if (!rgba || width <= 0 || height <= 0) return null;
    const fflateLib = (typeof window !== 'undefined' && window.fflate) ? window.fflate : (typeof globalThis !== 'undefined' && globalThis.fflate ? globalThis.fflate : null);
    if (!fflateLib || typeof fflateLib.deflateSync !== 'function') return null;

    try {
        const crcTable = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            crcTable[n] = c;
        }
        const crc32 = (buf, offset, length) => {
            let c = 0xFFFFFFFF;
            for (let i = offset; i < offset + length; i++) {
                c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
            }
            return (c ^ 0xFFFFFFFF) >>> 0;
        };

        const lineSize = 1 + width * 4;
        const rawData = new Uint8Array(lineSize * height);
        for (let y = 0; y < height; y++) {
            const rawOffset = y * lineSize;
            rawData[rawOffset] = 0;
            const rgbaOffset = y * width * 4;
            rawData.set(rgba.subarray(rgbaOffset, rgbaOffset + width * 4), rawOffset + 1);
        }

        const idatData = fflateLib.deflateSync(rawData, { level: 6 });
        const totalLen = 8 + 25 + (12 + idatData.length) + 12;
        const png = new Uint8Array(totalLen);
        const view = new DataView(png.buffer);

        png.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 0);

        let pos = 8;
        view.setUint32(pos, 13);
        png.set([0x49, 0x48, 0x44, 0x52], pos + 4);
        view.setUint32(pos + 8, width);
        view.setUint32(pos + 12, height);
        png[pos + 16] = 8;
        png[pos + 17] = 6;
        png[pos + 18] = 0;
        png[pos + 19] = 0;
        png[pos + 20] = 0;
        view.setUint32(pos + 21, crc32(png, pos + 4, 17));
        pos += 25;

        view.setUint32(pos, idatData.length);
        png.set([0x49, 0x44, 0x41, 0x54], pos + 4);
        png.set(idatData, pos + 8);
        view.setUint32(pos + 8 + idatData.length, crc32(png, pos + 4, 4 + idatData.length));
        pos += 12 + idatData.length;

        view.setUint32(pos, 0);
        png.set([0x49, 0x45, 0x4E, 0x44], pos + 4);
        view.setUint32(pos + 8, crc32(png, pos + 4, 4));

        return png;
    } catch (_) {
        return null;
    }
};

const decodeThumbHashToBuffer = (hash, maxDim = 600) => {
    if (!hash || typeof hash !== 'string') return null;
    try {
        const bytes = thumbHashToBytes(hash);
        const { width, height, rgba } = thumbHashToRgba(bytes, maxDim);
        if (!rgba || width <= 0 || height <= 0) return null;

        // Browser canvas check
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    const imgData = ctx.createImageData(width, height);
                    imgData.data.set(rgba);
                    ctx.putImageData(imgData, 0, 0);
                    const dataUrl = canvas.toDataURL('image/png');
                    const b64 = dataUrl.split(',')[1];
                    if (b64) {
                        const binStr = (typeof atob === 'function')
                            ? atob(b64)
                            : (typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64').toString('binary') : '');
                        const ab = new ArrayBuffer(binStr.length);
                        const u8 = new Uint8Array(ab);
                        for (let i = 0; i < binStr.length; i++) u8[i] = binStr.charCodeAt(i);
                        return { ext: 'png', mime: 'image/png', buffer: ab, dataUrl };
                    }
                }
            } catch (_) {}
        }

        // Pure JS standard PNG fallback (100% compliant with EPUB readers)
        const png = rgbaToPng(width, height, rgba);
        if (png) {
            return { ext: 'png', mime: 'image/png', buffer: png.buffer };
        }

        // Standalone pure ArrayBuffer BMP fallback
        const bmp = rgbaToBmp(width, height, rgba);
        if (bmp) {
            return { ext: 'bmp', mime: 'image/bmp', buffer: bmp.buffer };
        }
    } catch (_) {}
    return null;
};

const thumbHashToDataUrl = (hash) => {
    if (!hash) return '';
    const decoded = decodeThumbHashToBuffer(hash);
    if (decoded && decoded.dataUrl) return decoded.dataUrl;
    if (decoded && decoded.buffer) {
        const bytes = new Uint8Array(decoded.buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const b64 = (typeof btoa === 'function')
            ? btoa(binary)
            : (typeof Buffer !== 'undefined' ? Buffer.from(binary, 'binary').toString('base64') : '');
        return `data:${decoded.mime};base64,${b64}`;
    }
    return '';
};

const stripInvisibleTrapsAndWatermarks = (textOrHtml) => {
    if (!textOrHtml || typeof textOrHtml !== 'string') return '';
    let str = textOrHtml;

    // 1. Remove Zero-Width and Hidden Unicode Characters
    str = str.replace(/[\u200B-\u200D\uFEFF\u2060\u00AD\u200E\u200F\u202A-\u202E\u2066-\u2069\u180E]/g, '');

    // 2. Strip Invisible Honeypot and Anti-Scraper DOM Elements (matching browser rendering)
    const invisibleCssPattern = /style=["'][^"']*(?:display:\s*none|visibility:\s*hidden|opacity:\s*0(?:\.0+)?(?!\d)|font-size:\s*0(?:px|pt|em|rem)?(?!\d)|font-size:\s*0?\.\d+px|line-height:\s*0(?:px)?|height:\s*0(?:px)?|max-height:\s*0(?:px)?|width:\s*0(?:px)?|max-width:\s*0(?:px)?|color:\s*(?:transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)|rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*0\s*\))|position:\s*absolute;\s*(?:left|top|right|bottom):\s*-\d{3,}px|(?:left|top|right|bottom):\s*-\d{4,}px|text-indent:\s*-\d{3,}px|clip:\s*rect\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)|clip-path:\s*inset\(\s*(?:50%|100%)\s*\)|transform:\s*scale\(\s*0\s*\))[^"']*["']/i;
    str = str.replace(new RegExp('<([a-z0-9]+)\\b[^>]*?' + invisibleCssPattern.source + '[^>]*?>[\\s\\S]*?<\\/\\1>', 'gi'), '');

    // 3. Strip Elements with Anti-Copy Decoy Classes or Attributes
    str = str.replace(/<([a-z0-9]+)\b[^>]*?class=["'][^"']*\b(?:sr-only|screen-reader-text|visually-hidden|anti-copy|decoy-text|hidden-text)\b[^"']*["'][^>]*?>[\s\S]*?<\/\1>/gi, '');
    str = str.replace(/<([a-z0-9]+)\b[^>]*?aria-hidden=["']true["'][^>]*?>[\s\S]*?<\/\1>/gi, (match) => {
        if (/<p\b|<span\b/i.test(match) && match.length > 25) return '';
        return match;
    });

    // 4. Strip Known Anti-Scraper Honeypot Paragraphs & Aggregator Stolen Content Warnings
    const watermarkKeywords = [
        /(?:This\s+story\s+has\s+been\s+(?:unlawfully\s+)?(?:stolen|taken|lifted|copied)|This\s+novel\s+is\s+published\s+on\s+Royal\s+Road|Report\s+any\s+appearances\s+on\s+Amazon|Support\s+the\s+author\s+by\s+reading\s+on\s+Royal\s+Road|If\s+you\s+(?:find|encounter|are\s+reading)\s+this\s+story\s+on\s+Amazon|unlawfully\s+lifted\s+without\s+the\s+author's\s+consent)/i,
        /(?:Visit\s+[a-z0-9.-]+\s+for\s+(?:the\s+)?earliest|Read\s+(?:light\s+)?novel\s+at\s+[a-z0-9.-]+|Read\s+latest\s+chapters\s+at\s+[a-z0-9.-]+|Original\s+source:\s+[a-z0-9.-]+)/i,
        /(?:If\s+you\s+find\s+any\s+errors\s*\([^)]*broken\s+links[^)]*\)|Please\s+let\s+us\s+know\s+about\s+it\s+so\s+that\s+we\s+can\s+fix\s+it)/i,
        /(?:Please\s+support\s+(?:the\s+)?translator\s+on\s+(?:Patreon|Ko-fi|PayPal)|Become\s+a\s+patron\s+to\s+read\s+advance\s+chapters)/i,
        /^\s*(?:Previous\s+Chapter\s*\|\s*Next\s+Chapter|Prev\s*\|\s*Next|<<\s*Previous\s*\|\s*Next\s*>>)\s*$/i
    ];
    str = str.replace(/<([a-z0-9]+)\b[^>]*>([\s\S]*?)<\/\1>/gi, (match, tag, inner) => {
        if (['p', 'div', 'span', 'blockquote', 'section'].includes(tag.toLowerCase())) {
            const textOnly = inner.replace(/<[^>]+>/g, '').trim();
            for (const kw of watermarkKeywords) {
                if (kw.test(textOnly)) return '';
            }
        }
        return match;
    });

    // 5. Normalization of Obfuscated Cyrillic Lookalikes (Homoglyph replacement inside Latin words)
    const cyrillicToLatinMap = {
        '\u0430': 'a', '\u0435': 'e', '\u043E': 'o', '\u0440': 'p', '\u0441': 'c', '\u0443': 'y', '\u0445': 'x', '\u0456': 'i',
        '\u0410': 'A', '\u0412': 'B', '\u0415': 'E', '\u041A': 'K', '\u041C': 'M', '\u041D': 'H', '\u041E': 'O', '\u0420': 'P',
        '\u0421': 'C', '\u0422': 'T', '\u0425': 'X'
    };
    const cyrillicChars = Object.keys(cyrillicToLatinMap).join('');
    const homoglyphRegex = new RegExp('([a-zA-Z])([' + cyrillicChars + '])|([' + cyrillicChars + '])([a-zA-Z])', 'g');
    str = str.replace(homoglyphRegex, (match, p1, p2, p3, p4) => {
        if (p1 && p2) return p1 + (cyrillicToLatinMap[p2] || p2);
        if (p3 && p4) return (cyrillicToLatinMap[p3] || p3) + p4;
        return match;
    });

    return str;
};

window.thumbHashToBytes = thumbHashToBytes;
window.thumbHashToRgba = thumbHashToRgba;
window.rgbaToBmp = rgbaToBmp;
window.rgbaToPng = rgbaToPng;
window.decodeThumbHashToBuffer = decodeThumbHashToBuffer;
window.thumbHashToDataUrl = thumbHashToDataUrl;
window.stripInvisibleTrapsAndWatermarks = stripInvisibleTrapsAndWatermarks;

window.fetchRetry = fetchRetry;
window.batchParallel = batchParallel;
window.CHUNK_PAYLOAD_MAP = CHUNK_PAYLOAD_MAP;
window.splitChunks = splitChunks;

window.initAppWorker = initAppWorker;
window.callWorker = callWorker;

window.InfoTooltip = InfoTooltip;

// --- Central Safe DOM Query Helpers (Supports jQuery/Cheerio pseudos like :contains, :has, :eq) ---
const _warnedSelectors = new Set();

function splitTopLevelCommas(selector) {
    const parts = [];
    let current = '';
    let parenDepth = 0;
    let bracketDepth = 0;
    let inQuote = null;

    for (let i = 0; i < selector.length; i++) {
        const char = selector[i];
        if (inQuote) {
            current += char;
            if (char === inQuote && selector[i - 1] !== '\\') {
                inQuote = null;
            }
        } else if (char === '"' || char === "'") {
            inQuote = char;
            current += char;
        } else if (char === '(') {
            parenDepth++;
            current += char;
        } else if (char === ')') {
            if (parenDepth > 0) parenDepth--;
            current += char;
        } else if (char === '[') {
            bracketDepth++;
            current += char;
        } else if (char === ']') {
            if (bracketDepth > 0) bracketDepth--;
            current += char;
        } else if (char === ',' && parenDepth === 0 && bracketDepth === 0) {
            if (current.trim()) parts.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}

function findFirstNonNativePseudo(part) {
    let parenDepth = 0;
    let bracketDepth = 0;
    let inQuote = null;

    for (let i = 0; i < part.length; i++) {
        const char = part[i];
        if (inQuote) {
            if (char === inQuote && part[i - 1] !== '\\') inQuote = null;
            continue;
        }
        if (char === '"' || char === "'") {
            inQuote = char;
            continue;
        }
        if (char === '(') {
            parenDepth++;
            continue;
        }
        if (char === ')') {
            if (parenDepth > 0) parenDepth--;
            continue;
        }
        if (char === '[') {
            bracketDepth++;
            continue;
        }
        if (char === ']') {
            if (bracketDepth > 0) bracketDepth--;
            continue;
        }

        if (parenDepth === 0 && bracketDepth === 0 && char === ':') {
            const sub = part.slice(i);
            const containsMatch = sub.match(/^:contains\(/i);
            const hasMatch = sub.match(/^:has\(/i);
            const eqMatch = sub.match(/^:eq\(/i);
            const gtMatch = sub.match(/^:gt\(/i);
            const ltMatch = sub.match(/^:lt\(/i);
            const firstMatch = sub.match(/^:first(?![a-zA-Z0-9_\-])/i);
            const lastMatch = sub.match(/^:last(?![a-zA-Z0-9_\-])/i);

            if (containsMatch || hasMatch || eqMatch || gtMatch || ltMatch) {
                const pseudoType = containsMatch ? 'contains' :
                                   hasMatch ? 'has' :
                                   eqMatch ? 'eq' :
                                   gtMatch ? 'gt' : 'lt';
                const parenAt = i + (containsMatch ? 9 : (hasMatch ? 4 : 3));
                let depth = 1;
                let closeAt = -1;
                let argQuote = null;
                for (let j = parenAt + 1; j < part.length; j++) {
                    const c = part[j];
                    if (argQuote) {
                        if (c === argQuote && part[j - 1] !== '\\') argQuote = null;
                        continue;
                    }
                    if (c === '"' || c === "'") {
                        argQuote = c;
                        continue;
                    }
                    if (c === '(') depth++;
                    else if (c === ')') {
                        depth--;
                        if (depth === 0) {
                            closeAt = j;
                            break;
                        }
                    }
                }
                if (closeAt !== -1) {
                    const head = part.slice(0, i);
                    let rawArg = part.slice(parenAt + 1, closeAt).trim();
                    if ((rawArg.startsWith('"') && rawArg.endsWith('"')) ||
                        (rawArg.startsWith("'") && rawArg.endsWith("'"))) {
                        rawArg = rawArg.slice(1, -1);
                    }
                    const tail = part.slice(closeAt + 1);
                    return { type: pseudoType, head, arg: rawArg, tail };
                }
            } else if (firstMatch || lastMatch) {
                const pseudoType = firstMatch ? 'first' : 'last';
                const len = firstMatch ? 6 : 5;
                const head = part.slice(0, i);
                let tail = part.slice(i + len);
                if (tail.startsWith('()')) tail = tail.slice(2);
                return { type: pseudoType, head, arg: pseudoType === 'first' ? '0' : '-1', tail };
            }
        }
    }
    return null;
}

function sortDocumentOrder(nodes) {
    if (!nodes || nodes.length <= 1) return nodes;
    const FOLLOWING = (typeof Node !== 'undefined' && Node.DOCUMENT_POSITION_FOLLOWING) || 4;
    return nodes.slice().sort((a, b) => {
        if (a === b) return 0;
        if (!a.compareDocumentPosition) return 0;
        const pos = a.compareDocumentPosition(b);
        return (pos & FOLLOWING) ? -1 : 1;
    });
}

function safeMatches(el, selector) {
    if (!el || !selector || typeof selector !== 'string') return false;
    try {
        const matchesFn = el.matches || el.webkitMatchesSelector || el.mozMatchesSelector || el.msMatchesSelector;
        if (matchesFn) {
            return matchesFn.call(el, selector);
        }
    } catch (_) {}
    try {
        const root = el.ownerDocument || (el.getRootNode ? el.getRootNode() : null) || el;
        if (root) {
            return safeQuerySelectorAll(root, selector).includes(el);
        }
    } catch (_) {}
    return false;
}

function evaluateSinglePart(root, part) {
    if (!part || !part.trim()) return [];
    const trimmed = part.trim();

    const pseudo = findFirstNonNativePseudo(trimmed);
    if (!pseudo) {
        try {
            return Array.from(root.querySelectorAll(trimmed));
        } catch (_) {
            return [];
        }
    }

    const { type, head, arg, tail } = pseudo;

    let base = [];
    if (head && head.trim()) {
        base = safeQuerySelectorAll(root, head.trim());
    } else {
        try {
            base = Array.from(root.querySelectorAll('*'));
        } catch (_) {
            base = [];
        }
    }

    let filtered = [];
    if (type === 'contains') {
        filtered = base.filter(el => (el.textContent || '').includes(arg));
    } else if (type === 'has') {
        filtered = base.filter(el => safeQuerySelectorAll(el, arg).length > 0);
    } else if (type === 'eq' || type === 'first' || type === 'last') {
        const n = parseInt(arg, 10) || 0;
        const idx = n >= 0 ? n : base.length + n;
        filtered = (idx >= 0 && idx < base.length) ? [base[idx]] : [];
    } else if (type === 'gt') {
        const n = parseInt(arg, 10) || 0;
        filtered = base.slice(n + 1);
    } else if (type === 'lt') {
        const n = parseInt(arg, 10) || 0;
        filtered = base.slice(0, Math.max(0, n));
    } else {
        filtered = base;
    }

    if (!tail || !tail.trim()) {
        return filtered;
    }

    const trimmedTail = tail.trim();
    if (/^\s+/.test(tail)) {
        const results = [];
        for (const el of filtered) {
            const sub = safeQuerySelectorAll(el, trimmedTail);
            for (const s of sub) {
                if (!results.includes(s)) results.push(s);
            }
        }
        return results;
    } else if (tail.startsWith('>') || /^\s*>/.test(tail)) {
        const childSel = trimmedTail.replace(/^>\s*/, '');
        const results = [];
        for (const el of filtered) {
            let childMatches = [];
            try {
                childMatches = Array.from(el.querySelectorAll(':scope > ' + childSel));
            } catch (_) {
                if (el.children) {
                    for (let c = 0; c < el.children.length; c++) {
                        const child = el.children[c];
                        if (safeMatches(child, childSel)) {
                            childMatches.push(child);
                        }
                    }
                }
            }
            for (const cm of childMatches) {
                if (!results.includes(cm)) results.push(cm);
            }
        }
        return results;
    } else {
        return filtered.filter(el => safeMatches(el, trimmedTail));
    }
}

function safeQuerySelectorAll(root, selector) {
    if (!root || !selector || typeof selector !== 'string') return [];
    try {
        const trimmed = selector.trim();
        if (!trimmed) return [];

        const parts = splitTopLevelCommas(trimmed);
        if (parts.length > 1) {
            const combined = [];
            for (const part of parts) {
                const res = evaluateSinglePart(root, part);
                for (const el of res) {
                    if (!combined.includes(el)) combined.push(el);
                }
            }
            return sortDocumentOrder(combined);
        } else {
            return evaluateSinglePart(root, parts[0] || trimmed);
        }
    } catch (err) {
        if (!_warnedSelectors.has(selector)) {
            _warnedSelectors.add(selector);
            try {
                if (typeof window !== 'undefined' && window.AppLogger && typeof window.AppLogger.warn === 'function') {
                    window.AppLogger.warn('[safeQuery] invalid selector: ' + selector, err);
                }
            } catch (_) {}
        }
        return [];
    }
}

function safeQuerySelector(root, selector) {
    const list = safeQuerySelectorAll(root, selector);
    return list.length > 0 ? list[0] : null;
}

window.safeQuerySelectorAll = safeQuerySelectorAll;
window.safeQuerySelector = safeQuerySelector;
window.safeMatches = safeMatches;

/**
 * Multi-language untranslated prose detector with target language awareness
 * Catches CJK, Hangul, Cyrillic, Thai, Arabic, Vietnamese, Latin-to-Latin duplicates, and [Error:] tags.
 */
function hasUntranslatedOrError(p, sourceP, targetLanguage = 'English') {
    if (!p || typeof p !== 'string') return false;
    if (/\[Error:.*?\]/i.test(p)) return true;
    if (isAiRefusal(p)) return true;

    const trimmedP = p.trim();
    // Compare against raw source paragraph (catches Latin-to-Latin languages like Spanish, French, German)
    if (sourceP && typeof sourceP === 'string') {
        const trimmedSrc = sourceP.trim();
        if (trimmedP === trimmedSrc && trimmedP.length > 3) return true;
    }

    // Script checks guarded by targetLanguage (prevents falsely flagging translated prose)
    if (!/^(?:Japanese|Chinese)/i.test(targetLanguage) && /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(p)) return true;
    if (!/^Korean/i.test(targetLanguage) && /[\uac00-\ud7af]/.test(p)) return true;
    if (!/^(?:Russian|Ukrainian|Bulgarian|Serbian|Cyrillic)/i.test(targetLanguage) && /[\u0400-\u04ff]/.test(p)) return true;
    if (!/^Thai/i.test(targetLanguage) && /[\u0e00-\u0e7f]/.test(p)) return true;
    if (!/^Arabic/i.test(targetLanguage) && /[\u0600-\u06ff]/.test(p)) return true;
    if (!/^Vietnamese/i.test(targetLanguage) && /[\u1ea0-\u1ef9]/.test(p)) return true;

    return false;
}
window.hasUntranslatedOrError = hasUntranslatedOrError;

/**
 * Strips markdown code blocks, conversational introductions, and trailing translator notes from healed prose,
 * while normalizing internal line breaks to preserve paragraph array alignment.
 */
function cleanHealedProse(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let text = raw.trim();

    // 1. Strip markdown code fences
    text = text.replace(/^```[a-zA-Z]*\r?\n?/gm, '').replace(/\r?\n?```$/gm, '').trim();

    // 2. Strip AI conversational introductions
    text = text.replace(/^(?:Here(?:\s+is|\s+'s)?(?:\s+the)?\s+(?:translation|healed\s+text|healed\s+prose|output)[\s\S]*?:\s*\r?\n?)+/i, '');
    text = text.replace(/^(?:Translation|Healed\s+prose|Result|Output)\s*:\s*\r?\n?/i, '');

    // 3. Strip trailing commentary or notes
    text = text.replace(/\r?\n\r?\n(?:Note|Notes|Translator's\s+Note|TL\s+Note)\s*:[\s\S]*$/i, '');

    // 4. Normalize internal newlines to spaces so paragraph array alignment is preserved
    text = text.replace(/\r?\n+/g, ' ').trim();

    return text;
}
window.cleanHealedProse = cleanHealedProse;

/**
 * Three-tier settings resolution helper: chapterOverride -> novelSettings -> localStorage -> fallback
 */
function resolveSetting(novelSettings, key, fallback) {
    if (novelSettings && novelSettings[key] !== undefined && novelSettings[key] !== null) {
        return novelSettings[key];
    }
    if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(key);
        if (stored !== null && stored !== undefined) return stored;
    }
    return fallback;
}
window.resolveSetting = resolveSetting;

/**
 * Provider-specific model fallback mapping to prevent cross-provider 404s
 */
function getProviderFallbackModel(provider, currentModel) {
    const prov = (provider || 'gemini').toLowerCase();
    if (prov === 'deepseek') {
        return 'deepseek-chat';
    }
    if (prov === 'openai') {
        return 'gpt-4o-mini';
    }
    if (prov === 'anthropic' || prov === 'claude') {
        return 'claude-3-5-haiku-20241022';
    }
    if (prov === 'deepl' || prov === 'libretranslate') {
        return 'default';
    }
    return (currentModel === 'gemini-3.8-flash') ? 'gemini-3.7-flash' : 'gemini-3.8-flash';
}
window.getProviderFallbackModel = getProviderFallbackModel;

/**
 * Robust HTML entity decoder supporting decimal, hex, and standard entities
 */
function decodeEntities(str) {
    if (!str) return '';
    if (typeof window !== 'undefined' && window.he && typeof window.he.decode === 'function') {
        try { return window.he.decode(String(str)); } catch(_) {}
    }
    return String(str)
        .replace(/&#(\d+);/g, (_, dec) => {
            const code = parseInt(dec, 10);
            if (code === 8216) return "‘";
            if (code === 8217) return "’";
            if (code === 8220) return "“";
            if (code === 8221) return "”";
            if (code === 8211) return "–";
            if (code === 8212) return "—";
            if (code === 8230) return "…";
            try { return String.fromCharCode(code); } catch(e) { return _; }
        })
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&apos;|&#039;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ');
}
window.decodeEntities = decodeEntities;

/**
 * Intelligent pronoun swapper preserving reflexives and possessives
 */
function swapPronouns(text) {
    if (!text || typeof text !== 'string') return text;
    const nonPossessiveFollowers = /^(?:and|or|but|so|yet|that|which|who|whom|with|for|to|in|on|at|from|by|as|if|because|when|while|though|then|than|after|before|into|through|over|under|out|up|down|off|away|back|again|too|also|either|neither|now|here|there|not|is|was|are|were|has|had|have|did|does|do)\b/i;

    let s = text
        .replace(/\bhimself\b/g, '___TEMP_HERSELF___')
        .replace(/\bHimself\b/g, '___TEMP_HERSELF_CAP___')
        .replace(/\bherself\b/g, 'himself')
        .replace(/\bHerself\b/g, 'Himself')
        .replace(/\bhers\b/g, '___TEMP_HIS_ABS___')
        .replace(/\bHers\b/g, '___TEMP_HIS_ABS_CAP___');

    s = s
        .replace(/\bhe\b/g, '___TEMP_SHE___')
        .replace(/\bHe\b/g, '___TEMP_SHE_CAP___')
        .replace(/\bshe\b/g, 'he')
        .replace(/\bShe\b/g, 'He')
        .replace(/\bhis\b/g, '___TEMP_HER_POSS___')
        .replace(/\bHis\b/g, '___TEMP_HER_POSS_CAP___')
        .replace(/\bhim\b/g, '___TEMP_HER_OBJ___')
        .replace(/\bHim\b/g, '___TEMP_HER_OBJ_CAP___');

    s = s.replace(/\b(her|Her)\b(\s+)?([a-zA-Z]+)?/g, (match, herWord, space, nextWord) => {
        const isCap = herWord === 'Her';
        if (!nextWord || nonPossessiveFollowers.test(nextWord)) {
            return (isCap ? 'Him' : 'him') + (space || '') + (nextWord || '');
        } else {
            return (isCap ? 'His' : 'his') + (space || '') + (nextWord || '');
        }
    });

    s = s
        .replace(/___TEMP_HERSELF___/g, 'herself')
        .replace(/___TEMP_HERSELF_CAP___/g, 'Herself')
        .replace(/___TEMP_HIS_ABS___/g, 'his')
        .replace(/___TEMP_HIS_ABS_CAP___/g, 'His')
        .replace(/___TEMP_SHE___/g, 'she')
        .replace(/___TEMP_SHE_CAP___/g, 'She')
        .replace(/___TEMP_HER_POSS___/g, 'her')
        .replace(/___TEMP_HER_POSS_CAP___/g, 'Her')
        .replace(/___TEMP_HER_OBJ___/g, 'her')
        .replace(/___TEMP_HER_OBJ_CAP___/g, 'Her');

    return s;
}

function getSafeImageFallbackUrl(src) {
    if (!src || typeof src !== 'string') return '';
    let clean = src.trim();
    if (clean.startsWith('data:') || clean.startsWith('blob:')) return clean;

    // Upgrade http to https to avoid Mixed Content blocking in WebView
    if (clean.startsWith('http://') && !/^http:\/\/(?:localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(clean)) {
        clean = clean.replace(/^http:\/\//i, 'https://');
    }

    // Return cached native blob if available
    if (typeof window !== 'undefined' && window._nativeImageBlobCache && window._nativeImageBlobCache.has(clean)) {
        const cachedUrl = window._nativeImageBlobCache.get(clean);
        window._nativeImageBlobCache.delete(clean);
        window._nativeImageBlobCache.set(clean, cachedUrl);
        return cachedUrl;
    }

    // Known hotlink-protected image hosts that return 403 on direct browser <img> tags
    if (/(?:mitemin\.net|eparet\.net|syosetu\.com|syosetu\.org|hameln|pixiv\.net|pximg\.net)/i.test(clean)) {
        const noProto = clean.replace(/^https?:\/\//i, '');
        return `https://images.weserv.nl/?url=${encodeURIComponent(noProto)}`;
    }
    return clean;
}

function handleImageErrorFallback(e, originalSrc) {
    if (!e || !e.target) return;
    const img = e.target;
    let raw = (originalSrc || img.src || '').trim();
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return;

    if (raw.startsWith('http://') && !/^http:\/\/(?:localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(raw)) {
        raw = raw.replace(/^http:\/\//i, 'https://');
    }

    // TIER 0: Native Bridge Direct Download (Zero CORS / Native TLS & Cookies on Android)
    if (typeof window !== 'undefined' && window.NativeBridge && typeof window.NativeBridge.downloadBinary === 'function' && !img.dataset.nativeBridgeTried) {
        img.dataset.nativeBridgeTried = '1';
        if (!window._nativeImageBlobCache) window._nativeImageBlobCache = new Map();
        if (window._nativeImageBlobCache.has(raw)) {
            const cachedUrl = window._nativeImageBlobCache.get(raw);
            window._nativeImageBlobCache.delete(raw);
            window._nativeImageBlobCache.set(raw, cachedUrl);
            img.src = cachedUrl;
            return;
        }

        let referer = '';
        try { referer = new URL(raw).origin + '/'; } catch (_) {}
        window.NativeBridge.downloadBinary(raw, { referer }).then(buf => {
            if (buf && buf.byteLength > 200) {
                let mime = 'image/jpeg';
                const u8 = new Uint8Array(buf.slice(0, 4));
                if (u8[0] === 0x89 && u8[1] === 0x50) mime = 'image/png';
                else if (u8[0] === 0x47 && u8[1] === 0x49) mime = 'image/gif';
                else if (u8[0] === 0x52 && u8[1] === 0x49) mime = 'image/webp';
                
                const blob = new Blob([buf], { type: mime });
                const blobUrl = URL.createObjectURL(blob);
                if (window._nativeImageBlobCache.size >= 60) {
                    const oldestKey = window._nativeImageBlobCache.keys().next().value;
                    if (oldestKey) {
                        const oldUrl = window._nativeImageBlobCache.get(oldestKey);
                        window._nativeImageBlobCache.delete(oldestKey);
                        try { if (oldUrl && oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl); } catch (_) {}
                    }
                }
                window._nativeImageBlobCache.set(raw, blobUrl);
                img.src = blobUrl;
            } else {
                proceedProxyFallback(img, raw);
            }
        }).catch(() => {
            proceedProxyFallback(img, raw);
        });
        return;
    }

    proceedProxyFallback(img, raw);
}

function clearNativeImageBlobCache() {
    if (typeof window !== 'undefined' && window._nativeImageBlobCache) {
        for (const url of window._nativeImageBlobCache.values()) {
            try { if (url && url.startsWith('blob:')) URL.revokeObjectURL(url); } catch (_) {}
        }
        window._nativeImageBlobCache.clear();
    }
}
window.clearNativeImageBlobCache = clearNativeImageBlobCache;

function proceedProxyFallback(img, raw) {
    if (!img) return;
    const stage = parseInt(img.dataset.proxyStage || '0', 10);
    const cleanNoProto = raw.replace(/^https?:\/\//i, '');

    if (stage === 0) {
        img.dataset.proxyStage = '1';
        img.src = `https://images.weserv.nl/?url=${encodeURIComponent(cleanNoProto)}`;
    } else if (stage === 1) {
        img.dataset.proxyStage = '2';
        img.src = `https://api.allorigins.win/raw?url=${encodeURIComponent(raw)}`;
    } else if (stage === 2) {
        img.dataset.proxyStage = '3';
        img.src = `https://corsproxy.org/?url=${encodeURIComponent(raw)}`;
    }
}
window.getSafeImageFallbackUrl = getSafeImageFallbackUrl;
window.handleImageErrorFallback = handleImageErrorFallback;
window.swapPronouns = swapPronouns;
window.getProviderFallbackModel = getProviderFallbackModel;

/**
 * 1-frame double-rAF GPU reveal + fast asymmetric exit transition hook.
 * Mirrors OmniTrack's withFrameNanos reveal so Frame 1 never drops on heavy screens.
 */
function useOmniScreenTransition(isOpen, onClose, exitMs) {
    const R = (typeof React !== 'undefined' && React) || (typeof window !== 'undefined' && window.React) || null;
    const useState = (R && R.useState) || function (v) { return [v, function () {}]; };
    const useEffect = (R && R.useEffect) || function () {};
    const useRef = (R && R.useRef) || function (v) { return { current: v }; };

    const duration = typeof exitMs === 'number' ? exitMs : 135;
    const [phase, setPhase] = useState('idle');
    const phaseRef = useRef('idle');
    const closeTimerRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    const updatePhase = (nextPhase) => {
        phaseRef.current = nextPhase;
        setPhase(nextPhase);
    };

    useEffect(() => {
        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        if (!isOpen) {
            updatePhase('idle');
            return undefined;
        }
        updatePhase('idle');
        let raf1 = 0;
        let raf2 = 0;
        let cancelled = false;
        const enterNow = () => {
            if (!cancelled) updatePhase('entered');
        };
        const safetyTimer = setTimeout(enterNow, 40);
        if (typeof requestAnimationFrame === 'function') {
            raf1 = requestAnimationFrame(() => {
                raf2 = requestAnimationFrame(() => {
                    clearTimeout(safetyTimer);
                    enterNow();
                });
            });
        } else {
            clearTimeout(safetyTimer);
            enterNow();
        }
        return () => {
            cancelled = true;
            clearTimeout(safetyTimer);
            if (raf1 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf1);
            if (raf2 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf2);
        };
    }, [isOpen]);

    useEffect(() => () => {
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    }, []);

    const triggerClose = () => {
        if (phaseRef.current === 'exiting') return;
        if (!duration || duration <= 0) {
            if (typeof onCloseRef.current === 'function') onCloseRef.current();
            return;
        }
        updatePhase('exiting');
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null;
            if (typeof onCloseRef.current === 'function') onCloseRef.current();
        }, duration);
    };

    const animClass = `omni-anim-screen${phase === 'entered' ? ' is-entered' : ''}${phase === 'exiting' ? ' is-exiting' : ''}`;
    return { phase, animClass, triggerClose };
}

/**
 * Rapid-tap navigation debounce gate (default 420ms) matching OmniTrack navigateDebounced.
 */
function createNavigationDebounce(windowMs) {
    const gap = typeof windowMs === 'number' ? windowMs : 420;
    let lastAt = 0;
    return function canNavigate() {
        const now = Date.now();
        if (now - lastAt < gap) return false;
        lastAt = now;
        return true;
    };
}

if (typeof window !== 'undefined') {
    window.useOmniScreenTransition = useOmniScreenTransition;
    window.createNavigationDebounce = createNavigationDebounce;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        escapeXml,
        sanitizeFilename,
        sanitize,
        setSmartTitle,
        forceNewIdentifier,
        logMsg,
        showToast,
        addExportEntry,
        saveUniversalBlob,
        parseChapterTitleComponents,
        normalizeTextForComparison,
        getWordStems,
        isSimilarToTitle,
        isTitleEcho,
        stripLeadingTitleFromContent,
        decodeHtmlEntities,
        cleanNovelProse,
        cleanRawChapterTitle,
        sanitizeChapterTitle,
        DEFAULT_GEMINI_MODELS,
        DEFAULT_DEEPSEEK_MODELS,
        LANGUAGES,
        TARGET_LANGUAGES,
        DEEPL_LANG_MAP,
        LIBRE_LANG_MAP,
        MAX_PAYLOAD,
        PROMPT_OVERHEAD,
        MAX_HISTORY,
        DEFAULT_CONCURRENCY,
        estimateTokens,
        estimateCost,
        calculateRealCost,
        formatDuration,
        wordCount,
        charCount,
        genId,
        cleanText,
        cleanTranslatedTitle,
        cleanChapterTitle,
        normalizeTitleKey,
        copyText,
        generateJobId,
        isAiRefusal,
        stripAiRefusalDisclaimers,
        CHUNK_PAYLOAD_MAP,
        fetchRetry,
        batchParallel,
        splitChunks,
        initAppWorker,
        callWorker,
        InfoTooltip,
        thumbHashToBytes,
        thumbHashToRgba,
        rgbaToBmp,
        rgbaToPng,
        decodeThumbHashToBuffer,
        thumbHashToDataUrl,
        stripInvisibleTrapsAndWatermarks,
        cleanLabel,
        safeQuerySelectorAll,
        safeQuerySelector,
        safeMatches,
        SITE_RECIPE_SHARE_PREFIX,
        SITE_RECIPE_MAX_NEXT_HOPS,
        SITE_RECIPE_MAX_TOC_PAGES,
        SITE_RECIPE_MAX_DELAY_MS,
        SITE_RECIPE_MIN_CONTENT_CHARS,
        SITE_RECIPE_PREVIEW_CHARS,
        hasUntranslatedOrError,
        cleanHealedProse,
        resolveSetting,
        getProviderFallbackModel,
        getSafeImageFallbackUrl,
        handleImageErrorFallback,
        escapeRegExp,
        stripHtml,
        clearNativeImageBlobCache,
        useOmniScreenTransition,
        createNavigationDebounce
    };
}
})();
