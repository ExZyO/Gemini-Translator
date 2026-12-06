(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root.React);
  } else {
    var api = factory(root.React);
    root.OmniFloatingNav = api;
    root.LiquidGlassDock = api.LiquidGlassDock;
    root.OmniBackStack = api.OmniBackStack;
    if (root.NavigationEngine) {
      root.NavigationEngine.LiquidGlassDock = api.LiquidGlassDock;
      root.NavigationEngine.OmniBackStack = api.OmniBackStack;
    }
  }
}(typeof self !== 'undefined' ? self : this, function (React) {
  'use strict';

  var backHandlers = [];

  var OmniBackStack = {
    push: function (id, fn) {
      if (!id || typeof fn !== 'function') return function () {};
      backHandlers = backHandlers.filter(function (item) { return item.id !== id; });
      backHandlers.push({ id: id, fn: fn });
      return function () { OmniBackStack.remove(id); };
    },
    remove: function (id) {
      backHandlers = backHandlers.filter(function (item) { return item.id !== id; });
    },
    pop: function () {
      for (var i = backHandlers.length - 1; i >= 0; i--) {
        var entry = backHandlers[i];
        try {
          if (entry && typeof entry.fn === 'function' && entry.fn() === true) {
            return true;
          }
        } catch (_) {}
      }
      return false;
    },
    clear: function () {
      backHandlers = [];
    },
    size: function () {
      return backHandlers.length;
    }
  };

  function getHooks() {
    var R = React || (typeof window !== 'undefined' ? window.React : null);
    if (!R) return null;
    return R;
  }

  function OmniLiquidGlassDock(props) {
    var R = getHooks();
    if (!R) return null;
    var h = R.createElement;
    var useState = R.useState;
    var useEffect = R.useEffect;
    var useRef = R.useRef;

    var activeTab = props && props.activeTab ? props.activeTab : 'history';
    var navItems = Array.isArray(props && props.navItems) ? props.navItems : [];
    var onSelectTab = props && props.onSelectTab ? props.onSelectTab : function () {};
    var externalHidden = !!(props && props.hidden);

    var pillRef = useRef(null);
    var _compact = useState(false);
    var isCompact = _compact[0], setIsCompact = _compact[1];

    var _navStyle = useState(function () {
      try {
        if (typeof window !== 'undefined' && window.OmniThemeEngine && typeof window.OmniThemeEngine.getPrefs === 'function') {
          return window.OmniThemeEngine.getPrefs().navBarStyle || 'adaptive';
        }
        return (typeof localStorage !== 'undefined' && localStorage.getItem('omni_navbar_style')) || 'adaptive';
      } catch (_) {
        return 'adaptive';
      }
    });
    var navBarStyle = _navStyle[0], setNavBarStyle = _navStyle[1];

    var _bodyHidden = useState(false);
    var bodyHidden = _bodyHidden[0], setBodyHidden = _bodyHidden[1];

    var _pillW = useState(348);
    var pillW = _pillW[0], setPillW = _pillW[1];

    var _drag = useState({ active: false, thumbLeft: null, hoverIdx: -1 });
    var drag = _drag[0], setDrag = _drag[1];

    var gestureRef = useRef({
      down: false,
      moved: false,
      startX: 0,
      startY: 0,
      pointerId: null,
      hoverIdx: -1
    });

    var lastScrollYRef = useRef(typeof window !== 'undefined' ? (window.scrollY || 0) : 0);

    var count = navItems.length || 5;
    var activeIdx = Math.max(0, navItems.findIndex(function (it) { return it && it[0] === activeTab; }));
    var isClassic = navBarStyle === 'classic';
    var effectiveCompact = !isClassic && (navBarStyle === 'compact' || (navBarStyle === 'adaptive' && isCompact));

    // Sync navBarStyle from OmniThemeEngine live
    useEffect(function () {
      function syncStyle(p) {
        if (p && p.navBarStyle) {
          setNavBarStyle(p.navBarStyle);
          return;
        }
        try {
          if (typeof window !== 'undefined' && window.OmniThemeEngine && typeof window.OmniThemeEngine.getPrefs === 'function') {
            setNavBarStyle(window.OmniThemeEngine.getPrefs().navBarStyle || 'adaptive');
          }
        } catch (_) {}
      }
      var unsub = null;
      if (typeof window !== 'undefined' && window.OmniThemeEngine && typeof window.OmniThemeEngine.subscribe === 'function') {
        unsub = window.OmniThemeEngine.subscribe(syncStyle);
      }
      function onEvt(e) { syncStyle(e && e.detail); }
      if (typeof window !== 'undefined') window.addEventListener('omni-theme-change', onEvt);
      return function () {
        if (typeof unsub === 'function') unsub();
        if (typeof window !== 'undefined') window.removeEventListener('omni-theme-change', onEvt);
      };
    }, []);

    // Track pill geometry cleanly for responsive thumb sizing across adaptive/compact/classic switches
    useEffect(function () {
      function measure() {
        if (!pillRef.current) return;
        var rect = pillRef.current.getBoundingClientRect();
        if (rect && rect.width > 40) setPillW(rect.width);
      }
      measure();
      var t1 = setTimeout(measure, 60);
      var t2 = setTimeout(measure, 260);
      var ro = null;
      if (typeof ResizeObserver !== 'undefined' && pillRef.current) {
        try {
          ro = new ResizeObserver(measure);
          ro.observe(pillRef.current);
        } catch (_) {}
      }
      window.addEventListener('resize', measure);
      return function () {
        clearTimeout(t1);
        clearTimeout(t2);
        if (ro) try { ro.disconnect(); } catch (_) {}
        window.removeEventListener('resize', measure);
      };
    }, [count, activeTab, navBarStyle, effectiveCompact]);

    // Scroll-responsive morph (64px <-> 48px) + always expand near top
    useEffect(function () {
      function getScrollY() {
        var docEl = typeof document !== 'undefined' ? document.documentElement : null;
        var bodyEl = typeof document !== 'undefined' ? document.body : null;
        return Math.max(
          window.scrollY || 0,
          window.pageYOffset || 0,
          (docEl && docEl.scrollTop) || 0,
          (bodyEl && bodyEl.scrollTop) || 0
        );
      }
      var rafId = 0;
      function applyScroll() {
        rafId = 0;
        var y = getScrollY();
        var prev = lastScrollYRef.current;
        var dy = y - prev;
        if (y < 24) {
          setIsCompact(false);
        } else if (dy > 8 && y > 48) {
          setIsCompact(true);
        } else if (dy < -6) {
          setIsCompact(false);
        }
        lastScrollYRef.current = y;
      }
      function onScroll() {
        if (rafId) return;
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(applyScroll);
        } else {
          applyScroll();
        }
      }
      function onDocScrollCapture(e) {
        if (typeof document === 'undefined') return;
        var t = e && e.target;
        if (t === document || t === document.documentElement || t === document.body) {
          onScroll();
        }
      }
      window.addEventListener('scroll', onScroll, { passive: true });
      if (typeof document !== 'undefined') {
        document.addEventListener('scroll', onDocScrollCapture, { capture: true, passive: true });
      }
      return function () {
        if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        window.removeEventListener('scroll', onScroll);
        if (typeof document !== 'undefined') {
          document.removeEventListener('scroll', onDocScrollCapture, { capture: true });
        }
      };
    }, []);

    // Expand pill cleanly when switching tabs
    useEffect(function () {
      lastScrollYRef.current = 0;
      setIsCompact(false);
    }, [activeTab]);

    // Hide navbar ONLY when an actual fullscreen reader, EPUB editor, or active multi-select bar is mounted
    useEffect(function () {
      if (typeof document === 'undefined') return;
      function isElVisible(sel) {
        var el = document.querySelector(sel);
        if (!el || el.classList.contains('hidden')) return false;
        var st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
        return !st || (st.display !== 'none' && st.visibility !== 'hidden');
      }
      function syncBodyFlags() {
        var cl = document.body.classList;
        var hasMultiSelect = cl.contains('is-multi-select') && isElVisible('.omni-select-dock');
        if (cl.contains('is-fullscreen-reader') && !isElVisible('.moon-reader-overlay, #moon-reader-modal, [data-modal="moon-reader"]')) {
          cl.remove('is-fullscreen-reader');
        }
        if (cl.contains('is-fullscreen-editor') && !isElVisible('#epub-editor-overlay, .epub-editor-overlay')) {
          cl.remove('is-fullscreen-editor');
        }
        var hide = hasMultiSelect || cl.contains('is-fullscreen-reader') || cl.contains('is-fullscreen-editor');
        setBodyHidden(hide);
      }
      syncBodyFlags();
      var obs = typeof MutationObserver !== 'undefined' ? new MutationObserver(syncBodyFlags) : null;
      if (obs) obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      window.addEventListener('focus', syncBodyFlags);
      document.addEventListener('visibilitychange', syncBodyFlags);
      return function () {
        if (obs) obs.disconnect();
        window.removeEventListener('focus', syncBodyFlags);
        document.removeEventListener('visibilitychange', syncBodyFlags);
      };
    }, [activeTab]);

    var pad = isClassic ? 6 : 4;
    var usableW = Math.max(60, pillW - pad * 2);
    var slotW = usableW / count;
    var restingLeft = pad + activeIdx * slotW;
    var thumbLeft = drag.active && drag.thumbLeft !== null ? drag.thumbLeft : restingLeft;

    function clientXToState(clientX) {
      var el = pillRef.current;
      if (!el) return { left: restingLeft, idx: activeIdx };
      var rect = el.getBoundingClientRect();
      var w = rect.width || pillW;
      var innerW = Math.max(60, w - pad * 2);
      var sW = innerW / count;
      var rel = clientX - rect.left - pad;
      var clampedLeft = Math.max(pad, Math.min(pad + (count - 1) * sW, pad + rel - sW * 0.5));
      var idx = Math.max(0, Math.min(count - 1, Math.floor(rel / sW)));
      return { left: clampedLeft, idx: idx };
    }

    function handlePointerDown(e) {
      if (e.button && e.button !== 0) return;
      gestureRef.current = {
        down: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        pointerId: e.pointerId,
        hoverIdx: activeIdx
      };
    }

    function handlePointerMove(e) {
      var g = gestureRef.current;
      if (!g.down) return;
      var dx = Math.abs(e.clientX - g.startX);
      var dy = Math.abs(e.clientY - g.startY);
      if (!g.moved && dx > 8 && dx >= dy * 0.9) {
        g.moved = true;
        try {
          if (pillRef.current && pillRef.current.setPointerCapture && g.pointerId != null) {
            pillRef.current.setPointerCapture(g.pointerId);
          }
        } catch (err) {}
      }
      if (!g.moved) return;
      var st = clientXToState(e.clientX);
      if (st.idx !== g.hoverIdx) {
        g.hoverIdx = st.idx;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(4); } catch (err) {}
        }
      }
      setDrag({ active: true, thumbLeft: st.left, hoverIdx: st.idx });
    }

    function finishDrag(commit) {
      var g = gestureRef.current;
      if (!g.down) return;
      var wasMoved = g.moved;
      var finalIdx = g.hoverIdx;
      g.down = false;
      g.moved = false;
      try {
        if (pillRef.current && pillRef.current.releasePointerCapture && g.pointerId != null) {
          pillRef.current.releasePointerCapture(g.pointerId);
        }
      } catch (err) {}
      setDrag({ active: false, thumbLeft: null, hoverIdx: -1 });
      if (commit && wasMoved && finalIdx >= 0 && navItems[finalIdx]) {
        onSelectTab(navItems[finalIdx][0]);
      }
    }

    function handleItemClick(key, idx) {
      if (gestureRef.current.moved) return;
      if (key === activeTab) {
        setIsCompact(false);
        try {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err) {
          window.scrollTo(0, 0);
        }
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(4); } catch (err) {}
      }
      onSelectTab(key, idx);
    }

    var isHidden = externalHidden || bodyHidden;
    var highlightedIdx = drag.active && drag.hoverIdx >= 0 ? drag.hoverIdx : activeIdx;

    return h('nav', {
      className: 'omni-nav-wrap' + (isClassic ? ' is-classic' : '') + (effectiveCompact ? ' is-compact-wrap' : '') + (isHidden ? ' is-hidden' : ''),
      'data-nav-style': navBarStyle,
      'aria-label': 'Main navigation'
    },
      h('div', {
        ref: pillRef,
        className: 'omni-nav-pill' + (effectiveCompact ? ' is-compact' : '') + (isClassic ? ' is-classic' : '') + (drag.active ? ' is-dragging' : ''),
        style: { '--nav-count': count },
        onPointerDown: handlePointerDown,
        onPointerMove: handlePointerMove,
        onPointerUp: function () { finishDrag(true); },
        onPointerCancel: function () { finishDrag(false); }
      },
        h('div', { className: 'omni-nav-glint', 'aria-hidden': 'true' }),
        h('div', { className: 'omni-nav-sheen', 'aria-hidden': 'true' }),
        h('div', {
          className: 'omni-nav-thumb',
          'aria-hidden': 'true',
          style: {
            width: Math.max(36, slotW) + 'px',
            transform: 'translate3d(' + thumbLeft + 'px, 0, 0)'
          }
        }),
        navItems.map(function (item, idx) {
          var key = item[0];
          var label = item[1];
          var IconComp = item[2];
          var isActive = idx === highlightedIdx;
          return h('button', {
            key: key,
            type: 'button',
            className: 'omni-nav-btn' + (isActive ? ' is-active' : ''),
            'data-nav-tab': key,
            'aria-current': key === activeTab ? 'page' : undefined,
            onClick: function () { handleItemClick(key, idx); }
          },
            h('span', { className: 'omni-nav-icon' },
              typeof IconComp === 'function' ? h(IconComp, { size: effectiveCompact ? 22 : 21, strokeWidth: isActive ? 2.35 : 1.85 }) : null
            ),
            h('span', { className: 'omni-nav-label' }, label)
          );
        })
      )
    );
  }

  return {
    LiquidGlassDock: OmniLiquidGlassDock,
    OmniFloatingNav: OmniLiquidGlassDock,
    OmniBackStack: OmniBackStack
  };
}));
