// Universal Native Android Superpowers & Web Ingestion Bridge
(function() {
    const isCapacitor = () => !!(window.Capacitor && window.Capacitor.Plugins);
    const getBridge = () => window.Capacitor?.Plugins?.NativeAndroidBridge;

    // ══════════════════════════════════════════════════════════════════════
    // UNIVERSAL BACKGROUND KEEP-ALIVE ENGINE (Audio & WakeLock Shield)
    // Prevents Chromium, WebKit, and Android WebView from suspending timers,
    // killing network sockets, or freezing background chapter downloads & translations.
    // ══════════════════════════════════════════════════════════════════════
    class BackgroundKeepAliveEngine {
        constructor() {
            this._isActive = false;
            this._audioEl = null;
            this._audioCtx = null;
            this._oscillator = null;
            this._gainNode = null;
            this._heartbeatTimer = null;
            this._screenWakeLock = null;
        }

        async start(title = "Gemini Translator", message = "Working in background...") {
            if (this._isActive) return;
            this._isActive = true;

            // In native Android (Capacitor), background execution is handled natively by NativeAndroidBridge
            // and BackgroundWorkerService. Do NOT play silent HTML5 audio tracks on Android, as it creates
            // conflicting audio sessions with ExoPlayer, prevents auto-resume, and mutes concurrent apps like TikTok!
            if (isCapacitor()) {
                return;
            }

            // 1. Silent HTML5 Audio Loop (For desktop/browser tabs only to prevent browser tab throttling)
            try {
                if (!this._audioEl) {
                    this._audioEl = document.createElement('audio');
                    this._audioEl.setAttribute('playsinline', 'true');
                    this._audioEl.setAttribute('loop', 'true');
                    this._audioEl.volume = 0.001; // Inaudible volume to bypass zero-gain heuristics
                    // Continuous 1-second silent 8kHz 8-bit mono WAV (8044 bytes) to keep Android media server alive
                    if (!this._silentWavUrl && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
                        try {
                            const sampleRate = 8000;
                            const numSamples = sampleRate; // 1 second
                            const buf = new ArrayBuffer(44 + numSamples);
                            const dv = new DataView(buf);
                            dv.setUint32(0, 0x52494646, false); // "RIFF"
                            dv.setUint32(4, 36 + numSamples, true);
                            dv.setUint32(8, 0x57415645, false); // "WAVE"
                            dv.setUint32(12, 0x666d7420, false); // "fmt "
                            dv.setUint32(16, 16, true);
                            dv.setUint16(20, 1, true); // PCM
                            dv.setUint16(22, 1, true); // Mono
                            dv.setUint32(24, sampleRate, true);
                            dv.setUint32(28, sampleRate, true);
                            dv.setUint16(32, 1, true);
                            dv.setUint16(34, 8, true); // 8-bit
                            dv.setUint32(36, 0x64617461, false); // "data"
                            dv.setUint32(40, numSamples, true);
                            new Uint8Array(buf, 44).fill(128); // 128 = silence in 8-bit PCM
                            this._silentWavUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
                        } catch (_) {}
                    }
                    this._audioEl.src = this._silentWavUrl || 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
                }
                const playPromise = this._audioEl.play();
                if (playPromise !== undefined) {
                    playPromise.catch(e => {
                        console.debug('[KeepAlive] Audio autoplay pending user gesture:', e.message);
                    });
                }
            } catch (e) {
                console.debug('[KeepAlive] Audio element error:', e);
            }

            // 2. Web Audio API Continuous Silent Stream (Keeps audio thread alive)
            try {
                const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
                if (AudioCtxClass && !this._audioCtx) {
                    this._audioCtx = new AudioCtxClass();
                    this._oscillator = this._audioCtx.createOscillator();
                    this._gainNode = this._audioCtx.createGain();

                    this._oscillator.type = 'sine';
                    this._oscillator.frequency.value = 1; // 1Hz infrasound (completely inaudible)
                    this._gainNode.gain.value = 0.00001;

                    this._oscillator.connect(this._gainNode);
                    this._gainNode.connect(this._audioCtx.destination);
                    this._oscillator.start();
                }
                if (this._audioCtx && this._audioCtx.state === 'suspended') {
                    this._audioCtx.resume().catch(() => {});
                }
            } catch (e) {
                console.debug('[KeepAlive] Web Audio API error:', e);
            }

            // 3. MediaSession OS Integration (Displays active media badge in Android notification drawer)
            try {
                if ('mediaSession' in navigator) {
                    navigator.mediaSession.metadata = new MediaMetadata({
                        title: title || "Gemini Translator Active",
                        artist: message || "Scraping & Translating novel...",
                        album: "Gemini Novel Studio",
                        artwork: [{ src: './icon-192.png', sizes: '192x192', type: 'image/png' }]
                    });
                    navigator.mediaSession.playbackState = 'playing';
                }
            } catch (e) {}

            // 4. Browser Screen Wake Lock API
            try {
                if ('wakeLock' in navigator && !this._screenWakeLock) {
                    this._screenWakeLock = await navigator.wakeLock.request('screen');
                    this._screenWakeLock.addEventListener('release', () => {
                        this._screenWakeLock = null;
                        if (this._isActive && document.visibilityState === 'visible') {
                            navigator.wakeLock?.request?.('screen').then(lock => {
                                this._screenWakeLock = lock;
                            }).catch(() => {});
                        }
                    });
                }
            } catch (e) {
                console.debug('[KeepAlive] Screen wakeLock:', e.message);
            }

            // 5. Watchdog Heartbeat to prevent timer suspension
            if (!this._heartbeatTimer) {
                this._heartbeatTimer = setInterval(() => {
                    if (!this._isActive) return;
                    try {
                        if (this._audioEl && this._audioEl.paused) {
                            this._audioEl.play().catch(() => {});
                        }
                        if (this._audioCtx && this._audioCtx.state === 'suspended') {
                            this._audioCtx.resume().catch(() => {});
                        }
                    } catch (e) {}
                }, 5000);
            }

            console.log('[KeepAlive] Background execution shield armed.');
        }

        stop() {
            if (!this._isActive) return;
            this._isActive = false;

            if (this._heartbeatTimer) {
                clearInterval(this._heartbeatTimer);
                this._heartbeatTimer = null;
            }

            try {
                if (this._audioEl) {
                    this._audioEl.pause();
                    this._audioEl.currentTime = 0;
                }
            } catch (e) {}

            try {
                if (this._oscillator) {
                    this._oscillator.stop();
                    this._oscillator.disconnect();
                    this._oscillator = null;
                }
                if (this._gainNode) {
                    this._gainNode.disconnect();
                    this._gainNode = null;
                }
                if (this._audioCtx && this._audioCtx.state !== 'closed') {
                    this._audioCtx.close().catch(() => {});
                    this._audioCtx = null;
                }
            } catch (e) {}

            try {
                if ('mediaSession' in navigator) {
                    navigator.mediaSession.playbackState = 'none';
                }
            } catch (e) {}

            try {
                if (this._screenWakeLock) {
                    this._screenWakeLock.release().catch(() => {});
                    this._screenWakeLock = null;
                }
            } catch (e) {}

            console.log('[KeepAlive] Background execution shield disarmed.');
        }
    }

    window.BackgroundKeepAlive = new BackgroundKeepAliveEngine();
    let activeTtsCleanup = null;

    window.NativeBridge = {
        isAndroid: () => isCapacitor(),
        isNative: () => isCapacitor(),
        setImmersiveMode: async (enabled = true) => {
            const bridge = getBridge();
            if (bridge && bridge.setImmersiveMode) {
                try {
                    await bridge.setImmersiveMode({ enabled: Boolean(enabled) });
                } catch (e) {
                    console.warn('Native immersive mode error:', e);
                }
            } else {
                try {
                    if (enabled) {
                        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                            await document.documentElement.requestFullscreen();
                        }
                    } else {
                        if (document.fullscreenElement && document.exitFullscreen) {
                            await document.exitFullscreen();
                        }
                    }
                } catch (e) {}
            }
        },
        getAppInfo: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.getAppInfo) {
                    return await bridge.getAppInfo();
                }
            } catch (_) {}
            const isDbg = typeof window !== 'undefined' && Boolean(
                window.location.href.includes('debug') ||
                (typeof VERSION !== 'undefined' && String(VERSION).toLowerCase().includes('debug'))
            );
            return {
                packageName: isDbg ? 'com.exzyo.geminitranslator.debug' : 'com.exzyo.geminitranslator',
                isDebug: isDbg
            };
        },

        installApk: async (url = null) => {
            const bridge = getBridge();
            let isDebug = false;
            if (bridge && bridge.getAppInfo) {
                try {
                    const info = await bridge.getAppInfo();
                    if (info?.isDebug || info?.packageName?.endsWith('.debug')) isDebug = true;
                } catch (_) {}
            }
            if (!isDebug && typeof window !== 'undefined') {
                isDebug = Boolean(window.location.href.includes('debug') || (typeof VERSION !== 'undefined' && String(VERSION).toLowerCase().includes('debug')));
            }

            let finalUrl = url;
            if (!finalUrl) {
                finalUrl = isDebug
                    ? "https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTLD-Debug.apk"
                    : "https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTranslator.apk";
            }

            if (bridge && bridge.installApk) {
                return await bridge.installApk({ url: finalUrl });
            } else {
                // Browser fallback: trigger direct APK file download without opening blank webpage
                try {
                    const a = document.createElement('a');
                    a.href = finalUrl;
                    a.download = isDebug ? 'GeminiTLD-Debug.apk' : 'GeminiTranslator.apk';
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    document.body.appendChild(a);
                    a.click();
                    setTimeout(() => {
                        try { document.body.removeChild(a); } catch(e) {}
                    }, 1000);
                    return { success: true, message: 'Downloading APK via browser' };
                } catch (e) {
                    window.open(finalUrl, '_blank');
                    return { success: true };
                }
            }
        },

        checkForUpdate: async (currentVersion) => {
            try {
                let isDebug = false;
                try {
                    const bridge = getBridge();
                    if (bridge && bridge.getAppInfo) {
                        const appInfo = await bridge.getAppInfo();
                        if (appInfo && typeof appInfo.isDebug === 'boolean') {
                            isDebug = appInfo.isDebug;
                        } else if (appInfo?.packageName?.endsWith('.debug')) {
                            isDebug = true;
                        }
                    }
                } catch (_) {}
                if (!isDebug && typeof window !== 'undefined') {
                    isDebug = Boolean(window.location.href.includes('debug') || (typeof VERSION !== 'undefined' && String(VERSION).toLowerCase().includes('debug')));
                }

                const parseVer = (v) => String(v).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
                let releaseNotes = '';
                let discoveredApkUrl = null;

                // Concurrent Multi-Source Version Query (Bypasses CDN edge caching by checking all sources in parallel)
                const candidateVersions = [];

                const p1 = fetch('https://api.github.com/repos/ExZyO/Gemini-Translator/releases/latest?t=' + Date.now(), {
                    headers: { 'Accept': 'application/vnd.github.v3+json' },
                    cache: 'no-store'
                }).then(async r => {
                    if (r.ok) {
                        const d = await r.json();
                        if (d?.body) releaseNotes = d.body;
                        const m = (d.name || '').match(/v?(\d+\.\d+\.\d+)/i) || (d.tag_name || '').match(/v?(\d+\.\d+\.\d+)/i);
                        if (m) candidateVersions.push(m[1]);
                        if (Array.isArray(d.assets)) {
                            let apkAsset = null;
                            if (isDebug) {
                                apkAsset = d.assets.find(a => a.name && (a.name.toLowerCase().includes('debug') || a.name.toLowerCase() === 'app-debug.apk'));
                            } else {
                                apkAsset = d.assets.find(a => a.name && (a.name.toLowerCase().includes('geminitranslator.apk') || a.name.toLowerCase() === 'app-release.apk'));
                            }
                            if (!apkAsset) {
                                apkAsset = d.assets.find(a => a.name && a.name.toLowerCase().endsWith('.apk'));
                            }
                            if (apkAsset && apkAsset.browser_download_url) {
                                discoveredApkUrl = apkAsset.browser_download_url;
                            }
                        }
                    }
                }).catch(() => {});

                const p2 = fetch('https://raw.githubusercontent.com/ExZyO/Gemini-Translator/main/version.json?t=' + Date.now(), { cache: 'no-store' })
                    .then(async r => {
                        if (r.ok) {
                            const d = await r.json();
                            if (d && d.version) candidateVersions.push(d.version);
                            if (d) {
                                if (isDebug && d.debugApkUrl) discoveredApkUrl = d.debugApkUrl;
                                else if (!isDebug && (d.apkUrl || d.downloadUrl)) discoveredApkUrl = d.apkUrl || d.downloadUrl;
                            }
                        }
                    }).catch(() => {});

                const p3 = fetch('https://raw.githubusercontent.com/ExZyO/Gemini-Translator/main/package.json?t=' + Date.now(), { cache: 'no-store' })
                    .then(async r => {
                        if (r.ok) {
                            const d = await r.json();
                            if (d && d.version) candidateVersions.push(d.version);
                        }
                    }).catch(() => {});

                const p4 = fetch('https://cdn.jsdelivr.net/gh/ExZyO/Gemini-Translator@main/version.json?t=' + Date.now(), { cache: 'no-store' })
                    .then(async r => {
                        if (r.ok) {
                            const d = await r.json();
                            if (d && d.version) candidateVersions.push(d.version);
                            if (d && !discoveredApkUrl) {
                                if (isDebug && d.debugApkUrl) discoveredApkUrl = d.debugApkUrl;
                                else if (d.apkUrl || d.downloadUrl) discoveredApkUrl = d.apkUrl || d.downloadUrl;
                            }
                        }
                    }).catch(() => {});

                await Promise.allSettled([p1, p2, p3, p4]);

                if (candidateVersions.length === 0) return null;

                // Pick the highest version among all reporting sources (immunizes against stale CDN edge caching)
                candidateVersions.sort((a, b) => {
                    const [a1, a2, a3] = parseVer(a);
                    const [b1, b2, b3] = parseVer(b);
                    if (b1 !== a1) return b1 - a1;
                    if (b2 !== a2) return b2 - a2;
                    return b3 - a3;
                });

                const remoteVersion = candidateVersions[0];
                const [rMajor = 0, rMinor = 0, rPatch = 0] = parseVer(remoteVersion);
                const [cMajor = 0, cMinor = 0, cPatch = 0] = parseVer(currentVersion);

                let isNewer = false;
                if (rMajor > cMajor) isNewer = true;
                else if (rMajor === cMajor && rMinor > cMinor) isNewer = true;
                else if (rMajor === cMajor && rMinor === cMinor && rPatch > cPatch) isNewer = true;

                const latestTag = 'v' + [rMajor, rMinor, rPatch].join('.');
                const defaultTargetApk = isDebug
                    ? `https://github.com/ExZyO/Gemini-Translator/releases/download/${latestTag}/GeminiTLD-Debug.apk`
                    : `https://github.com/ExZyO/Gemini-Translator/releases/download/${latestTag}/GeminiTranslator.apk`;
                const isApkUploaded = Boolean(discoveredApkUrl && discoveredApkUrl.includes(latestTag));
                const targetApkUrl = isApkUploaded ? discoveredApkUrl : defaultTargetApk;
                const targetReleasePage = `https://github.com/ExZyO/Gemini-Translator/releases/tag/${latestTag}`;

                return {
                    isNewer,
                    isDebug,
                    isBuilding: false,
                    latestVersion: latestTag,
                    currentVersion: 'v' + [cMajor, cMinor, cPatch].join('.'),
                    releaseNotes: releaseNotes || `Gemini Translator ${latestTag} is available!`,
                    apkUrl: targetApkUrl,
                    releasePage: targetReleasePage,
                    actionsUrl: 'https://github.com/ExZyO/Gemini-Translator/actions'
                };
            } catch (e) {
                console.warn('Update check failed:', e);
                return null;
            }
        },

        fetchNative: async (url, options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.fetchNative) {
                    const res = await bridge.fetchNative({
                        url,
                        headers: options?.headers || {},
                        method: options?.method || 'GET'
                    });
                    if (res && res.data) {
                        return { success: res.success, status: res.status || 200, data: res.data };
                    }
                }
            } catch (e) {
                console.warn('Native fetch bridge error:', e);
            }
            // Fast direct fetch check first (for CORS-enabled sources or direct network environments)
            try {
                const directRes = await fetch(url, { signal: AbortSignal.timeout(3000), ...(options || {}) });
                if (directRes.ok) {
                    const text = await directRes.text();
                    if (!text.includes('Error 1015') && !text.includes('401 Unauthorized') && text.length >= 80) {
                        return { success: true, status: directRes.status || 200, data: text };
                    }
                }
            } catch (_) {}

            // Local direct proxy check + prioritized fast public proxies
            const proxies = [
                (u) => `http://127.0.0.1:9090/proxy?url=${encodeURIComponent(u)}`,
                (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`
            ];
            for (const pFn of proxies) {
                try {
                    const res = await fetch(pFn(url), { signal: AbortSignal.timeout(4500) });
                    if (res.ok) {
                        const text = await res.text();
                        if (!text.includes('Error 1015') && !text.includes('401 Unauthorized') && text.length >= 80) {
                            return { success: true, status: 200, data: text };
                        }
                    }
                } catch(e) {}
            }
            throw new Error(`Failed to fetch ${url} via native bridge and proxy pool.`);
        },

        shareFile: async (fileName, path, mimeType) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.shareFile) {
                    return await bridge.shareFile({ fileName, path, mimeType });
                }
            } catch (e) {
                console.warn('Share bridge error:', e);
            }
            return false;
        },

        isAvailable: () => isCapacitor() && !!getBridge(),

        speakNative: async (text, options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.speakNativeTts) {
                    const rate = typeof options === 'number' ? options : (options.rate || 1.0);
                    const pitch = options.pitch || 1.0;
                    const lang = options.lang || 'en-US';
                    const voiceName = options.voiceName || '';
                    const delayMs = typeof options.delayMs === 'number' ? options.delayMs : 200;
                    const utteranceId = options.utteranceId || ('utt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));

                    let startSub = null, doneSub = null, errSub = null, stopSub = null;
                    const cleanup = () => {
                        try { startSub?.remove?.(); } catch(e) {}
                        try { doneSub?.remove?.(); } catch(e) {}
                        try { errSub?.remove?.(); } catch(e) {}
                        try { stopSub?.remove?.(); } catch(e) {}
                        if (activeTtsCleanup === cleanup) activeTtsCleanup = null;
                    };

                    if (activeTtsCleanup) {
                        try { activeTtsCleanup(); } catch(e) {}
                    }
                    activeTtsCleanup = cleanup;

                    if (bridge.addListener) {
                        if (options.onStart) {
                            startSub = await bridge.addListener('nativeTtsStart', (data) => {
                                if (data && data.utteranceId === utteranceId) {
                                    options.onStart(data);
                                }
                            });
                        }
                        doneSub = await bridge.addListener('nativeTtsDone', (data) => {
                            if (data && data.utteranceId === utteranceId) {
                                cleanup();
                                options.onDone?.(data);
                            }
                        });
                        errSub = await bridge.addListener('nativeTtsError', (data) => {
                            if (data && data.utteranceId === utteranceId) {
                                cleanup();
                                options.onError?.(data);
                            }
                        });
                        stopSub = await bridge.addListener('nativeTtsStop', (data) => {
                            if (data && data.utteranceId === utteranceId) {
                                cleanup();
                                options.onStop?.(data);
                            }
                        });
                    }

                    const res = await bridge.speakNativeTts({ text, rate, pitch, lang, voiceName, delayMs, utteranceId });
                    return res && res.success;
                }
            } catch (e) {
                console.warn('Native TTS speak error:', e);
            }
            return false;
        },

        stopNativeSpeech: async () => {
            try {
                if (activeTtsCleanup) {
                    try { activeTtsCleanup(); } catch(e) {}
                    activeTtsCleanup = null;
                }
                const bridge = getBridge();
                if (bridge && bridge.stopNativeTts) {
                    await bridge.stopNativeTts();
                    return true;
                }
            } catch (e) {
                console.warn('Native TTS stop error:', e);
            }
            return false;
        },

        pauseNativeSpeech: async () => {
            try {
                if (activeTtsCleanup) {
                    try { activeTtsCleanup(); } catch(e) {}
                    activeTtsCleanup = null;
                }
                const bridge = getBridge();
                if (bridge && bridge.pauseNativeTts) {
                    await bridge.pauseNativeTts();
                    return true;
                }
            } catch (e) {
                console.warn('Native TTS pause error:', e);
            }
            return false;
        },

        isNativeTtsAvailable: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.isNativeTtsAvailable) {
                    const res = await bridge.isNativeTtsAvailable();
                    return !!res?.available;
                }
            } catch (e) {}
            return false;
        },

        getTtsEngines: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.getTtsEngines) {
                    const res = await bridge.getTtsEngines();
                    return {
                        defaultEngine: res?.defaultEngine || '',
                        engines: Array.isArray(res?.engines) ? res.engines : []
                    };
                }
            } catch (e) {
                console.warn('getTtsEngines error:', e);
            }
            return { defaultEngine: '', engines: [] };
        },

        setTtsEngine: async (engine) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setTtsEngine) {
                    const res = await bridge.setTtsEngine({ engine });
                    return !!res?.success;
                }
            } catch (e) {
                console.warn('setTtsEngine error:', e);
            }
            return false;
        },

        getSystemTtsInfo: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.getSystemTtsInfo) {
                    return await bridge.getSystemTtsInfo();
                }
            } catch (e) {
                console.warn('getSystemTtsInfo error:', e);
            }
            return { enginePackage: 'SYSTEM_DEFAULT', engineLabel: 'System Default (Android Settings)', isReady: false };
        },

        reloadSystemTts: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.reloadSystemTts) {
                    return await bridge.reloadSystemTts();
                }
            } catch (e) {
                console.warn('reloadSystemTts error:', e);
            }
            return { enginePackage: 'SYSTEM_DEFAULT', engineLabel: 'System Default (Android Settings)', isReady: false };
        },

        getTtsVoices: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.getTtsVoices) {
                    const res = await bridge.getTtsVoices();
                    return Array.isArray(res?.voices) ? res.voices : [];
                }
            } catch (e) {
                console.warn('getTtsVoices error:', e);
            }
            return [];
        },

        setTtsVoice: async (voiceName) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setTtsVoice) {
                    const res = await bridge.setTtsVoice({ voiceName });
                    return !!res?.success;
                }
            } catch (e) {
                console.warn('setTtsVoice error:', e);
            }
            return false;
        },

        setTtsSpeed: async (rate) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setTtsSpeed) {
                    const res = await bridge.setTtsSpeed({ rate: typeof rate === 'number' ? rate : parseFloat(rate) || 1.0 });
                    return !!res?.success;
                }
            } catch (e) {
                console.warn('setTtsSpeed error:', e);
            }
            return false;
        },

        openTtsSettings: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.openTtsSettings) {
                    const res = await bridge.openTtsSettings();
                    return !!res?.success;
                }
            } catch (e) {
                console.warn('openTtsSettings error:', e);
            }
            return false;
        },

        openSherpaApp: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.openSherpaApp) {
                    const res = await bridge.openSherpaApp();
                    return !!res?.success;
                }
            } catch (e) {
                console.warn('openSherpaApp error:', e);
            }
            return false;
        },

        setDisableAudioFocus: async (disabled) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setDisableAudioFocus) {
                    const res = await bridge.setDisableAudioFocus({ disabled: !!disabled });
                    return !!res?.success;
                }
            } catch (e) {
                console.warn('setDisableAudioFocus error:', e);
            }
            return false;
        },

        setMediaMetadata: async ({ title, artist, playing }) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setMediaMetadata) {
                    await bridge.setMediaMetadata({ title: title || '', artist: artist || '', playing: !!playing });
                    return true;
                }
            } catch (e) {
                console.warn('setMediaMetadata error:', e);
            }
            return false;
        },

        onMediaAction: async (callback) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.addListener) {
                    return await bridge.addListener('nativeMediaAction', (data) => {
                        if (data && data.action) {
                            callback(data.action);
                        }
                    });
                }
            } catch (e) {
                console.warn('onMediaAction error:', e);
            }
            return null;
        },

        saveBlob: async (blob, fileName, mimeType = "application/epub+zip", openChooser = false, options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.saveBlobChunk) {
                    const chunkSize = 1.5 * 1024 * 1024; // 1.5MB chunk size (prevents V8 heap memory exhaustion)
                    const totalSize = blob.size;
                    const transferId = 'xfer_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
                    let offset = 0;
                    let isFirst = true;

                    while (offset < totalSize) {
                        const nextOffset = Math.min(offset + chunkSize, totalSize);
                        const slice = blob.slice(offset, nextOffset);
                        const isLast = (nextOffset >= totalSize);

                        const chunkBase64 = await new Promise((res, rej) => {
                            const r = new FileReader();
                            r.onload = () => {
                                const b64 = (r.result || '').split(',')[1] || '';
                                res(b64);
                            };
                            r.onerror = rej;
                            r.readAsDataURL(slice);
                        });

                        const result = await bridge.saveBlobChunk({
                            transferId,
                            fileName,
                            chunkBase64,
                            isFirst,
                            isLast,
                            mimeType,
                            openChooser,
                            subDir: options?.subDir || options?.folderPath || '',
                            treeUri: options?.treeUri || options?.folderTreeUri || '',
                            fileUri: options?.fileUri || options?.documentUri || '',
                            allowOverwrite: options?.allowOverwrite || options?.isContinuation || false,
                            isContinuation: options?.isContinuation || false
                        });

                        if (isLast) return result;
                        isFirst = false;
                        offset = nextOffset;
                    }
                    return { success: true, fileName };
                } else if (bridge && bridge.saveAndOpenFile) {
                    return new Promise((resolve) => {
                        const reader = new FileReader();
                        reader.readAsDataURL(blob);
                        reader.onloadend = async () => {
                            try {
                                const base64 = (reader.result || '').split(',')[1];
                                const res = await bridge.saveAndOpenFile({ fileName, base64, mimeType, openChooser });
                                resolve(res);
                            } catch (err) {
                                console.warn('Native save fallback:', err);
                                resolve(null);
                            }
                        };
                    });
                }
            } catch (e) {
                console.warn('NativeBridge saveBlob error:', e);
            }
            // Standard Browser Fallback
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            return { success: true, fileName };
        },

        downloadFileDirect: async (url, fileName, options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.downloadFileDirect) {
                    return await bridge.downloadFileDirect({
                        url,
                        fileName,
                        subDir: options?.subDir || options?.folderPath || '',
                        treeUri: options?.treeUri || options?.folderTreeUri || '',
                        mimeType: options?.mimeType || 'audio/mpeg'
                    });
                }
            } catch (e) {
                console.warn('Native downloadFileDirect error, falling back to blob save:', e);
            }
            // Browser Fallback: Stream/fetch to blob and save
            const res = await fetch(url, { referrerPolicy: 'no-referrer' });
            const blob = await res.blob();
            return await window.NativeBridge.saveBlob(blob, fileName, options?.mimeType || 'audio/mpeg', false, options);
        },

        showAudioNotification: async (options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.showAudioPlayerNotification) {
                    return await bridge.showAudioPlayerNotification(options);
                }
            } catch (e) {
                console.warn('Native showAudioNotification error:', e);
            }
        },

        hideAudioNotification: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.hideAudioPlayerNotification) {
                    return await bridge.hideAudioPlayerNotification();
                }
            } catch (e) {
                console.warn('Native hideAudioNotification error:', e);
            }
        },

        // ══════════════════════════════════════════════════════════════
        // NATIVE ANDROID EXOPLAYER (MEDIA3) AUDIO METHODS
        // ══════════════════════════════════════════════════════════════
        playNativeAudio: async (options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.playNativeAudio) {
                    return await bridge.playNativeAudio({
                        src: options.src || '',
                        title: options.title || 'Audiobook',
                        bookTitle: options.bookTitle || '',
                        author: options.author || '',
                        cover: options.cover || '',
                        trackIndex: options.trackIndex || 0,
                        totalTracks: options.totalTracks || 1,
                        position: options.position || 0,
                        speed: options.speed || 1.0,
                        mode: typeof options.mode === 'number' ? options.mode : 0
                    });
                }
            } catch (e) {
                console.warn('[NativeBridge] playNativeAudio error:', e);
            }
        },

        pauseNativeAudio: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.pauseNativeAudio) {
                    return await bridge.pauseNativeAudio();
                }
            } catch (e) {
                console.warn('[NativeBridge] pauseNativeAudio error:', e);
            }
        },

        resumeNativeAudio: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.resumeNativeAudio) {
                    return await bridge.resumeNativeAudio();
                }
            } catch (e) {
                console.warn('[NativeBridge] resumeNativeAudio error:', e);
            }
        },

        toggleNativeAudio: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.toggleNativeAudio) {
                    return await bridge.toggleNativeAudio();
                }
            } catch (e) {
                console.warn('[NativeBridge] toggleNativeAudio error:', e);
            }
        },

        seekNativeAudio: async (positionSec) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.seekNativeAudio) {
                    const pos = typeof positionSec === 'object' && positionSec !== null ? (positionSec.position || 0) : (positionSec || 0);
                    return await bridge.seekNativeAudio({ position: pos });
                }
            } catch (e) {
                console.warn('[NativeBridge] seekNativeAudio error:', e);
            }
        },

        skipBackward5NativeAudio: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.skipBackward5NativeAudio) {
                    return await bridge.skipBackward5NativeAudio();
                }
            } catch (e) {
                console.warn('[NativeBridge] skipBackward5NativeAudio error:', e);
            }
        },

        skipForward5NativeAudio: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.skipForward5NativeAudio) {
                    return await bridge.skipForward5NativeAudio();
                }
            } catch (e) {
                console.warn('[NativeBridge] skipForward5NativeAudio error:', e);
            }
        },

        setNativeAudioSpeed: async (speed) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setNativeAudioSpeed) {
                    return await bridge.setNativeAudioSpeed({ speed: speed || 1.0 });
                }
            } catch (e) {
                console.warn('[NativeBridge] setNativeAudioSpeed error:', e);
            }
        },

        setNativeAudioMode: async (mode) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.setNativeAudioMode) {
                    return await bridge.setNativeAudioMode({ mode: mode || 0 });
                }
            } catch (e) {
                console.warn('[NativeBridge] setNativeAudioMode error:', e);
            }
        },

        stopNativeAudio: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.stopNativeAudio) {
                    return await bridge.stopNativeAudio();
                }
            } catch (e) {
                console.warn('[NativeBridge] stopNativeAudio error:', e);
            }
        },

        addNativeAudioListener: (eventName, callback) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.addListener) {
                    return bridge.addListener(eventName, callback);
                }
            } catch (e) {
                console.warn('[NativeBridge] addNativeAudioListener error:', e);
            }
        },

        pickEpubFile: async () => {
            const bridge = getBridge();
            if (bridge && bridge.pickEpubFile) {
                try {
                    const res = await bridge.pickEpubFile();
                    if (res && res.fileUri) {
                        let blob = null;
                        if (res.base64) {
                            const bin = atob(res.base64);
                            const bytes = new Uint8Array(bin.length);
                            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                            blob = new Blob([bytes], { type: 'application/epub+zip' });
                        } else if (res.cachePath && window.Capacitor?.convertFileSrc) {
                            try {
                                const fileUrl = window.Capacitor.convertFileSrc(res.cachePath);
                                const r = await fetch(fileUrl);
                                blob = await r.blob();
                            } catch (fetchErr) {
                                console.warn('Capacitor convertFileSrc fetch failed:', fetchErr);
                            }
                        }
                        if (blob) {
                            const file = new File([blob], res.fileName, { type: 'application/epub+zip', lastModified: Date.now() });
                            file.fileUri = res.fileUri;
                            file.displayPath = res.displayPath;
                            return { file, fileUri: res.fileUri, fileName: res.fileName, displayPath: res.displayPath };
                        }
                    }
                } catch (e) {
                    console.warn('Native pickEpubFile error/canceled:', e);
                    throw e;
                }
            }
            return null;
        },

        readEpubFile: async (options = {}) => {
            const bridge = getBridge();
            if (bridge && bridge.readEpubFile) {
                try {
                    const res = await bridge.readEpubFile({
                        fileUri: options.fileUri || '',
                        displayPath: options.displayPath || options.path || '',
                        fileName: options.fileName || ''
                    });
                    if (res && res.base64) {
                        const bin = atob(res.base64);
                        const bytes = new Uint8Array(bin.length);
                        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                        return new Blob([bytes], { type: 'application/epub+zip' });
                    } else if (res && res.cachePath && window.Capacitor?.convertFileSrc) {
                        const fileUrl = window.Capacitor.convertFileSrc(res.cachePath);
                        const r = await fetch(fileUrl);
                        return await r.blob();
                    }
                } catch (e) {
                    console.warn('Native readEpubFile error:', e);
                    throw e;
                }
            }
            return null;
        },

        hasFileBackup: async (fileName) => {
            const bridge = getBridge();
            if (bridge && bridge.hasFileBackup) {
                try {
                    return await bridge.hasFileBackup({ fileName });
                } catch (e) {
                    return { exists: false };
                }
            }
            return { exists: false };
        },

        restoreFileBackup: async (options = {}) => {
            const bridge = getBridge();
            if (bridge && bridge.restoreFileBackup) {
                try {
                    return await bridge.restoreFileBackup({
                        fileName: options.fileName || '',
                        fileUri: options.fileUri || ''
                    });
                } catch (e) {
                    console.warn('Native restoreFileBackup error:', e);
                    throw e;
                }
            }
            return { success: false };
        },

        chooseFolder: async () => {
            const bridge = getBridge();
            if (bridge && bridge.chooseFolder) {
                try {
                    const res = await bridge.chooseFolder();
                    return res; // { treeUri, displayPath }
                } catch (e) {
                    console.warn('Native folder picker error/canceled:', e);
                    throw e;
                }
            }
            // Browser showDirectoryPicker fallback
            if (typeof window !== 'undefined' && window.showDirectoryPicker) {
                try {
                    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
                    return {
                        dirHandle: handle,
                        displayPath: '/' + (handle.name || 'Selected Folder'),
                        treeUri: ''
                    };
                } catch (e) {
                    if (e.name === 'AbortError') throw new Error('Folder selection canceled');
                    throw e;
                }
            }
            throw new Error('Folder selection requires Android or a Chromium desktop browser.');
        },

        startOpdsServer: async (port = 8080) => {
            const bridge = getBridge();
            if (bridge && bridge.startOpdsServer) {
                return await bridge.startOpdsServer({ port });
            }
            return { running: false, port: 8080, localUrl: 'http://127.0.0.1:8080/opds', wifiUrl: '' };
        },

        stopOpdsServer: async () => {
            const bridge = getBridge();
            if (bridge && bridge.stopOpdsServer) {
                return await bridge.stopOpdsServer();
            }
            return { running: false };
        },

        getOpdsStatus: async () => {
            const bridge = getBridge();
            if (bridge && bridge.getOpdsStatus) {
                return await bridge.getOpdsStatus();
            }
            return { running: false, port: 8080, localUrl: 'http://127.0.0.1:8080/opds', wifiUrl: '' };
        },

        updateOpdsCatalog: async (xml) => {
            const bridge = getBridge();
            if (bridge && bridge.updateOpdsCatalog) {
                return await bridge.updateOpdsCatalog({ xml });
            }
            return { success: false };
        },

        showProgressNotification: async (title, message, progress = 0, ongoing = true) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.showProgressNotification) {
                    await bridge.showProgressNotification({ title, message, progress, ongoing });
                }
            } catch (e) {
                console.warn('Notification Bridge:', e);
            }
        },

        requestNotificationPermission: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.requestNotificationPermission) {
                    const res = await bridge.requestNotificationPermission();
                    return res?.granted;
                }
            } catch (e) {
                console.warn('Native Notification Permission Bridge:', e);
            }
            try {
                if ('Notification' in window) {
                    const perm = await Notification.requestPermission();
                    return perm === 'granted';
                }
            } catch (e) {}
            return false;
        },

        showCompletionNotification: async (title = "Completed!", message = "Action finished successfully.") => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.showCompletionNotification) {
                    await bridge.showCompletionNotification({ title, message });
                    try { window.NativeBridge?.haptic?.('success'); } catch(e) {}
                    return;
                }
            } catch (e) {
                console.warn('Native Completion Notification Bridge:', e);
            }
            try {
                if ('Notification' in window) {
                    if (Notification.permission === 'granted') {
                        new Notification(title, { body: message, icon: './icon-192.png' });
                    } else if (Notification.permission !== 'denied') {
                        const perm = await Notification.requestPermission();
                        if (perm === 'granted') {
                            new Notification(title, { body: message, icon: './icon-192.png' });
                        }
                    }
                }
            } catch (e) {
                console.warn('Web Notification Fallback:', e);
            }
            try { window.NativeBridge?.haptic?.('success'); } catch(e) {}
        },

        clearProgressNotification: async (notifyDone = false, title = "Completed!", message = "Tap to view in reader.") => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.clearProgressNotification) {
                    await bridge.clearProgressNotification({ notifyDone, title, message });
                    if (notifyDone) {
                        try { window.NativeBridge?.haptic?.('success'); } catch(e) {}
                    }
                    return;
                }
            } catch (e) {
                console.warn('Clear Notification Bridge:', e);
            }
            if (notifyDone) {
                await window.NativeBridge?.showCompletionNotification?.(title, message);
            }
        },

        openWithReader: async (fileName, path = "") => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.openWithReader) {
                    await bridge.openWithReader({ fileName, path });
                    return true;
                }
            } catch (e) {
                console.warn('Open Reader Bridge:', e);
            }
            return false;
        },

        openInPoweramp: async (options = {}) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.openInPoweramp) {
                    const res = await bridge.openInPoweramp({
                        url: options.url || '',
                        path: options.path || '',
                        position: typeof options.position === 'number' ? Math.floor(options.position) : 0
                    });
                    return res || { success: true, powerampInstalled: true };
                }
            } catch (e) {
                console.warn('Native openInPoweramp Error:', e);
                throw e;
            }
            if (options.url) {
                try {
                    window.open(options.url, '_blank');
                    return { success: true, powerampInstalled: false, fallback: 'web' };
                } catch (_) {}
            }
            return { success: false, powerampInstalled: false, message: 'Poweramp is only available on Android native app.' };
        },

        openExternalUrl: async (url) => {
            if (!url) return false;
            try {
                const bridge = getBridge();
                if (bridge && bridge.openExternalUrl) {
                    await bridge.openExternalUrl({ url: url.trim() });
                    return true;
                }
            } catch (e) {
                console.warn('Native openExternalUrl Bridge:', e);
            }
            try {
                const a = document.createElement('a');
                a.href = url;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                document.body.appendChild(a);
                a.click();
                setTimeout(() => { try { a.remove(); } catch(_) {} }, 300);
                return true;
            } catch (_) {
                window.open(url, '_blank', 'noopener,noreferrer');
                return true;
            }
        },

        acquireWakeLock: async (title = "Gemini Translator Active", message = "Processing tasks in background...") => {
            try {
                if (window.BackgroundKeepAlive) {
                    await window.BackgroundKeepAlive.start(title, message);
                }
            } catch (e) {
                console.warn('KeepAlive start error:', e);
            }
            try {
                if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
                    navigator.storage.persist().catch(() => {});
                }
            } catch (_) {}
            try {
                const bridge = getBridge();
                if (bridge && bridge.acquireWakeLock) {
                    await bridge.acquireWakeLock({ title, message });
                }
            } catch (e) {
                console.warn('Native WakeLock Bridge:', e);
            }
        },

        releaseWakeLock: async () => {
            try {
                if (window.BackgroundKeepAlive) {
                    window.BackgroundKeepAlive.stop();
                }
            } catch (e) {
                console.warn('KeepAlive stop error:', e);
            }
            try {
                const bridge = getBridge();
                if (bridge && bridge.releaseWakeLock) {
                    await bridge.releaseWakeLock();
                }
            } catch (e) {
                console.warn('Native WakeLock Release Bridge:', e);
            }
        },

        requestPersistentStorage: async () => {
            if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
                try {
                    const isPersisted = await navigator.storage.persisted();
                    if (isPersisted) return true;
                    return await navigator.storage.persist();
                } catch (e) {
                    console.warn('Storage persistence request error:', e);
                }
            }
            return false;
        },

        isStoragePersisted: async () => {
            if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persisted) {
                try {
                    return await navigator.storage.persisted();
                } catch (_) {}
            }
            return false;
        },

        isBatteryOptimizationIgnored: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.isBatteryOptimizationIgnored) {
                    const res = await bridge.isBatteryOptimizationIgnored();
                    return !!res?.ignored;
                }
            } catch (e) {
                console.warn('Battery optimization check error:', e);
            }
            return true;
        },

        requestIgnoreBatteryOptimizations: async () => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.requestIgnoreBatteryOptimizations) {
                    await bridge.requestIgnoreBatteryOptimizations();
                    return true;
                }
            } catch (e) {
                console.warn('Request ignore battery optimizations error:', e);
            }
            return false;
        },

        webDavRequest: async ({ url, method = 'GET', headers = {}, body = null }) => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.webDavRequestNative) {
                    const res = await bridge.webDavRequestNative({ url, method, headers, body });
                    return res;
                }
            } catch (e) {
                console.warn('Native WebDAV bridge error, trying fetch fallback:', e);
            }
            // Web / PWA fetch fallback
            const res = await fetch(url, {
                method,
                headers,
                body: body ? body : undefined
            });
            const text = await res.text();
            return { status: res.status, data: text };
        },

        haptic: async (type = 'milestone') => {
            try {
                const bridge = getBridge();
                if (bridge && bridge.triggerHaptic) {
                    await bridge.triggerHaptic({ type });
                } else if (navigator.vibrate) {
                    if (type === 'tick' || type === 'light') navigator.vibrate(12);
                    else if (type === 'success') navigator.vibrate([40, 60, 40]);
                    else if (type === 'error') navigator.vibrate(120);
                    else navigator.vibrate(25);
                }
            } catch (e) {
                console.warn('Haptic Bridge:', e);
            }
        },

        
        // ══════════════════════════════════════════════════════════════════════
        // NATIVE CLIPBOARD BRIDGE
        // ══════════════════════════════════════════════════════════════════════
        getClipboardText: async () => {
            const bridge = getBridge();
            if (bridge && bridge.getClipboardText) {
                try {
                    const res = await bridge.getClipboardText();
                    if (res && typeof res.value === 'string') return res.value;
                } catch (e) {
                    console.warn('Native getClipboardText error:', e);
                }
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
                try {
                    return await navigator.clipboard.readText();
                } catch (e) {}
            }
            return '';
        },

        setClipboardText: async (text) => {
            const bridge = getBridge();
            if (bridge && bridge.setClipboardText) {
                try {
                    await bridge.setClipboardText({ value: text || '' });
                    return true;
                } catch (e) {
                    console.warn('Native setClipboardText error:', e);
                }
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                try {
                    await navigator.clipboard.writeText(text || '');
                    return true;
                } catch (e) {}
            }
            return false;
        },

        // ══════════════════════════════════════════════════════════════════════
        // TACHIYOMI / MIHON IN-APP CLOUDFLARE RESOLVER & IN-APP BROWSER BRIDGE
        // ══════════════════════════════════════════════════════════════════════
        resolveCloudflare: async (url) => {
            const bridge = getBridge();
            if (bridge && (bridge.resolveCloudflare || bridge.openInAppBrowser)) {
                const fn = bridge.resolveCloudflare || bridge.openInAppBrowser;
                const res = await fn({ url });
                return res;
            }
            throw new Error('Cloudflare Resolver requires the Native Android App.');
        },

        openInAppBrowser: async (url, options = {}) => {
            const bridge = getBridge();
            if (bridge && (bridge.openInAppBrowser || bridge.resolveCloudflare)) {
                const fn = bridge.openInAppBrowser || bridge.resolveCloudflare;
                const res = await fn({
                    url,
                    title: options.title || undefined,
                    buttonText: options.buttonText || undefined,
                    promptText: options.promptText || undefined
                });
                return res;
            }
            if (typeof window !== 'undefined') {
                window.open(url, '_blank');
                return { success: true, openedExternally: true };
            }
            throw new Error('In-app browser requires the Native Android App.');
        },

        setSiteCookie: async (url, cookie) => {
            const bridge = getBridge();
            if (bridge && bridge.setSiteCookie) {
                try {
                    return await bridge.setSiteCookie({ url, cookie });
                } catch (e) {
                    return { success: false, error: e.message };
                }
            }
            return { success: false, notSupported: true };
        },

        openLofterLoginSheet: async () => {
            const loginUrl = 'https://www.lofter.com/front/login';
            try {
                const res = await NativeBridge.openInAppBrowser(loginUrl, {
                    title: 'Lofter Account Login',
                    buttonText: 'Save Login Session',
                    promptText: 'Log into your NetEase Lofter account below. Once logged in, tap Save Login Session.'
                });
                if (res && res.cookies) {
                    if (window.GeminiNovelDB?.saveSiteAuth) {
                        await window.GeminiNovelDB.saveSiteAuth('lofter', {
                            siteId: 'lofter',
                            cookieString: res.cookies,
                            updatedAt: new Date().toISOString()
                        });
                    }
                    if (NativeBridge.setSiteCookie) {
                        await NativeBridge.setSiteCookie('https://www.lofter.com', res.cookies);
                    }
                    return { success: true, cookies: res.cookies };
                }
                return { success: false, error: 'No cookies captured.' };
            } catch (e) {
                return { success: false, error: e.message || 'Login cancelled or failed' };
            }
        },

        // ══════════════════════════════════════════════════════════════════════
        // NATIVE CORS-FREE WEB CRAWLER & MULTI-PROXY ENGINE
        // ══════════════════════════════════════════════════════════════════════
        fetchUrl: async (url, options = {}) => {
            const bridge = getBridge();
            if (bridge && bridge.fetchUrlNative) {
                const res = await bridge.fetchUrlNative({
                    url,
                    userAgent: options.userAgent || undefined,
                    headers: options.headers || {}
                });
                return {
                    ok: res.status >= 200 && res.status < 400,
                    status: res.status,
                    text: async () => res.data,
                    url: res.url,
                    cookies: res.cookies || ''
                };
            }
            
            // Browser Fallback with local proxy and sub-second multi-proxy redundancy
            const proxies = [
                (u) => `http://127.0.0.1:9090/proxy?url=${encodeURIComponent(u)}`,
                (u) => `https://corsproxy.org/?url=${encodeURIComponent(u)}`,
                (u) => u, // Direct fetch
                (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
                (u) => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u)
            ];

            let lastErr = null;
            for (const proxyFn of proxies) {
                try {
                    const target = proxyFn(url);
                    const res = await fetch(target, { ...options, signal: AbortSignal.timeout(options.timeout || 4500) });
                    if (res.ok) {
                        return res;
                    }
                } catch (err) {
                    lastErr = err;
                }
            }
            throw lastErr || new Error('Failed to fetch URL across all available networks.');
        },

        downloadBinary: async (url, options = {}) => {
            const bridge = getBridge();
            if (bridge && bridge.downloadBinaryNative) {
                const res = await bridge.downloadBinaryNative({
                    url,
                    userAgent: options.userAgent || undefined,
                    referer: options.referer || undefined
                });
                if (res && res.base64) {
                    const binaryString = atob(res.base64);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    return bytes.buffer;
                }
            }
            
            // Browser Fallback with image CDN and multi-proxy redundancy
            const isImg = /\.(jpg|jpeg|png|webp|gif|avif)/i.test(url);
            const cleanNoProto = url.replace(/^https?:\/\//i, '');
            const proxies = [
                (u) => u,
                ...(isImg ? [(u) => `https://images.weserv.nl/?url=${encodeURIComponent(cleanNoProto)}`] : []),
                (u) => `https://corsproxy.org/?url=${encodeURIComponent(u)}`,
                (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u)
            ];

            for (const proxyFn of proxies) {
                try {
                    const target = proxyFn(url);
                    const res = await fetch(target, { ...options, signal: AbortSignal.timeout(options.timeout || 6000) });
                    if (res.ok) {
                        return await res.arrayBuffer();
                    }
                } catch (err) {
                    // Try next proxy
                }
            }
            throw new Error('Could not download binary file across network.');
        },

        adbLog: (level = 'INFO', tag = 'App', message = '', writeFile = true) => {
            const bridge = getBridge();
            if (bridge && typeof bridge.adbLog === 'function') {
                try {
                    bridge.adbLog({
                        level: String(level || 'INFO').toUpperCase(),
                        tag: String(tag || 'App'),
                        message: String(message || ''),
                        writeFile: Boolean(writeFile)
                    }).catch(() => {});
                } catch (_) {}
            }
        },

        readProcessLogcat: async (maxLines = 1500) => {
            const bridge = getBridge();
            if (bridge && typeof bridge.readProcessLogcat === 'function') {
                try {
                    return await bridge.readProcessLogcat({ maxLines: Number(maxLines) || 1500 });
                } catch (e) {
                    return { unsupported: false, pid: 0, lines: [], count: 0, error: e?.message || 'Logcat read failed' };
                }
            }
            return { unsupported: true, pid: 0, lines: [], count: 0 };
        },

        clearProcessLogcat: async () => {
            const bridge = getBridge();
            if (bridge && typeof bridge.clearProcessLogcat === 'function') {
                try {
                    return await bridge.clearProcessLogcat();
                } catch (_) {}
            }
            return { success: false, unsupported: true };
        },

        shareDiagnosticsFile: async (text, version = (typeof VERSION !== 'undefined' ? VERSION : '')) => {
            const bridge = getBridge();
            if (bridge && typeof bridge.shareDiagnosticsFile === 'function') {
                return await bridge.shareDiagnosticsFile({ text: String(text || ''), version: String(version || '') });
            }
            const stamp = new Date().toISOString().replace(/[:T-]/g, '').slice(0, 14);
            const fileName = `gemini_diagnostics_${stamp}.txt`;
            const blob = new Blob([String(text || '')], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                try { document.body.removeChild(a); } catch (_) {}
                try { URL.revokeObjectURL(url); } catch (_) {}
            }, 600);
            return { success: true, fileName };
        },

        exitApp: async () => {
            const bridge = getBridge();
            if (bridge && typeof bridge.exitApp === 'function') {
                try {
                    await bridge.exitApp();
                    return;
                } catch (_) {}
            }
            if (window.Capacitor?.Plugins?.App?.exitApp) {
                try {
                    window.Capacitor.Plugins.App.exitApp();
                    return;
                } catch (_) {}
            }
            try {
                window.close();
            } catch (_) {}
        }
    };

    if (typeof window !== 'undefined') {
        window.handleIncomingAndroidShare = function(sharedText) {
            if (!sharedText || typeof sharedText !== 'string') return;
            const text = sharedText.trim();
            window._pendingSharedText = text;
            window.dispatchEvent(new CustomEvent('incoming-android-share', { detail: { text } }));
        };
    }

    console.log("Native Android Superpowers Bridge Initialized (with Multi-Proxy Redundancy)!");
})();
