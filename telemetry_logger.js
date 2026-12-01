/**
 * Gemini Translator - System Diagnostics & Telemetry Logger (v8.13.1)
 * Manages KeyPool leasing, error tracking, and ultra-high-performance zero-overhead telemetry
 */
(function(window) {
  // In-memory zero-cost cache of settings to avoid continuous synchronous localStorage.getItem calls
  let _telemetryEnabled = false;
  let _telemetryVerbose = false;
  let _adbLoggingEnabled = true;
  let _liveLogcatEnabled = false;
  let _liveLogcatAutoRefresh = false;
  let _telemetryServerUrl = 'http://127.0.0.1:9090';
  let _backoffUntil = 0;
  let _consecutiveFailures = 0;

  function syncConfigFromStorage() {
    try {
      if (typeof localStorage !== 'undefined') {
        _telemetryEnabled = localStorage.getItem('telemetry_enabled') !== 'false';
        _telemetryVerbose = localStorage.getItem('telemetry_verbose') === 'true';
        _adbLoggingEnabled = localStorage.getItem('gemini_adb_logging') !== 'false';
        _liveLogcatEnabled = localStorage.getItem('gemini_live_logcat') === 'true';
        _liveLogcatAutoRefresh = localStorage.getItem('gemini_live_logcat_autorefresh') === 'true';
        const defaultServer = (typeof window !== 'undefined' && window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
          ? 'http://127.0.0.1:9090'
          : (localStorage.getItem('telemetry_server_url') || 'http://127.0.0.1:9090');
        _telemetryServerUrl = localStorage.getItem('telemetry_server_url') || defaultServer;
      }
    } catch(e) {}
  }
  syncConfigFromStorage();

  // Keep in-memory cache instantly updated if localStorage is modified
  if (typeof localStorage !== 'undefined') {
    try {
      const _origSetItem = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function(key, val) {
        _origSetItem(key, val);
        if (key === 'telemetry_enabled') _telemetryEnabled = val !== 'false';
        else if (key === 'telemetry_verbose') _telemetryVerbose = val === 'true';
        else if (key === 'gemini_adb_logging') _adbLoggingEnabled = val !== 'false';
        else if (key === 'gemini_live_logcat') _liveLogcatEnabled = val === 'true';
        else if (key === 'gemini_live_logcat_autorefresh') _liveLogcatAutoRefresh = val === 'true';
        else if (key === 'telemetry_server_url') {
          _telemetryServerUrl = val;
          _consecutiveFailures = 0;
          _backoffUntil = 0;
        }
      };
    } catch(_) {}
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', syncConfigFromStorage);
  }

  // Explicit helper to update telemetry and ADB logcat configuration programmatically
  window.updateTelemetryConfig = function(opts = {}) {
    if (opts.enabled !== undefined) _telemetryEnabled = !!opts.enabled;
    if (opts.verbose !== undefined) _telemetryVerbose = !!opts.verbose;
    if (opts.serverUrl !== undefined) {
      _telemetryServerUrl = opts.serverUrl;
      _consecutiveFailures = 0;
      _backoffUntil = 0;
    }
  };
  window.updateAdbLogConfig = function(opts = {}) {
    try {
      if (opts.adbLogging !== undefined) {
        _adbLoggingEnabled = !!opts.adbLogging;
        if (typeof localStorage !== 'undefined') localStorage.setItem('gemini_adb_logging', String(_adbLoggingEnabled));
      }
      if (opts.liveLogcat !== undefined) {
        _liveLogcatEnabled = !!opts.liveLogcat;
        if (typeof localStorage !== 'undefined') localStorage.setItem('gemini_live_logcat', String(_liveLogcatEnabled));
      }
      if (opts.autoRefresh !== undefined) {
        _liveLogcatAutoRefresh = !!opts.autoRefresh;
        if (typeof localStorage !== 'undefined') localStorage.setItem('gemini_live_logcat_autorefresh', String(_liveLogcatAutoRefresh));
      }
    } catch(_) {}
  };
  window.getAdbLogConfig = () => ({
    adbLogging: _adbLoggingEnabled,
    liveLogcat: _liveLogcatEnabled,
    autoRefresh: _liveLogcatAutoRefresh
  });
  window.isTelemetryActive = () => _telemetryEnabled;

  const maskKey = (k) => (!k ? '' : (k.length > 10 ? `${k.slice(0, 6)}…${k.slice(-4)}` : k));

  const isVerbose = () => _telemetryVerbose;

  // Sanitize telemetry payloads: mask API keys and truncate massive novel texts (allows deep inspection when Deep Debugging is ON)
  const sanitizePayload = (obj, depth = 0) => {
    if (!obj || depth > 3) return obj;
    const verbose = _telemetryVerbose;
    const maxStringLen = verbose ? 12000 : 300;
    const maxPreviewLen = verbose ? 10000 : 200;

    if (typeof obj === 'string') {
      if (/AIzaSy[A-Za-z0-9_-]{33}/.test(obj)) {
        return obj.replace(/AIzaSy[A-Za-z0-9_-]{33}/g, (m) => maskKey(m));
      }
      if (obj.length > maxStringLen) {
        return obj.slice(0, maxPreviewLen) + `… [truncated ${obj.length} chars]`;
      }
      return obj;
    }
    if (Array.isArray(obj)) {
      const maxArr = verbose ? 1000 : 500;
      if (obj.length > maxArr) {
        return [...obj.slice(0, maxArr).map(item => sanitizePayload(item, depth + 1)), `… (${obj.length - maxArr} more items)`];
      }
      return obj.map(item => sanitizePayload(item, depth + 1));
    }
    if (typeof obj === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        if (/key|token|auth/i.test(k) && typeof v === 'string') {
          out[k] = maskKey(v);
        } else if (!verbose && /content|text|html|raw/i.test(k) && typeof v === 'string' && v.length > 200) {
          out[k] = `${v.slice(0, 100)}… (${v.length} chars)`;
        } else {
          out[k] = sanitizePayload(v, depth + 1);
        }
      }
      return out;
    }
    return obj;
  };

  // Offline queue: holds up to 100 events if PC is temporarily unreachable
  const offlineQueue = [];
  const MAX_QUEUE = 100;
  let isFlushing = false;

  /**
   * Wireless Local Wi-Fi Telemetry Dispatcher (Method 2)
   * Streams real-time diagnostics, crawler events, and UI actions to PC Agent
   */
  window.sendTelemetry = function(tag, message, data) {
    // ZERO-COST BAILOUT: When telemetry is turned off, return immediately with zero allocations
    if (!_telemetryEnabled) return;
    if (Date.now() < _backoffUntil) return; // Circuit breaker: do not spam unreachable server

    try {
      const serverUrl = _telemetryServerUrl;
      if (!serverUrl) return;

      const payload = {
        tag: tag || 'APP',
        message: typeof message === 'string' ? message : JSON.stringify(message),
        data: data ? sanitizePayload(data) : null,
        timestamp: Date.now()
      };

      const endpoint = serverUrl.replace(/\/+$/, '') + '/log';

      // Send event
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(res => {
        if (res.ok) {
          _consecutiveFailures = 0;
          if (offlineQueue.length > 0 && !isFlushing) {
            flushOfflineQueue(endpoint);
          }
        } else {
          _consecutiveFailures++;
          if (_consecutiveFailures >= 4) {
            _backoffUntil = Date.now() + 30000; // Pause network attempts for 30s
          }
        }
      }).catch(() => {
        _consecutiveFailures++;
        if (_consecutiveFailures >= 4) {
          _backoffUntil = Date.now() + 30000; // Pause network attempts for 30s
        }
        // Queue if offline
        if (offlineQueue.length < MAX_QUEUE) {
          offlineQueue.push(payload);
        }
      });
    } catch (e) {}
  };

  const flushOfflineQueue = async (endpoint) => {
    isFlushing = true;
    try {
      while (offlineQueue.length > 0) {
        const item = offlineQueue.shift();
        await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item)
        }).catch(() => {
          offlineQueue.unshift(item);
          throw new Error('Still unreachable');
        });
      }
    } catch (e) {
    } finally {
      isFlushing = false;
    }
  };

  /**
   * Standard High-Level Telemetry Helper
   * window.telemetryLog('CRAWLER', 'Scraped chapter 5', { novelId, length })
   */
  window.telemetryLog = function(category, action, details = null, level = 'info') {
    try {
      window.AppLogger?.log(level, category, action, details);
    } catch(e) {
      if (_telemetryEnabled) window.sendTelemetry(category, `[${level.toUpperCase()}] ${action}`, details);
    }
  };

  // Auto-stream console warnings, errors & global crashes to AppLogger, ADB Logcat & PC Agent
  let _inLoggerMirror = false;
  const _origWarn = console.warn;
  const _origError = console.error;
  console.warn = function(...args) {
    _origWarn.apply(console, args);
    if (_inLoggerMirror) return;
    _inLoggerMirror = true;
    try {
      const msg = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
      if (_adbLoggingEnabled && window.NativeBridge?.adbLog) {
        window.NativeBridge.adbLog('WARN', 'Console', msg, true);
      }
      if (_telemetryEnabled) window.sendTelemetry('WARN', msg);
    } catch(e) {} finally {
      _inLoggerMirror = false;
    }
  };
  console.error = function(...args) {
    _origError.apply(console, args);
    if (_inLoggerMirror) return;
    _inLoggerMirror = true;
    try {
      const msg = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
      window.AppLogger?.log('error', 'Console', msg);
    } catch(e) {
      if (_adbLoggingEnabled && window.NativeBridge?.adbLog) {
        try { window.NativeBridge.adbLog('ERROR', 'Console', String(args[0] || 'error'), true); } catch(_) {}
      }
      if (_telemetryEnabled) window.sendTelemetry('ERROR', String(args[0] || 'error'));
    } finally {
      _inLoggerMirror = false;
    }
  };

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('error', (evt) => {
      if (_inLoggerMirror) return;
      _inLoggerMirror = true;
      try {
        const loc = evt?.filename ? `${evt.filename}:${evt.lineno || 0}` : 'window';
        const msg = `${evt?.message || 'Script error'} (${loc})`;
        window.AppLogger?.log('error', 'WindowError', msg);
      } catch(_) {} finally {
        _inLoggerMirror = false;
      }
    });
    window.addEventListener('unhandledrejection', (evt) => {
      if (_inLoggerMirror) return;
      _inLoggerMirror = true;
      try {
        const reason = evt?.reason;
        const msg = reason?.stack || reason?.message || String(reason || 'Unhandled Promise rejection');
        window.AppLogger?.log('error', 'PromiseReject', msg);
      } catch(_) {} finally {
        _inLoggerMirror = false;
      }
    });
  }

  const formatTimestampMs = () => {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${hh}:${mm}:${ss}.${ms}`;
  };

  window.AppLogger = {
    logs: [],
    maxLogs: 600,
    listeners: new Set(),
    log(level, tag, message, details = null) {
      const time = formatTimestampMs();
      const cleanDetails = details ? sanitizePayload(details) : null;
      const entry = { time, level, tag, message, details: cleanDetails };
      this.logs.push(entry);
      if (this.logs.length > this.maxLogs) this.logs.shift();

      const detStr = cleanDetails ? ' ' + (typeof cleanDetails === 'object' ? JSON.stringify(cleanDetails) : String(cleanDetails)) : '';
      if (_telemetryVerbose) {
        console.log(`[${time}][${tag}] ${message}`, detStr);
      }
      if (_adbLoggingEnabled && typeof window !== 'undefined' && window.NativeBridge?.adbLog) {
        try {
          window.NativeBridge.adbLog(level || 'info', tag || 'App', `${message}${detStr}`, true);
        } catch(_) {}
      }

      if (this.listeners.size > 0) {
        this.listeners.forEach(fn => { try { fn(this.logs); } catch(e) {} });
      }
      if (_telemetryEnabled) {
        window.sendTelemetry(tag, `[${String(level || 'info').toUpperCase()}] ${message}`, cleanDetails);
      }
    },
    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    },
    getFormattedText() {
      if (this.logs.length === 0) return 'No diagnostic events recorded.';
      return this.logs.map(l => {
        const det = l.details ? ' ' + (typeof l.details === 'object' ? JSON.stringify(l.details) : String(l.details)) : '';
        return `[${l.time}][${l.level.toUpperCase()}][${l.tag}] ${l.message}${det}`;
      }).join('\n');
    },
    clear() {
      this.logs = [];
      this.listeners.forEach(fn => { try { fn([]); } catch(e) {} });
    }
  };

  const KeyPool = {
    inUse: new Set(),
    coolingUntil: new Map(),
    lastIndex: 0,
    lastLeaseTime: 0,

    async acquireKey(rawKeys, failingKey = null) {
      if (!rawKeys || rawKeys.length === 0) return null;
      const seen = new Set();
      const keys = [];
      for (const item of rawKeys) {
        const keyStr = typeof item === 'string' ? item.trim() : (item?.key ? String(item.key).trim() : '');
        if (keyStr && !seen.has(keyStr)) {
          seen.add(keyStr);
          keys.push(typeof item === 'object' && item !== null ? item : { key: keyStr });
        }
      }
      if (keys.length === 0) return null;
      if (keys.length === 1) return keys[0].key;

      const hasCoolingKeys = Array.from(this.coolingUntil.values()).some(t => t > Date.now());
      const minGap = hasCoolingKeys ? 450 : 300;
      const elapsedSinceLastLease = Date.now() - (this.lastLeaseTime || 0);
      if (elapsedSinceLastLease < minGap) {
        await new Promise(r => setTimeout(r, minGap - elapsedSinceLastLease));
      }

      const now = Date.now();
      if (failingKey) {
        const jitter = Math.floor(Math.random() * 5000);
        const totalCoolMs = 15000 + jitter;
        this.coolingUntil.set(failingKey, now + totalCoolMs);
        window.AppLogger?.log('warn', 'KeyPool', `Key ${maskKey(failingKey)} hit 429 rate-limit. Cooling for ${(totalCoolMs / 1000).toFixed(1)}s.`);
        this.inUse.delete(failingKey);
      }

      const total = keys.length;

      for (let wait = 0; wait < 20; wait++) {
        const currentTime = Date.now();
        for (let step = 1; step <= total; step++) {
          const idx = (this.lastIndex + step) % total;
          const k = keys[idx];
          if (k?.key && k.key !== failingKey && !this.inUse.has(k.key)) {
            const coolTime = this.coolingUntil.get(k.key) || 0;
            if (currentTime >= coolTime) {
              this.lastIndex = idx;
              this.lastLeaseTime = Date.now();
              this.inUse.add(k.key);
              window.AppLogger?.log('info', 'KeyPool', `Leased idle key #${idx + 1} ${maskKey(k.key)} (${this.inUse.size}/${total} in-flight)`);
              return k.key;
            }
          }
        }
        await new Promise(r => setTimeout(r, 1000));
      }

      for (let step = 1; step <= total; step++) {
        const idx = (this.lastIndex + step) % total;
        const k = keys[idx];
        if (k?.key && k.key !== failingKey && !this.inUse.has(k.key)) {
          this.lastIndex = idx;
          this.lastLeaseTime = Date.now();
          this.inUse.add(k.key);
          window.AppLogger?.log('info', 'KeyPool', `Leased fallback key #${idx + 1} ${maskKey(k.key)}`);
          return k.key;
        }
      }
      return keys[0]?.key || null;
    },

    releaseKey(key) {
      if (key) {
        this.inUse.delete(key);
        window.AppLogger?.log('info', 'KeyPool', `Released key ${maskKey(key)} (${this.inUse.size} in-flight)`);
      }
    },

    clearCooldowns() {
      this.coolingUntil.clear();
      this.inUse.clear();
      window.AppLogger?.log('info', 'KeyPool', 'All key cooldowns and in-flight locks cleared.');
    },

    getKeyStatus(key) {
      if (!key) return null;
      const inFlight = this.inUse.has(key);
      const coolUntil = this.coolingUntil.get(key) || 0;
      const now = Date.now();
      const isCooling = coolUntil > now;
      const coolSecondsRemaining = isCooling ? Math.ceil((coolUntil - now) / 1000) : 0;
      return { inFlight, isCooling, coolSecondsRemaining };
    }
  };

  /**
   * Universal Non-Intrusive UI Interaction Interceptor
   * Listens globally for clicks, toggles, and range sliders and emits [UI_ACTION] telemetry
   */
  if (typeof document !== 'undefined') {
    const getElementLabel = (el) => {
      if (!el) return '';
      if (el.getAttribute('data-telemetry')) return el.getAttribute('data-telemetry');
      if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
      if (el.getAttribute('title')) return el.getAttribute('title');

      const txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      if (txt && txt.length <= 40) return txt;

      if (el.tagName === 'INPUT' || el.tagName === 'SELECT') {
        if (el.placeholder) return `Input (${el.placeholder})`;
        if (el.name) return `Input [${el.name}]`;
        if (el.id) return `Input #${el.id}`;
      }
      return el.id ? `#${el.id}` : (el.className ? `.${el.className.split(' ')[0]}` : el.tagName.toLowerCase());
    };

    const getContextContainer = (el) => {
      if (!el) return '';
      const card = el.closest('.card, .modal-box, dialog, .header, .top-hud, .reader-hud, [data-section]');
      if (!card) return '';
      const header = card.querySelector('.card-title, .modal-hd, .hud-title, h1, h2, h3, h4');
      if (header) {
        return (header.innerText || header.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      }
      return card.className ? card.className.split(' ')[0] : '';
    };

    // Global click delegation
    document.addEventListener('click', (e) => {
      // FAST-PATH: If telemetry or deep debugging is OFF, bail out in 0ns before inspecting DOM
      if (!_telemetryEnabled || !_telemetryVerbose) return;
      try {
        const target = e.target.closest('button, a, input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"], .btn, .mini-btn, .icon-btn, .pill-btn, .tab-btn, [role="button"]');
        if (!target || target.hasAttribute('data-telemetry-ignore')) return;

        const label = getElementLabel(target);
        const ctx = getContextContainer(target);

        let detail = null;
        if (target.type === 'checkbox' || target.type === 'radio') {
          detail = { checked: target.checked };
        }

        window.sendTelemetry('UI_ACTION', `Tapped: "${label}"${ctx ? ` in [${ctx}]` : ''}`, detail);
      } catch (err) {}
    }, true);

    // Global change delegation (select, range slider, toggle)
    document.addEventListener('change', (e) => {
      // FAST-PATH: If telemetry or deep debugging is OFF, bail out in 0ns before inspecting DOM
      if (!_telemetryEnabled || !_telemetryVerbose) return;
      try {
        const target = e.target;
        if (!target || target.hasAttribute('data-telemetry-ignore')) return;

        if (target.tagName === 'SELECT') {
          const selText = target.options[target.selectedIndex]?.text || target.value;
          const ctx = getContextContainer(target);
          window.sendTelemetry('UI_ACTION', `Selected option "${selText}" in dropdown${ctx ? ` [${ctx}]` : ''}`);
        } else if (target.type === 'range') {
          const ctx = getContextContainer(target);
          window.sendTelemetry('UI_ACTION', `Adjusted slider to ${target.value}${ctx ? ` [${ctx}]` : ''}`);
        }
      } catch (err) {}
    }, true);
  }

  const TelemetryController = {
    async testConnection(serverUrl, callbacks = {}) {
      const {
        setTesting = () => {},
        setStatus = () => {},
        setStatusMsg = () => {},
        toast = (typeof window !== 'undefined' ? window.toast : console.log)
      } = callbacks;

      setTesting(true);
      setStatusMsg('');
      const cleanUrl = (serverUrl || (typeof localStorage !== 'undefined' && localStorage.getItem('telemetry_server_url')) || 'http://192.168.1.216:9090').replace(/\/+$/, '');

      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        let res;
        try {
          res = await fetch(`${cleanUrl}/ping`, { signal: ctrl.signal });
          if (!res.ok && res.status === 404) {
            res = await fetch(`${cleanUrl}/status`, { signal: ctrl.signal });
          }
        } catch (pingErr) {
          if (pingErr.name === 'AbortError') throw pingErr;
          res = await fetch(`${cleanUrl}/status`, { signal: ctrl.signal });
        }
        clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json().catch(() => ({}));
        setStatus('connected');
        setStatusMsg(`Connected! Telemetry Server active at ${cleanUrl} (Host: ${data.host || 'PC'})`);
        if (typeof window !== 'undefined' && typeof window.updateTelemetryConfig === 'function') {
          window.updateTelemetryConfig({ serverUrl: cleanUrl });
        }
        if (typeof toast === 'function') toast('Connected to PC Agent Telemetry!', 'success');
        if (typeof window !== 'undefined' && typeof window.sendTelemetry === 'function') {
          window.sendTelemetry('PING', 'Android device successfully connected to PC Telemetry Server!', {
            userAgent: (typeof navigator !== 'undefined' ? navigator.userAgent : '')
          });
        }
        return { success: true, data };
      } catch (err) {
        setStatus('error');
        setStatusMsg(`Could not connect to ${cleanUrl}: ${err.message}. Ensure PC and phone are on the same Wi-Fi.`);
        if (typeof toast === 'function') toast('Connection failed. Check Wi-Fi & URL.', 'error');
        return { success: false, error: err };
      } finally {
        setTesting(false);
      }
    },

    async clearServerLogs(serverUrl, callbacks = {}) {
      const {
        toast = (typeof window !== 'undefined' ? window.toast : console.log)
      } = callbacks;
      const cleanUrl = (serverUrl || (typeof localStorage !== 'undefined' && localStorage.getItem('telemetry_server_url')) || 'http://192.168.1.216:9090').replace(/\/+$/, '');

      try {
        await fetch(`${cleanUrl}/clear`, { method: 'POST' });
        if (typeof window !== 'undefined' && window.AppLogger && typeof window.AppLogger.clear === 'function') {
          window.AppLogger.clear();
        }
        if (typeof window !== 'undefined' && typeof window.telemetryLog === 'function') {
          window.telemetryLog('CONFIG', 'Cleared all live telemetry logs on PC & device.');
        }
        if (typeof toast === 'function') toast('Telemetry logs cleared on PC & device.', 'info');
        return { success: true };
      } catch (e) {
        if (typeof toast === 'function') toast('Could not clear server logs: ' + e.message, 'error');
        return { success: false, error: e };
      }
    }
  };

  window.TelemetryController = TelemetryController;
  if (typeof global !== 'undefined') {
    global.TelemetryController = TelemetryController;
  }
  window.maskKey = maskKey;
  window.KeyPool = KeyPool;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      TelemetryController,
      maskKey,
      KeyPool
    };
  }
})(typeof window !== 'undefined' ? window : this);
