package com.exzyo.geminitranslator;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static volatile boolean crashHandlerInstalled = false;
    private volatile int lastTopInsetDp = 0;
    private volatile int lastBottomInsetDp = 0;

    private void injectSafeAreaInsets() {
        try {
            if (bridge == null || bridge.getWebView() == null) return;
            final int top = lastTopInsetDp;
            final int bottom = lastBottomInsetDp;
            final String js = "(function(){try{" +
                "var d=document.documentElement;" +
                "if(d&&d.style){d.style.setProperty('--safe-top','" + top + "px');d.style.setProperty('--safe-bottom','" + bottom + "px');}" +
                "window.__androidSafeInsets={top:" + top + ",bottom:" + bottom + "};" +
                "}catch(e){}})();";
            bridge.getWebView().post(() -> {
                try {
                    if (bridge != null && bridge.getWebView() != null) {
                        bridge.getWebView().evaluateJavascript(js, null);
                    }
                } catch (Exception ignored) {}
            });
        } catch (Exception ignored) {}
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeAndroidBridgePlugin.class);
        registerPlugin(NativeEpubMergerPlugin.class);
        super.onCreate(savedInstanceState);

        if (!crashHandlerInstalled) {
            crashHandlerInstalled = true;
            final Thread.UncaughtExceptionHandler origHandler = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
                try {
                    String stack = android.util.Log.getStackTraceString(throwable);
                    NativeAndroidBridgePlugin.appendDiagnosticsLine(
                        getApplicationContext(),
                        "ERROR",
                        "FATAL_CRASH",
                        "Uncaught exception on thread " + (thread != null ? thread.getName() : "unknown") + ": " +
                            (throwable != null ? throwable.getMessage() : "") + (stack != null && !stack.isEmpty() ? "\n" + stack : "")
                    );
                } catch (Throwable ignored) {}
                if (origHandler != null) origHandler.uncaughtException(thread, throwable);
            });
        }

        // Ensure edge-to-edge layout and inject exact system status bar + cutout safe-area insets into CSS
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                android.view.WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                getWindow().setAttributes(lp);
            }
            androidx.core.view.WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
            getWindow().getDecorView().setBackgroundColor(android.graphics.Color.parseColor("#030712"));
            new androidx.core.view.WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(false);
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, windowInsets) -> {
                try {
                    androidx.core.graphics.Insets sys = windowInsets.getInsets(
                        androidx.core.view.WindowInsetsCompat.Type.statusBars() | androidx.core.view.WindowInsetsCompat.Type.displayCutout()
                    );
                    androidx.core.graphics.Insets nav = windowInsets.getInsets(
                        androidx.core.view.WindowInsetsCompat.Type.navigationBars()
                    );
                    float density = getResources().getDisplayMetrics().density;
                    if (density <= 0f) density = 1f;
                    lastTopInsetDp = Math.max(0, Math.round(sys.top / density));
                    lastBottomInsetDp = Math.max(0, Math.round(nav.bottom / density));
                    injectSafeAreaInsets();
                } catch (Exception ignored) {}
                return windowInsets;
            });
            androidx.core.view.ViewCompat.requestApplyInsets(getWindow().getDecorView());
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().postDelayed(this::injectSafeAreaInsets, 350);
                bridge.getWebView().postDelayed(this::injectSafeAreaInsets, 1200);
            }
        } catch (Exception ignored) {}

        // Enable Chrome remote debugging and verbose adb console output
        android.webkit.WebView.setWebContentsDebuggingEnabled(true);

        // Ensure WebView uses default compositor pipeline and dark background to prevent any flash
        try {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().setBackgroundColor(android.graphics.Color.parseColor("#090A0F"));
                android.webkit.WebSettings webSettings = bridge.getWebView().getSettings();
                webSettings.setMediaPlaybackRequiresUserGesture(false);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    webSettings.setOffscreenPreRaster(true);
                }
                bridge.getWebView().setVerticalScrollBarEnabled(false);
                bridge.getWebView().setHorizontalScrollBarEnabled(false);
                bridge.getWebView().setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
            }
        } catch (Exception ignored) {}

        // Add crash shield: prevent Android from killing app if WebView render process exits
        try {
            if (bridge != null) {
                bridge.addWebViewListener(new com.getcapacitor.WebViewListener() {
                    @Override
                    public boolean onRenderProcessGone(android.webkit.WebView view, android.webkit.RenderProcessGoneDetail detail) {
                        android.util.Log.e("GeminiTranslator", "WebView render process exited. Recovering gracefully.");
                        try {
                            if (view != null) {
                                android.view.ViewGroup parent = (android.view.ViewGroup) view.getParent();
                                if (parent != null) parent.removeView(view);
                                view.destroy();
                            }
                        } catch (Exception ignored) {}
                        MainActivity.this.recreate();
                        return true;
                    }
                });
            }
        } catch (Exception ignored) {}

        // Request runtime notification permission on Android 13+ (API 33+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }

        // Centralized Hardware & Edge-Swipe Back Button Interceptor
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                try {
                    if (bridge != null && bridge.getWebView() != null) {
                        bridge.getWebView().evaluateJavascript(
                            "(function() {" +
                            "  if (window.NavigationEngine && typeof window.NavigationEngine.handleHardwareBack === 'function') {" +
                            "    return window.NavigationEngine.handleHardwareBack() ? 'true' : 'false';" +
                            "  }" +
                            "  return 'false';" +
                            "})()",
                            value -> {
                                if (value == null || "\"false\"".equals(value) || "false".equals(value) || "null".equals(value)) {
                                    runOnUiThread(() -> {
                                        setEnabled(false);
                                        MainActivity.this.finish();
                                    });
                                }
                            }
                        );
                        return;
                    }
                } catch (Exception e) {
                    android.util.Log.w("GeminiTranslator", "Back button intercept error: " + e.getMessage());
                }
                setEnabled(false);
                MainActivity.this.finish();
            }
        });

        // Handle direct tap from Audio Player notification
        handleAudioPlayerIntent(getIntent());

        // Handle incoming Android system share (e.g. from Lofter app)
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAudioPlayerIntent(intent);
        handleShareIntent(intent);
    }

    private void handleShareIntent(android.content.Intent intent) {
        if (intent != null && android.content.Intent.ACTION_SEND.equals(intent.getAction())) {
            String sharedText = intent.getStringExtra(android.content.Intent.EXTRA_TEXT);
            if (sharedText == null) {
                CharSequence cs = intent.getCharSequenceExtra(android.content.Intent.EXTRA_TEXT);
                if (cs != null) sharedText = cs.toString();
            }
            if (sharedText != null && !sharedText.trim().isEmpty()) {
                final String textToSend = sharedText.trim();
                try {
                    if (bridge != null && bridge.getWebView() != null) {
                        org.json.JSONObject payload = new org.json.JSONObject();
                        payload.put("text", textToSend);
                        final String jsScript =
                            "(function() {" +
                            "  var shareText = " + payload.toString() + ".text;" +
                            "  window._pendingSharedText = shareText;" +
                            "  if (typeof window.handleIncomingAndroidShare === 'function') {" +
                            "    window.handleIncomingAndroidShare(shareText);" +
                            "  } else {" +
                            "    window.dispatchEvent(new CustomEvent('incoming-android-share', { detail: { text: shareText } }));" +
                            "  }" +
                            "})()";
                        bridge.getWebView().post(() -> {
                            try {
                                bridge.getWebView().evaluateJavascript(jsScript, null);
                            } catch (Exception ignored) {}
                        });
                        bridge.getWebView().postDelayed(() -> {
                            try {
                                bridge.getWebView().evaluateJavascript(jsScript, null);
                            } catch (Exception ignored) {}
                        }, 500);
                    }
                } catch (Exception ignored) {}
            }
        }
    }

    private void handleAudioPlayerIntent(android.content.Intent intent) {
        if (intent != null && "ACTION_OPEN_AUDIO_PLAYER".equals(intent.getAction())) {
            try {
                if (bridge != null && bridge.getWebView() != null) {
                    final String jsScript =
                        "(function() {" +
                        "  window._pendingOpenAudioPlayer = true;" +
                        "  if (typeof window.openFullscreenAudioPlayer === 'function') {" +
                        "    window.openFullscreenAudioPlayer();" +
                        "  } else {" +
                        "    window.dispatchEvent(new CustomEvent('open-fullscreen-audio-player'));" +
                        "  }" +
                        "})()";
                    bridge.getWebView().post(() -> {
                        try {
                            bridge.getWebView().evaluateJavascript(jsScript, null);
                        } catch (Exception ignored) {}
                    });
                    bridge.getWebView().postDelayed(() -> {
                        try {
                            bridge.getWebView().evaluateJavascript(jsScript, null);
                        } catch (Exception ignored) {}
                    }, 400);
                }
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        injectSafeAreaInsets();
    }

    @Override
    public void onPause() {
        super.onPause();
        // Prevent Chromium / Android WebView from pausing timers, RAF, and Promises when backgrounded
        try {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().onResume();
                bridge.getWebView().resumeTimers();
                bridge.getWebView().dispatchWindowVisibilityChanged(android.view.View.VISIBLE);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onStop() {
        super.onStop();
        // Keep timers alive even when activity is completely stopped/covered
        try {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().onResume();
                bridge.getWebView().resumeTimers();
                bridge.getWebView().dispatchWindowVisibilityChanged(android.view.View.VISIBLE);
            }
        } catch (Exception ignored) {}
    }
}
