package com.exzyo.geminitranslator;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import java.util.Locale;
import java.util.Set;
import java.util.List;
import java.util.ArrayList;
import android.content.Intent;
import android.content.ComponentName;
import android.content.ClipboardManager;
import android.content.ClipData;
import android.content.BroadcastReceiver;
import android.content.IntentFilter;
import android.net.Uri;
import android.media.AudioManager;
import android.media.MediaScannerConnection;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.media.MediaMetadata;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.os.SystemClock;
import android.widget.Toast;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import android.provider.DocumentsContract;
import android.database.Cursor;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Enumeration;
import java.text.SimpleDateFormat;

import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.io.BufferedInputStream;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.reflect.Field;
import java.net.CookieHandler;
import java.net.CookiePolicy;
import java.net.HttpURLConnection;
import java.net.ProtocolException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "NativeAndroidBridge")
public class NativeAndroidBridgePlugin extends Plugin {
    private static final String TAG = "NativeAndroidBridge";
    private static final String CHANNEL_ID = "gemini_translator_progress";
    private static final String CHANNEL_ID_COMPLETION = "gemini_completion_alerts";
    private static final String CHANNEL_ID_AUDIO = "gemini_audio_playback";
    private static final int NOTIFICATION_ID = 1001;
    private static final int COMPLETE_NOTIFICATION_ID = 1002;
    private static final int AUDIO_NOTIFICATION_ID = 8888;
    private static final String DEFAULT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

    private String getDefaultUserAgent() {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                String ua = android.webkit.WebSettings.getDefaultUserAgent(ctx);
                if (ua != null) {
                    // Chimanew section 6.4: Strip WebView identifiers to prevent anti-bot blocking
                    return ua.replace("; wv", "");
                }
            }
        } catch (Throwable ignored) {}
        return DEFAULT_UA;
    }

    private InputStream wrapDecompressStream(HttpURLConnection conn, InputStream is) {
        if (is == null) return null;
        try {
            String encoding = conn != null ? conn.getContentEncoding() : null;
            if (encoding != null && encoding.equalsIgnoreCase("gzip")) {
                return new java.util.zip.GZIPInputStream(is);
            }
            java.io.PushbackInputStream pis = new java.io.PushbackInputStream(is, 2);
            byte[] header = new byte[2];
            int len = pis.read(header);
            if (len == 2 && header[0] == (byte) 0x1f && header[1] == (byte) 0x8b) {
                pis.unread(header);
                return new java.util.zip.GZIPInputStream(pis);
            }
            if (len > 0) {
                pis.unread(header, 0, len);
            }
            return pis;
        } catch (Exception e) {
            return is;
        }
    }

    public static final String ACTION_AUDIO_PLAY_PAUSE = "com.exzyo.geminitranslator.AUDIO_PLAY_PAUSE";
    public static final String ACTION_AUDIO_REWIND_5 = "com.exzyo.geminitranslator.AUDIO_REWIND_5";
    public static final String ACTION_AUDIO_FORWARD_5 = "com.exzyo.geminitranslator.AUDIO_FORWARD_5";
    public static final String ACTION_AUDIO_NEXT = "com.exzyo.geminitranslator.AUDIO_NEXT";
    public static final String ACTION_AUDIO_PREV = "com.exzyo.geminitranslator.AUDIO_PREV";

    private PowerManager.WakeLock wakeLock = null;
    private PowerManager.WakeLock audioWakeLock = null;
    private NotificationManager notificationManager = null;
    private BroadcastReceiver audioActionReceiver = null;
    private MediaSession mediaSession = null;
    private Bitmap cachedCoverBitmap = null;
    private String cachedCoverUrl = null;
    private boolean isFetchingCover = false;
    private String lastAudioTitle = "Audiobook";
    private String lastAudioBookTitle = "";
    private String lastAudioAuthor = "";
    private double lastAudioCurrentTime = 0.0;
    private double lastAudioDuration = 0.0;
    private double lastAudioRate = 1.0;
    private boolean lastAudioIsPlaying = false;
    private boolean isChannelCreated = false;

    private void ensureNotificationChannel() {
        if (isChannelCreated || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        Context context = getContext();
        notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (notificationManager != null) {
            // 1. Progress channel (silent ongoing)
            NotificationChannel progressChannel = new NotificationChannel(
                    CHANNEL_ID,
                    "Translation & Task Progress",
                    NotificationManager.IMPORTANCE_LOW
            );
            progressChannel.setDescription("Shows real-time progress for active book translations and EPUB merges");
            progressChannel.setSound(null, null);
            progressChannel.enableVibration(false);
            notificationManager.createNotificationChannel(progressChannel);

            // 2. Completion alert channel (high priority with chime & vibration)
            NotificationChannel completionChannel = new NotificationChannel(
                    CHANNEL_ID_COMPLETION,
                    "Task Completion Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            completionChannel.setDescription("Alerts when translations, novel downloads, and EPUB exports finish");
            completionChannel.enableVibration(true);
            completionChannel.setVibrationPattern(new long[]{0, 250, 100, 250});
            completionChannel.enableLights(true);
            notificationManager.createNotificationChannel(completionChannel);

            // 3. Audio playback channel (media controls in notification center & lockscreen)
            NotificationChannel audioChannel = new NotificationChannel(
                    CHANNEL_ID_AUDIO,
                    "Audiobook Playback",
                    NotificationManager.IMPORTANCE_LOW
            );
            audioChannel.setDescription("Audiobook player controls in notification center");
            audioChannel.setSound(null, null);
            audioChannel.enableVibration(false);
            audioChannel.setShowBadge(false);
            notificationManager.createNotificationChannel(audioChannel);

            isChannelCreated = true;
        }
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        try {
            Context context = getContext();
            boolean granted = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    granted = false;
                    Activity activity = getActivity();
                    if (activity != null) {
                        activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
                    }
                }
            }
            JSObject ret = new JSObject();
            ret.put("granted", granted);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Permission error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        try {
            Activity activity = getActivity();
            if (activity != null) {
                activity.runOnUiThread(() -> {
                    activity.finish();
                });
            }
            if (call != null) call.resolve();
        } catch (Exception e) {
            if (call != null) call.reject("Failed to exit app: " + e.getMessage());
        }
    }

    @PluginMethod
    public void showProgressNotification(PluginCall call) {
        try {
            ensureNotificationChannel();
            Context context = getContext();
            String title = call.getString("title", "Translating Book...");
            String message = call.getString("message", "Processing chapters...");
            int progress = call.getInt("progress", 0);
            boolean ongoing = call.getBoolean("ongoing", true);

            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                    context, 0, launchIntent,
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                    .setSmallIcon(android.R.drawable.stat_sys_download)
                    .setContentTitle(title)
                    .setContentText(message)
                    .setContentIntent(pendingIntent)
                    .setOngoing(ongoing)
                    .setOnlyAlertOnce(true)
                    .setPriority(NotificationCompat.PRIORITY_LOW);

            if (progress >= 0 && progress <= 100) {
                builder.setProgress(100, progress, false);
            } else {
                builder.setProgress(0, 0, true);
            }

            if (notificationManager == null) {
                notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            }
            if (notificationManager != null) {
                notificationManager.notify(NOTIFICATION_ID, builder.build());
            }

            // Also start or update Foreground Service notification so background translations are unstoppable
            if (ongoing) {
                try {
                    Intent sIntent = new Intent(context, BackgroundWorkerService.class);
                    sIntent.setAction(BackgroundWorkerService.isServiceRunning() ? BackgroundWorkerService.ACTION_UPDATE : BackgroundWorkerService.ACTION_START);
                    sIntent.putExtra("title", title);
                    sIntent.putExtra("message", message);
                    sIntent.putExtra("progress", progress);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        context.startForegroundService(sIntent);
                    } else {
                        context.startService(sIntent);
                    }
                } catch (Exception ignored) {}
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Notification error: " + e.getMessage(), e);
            call.reject("Notification Error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void showCompletionNotification(PluginCall call) {
        try {
            ensureNotificationChannel();
            Context context = getContext();
            String title = call.getString("title", "Task Finished!");
            String message = call.getString("message", "Your action has completed.");

            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                    context, 0, launchIntent,
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT
            );

            NotificationCompat.Builder doneBuilder = new NotificationCompat.Builder(context, CHANNEL_ID_COMPLETION)
                    .setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle(title)
                    .setContentText(message)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
                    .setContentIntent(pendingIntent)
                    .setAutoCancel(true)
                    .setDefaults(Notification.DEFAULT_ALL)
                    .setPriority(NotificationCompat.PRIORITY_HIGH);

            if (notificationManager == null) {
                notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            }
            if (notificationManager != null) {
                notificationManager.cancel(NOTIFICATION_ID);
                notificationManager.notify(COMPLETE_NOTIFICATION_ID, doneBuilder.build());
            }

            // Stop background foreground service if running
            if (BackgroundWorkerService.isServiceRunning()) {
                try {
                    Intent stopIntent = new Intent(context, BackgroundWorkerService.class);
                    stopIntent.setAction(BackgroundWorkerService.ACTION_STOP);
                    context.startService(stopIntent);
                } catch (Exception ignored) {}
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Completion Notification Error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clearProgressNotification(PluginCall call) {
        try {
            Context context = getContext();
            if (notificationManager == null) {
                notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            }
            if (notificationManager != null) {
                notificationManager.cancel(NOTIFICATION_ID);
            }

            // Stop background foreground service if running
            if (BackgroundWorkerService.isServiceRunning()) {
                try {
                    Intent stopIntent = new Intent(context, BackgroundWorkerService.class);
                    stopIntent.setAction(BackgroundWorkerService.ACTION_STOP);
                    context.startService(stopIntent);
                } catch (Exception ignored) {}
            }

            boolean notifyDone = call.getBoolean("notifyDone", false);
            if (notifyDone) {
                String title = call.getString("title", "Book Completed!");
                String message = call.getString("message", "Translation completed successfully. Tap to open.");
                
                Intent launchIntent = new Intent(context, MainActivity.class);
                launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pendingIntent = PendingIntent.getActivity(
                        context, 0, launchIntent,
                        Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT
                );

                NotificationCompat.Builder doneBuilder = new NotificationCompat.Builder(context, CHANNEL_ID_COMPLETION)
                        .setSmallIcon(android.R.drawable.stat_sys_download_done)
                        .setContentTitle(title)
                        .setContentText(message)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
                        .setContentIntent(pendingIntent)
                        .setAutoCancel(true)
                        .setDefaults(Notification.DEFAULT_ALL)
                        .setPriority(NotificationCompat.PRIORITY_HIGH);

                if (notificationManager != null) {
                    notificationManager.notify(COMPLETE_NOTIFICATION_ID, doneBuilder.build());
                }
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Clear Notification Error: " + e.getMessage());
        }
    }

    private void evalAudioJs(final String js) {
        Activity act = getActivity();
        if (act != null) {
            act.runOnUiThread(() -> {
                try {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().evaluateJavascript(js, null);
                    }
                } catch (Exception e) {
                    Log.w(TAG, "evalAudioJs error: " + e.getMessage());
                }
            });
        }
    }

    private synchronized void ensureAudioReceiver() {
        if (audioActionReceiver != null) return;
        Context context = getContext();
        if (context == null) return;
        audioActionReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                String action = intent.getAction();
                if (action == null) return;
                if (ACTION_AUDIO_PLAY_PAUSE.equals(action)) {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.togglePlay()");
                } else if (ACTION_AUDIO_REWIND_5.equals(action)) {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.skipBackward5()");
                } else if (ACTION_AUDIO_FORWARD_5.equals(action)) {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.skipForward5()");
                } else if (ACTION_AUDIO_NEXT.equals(action)) {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.nextTrack()");
                } else if (ACTION_AUDIO_PREV.equals(action)) {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.previousTrack()");
                }
            }
        };

        IntentFilter filter = new IntentFilter();
        filter.addAction(ACTION_AUDIO_PLAY_PAUSE);
        filter.addAction(ACTION_AUDIO_REWIND_5);
        filter.addAction(ACTION_AUDIO_FORWARD_5);
        filter.addAction(ACTION_AUDIO_NEXT);
        filter.addAction(ACTION_AUDIO_PREV);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(audioActionReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                context.registerReceiver(audioActionReceiver, filter);
            }
        } catch (Exception e) {
            Log.w(TAG, "Register audio receiver error: " + e.getMessage());
        }
    }

    private synchronized void ensureMediaSession() {
        if (mediaSession != null) return;
        Context context = getContext();
        if (context == null) return;
        try {
            mediaSession = new MediaSession(context, "GeminiAudioSession");
            mediaSession.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
            mediaSession.setCallback(new MediaSession.Callback() {
                @Override
                public void onPlay() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.play()");
                }

                @Override
                public void onPause() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.pause()");
                }

                @Override
                public void onSkipToNext() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.nextTrack()");
                }

                @Override
                public void onSkipToPrevious() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.previousTrack()");
                }

                @Override
                public void onFastForward() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.skipForward5()");
                }

                @Override
                public void onRewind() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.skipBackward5()");
                }

                @Override
                public void onSeekTo(long pos) {
                    double seconds = pos / 1000.0;
                    lastAudioCurrentTime = seconds;
                    updatePlaybackState(lastAudioIsPlaying, lastAudioCurrentTime, lastAudioRate);
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.seekTo(" + seconds + ")");
                }

                @Override
                public void onStop() {
                    evalAudioJs("window.SwiftAudioEngine && window.SwiftAudioEngine.Player && window.SwiftAudioEngine.Player.pause()");
                }

                @Override
                public boolean onMediaButtonEvent(Intent mediaButtonIntent) {
                    return super.onMediaButtonEvent(mediaButtonIntent);
                }
            });

            Intent openAppIntent = new Intent(context, MainActivity.class);
            openAppIntent.setAction(Intent.ACTION_MAIN);
            openAppIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentPendingIntent = PendingIntent.getActivity(context, 0, openAppIntent, flags);
            mediaSession.setSessionActivity(contentPendingIntent);

            mediaSession.setActive(true);
        } catch (Exception e) {
            Log.e(TAG, "ensureMediaSession error: " + e.getMessage(), e);
        }
    }

    private void updatePlaybackState(boolean isPlaying, double currentTimeSec, double rate) {
        if (mediaSession == null) return;
        try {
            long posMs = (long) (Math.max(0, currentTimeSec) * 1000L);
            float speed = rate > 0 ? (float) rate : 1.0f;
            int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
            long actions = PlaybackState.ACTION_PLAY
                    | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                    | PlaybackState.ACTION_FAST_FORWARD
                    | PlaybackState.ACTION_REWIND
                    | PlaybackState.ACTION_SEEK_TO
                    | PlaybackState.ACTION_STOP;

            PlaybackState.Builder stateBuilder = new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(state, posMs, speed, SystemClock.elapsedRealtime());
            mediaSession.setPlaybackState(stateBuilder.build());
        } catch (Exception e) {
            Log.w(TAG, "updatePlaybackState error: " + e.getMessage());
        }
    }

    private void updateMediaMetadata(String title, String bookTitle, String author, double durationSec, Bitmap art) {
        if (mediaSession == null) return;
        try {
            long durMs = durationSec > 0 ? (long) (durationSec * 1000L) : -1L;
            String artist = (author != null && !author.isEmpty()) ? author : bookTitle;
            MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title != null ? title : "Audiobook")
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist != null ? artist : "")
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, bookTitle != null ? bookTitle : "")
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, durMs);

            if (art != null && !art.isRecycled()) {
                metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
                metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, art);
                metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON, art);
            }
            mediaSession.setMetadata(metaBuilder.build());
        } catch (Exception e) {
            Log.w(TAG, "updateMediaMetadata error: " + e.getMessage());
        }
    }

    private void fetchCoverBitmapAsync(final String coverUrl) {
        if (coverUrl == null || coverUrl.trim().isEmpty()) {
            cachedCoverBitmap = null;
            cachedCoverUrl = null;
            return;
        }
        final String cleanUrl = coverUrl.trim();
        if (cleanUrl.equals(cachedCoverUrl) && cachedCoverBitmap != null && !cachedCoverBitmap.isRecycled()) {
            return;
        }
        if (isFetchingCover) return;
        isFetchingCover = true;

        new Thread(() -> {
            Bitmap decoded = null;
            try {
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inPreferredConfig = Bitmap.Config.RGB_565; // Chimanew section 3.1: 50% RAM savings, 16-bit color
                if (cleanUrl.startsWith("data:image/")) {
                    int commaIdx = cleanUrl.indexOf(',');
                    if (commaIdx > 0) {
                        byte[] decodedBytes = Base64.decode(cleanUrl.substring(commaIdx + 1), Base64.DEFAULT);
                        decoded = BitmapFactory.decodeByteArray(decodedBytes, 0, decodedBytes.length, opts);
                    }
                } else if (cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://")) {
                    URL url = new URL(cleanUrl);
                    HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(10000);
                    conn.setRequestProperty("User-Agent", getDefaultUserAgent());
                    conn.connect();
                    if (conn.getResponseCode() == 200) {
                        try (InputStream is = conn.getInputStream()) {
                            decoded = BitmapFactory.decodeStream(is, null, opts);
                        }
                    }
                    conn.disconnect();
                } else if (cleanUrl.startsWith("file://") || cleanUrl.startsWith("/")) {
                    String path = cleanUrl.startsWith("file://") ? cleanUrl.substring(7) : cleanUrl;
                    File f = new File(path);
                    if (f.exists()) {
                        decoded = BitmapFactory.decodeFile(f.getAbsolutePath(), opts);
                    }
                }

                if (decoded != null) {
                    int w = decoded.getWidth();
                    int h = decoded.getHeight();
                    int maxDim = Math.max(w, h);
                    if (maxDim > 512) {
                        float ratio = 512f / maxDim;
                        int newW = Math.max(1, Math.round(w * ratio));
                        int newH = Math.max(1, Math.round(h * ratio));
                        Bitmap scaled = Bitmap.createScaledBitmap(decoded, newW, newH, true);
                        if (scaled != decoded) {
                            decoded.recycle();
                            decoded = scaled;
                        }
                    }

                    if (cachedCoverBitmap != null && cachedCoverBitmap != decoded && !cachedCoverBitmap.isRecycled()) {
                        try { cachedCoverBitmap.recycle(); } catch (Exception ignored) {}
                    }
                    cachedCoverBitmap = decoded;
                    cachedCoverUrl = cleanUrl;

                    Activity act = getActivity();
                    if (act != null) {
                        act.runOnUiThread(() -> {
                            try {
                                buildAndPostAudioNotification();
                            } catch (Exception e) {
                                Log.w(TAG, "Failed to repost audio notification after cover fetch: " + e.getMessage());
                            }
                        });
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "fetchCoverBitmapAsync error: " + e.getMessage());
            } finally {
                isFetchingCover = false;
            }
        }).start();
    }

    private synchronized void buildAndPostAudioNotification() {
        Context context = getContext();
        if (context == null) return;
        if (notificationManager == null) {
            notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        }
        if (notificationManager == null) return;

        ensureMediaSession();
        updatePlaybackState(lastAudioIsPlaying, lastAudioCurrentTime, lastAudioRate);
        updateMediaMetadata(lastAudioTitle, lastAudioBookTitle, lastAudioAuthor, lastAudioDuration, cachedCoverBitmap);

        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setAction(Intent.ACTION_MAIN);
        openAppIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentPendingIntent = PendingIntent.getActivity(context, 0, openAppIntent, flags);

        Intent prevIntent = new Intent(ACTION_AUDIO_PREV);
        PendingIntent prevPending = PendingIntent.getBroadcast(context, 10, prevIntent, flags);

        Intent rewIntent = new Intent(ACTION_AUDIO_REWIND_5);
        PendingIntent rewPending = PendingIntent.getBroadcast(context, 11, rewIntent, flags);

        Intent playPauseIntent = new Intent(ACTION_AUDIO_PLAY_PAUSE);
        PendingIntent playPausePending = PendingIntent.getBroadcast(context, 12, playPauseIntent, flags);

        Intent fwdIntent = new Intent(ACTION_AUDIO_FORWARD_5);
        PendingIntent fwdPending = PendingIntent.getBroadcast(context, 13, fwdIntent, flags);

        Intent nextIntent = new Intent(ACTION_AUDIO_NEXT);
        PendingIntent nextPending = PendingIntent.getBroadcast(context, 14, nextIntent, flags);

        String artistOrBook = (lastAudioAuthor != null && !lastAudioAuthor.isEmpty()) ? lastAudioAuthor : lastAudioBookTitle;
        if (artistOrBook == null || artistOrBook.isEmpty()) artistOrBook = "SwiftAudiobooks";

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(context, CHANNEL_ID_AUDIO);
        } else {
            builder = new Notification.Builder(context);
        }

        Notification.MediaStyle mediaStyle = new Notification.MediaStyle();
        if (mediaSession != null) {
            mediaStyle.setMediaSession(mediaSession.getSessionToken());
        }
        mediaStyle.setShowActionsInCompactView(1, 2, 3);

        builder.setStyle(mediaStyle)
                .setContentTitle(lastAudioTitle)
                .setContentText(artistOrBook)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentIntent(contentPendingIntent)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setPriority(Notification.PRIORITY_LOW)
                .setOngoing(lastAudioIsPlaying)
                .setOnlyAlertOnce(true);

        if (lastAudioBookTitle != null && !lastAudioBookTitle.isEmpty()) {
            builder.setSubText(lastAudioBookTitle);
        }

        if (cachedCoverBitmap != null && !cachedCoverBitmap.isRecycled()) {
            builder.setLargeIcon(cachedCoverBitmap);
        }

        int playPauseIcon = lastAudioIsPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        String playPauseText = lastAudioIsPlaying ? "Pause" : "Play";

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            builder.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, android.R.drawable.ic_media_previous),
                    "Previous", prevPending).build());
            builder.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, android.R.drawable.ic_media_rew),
                    "-5s", rewPending).build());
            builder.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, playPauseIcon),
                    playPauseText, playPausePending).build());
            builder.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, android.R.drawable.ic_media_ff),
                    "+5s", fwdPending).build());
            builder.addAction(new Notification.Action.Builder(
                    Icon.createWithResource(context, android.R.drawable.ic_media_next),
                    "Next", nextPending).build());
        } else {
            builder.addAction(android.R.drawable.ic_media_previous, "Previous", prevPending);
            builder.addAction(android.R.drawable.ic_media_rew, "-5s", rewPending);
            builder.addAction(playPauseIcon, playPauseText, playPausePending);
            builder.addAction(android.R.drawable.ic_media_ff, "+5s", fwdPending);
            builder.addAction(android.R.drawable.ic_media_next, "Next", nextPending);
        }

        Notification notification = builder.build();
        notificationManager.notify(AUDIO_NOTIFICATION_ID, notification);
    }

    private synchronized void acquireAudioWakeLock(String tag) {
        try {
            if (audioWakeLock == null) {
                PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    audioWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "GeminiTranslator:AudioPlaybackWakeLock");
                    audioWakeLock.setReferenceCounted(false);
                }
            }
            if (audioWakeLock != null && !audioWakeLock.isHeld()) {
                audioWakeLock.acquire(12 * 60 * 60 * 1000L); // 12 hours
            }
        } catch (Exception e) {
            Log.w(TAG, "Audio wake lock acquire warning: " + e.getMessage());
        }
    }

    private synchronized void releaseAudioWakeLock() {
        try {
            if (audioWakeLock != null && audioWakeLock.isHeld()) {
                audioWakeLock.release();
            }
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void showAudioPlayerNotification(PluginCall call) {
        try {
            ensureNotificationChannel();
            ensureAudioReceiver();
            ensureMediaSession();

            String title = call.getString("title", "Audiobook");
            String bookTitle = call.getString("bookTitle", "");
            String author = call.getString("author", "");
            String cover = call.getString("cover", "");
            boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
            Double currentTime = call.getDouble("currentTime", 0.0);
            Double duration = call.getDouble("duration", 0.0);
            Double playbackRate = call.getDouble("playbackRate", 1.0);

            lastAudioTitle = title != null ? title : "Audiobook";
            lastAudioBookTitle = bookTitle != null ? bookTitle : "";
            lastAudioAuthor = author != null ? author : "";
            lastAudioIsPlaying = isPlaying;
            if (currentTime != null) lastAudioCurrentTime = currentTime;
            if (duration != null) lastAudioDuration = duration;
            if (playbackRate != null && playbackRate > 0) lastAudioRate = playbackRate;

            if (mediaSession != null) {
                mediaSession.setActive(true);
            }

            if (isPlaying) {
                acquireAudioWakeLock(lastAudioTitle);
            } else {
                releaseAudioWakeLock();
            }

            if (cover != null && !cover.isEmpty() && !cover.equals(cachedCoverUrl)) {
                fetchCoverBitmapAsync(cover);
            }

            buildAndPostAudioNotification();

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "showAudioPlayerNotification error: " + e.getMessage(), e);
            call.reject("Audio notification error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void hideAudioPlayerNotification(PluginCall call) {
        try {
            ensureNotificationChannel();
            if (notificationManager != null) {
                notificationManager.cancel(AUDIO_NOTIFICATION_ID);
            }
            if (mediaSession != null) {
                mediaSession.setActive(false);
            }
            releaseAudioWakeLock();
            JSObject ret = new JSObject();
            ret.put("success", true);
            if (call != null) call.resolve(ret);
        } catch (Exception e) {
            if (call != null) call.reject(e.getMessage());
        }
    }

    // =========================================================================
    // NATIVE EXOPLAYER AUDIO PLAYBACK BRIDGE (Media3)
    // =========================================================================

    private void ensureNativeAudioListener() {
        NativeAudioService.setEventListener(new NativeAudioService.AudioEventListener() {
            @Override
            public void onPlaybackStateChanged(boolean isPlaying, long positionMs, long durationMs, int trackIndex, boolean isBuffering) {
                JSObject data = new JSObject();
                data.put("isPlaying", isPlaying);
                data.put("positionMs", positionMs);
                data.put("currentTime", positionMs / 1000.0);
                data.put("durationMs", durationMs);
                data.put("duration", durationMs > 0 ? durationMs / 1000.0 : 0.0);
                data.put("trackIndex", trackIndex);
                data.put("isBuffering", isBuffering);
                notifyListeners("nativeAudioState", data);
            }

            @Override
            public void onTrackEnded(int trackIndex) {
                JSObject data = new JSObject();
                data.put("trackIndex", trackIndex);
                notifyListeners("nativeAudioTrackEnded", data);
            }

            @Override
            public void onNextRequested() {
                notifyListeners("nativeAudioNext", new JSObject());
            }

            @Override
            public void onPreviousRequested() {
                notifyListeners("nativeAudioPrevious", new JSObject());
            }
        });
    }

    @PluginMethod
    public void playNativeAudio(PluginCall call) {
        try {
            ensureNativeAudioListener();
            Context context = getContext();
            if (context == null) {
                call.reject("Context is null");
                return;
            }

            String src = call.getString("src", "");
            String title = call.getString("title", "Audiobook");
            String bookTitle = call.getString("bookTitle", "");
            String author = call.getString("author", "");
            String cover = call.getString("cover", "");
            int trackIndex = call.getInt("trackIndex", 0);
            int totalTracks = call.getInt("totalTracks", 1);
            Double posSec = call.getDouble("position", 0.0);
            long positionMs = (posSec != null && posSec > 0) ? (long) (posSec * 1000.0) : 0L;
            Double speedDouble = call.getDouble("speed", 1.0);
            float speed = speedDouble != null ? speedDouble.floatValue() : 1.0f;
            int mode = call.getInt("mode", 0); // 0 = continuous, 1 = repeat_chapter, 2 = pause_at_end

            Intent intent = new Intent(context, NativeAudioService.class);
            intent.setAction(NativeAudioService.ACTION_PLAY_TRACK);
            intent.putExtra("src", src);
            intent.putExtra("title", title);
            intent.putExtra("bookTitle", bookTitle);
            intent.putExtra("author", author);
            intent.putExtra("cover", cover);
            intent.putExtra("trackIndex", trackIndex);
            intent.putExtra("totalTracks", totalTracks);
            intent.putExtra("positionMs", positionMs);
            intent.putExtra("speed", speed);
            intent.putExtra("mode", mode);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "playNativeAudio error: " + e.getMessage(), e);
            call.reject("Native audio error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pauseNativeAudio(PluginCall call) {
        try {
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.pause();
            } else {
                Context context = getContext();
                if (context != null) {
                    Intent intent = new Intent(context, NativeAudioService.class);
                    intent.setAction(NativeAudioService.ACTION_PAUSE);
                    context.startService(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void resumeNativeAudio(PluginCall call) {
        try {
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.resume();
            } else {
                Context context = getContext();
                if (context != null) {
                    Intent intent = new Intent(context, NativeAudioService.class);
                    intent.setAction(NativeAudioService.ACTION_RESUME);
                    context.startService(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void toggleNativeAudio(PluginCall call) {
        try {
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.togglePlay();
            } else {
                Context context = getContext();
                if (context != null) {
                    Intent intent = new Intent(context, NativeAudioService.class);
                    intent.setAction(NativeAudioService.ACTION_TOGGLE_PLAY);
                    context.startService(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void seekNativeAudio(PluginCall call) {
        try {
            Double sec = call.getDouble("position", 0.0);
            long posMs = (sec != null && sec >= 0) ? (long) (sec * 1000.0) : 0L;
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.seekTo(posMs);
            } else {
                Context context = getContext();
                if (context != null) {
                    Intent intent = new Intent(context, NativeAudioService.class);
                    intent.setAction(NativeAudioService.ACTION_SEEK_TO);
                    intent.putExtra("positionMs", posMs);
                    context.startService(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void skipBackward5NativeAudio(PluginCall call) {
        try {
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.skipBackward5();
            } else {
                Context context = getContext();
                if (context != null) {
                    Intent intent = new Intent(context, NativeAudioService.class);
                    intent.setAction(NativeAudioService.ACTION_REWIND_5);
                    context.startService(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void skipForward5NativeAudio(PluginCall call) {
        try {
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.skipForward5();
            } else {
                Context context = getContext();
                if (context != null) {
                    Intent intent = new Intent(context, NativeAudioService.class);
                    intent.setAction(NativeAudioService.ACTION_FORWARD_5);
                    context.startService(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void setNativeAudioSpeed(PluginCall call) {
        try {
            Double speedDouble = call.getDouble("speed", 1.0);
            float speed = speedDouble != null ? speedDouble.floatValue() : 1.0f;
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.setPlaybackSpeed(speed);
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void setNativeAudioMode(PluginCall call) {
        try {
            int mode = call.getInt("mode", 0);
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.setPlaybackMode(mode);
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void stopNativeAudio(PluginCall call) {
        try {
            NativeAudioService service = NativeAudioService.getInstance();
            if (service != null) {
                service.stopPlaybackAndService();
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void openWithReader(PluginCall call) {
        try {
            Context context = getContext();
            String path = call.getString("path", "");
            String fileName = call.getString("fileName", "book.epub");

            if (path != null && path.startsWith("content://")) {
                Uri contentUri = Uri.parse(path);
                Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                viewIntent.setDataAndType(contentUri, "application/epub+zip");
                viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                Intent chooser = Intent.createChooser(viewIntent, "Open EPUB with (Moon+ Reader / ReadEra)...");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(chooser);

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("uri", contentUri.toString());
                call.resolve(ret);
                return;
            }

            File targetFile = null;
            if (path != null && !path.isEmpty()) {
                targetFile = new File(path);
            }
            if (targetFile == null || !targetFile.exists()) {
                File downloadsDir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "GeminiTranslator");
                targetFile = new File(downloadsDir, fileName);
            }
            if (!targetFile.exists()) {
                targetFile = new File(context.getCacheDir(), fileName);
            }

            if (!targetFile.exists()) {
                call.reject("EPUB file not found on disk: " + fileName);
                return;
            }

            Uri contentUri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    targetFile
            );

            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setDataAndType(contentUri, "application/epub+zip");
            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            Intent chooser = Intent.createChooser(viewIntent, "Open EPUB with (Moon+ Reader / ReadEra)...");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("uri", contentUri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Failed to open reader: " + e.getMessage(), e);
            call.reject("Open in Reader Error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openInPoweramp(PluginCall call) {
        try {
            Context context = getContext();
            String url = call.getString("url", "");
            String path = call.getString("path", "");

            Uri audioUri = null;
            if (path != null && !path.isEmpty()) {
                File targetFile = new File(path);
                if (targetFile.exists()) {
                    audioUri = FileProvider.getUriForFile(
                        context,
                        context.getPackageName() + ".fileprovider",
                        targetFile
                    );
                }
            }
            if (audioUri == null && url != null && !url.isEmpty()) {
                audioUri = Uri.parse(url);
            }

            if (audioUri == null) {
                call.reject("Missing audio URL or file path");
                return;
            }

            boolean powerampInstalled = false;
            try {
                context.getPackageManager().getPackageInfo("com.maxmpz.audioplayer", 0);
                powerampInstalled = true;
            } catch (Exception ignored) {}

            int position = call.getInt("position", 0);

            if (powerampInstalled) {
                // 1. Broadcast command to Poweramp receiver (cmd = 20: OPEN_TO_PLAY)
                Intent broadcastIntent = new Intent("com.maxmpz.audioplayer.API_COMMAND");
                broadcastIntent.setComponent(new ComponentName("com.maxmpz.audioplayer", "com.maxmpz.audioplayer.player.PowerampAPIReceiver"));
                broadcastIntent.putExtra("cmd", 20);
                broadcastIntent.setData(audioUri);
                if (position > 0) {
                    broadcastIntent.putExtra("position", position);
                }
                broadcastIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                context.sendBroadcast(broadcastIntent);

                // 2. Bring Poweramp to foreground
                try {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                    viewIntent.setDataAndType(audioUri, "audio/*");
                    viewIntent.setPackage("com.maxmpz.audioplayer");
                    if (position > 0) {
                        viewIntent.putExtra("position", position);
                    }
                    viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(viewIntent);
                } catch (Exception e2) {
                    Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage("com.maxmpz.audioplayer");
                    if (launchIntent != null) {
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(launchIntent);
                    }
                }

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("powerampInstalled", true);
                call.resolve(ret);
            } else {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                viewIntent.setDataAndType(audioUri, "audio/*");
                viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                Intent chooser = Intent.createChooser(viewIntent, "Play Audio with...");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(chooser);

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("powerampInstalled", false);
                call.resolve(ret);
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed to open in Poweramp: " + e.getMessage(), e);
            call.reject("Open in Poweramp Error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void acquireWakeLock(PluginCall call) {
        try {
            Context context = getContext();
            String title = call.getString("title", "Gemini Translator Active");
            String message = call.getString("message", "Processing tasks in background...");

            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (wakeLock == null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "GeminiTranslator::WorkLock");
                }
                if (!wakeLock.isHeld()) {
                    wakeLock.acquire(4 * 60 * 60 * 1000L);
                    Log.d(TAG, " WakeLock Acquired - Background execution locked active!");
                }
            }

            // Start Foreground Service to elevate Android process priority & prevent OS killing
            try {
                Intent serviceIntent = new Intent(context, BackgroundWorkerService.class);
                serviceIntent.setAction(BackgroundWorkerService.ACTION_START);
                serviceIntent.putExtra("title", title);
                serviceIntent.putExtra("message", message);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(serviceIntent);
                } else {
                    context.startService(serviceIntent);
                }
            } catch (Exception se) {
                Log.w(TAG, "Could not start BackgroundWorkerService: " + se.getMessage());
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("locked", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("WakeLock Error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void releaseWakeLock(PluginCall call) {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
                Log.d(TAG, " WakeLock Released.");
            }

            Context context = getContext();
            try {
                Intent serviceIntent = new Intent(context, BackgroundWorkerService.class);
                serviceIntent.setAction(BackgroundWorkerService.ACTION_STOP);
                context.startService(serviceIntent);
            } catch (Exception se) {
                Log.w(TAG, "Could not stop BackgroundWorkerService: " + se.getMessage());
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("locked", false);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("WakeLock Release Error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void isBatteryOptimizationIgnored(PluginCall call) {
        try {
            Context context = getContext();
            boolean isIgnored = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    isIgnored = pm.isIgnoringBatteryOptimizations(context.getPackageName());
                }
            }
            JSObject ret = new JSObject();
            ret.put("ignored", isIgnored);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Battery optimization check error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        try {
            Context context = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                    Intent intent = new Intent();
                    intent.setAction(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Request ignore battery optimizations error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void triggerHaptic(PluginCall call) {
        try {
            Context context = getContext();
            String type = call.getString("type", "milestone");
            Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if ("success".equalsIgnoreCase(type)) {
                        long[] timings = {0, 40, 60, 40};
                        int[] amplitudes = {0, 200, 0, 255};
                        vibrator.vibrate(VibrationEffect.createWaveform(timings, amplitudes, -1));
                    } else if ("error".equalsIgnoreCase(type)) {
                        vibrator.vibrate(VibrationEffect.createOneShot(120, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else if ("tick".equalsIgnoreCase(type) || "light".equalsIgnoreCase(type)) {
                        vibrator.vibrate(VibrationEffect.createOneShot(12, 90));
                    } else {
                        vibrator.vibrate(VibrationEffect.createOneShot(25, 120));
                    }
                } else {
                    vibrator.vibrate(35);
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Haptic Error: " + e.getMessage());
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // TACHIYOMI / MIHON IN-APP CLOUDFLARE TURNSTILE RESOLVER WEBVIEW
    // ══════════════════════════════════════════════════════════════════════
    private boolean isCloudflareChallengeHtml(String html) {
        if (html == null || html.isEmpty()) return true;
        if (html.length() < 120) return true;
        String lower = html.toLowerCase();

        // 1. Direct Cloudflare challenge / Turnstile signatures
        if (lower.contains("cf-turnstile") || lower.contains("challenges.cloudflare.com") ||
            lower.contains("challenge-platform") || lower.contains("cf-challenge") ||
            lower.contains("cf_chl_") || lower.contains("turnstile") ||
            lower.contains("<title>just a moment...</title>") ||
            lower.contains("<title>attention required! | cloudflare</title>") ||
            lower.contains("attention required! | cloudflare") ||
            lower.contains("cf-browser-verification") ||
            lower.contains("verify you are human") ||
            lower.contains("checking your browser") ||
            lower.contains("security service to protect against malicious bots") ||
            lower.contains("performance and security by cloudflare") ||
            lower.contains("enable javascript and cookies to continue") ||
            lower.contains("shields are up!")) {
            return true;
        }

        // 2. Legitimate content check (requires actual chapter or novel text indicators)
        if (lower.contains("chapter-content") || lower.contains("reading-content") ||
            lower.contains("class=\"chapter-title\"") || lower.contains("id=\"chapter-content\"") ||
            lower.contains("d-chapter-content") || lower.contains("class=\"novel-info\"") ||
            lower.contains("class=\"book-info\"") || lower.contains("__next_data__")) {
            return false;
        }

        return false;
    }

    @PluginMethod
    public void getClipboardText(PluginCall call) {
        Handler mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.post(() -> {
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard != null && clipboard.hasPrimaryClip() && clipboard.getPrimaryClip().getItemCount() > 0) {
                    CharSequence text = clipboard.getPrimaryClip().getItemAt(0).getText();
                    JSObject ret = new JSObject();
                    ret.put("value", text != null ? text.toString() : "");
                    call.resolve(ret);
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("value", "");
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Clipboard read error: " + e.getMessage());
                JSObject ret = new JSObject();
                ret.put("value", "");
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void setClipboardText(PluginCall call) {
        String text = call.getString("value", "");
        Handler mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.post(() -> {
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard != null) {
                    ClipData clip = ClipData.newPlainText("text", text != null ? text : "");
                    clipboard.setPrimaryClip(clip);
                }
                JSObject ret = new JSObject();
                ret.put("success", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Clipboard write error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void openInAppBrowser(PluginCall call) {
        resolveCloudflare(call);
    }

    @PluginMethod
    public void setSiteCookie(PluginCall call) {
        String url = call.getString("url");
        String cookie = call.getString("cookie");
        if (url == null || cookie == null) {
            call.reject("Missing url or cookie");
            return;
        }
        try {
            android.webkit.CookieManager cookieManager = android.webkit.CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            String[] parts = cookie.split(";");
            for (String part : parts) {
                String trimmed = part.trim();
                if (!trimmed.isEmpty()) {
                    cookieManager.setCookie(url, trimmed);
                }
            }
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.LOLLIPOP) {
                cookieManager.flush();
            }
            com.getcapacitor.JSObject ret = new com.getcapacitor.JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            android.util.Log.e(TAG, "setSiteCookie error: " + e.getMessage());
            call.reject("Failed to set cookie: " + e.getMessage());
        }
    }

    @PluginMethod
    public void resolveCloudflare(PluginCall call) {

        String targetUrl = call.getString("url");
        if (targetUrl == null || targetUrl.isEmpty()) {
            call.reject("Missing target URL");
            return;
        }

        Handler mainHandler = new Handler(Looper.getMainLooper());
        mainHandler.post(() -> {
            try {
                Context context = getActivity();
                if (context == null) {
                    call.reject("Activity context not available");
                    return;
                }

                String dialogTitle = call.getString("title", "In-App Browser Verification");
                String dialogButton = call.getString("buttonText", "I am Verified / Continue");
                String dialogPrompt = call.getString("promptText", "Verifying with website... Complete any captcha that appears, then tap 'I am Verified / Continue'.");

                AlertDialog.Builder builder = new AlertDialog.Builder(context);
                builder.setTitle(dialogTitle);

                LinearLayout layout = new LinearLayout(context);
                layout.setOrientation(LinearLayout.VERTICAL);
                layout.setPadding(20, 20, 20, 20);

                TextView tvInfo = new TextView(context);
                tvInfo.setText(dialogPrompt);
                tvInfo.setTextSize(13);
                layout.addView(tvInfo);

                ProgressBar progressBar = new ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal);
                progressBar.setIndeterminate(true);
                layout.addView(progressBar);

                WebView webView = new WebView(context);
                WebSettings settings = webView.getSettings();
                settings.setJavaScriptEnabled(true);
                settings.setDomStorageEnabled(true);
                settings.setDatabaseEnabled(true);
                settings.setJavaScriptCanOpenWindowsAutomatically(true);
                try {
                    String systemUa = WebSettings.getDefaultUserAgent(context);
                    settings.setUserAgentString(systemUa);
                } catch (Throwable t) {
                    settings.setUserAgentString(DEFAULT_UA);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
                }

                CookieManager cookieManager = CookieManager.getInstance();
                cookieManager.setAcceptCookie(true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    cookieManager.setAcceptThirdPartyCookies(webView, true);
                }

                android.util.DisplayMetrics metrics = context.getResources().getDisplayMetrics();
                int targetHeight = (int) (metrics.heightPixels * 0.75);
                if (targetHeight < 800) targetHeight = 800;
                LinearLayout.LayoutParams wvParams = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, targetHeight
                );
                webView.setLayoutParams(wvParams);
                layout.addView(webView);

                final boolean[] resolved = new boolean[]{ false };

                builder.setView(layout);
                builder.setPositiveButton(dialogButton, (d, which) -> {
                    if (resolved[0]) return;
                    resolved[0] = true;
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            cookieManager.flush();
                        }
                        String currentUrl = webView.getUrl();
                        String cookies = cookieManager.getCookie(currentUrl != null ? currentUrl : targetUrl);

                        webView.evaluateJavascript("document.documentElement.outerHTML", html -> {
                            String cleanHtml = "";
                            if (html != null && html.length() > 200) {
                                try {
                                    cleanHtml = new org.json.JSONTokener(html).nextValue().toString();
                                } catch (Exception parseErr) {
                                    cleanHtml = html;
                                }
                            }
                            JSObject ret = new JSObject();
                            ret.put("success", true);
                            ret.put("cookies", cookies != null ? cookies : "");
                            ret.put("html", cleanHtml);
                            ret.put("url", currentUrl != null ? currentUrl : targetUrl);
                            call.resolve(ret);
                        });
                    } catch (Exception e) {
                        Log.e(TAG, "Manual verification confirmation error: " + e.getMessage());
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        call.resolve(ret);
                    }
                });
                builder.setNeutralButton("Reload", null);
                builder.setNegativeButton("Cancel", (d, which) -> {
                    if (!resolved[0]) {
                        resolved[0] = true;
                        call.reject("Verification cancelled by user.");
                    }
                });

                AlertDialog dialog = builder.create();
                dialog.setCanceledOnTouchOutside(false);

                final Runnable checkHtml = () -> {
                    if (resolved[0]) return;
                    String currentUrl = webView.getUrl();
                    String cookies = cookieManager.getCookie(currentUrl != null ? currentUrl : targetUrl);
                    boolean hasClearance = cookies != null && cookies.contains("cf_clearance");

                    // Try auto-expanding chapter accordions or 'Show all chapters' buttons
                    String expandScript = "(function() {" +
                        "try {" +
                        "  var btns = document.querySelectorAll('button, a, div[role=\"button\"], span[role=\"button\"], .btn, .show-all, .expand, [data-action]');" +
                        "  for (var i = 0; i < btns.length; i++) {" +
                        "    var txt = (btns[i].innerText || btns[i].textContent || '').trim().toLowerCase();" +
                        "    if (txt.indexOf('show all chapters') !== -1 || txt.indexOf('all chapters') !== -1 || txt.indexOf('expand_more') !== -1 || txt.indexOf('load more chapters') !== -1 || txt.indexOf('view all chapters') !== -1) {" +
                        "      btns[i].click();" +
                        "      break;" +
                        "    }" +
                        "  }" +
                        "} catch(e) {}" +
                        "})();";
                    webView.evaluateJavascript(expandScript, null);

                    webView.evaluateJavascript("document.documentElement.outerHTML", html -> {
                        if (resolved[0]) return;
                        if (html != null && html.length() > 200) {
                            String cleanHtml = html;
                            try {
                                cleanHtml = new org.json.JSONTokener(html).nextValue().toString();
                            } catch (Exception parseErr) {
                                Log.w(TAG, "HTML tokener parse fallback");
                            }
                            
                            String lower = cleanHtml.toLowerCase();
                            boolean isChallenge = isCloudflareChallengeHtml(cleanHtml);
                            boolean hasRichContent = !isChallenge && (
                                lower.contains("chapter-content") || lower.contains("reading-content") ||
                                lower.contains("content-inner") || lower.contains("d-chapter-content") ||
                                lower.contains("class=\"chapter-title\"") || lower.contains("id=\"chapter-content\"")
                            );
                            boolean hasTocContent = !isChallenge && (
                                lower.contains("chapter-list") || lower.contains("list-chapter") ||
                                lower.contains("chapter-item") || lower.contains("chapters-list") ||
                                lower.contains("class=\"chapter\"") || lower.contains("class='chapter'") ||
                                lower.contains("volume-list") || lower.contains("table-of-contents")
                            ) && (lower.split("chapter").length > 5);

                            if (hasClearance || hasRichContent || hasTocContent) {
                                resolved[0] = true;
                                try {
                                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                                        cookieManager.flush();
                                    }
                                    JSObject ret = new JSObject();
                                    ret.put("success", true);
                                    ret.put("cookies", cookies != null ? cookies : "");
                                    ret.put("html", cleanHtml);
                                    ret.put("url", currentUrl != null ? currentUrl : targetUrl);

                                    if (dialog.isShowing()) {
                                        dialog.dismiss();
                                    }
                                    call.resolve(ret);
                                } catch (Exception e) {
                                    Log.e(TAG, "Extraction error: " + e.getMessage());
                                }
                            }
                        }
                    });
                };

                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        super.onPageFinished(view, url);
                        checkHtml.run();
                    }
                });

                final Handler pollHandler = new Handler(Looper.getMainLooper());
                final Runnable pollRunnable = new Runnable() {
                    int count = 0;
                    @Override
                    public void run() {
                        if (resolved[0] || !dialog.isShowing() || count++ >= 45) return;
                        checkHtml.run();
                        pollHandler.postDelayed(this, 1000);
                    }
                };
                pollHandler.postDelayed(pollRunnable, 1500);

                webView.loadUrl(targetUrl);
                dialog.show();

                android.widget.Button reloadBtn = dialog.getButton(AlertDialog.BUTTON_NEUTRAL);
                if (reloadBtn != null) {
                    reloadBtn.setOnClickListener(v -> {
                        webView.reload();
                    });
                }
            } catch (Exception e) {
                Log.e(TAG, "Resolver error: " + e.getMessage(), e);
                call.reject("Resolver error: " + e.getMessage());
            }
        });
    }

    // ══════════════════════════════════════════════════════════════════════
    // NATIVE CORS-FREE HTTP CRAWLER
    // ══════════════════════════════════════════════════════════════════════
    @PluginMethod
    public void fetchUrlNative(PluginCall call) {
        new Thread(() -> {
            try {
                String targetUrl = call.getString("url");
                if (targetUrl == null || targetUrl.isEmpty()) {
                    call.reject("Missing target URL parameter");
                    return;
                }

                String userAgent = call.getString("userAgent", getDefaultUserAgent());
                if (userAgent != null) userAgent = userAgent.replace("; wv", "");
                JSObject customHeaders = call.getObject("headers");

                // High-Capacity Connection Pooling (Chimanew section 6.1 Parity: 30 connections)
                try {
                    System.setProperty("http.keepAlive", "true");
                    System.setProperty("http.maxConnections", "30");
                } catch (Throwable ignored) {}

                String currentUrl = targetUrl;
                HttpURLConnection conn = null;
                int redirects = 0;
                int statusCode = 0;
                String cookies = "";

                // Carry cookies from the in-app WebView challenge/session into API requests.
                try {
                    CookieManager cookieManager = CookieManager.getInstance();
                    if (cookieManager != null) {
                        String cookieUrl = currentUrl;
                        try {
                            java.net.URI uri = new java.net.URI(currentUrl);
                            cookieUrl = uri.getScheme() + "://" + uri.getHost();
                        } catch (Exception ignored) {}
                        String hostCookies = cookieManager.getCookie(cookieUrl);
                        String directCookies = cookieManager.getCookie(currentUrl);
                        if (hostCookies != null && !hostCookies.isEmpty()) {
                            cookies = hostCookies;
                        }
                        if (directCookies != null && !directCookies.isEmpty()) {
                            if (cookies.isEmpty()) {
                                cookies = directCookies;
                            } else if (!cookies.contains(directCookies)) {
                                cookies = cookies + "; " + directCookies;
                            }
                        }
                    }
                } catch (Throwable ignored) {}

                while (redirects < 10) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(25000);
                    conn.setReadTimeout(35000);
                    conn.setInstanceFollowRedirects(false);

                    conn.setRequestProperty("User-Agent", userAgent != null ? userAgent : getDefaultUserAgent());
                    conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8");
                    conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9,zh-CN,zh;q=0.8,ja;q=0.7");
                    conn.setRequestProperty("Cache-Control", "no-cache");
                    conn.setRequestProperty("Pragma", "no-cache");

                    // Anti-bot Chromium Client Hints (Chimanew section 6.4 Parity)
                    conn.setRequestProperty("Sec-CH-UA", "\"Not A(Brand\";v=\"8\", \"Chromium\";v=\"132\", \"Google Chrome\";v=\"132\"");
                    conn.setRequestProperty("Sec-CH-UA-Mobile", "?1");
                    conn.setRequestProperty("Sec-CH-UA-Platform", "\"Android\"");
                    conn.setRequestProperty("Sec-Fetch-Dest", "document");
                    conn.setRequestProperty("Sec-Fetch-Mode", "navigate");
                    conn.setRequestProperty("Sec-Fetch-Site", "none");
                    conn.setRequestProperty("Sec-Fetch-User", "?1");
                    conn.setRequestProperty("Upgrade-Insecure-Requests", "1");

                    if (!cookies.isEmpty()) {
                        conn.setRequestProperty("Cookie", cookies);
                    }

                    if (customHeaders != null) {
                        Iterator<String> keys = customHeaders.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            conn.setRequestProperty(k, customHeaders.getString(k));
                        }
                    }

                    statusCode = conn.getResponseCode();

                    List<String> setCookies = conn.getHeaderFields().get("Set-Cookie");
                    if (setCookies != null) {
                        for (String sc : setCookies) {
                            String part = sc.split(";")[0];
                            if (!part.isEmpty()) {
                                cookies = cookies.isEmpty() ? part : cookies + "; " + part;
                            }
                        }
                    }

                    if (statusCode == HttpURLConnection.HTTP_MOVED_TEMP || 
                        statusCode == HttpURLConnection.HTTP_MOVED_PERM || 
                        statusCode == 307 || statusCode == 308) {
                        String loc = conn.getHeaderField("Location");
                        if (loc != null && !loc.isEmpty()) {
                            if (!loc.startsWith("http")) {
                                loc = new URL(url, loc).toString();
                            }
                            currentUrl = loc;
                            conn.disconnect();
                            redirects++;
                            continue;
                        }
                    }
                    break;
                }

                if (conn == null) {
                    call.reject("Could not establish connection to " + targetUrl);
                    return;
                }

                InputStream is = (statusCode >= 200 && statusCode < 400) ? conn.getInputStream() : conn.getErrorStream();
                if (is == null) {
                    try { is = conn.getInputStream(); } catch (Exception ignored) {}
                }
                is = wrapDecompressStream(conn, is);
                StringBuilder response = new StringBuilder();
                if (is != null) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                    String line;
                    while ((line = reader.readLine()) != null) {
                        response.append(line).append("\n");
                    }
                    reader.close();
                }
                conn.disconnect();

                JSObject ret = new JSObject();
                ret.put("status", statusCode);
                ret.put("data", response.toString());
                ret.put("url", currentUrl);
                ret.put("cookies", cookies);

                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Native HTTP fetch failed: " + e.getMessage(), e);
                call.reject("Native HTTP Fetch Error: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void webDavRequestNative(PluginCall call) {
        new Thread(() -> {
            try {
                String targetUrl = call.getString("url");
                if (targetUrl == null || targetUrl.isEmpty()) {
                    call.reject("Missing URL");
                    return;
                }
                String method = call.getString("method", "GET").toUpperCase();
                String body = call.getString("body", null);
                JSObject headers = call.getObject("headers");

                URL url = new URL(targetUrl);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(35000);
                conn.setInstanceFollowRedirects(true);

                // Set HTTP method (with reflection fallback for WebDAV custom verbs like PROPFIND, MKCOL)
                try {
                    conn.setRequestMethod(method);
                } catch (ProtocolException pe) {
                    try {
                        Class<?> currentClass = conn.getClass();
                        Field methodField = null;
                        while (currentClass != null && methodField == null) {
                            try {
                                methodField = currentClass.getDeclaredField("method");
                            } catch (NoSuchFieldException e) {
                                currentClass = currentClass.getSuperclass();
                            }
                        }
                        if (methodField != null) {
                            methodField.setAccessible(true);
                            methodField.set(conn, method);
                        }
                    } catch (Exception re) {
                        Log.w(TAG, "WebDAV reflection method override failed: " + re.getMessage());
                    }
                }

                if (headers != null) {
                    Iterator<String> it = headers.keys();
                    while (it.hasNext()) {
                        String k = it.next();
                        conn.setRequestProperty(k, headers.getString(k));
                    }
                }

                if (body != null && !body.isEmpty()) {
                    conn.setDoOutput(true);
                    try (OutputStream os = conn.getOutputStream()) {
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        os.write(bytes, 0, bytes.length);
                    }
                }

                int status = conn.getResponseCode();
                InputStream is = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                String responseData = "";
                if (is != null) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line).append("\n");
                    }
                    reader.close();
                    responseData = sb.toString();
                }
                conn.disconnect();

                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("data", responseData);
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "webDavRequestNative error: " + e.getMessage(), e);
                call.reject("WebDAV Error: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void downloadBinaryNative(PluginCall call) {
        new Thread(() -> {
            try {
                String targetUrl = call.getString("url");
                if (targetUrl == null || targetUrl.isEmpty()) {
                    call.reject("Missing target URL parameter");
                    return;
                }

                String userAgent = call.getString("userAgent", getDefaultUserAgent());
                String currentUrl = targetUrl.replace("[", "%5B").replace("]", "%5D").replace(" ", "%20");
                HttpURLConnection conn = null;
                int redirects = 0;
                int statusCode = 0;
                String cookies = "";

                while (redirects < 10) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(30000);
                    conn.setReadTimeout(45000);
                    conn.setInstanceFollowRedirects(false);

                    conn.setRequestProperty("User-Agent", userAgent);
                    conn.setRequestProperty("Accept", "*/*");
                    conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
                    String referer = call.getString("referer");
                    if (referer == null || referer.isEmpty()) {
                        try {
                            java.net.URI uri = new java.net.URI(currentUrl);
                            referer = uri.getScheme() + "://" + uri.getHost() + "/";
                        } catch (Exception ignored) {}
                    }
                    if (referer != null && !referer.isEmpty()) {
                        conn.setRequestProperty("Referer", referer);
                    }
                    if (!cookies.isEmpty()) {
                        conn.setRequestProperty("Cookie", cookies);
                    }

                    statusCode = conn.getResponseCode();

                    List<String> setCookies = conn.getHeaderFields().get("Set-Cookie");
                    if (setCookies != null) {
                        for (String sc : setCookies) {
                            String part = sc.split(";")[0];
                            if (!part.isEmpty()) {
                                cookies = cookies.isEmpty() ? part : cookies + "; " + part;
                            }
                        }
                    }

                    if (statusCode == HttpURLConnection.HTTP_MOVED_TEMP || 
                        statusCode == HttpURLConnection.HTTP_MOVED_PERM || 
                        statusCode == 307 || statusCode == 308) {
                        String loc = conn.getHeaderField("Location");
                        if (loc != null && !loc.isEmpty()) {
                            if (!loc.startsWith("http")) {
                                loc = new URL(url, loc).toString();
                            }
                            currentUrl = loc.replace("[", "%5B").replace("]", "%5D").replace(" ", "%20");
                            conn.disconnect();
                            redirects++;
                            continue;
                        }
                    }
                    break;
                }

                if (conn == null || statusCode >= 400) {
                    call.reject("HTTP Error " + statusCode + " while downloading binary from " + currentUrl);
                    return;
                }

                InputStream is = conn.getInputStream();
                is = wrapDecompressStream(conn, is);
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                byte[] buffer = new byte[32768];
                int len;
                while ((len = is.read(buffer)) > 0) {
                    baos.write(buffer, 0, len);
                }
                is.close();
                conn.disconnect();

                byte[] binaryData = baos.toByteArray();
                String base64 = Base64.encodeToString(binaryData, Base64.NO_WRAP);

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("status", statusCode);
                ret.put("size", binaryData.length);
                ret.put("base64", base64);
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Native binary download failed: " + e.getMessage(), e);
                call.reject("Native Binary Download Error: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void downloadFileDirect(PluginCall call) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            InputStream in = null;
            OutputStream out = null;
            Uri pendingUri = null;
            Context context = getContext();

            try {
                String targetUrl = call.getString("url");
                String fileName = call.getString("fileName");
                String treeUri = call.getString("treeUri");
                String subDir = call.getString("subDir");
                String mimeType = call.getString("mimeType", "audio/mpeg");
                String userAgent = call.getString("userAgent", DEFAULT_UA);

                if (targetUrl == null || targetUrl.trim().isEmpty()) {
                    call.reject("Missing download URL");
                    return;
                }
                if (fileName == null || fileName.trim().isEmpty()) {
                    fileName = "audiobook_track_" + System.currentTimeMillis() + ".mp3";
                }

                // 1. Establish HTTP connection following redirects
                String currentUrl = targetUrl != null ? targetUrl.trim().replace(" ", "%20") : "";
                int redirects = 0;
                int statusCode = 0;

                while (redirects < 10) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(30000);
                    conn.setReadTimeout(60000);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("User-Agent", userAgent);
                    conn.setRequestProperty("Accept", "*/*");
                    conn.setRequestProperty("Referer", "https://swiftaudiobooks.com/");

                    statusCode = conn.getResponseCode();
                    if (statusCode == HttpURLConnection.HTTP_MOVED_TEMP || 
                        statusCode == HttpURLConnection.HTTP_MOVED_PERM || 
                        statusCode == 307 || statusCode == 308) {
                        String loc = conn.getHeaderField("Location");
                        if (loc != null && !loc.isEmpty()) {
                            if (!loc.startsWith("http")) {
                                loc = new URL(url, loc).toString();
                            }
                            loc = loc.replace(" ", "%20");
                            currentUrl = loc;
                            conn.disconnect();
                            redirects++;
                            continue;
                        }
                    }
                    break;
                }

                if (conn == null || statusCode >= 400) {
                    call.reject("HTTP Error " + statusCode + " fetching audio from " + currentUrl);
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                in = conn.getInputStream();

                boolean safSaved = false;
                String savedPath = "";

                // 2. Open destination stream: SAF Document Tree
                if (treeUri != null && !treeUri.trim().isEmpty()) {
                    Uri targetDocUri = null;
                    boolean wasNewlyCreated = false;
                    try {
                        Uri parsedTree = Uri.parse(treeUri);
                        String treeDocId = DocumentsContract.getTreeDocumentId(parsedTree);
                        Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(parsedTree, treeDocId);
                        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(parsedTree, treeDocId);

                        try (Cursor cursor = context.getContentResolver().query(
                                childrenUri,
                                new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                                null, null, null)) {
                            if (cursor != null) {
                                int idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                                int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                                while (cursor.moveToNext()) {
                                    String name = cursor.getString(nameIdx);
                                    if (fileName.equalsIgnoreCase(name)) {
                                        String docId = cursor.getString(idIdx);
                                        targetDocUri = DocumentsContract.buildDocumentUriUsingTree(parsedTree, docId);
                                        break;
                                    }
                                }
                            }
                        } catch (Exception queryErr) {
                            Log.w(TAG, "SAF children query warning: " + queryErr.getMessage());
                        }

                        if (targetDocUri == null) {
                            targetDocUri = DocumentsContract.createDocument(context.getContentResolver(), parentDocUri, mimeType, fileName);
                            wasNewlyCreated = (targetDocUri != null);
                        }

                        if (targetDocUri != null) {
                            try {
                                out = context.getContentResolver().openOutputStream(targetDocUri, "wt");
                            } catch (Throwable modeErr) {
                                out = context.getContentResolver().openOutputStream(targetDocUri, "w");
                            }
                            if (out != null) {
                                safSaved = true;
                                savedPath = "Saved in novel folder: " + fileName;
                            }
                        }
                    } catch (Exception safErr) {
                        Log.e(TAG, "SAF download output failed: " + safErr.getMessage(), safErr);
                        if (wasNewlyCreated && targetDocUri != null && !safSaved) {
                            try {
                                DocumentsContract.deleteDocument(context.getContentResolver(), targetDocUri);
                            } catch (Throwable ignored) {}
                        }
                    }
                }

                // 3. Fallback: MediaStore / Download folder
                if (!safSaved) {
                    String relativeSubDir = "GeminiTranslator/Audiobooks";
                    if (subDir != null && !subDir.trim().isEmpty()) {
                        String clean = subDir.trim().replaceAll("^[\\\\/]+", "").replaceAll("[\\\\/]+$", "");
                        if (!clean.isEmpty()) {
                            if (clean.toLowerCase().startsWith("download/") || clean.toLowerCase().startsWith("downloads/")) {
                                relativeSubDir = clean.replaceFirst("^(?i)downloads?/", "");
                            } else {
                                relativeSubDir = clean;
                            }
                        }
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        try {
                            ContentValues values = new ContentValues();
                            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + relativeSubDir);
                            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                            pendingUri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                            if (pendingUri != null) {
                                out = context.getContentResolver().openOutputStream(pendingUri);
                                savedPath = "/storage/emulated/0/Download/" + relativeSubDir + "/" + fileName;
                            }
                        } catch (Exception msErr) {
                            Log.w(TAG, "MediaStore.Downloads insert failed: " + msErr.getMessage());
                        }

                        if (out == null) {
                            try {
                                ContentValues values = new ContentValues();
                                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/" + relativeSubDir);
                                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                                pendingUri = context.getContentResolver().insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
                                if (pendingUri != null) {
                                    out = context.getContentResolver().openOutputStream(pendingUri);
                                    savedPath = "/storage/emulated/0/Music/" + relativeSubDir + "/" + fileName;
                                }
                            } catch (Exception audioMsErr) {
                                Log.w(TAG, "MediaStore.Audio insert failed: " + audioMsErr.getMessage());
                            }
                        }
                    }

                    if (out == null) {
                        try {
                            File pubDir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), relativeSubDir);
                            if (!pubDir.exists()) pubDir.mkdirs();
                            File destFile = new File(pubDir, fileName);
                            out = new FileOutputStream(destFile);
                            savedPath = destFile.getAbsolutePath();
                        } catch (Exception fileErr) {
                            Log.w(TAG, "Public downloads direct file output failed: " + fileErr.getMessage());
                        }
                    }

                    if (out == null) {
                        try {
                            File appDir = new File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), relativeSubDir);
                            if (!appDir.exists()) appDir.mkdirs();
                            File destFile = new File(appDir, fileName);
                            out = new FileOutputStream(destFile);
                            savedPath = destFile.getAbsolutePath();
                        } catch (Exception appErr) {
                            Log.e(TAG, "App external files dir output failed: " + appErr.getMessage());
                        }
                    }
                }

                if (out == null) {
                    call.reject("Could not create output stream for file: " + fileName);
                    return;
                }

                // 4. Stream chunks directly: Zero-memory RAM buffer
                byte[] buffer = new byte[65536];
                int bytesRead;
                long bytesDownloaded = 0;
                long lastNotifyTime = System.currentTimeMillis();

                while ((bytesRead = in.read(buffer)) > 0) {
                    out.write(buffer, 0, bytesRead);
                    bytesDownloaded += bytesRead;

                    long now = System.currentTimeMillis();
                    if (now - lastNotifyTime > 800) {
                        lastNotifyTime = now;
                        int pct = totalBytes > 0 ? (int) ((bytesDownloaded * 100) / totalBytes) : 0;
                        updateNotification("Downloading " + fileName, (pct > 0 ? pct + "% (" : "(") + (bytesDownloaded / 1048576) + " MB)", pct, true);
                    }
                }

                out.flush();

                if (pendingUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues finishValues = new ContentValues();
                    finishValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    context.getContentResolver().update(pendingUri, finishValues, null, null);
                }

                updateNotification("Audio Download Complete", fileName, 100, false);

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("fileName", fileName);
                ret.put("size", bytesDownloaded);
                ret.put("path", savedPath);
                call.resolve(ret);

            } catch (Exception e) {
                Log.e(TAG, "Direct audio download error: " + e.getMessage(), e);
                call.reject("Direct Download Error: " + e.getMessage());
            } finally {
                try { if (in != null) in.close(); } catch (Exception ignored) {}
                try { if (out != null) out.close(); } catch (Exception ignored) {}
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

        private void updateNotification(String title, String message, int progress, boolean ongoing) {
        try {
            Context context = getContext();
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                        .setSmallIcon(android.R.drawable.stat_sys_download)
                        .setContentTitle(title)
                        .setContentText(message)
                        .setOngoing(ongoing)
                        .setProgress(100, progress, progress == 0 && ongoing)
                        .setPriority(NotificationCompat.PRIORITY_LOW);
                manager.notify(NOTIFICATION_ID, builder.build());
            }
        } catch (Exception e) {
            Log.w(TAG, "Notification error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context context = getContext();
            PackageManager pm = context.getPackageManager();
            PackageInfo pInfo = pm.getPackageInfo(context.getPackageName(), 0);
            String packageName = context.getPackageName();
            boolean isDebug = packageName.endsWith(".debug") || (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            JSObject ret = new JSObject();
            ret.put("packageName", packageName);
            ret.put("versionName", pInfo.versionName);
            ret.put("versionCode", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? pInfo.getLongVersionCode() : pInfo.versionCode);
            ret.put("isDebug", isDebug);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to get app info: " + e.getMessage());
        }
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        Context context = getContext();
        String packageName = context.getPackageName();
        boolean isDebug = packageName.endsWith(".debug") || (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;

        String defaultUrl = isDebug
            ? "https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTLD-Debug.apk"
            : "https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTranslator.apk";
        String downloadUrl = call.getString("url", defaultUrl);

        // Sanitize URL to ensure debug app updates to debug APK, and release app updates to release APK
        if (isDebug) {
            if (downloadUrl == null || downloadUrl.endsWith("GeminiTranslator.apk") || downloadUrl.endsWith("app-release.apk")) {
                if (downloadUrl != null && downloadUrl.contains("/download/v")) {
                    downloadUrl = downloadUrl.replaceAll("/(GeminiTranslator|app-release)\\.apk", "/GeminiTLD-Debug.apk");
                } else {
                    downloadUrl = defaultUrl;
                }
            }
        } else {
            if (downloadUrl != null && (downloadUrl.endsWith("GeminiTLD-Debug.apk") || downloadUrl.endsWith("GeminiTranslator-Debug.apk") || downloadUrl.endsWith("app-debug.apk"))) {
                if (downloadUrl.contains("/download/v")) {
                    downloadUrl = downloadUrl.replaceAll("/(GeminiTLD-Debug|GeminiTranslator-Debug|app-debug)\\.apk", "/GeminiTranslator.apk");
                } else {
                    downloadUrl = defaultUrl;
                }
            }
        }

        final String finalDownloadUrl = downloadUrl;

        new Thread(() -> {
            try {
                // 1. Check unknown app permission FIRST on Android 8+ (API 26+)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (!context.getPackageManager().canRequestPackageInstalls()) {
                        try {
                            Intent manageIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
                            manageIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            context.startActivity(manageIntent);
                        } catch (Exception e) {
                            Intent manageIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                            manageIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            context.startActivity(manageIntent);
                        }
                        updateNotification("Gemini Translator Updater", "Please enable 'Allow from this source', then tap Update again.", 0, false);
                        call.reject("Please enable 'Allow from this source' (Install unknown apps) in Settings, then tap Update again.");
                        return;
                    }
                }

                File downloadDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (downloadDir == null || !downloadDir.exists()) {
                    downloadDir = context.getCacheDir();
                }
                String apkFileName = isDebug ? "GeminiTLD-Debug_update.apk" : "GeminiTranslator_update.apk";
                String tmpFileName = isDebug ? "GeminiTLD-Debug_update.tmp" : "GeminiTranslator_update.tmp";
                File targetFile = new File(downloadDir, apkFileName);
                File tempFile = new File(downloadDir, tmpFileName);

                // 2. Check if a valid APK was already downloaded recently (< 30 min old) AND is newer than installed app
                PackageManager pm = context.getPackageManager();
                boolean hasValidCachedApk = false;
                if (targetFile.exists() && targetFile.length() > 2000000 && (System.currentTimeMillis() - targetFile.lastModified() < 30 * 60 * 1000)) {
                    try {
                        PackageInfo existingInfo = pm.getPackageArchiveInfo(targetFile.getAbsolutePath(), 0);
                        PackageInfo currentAppInfo = pm.getPackageInfo(context.getPackageName(), 0);
                        long currentVerCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? currentAppInfo.getLongVersionCode() : currentAppInfo.versionCode;
                        long cachedVerCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? existingInfo.getLongVersionCode() : existingInfo.versionCode;
                        if (existingInfo != null && existingInfo.packageName != null && existingInfo.packageName.equals(context.getPackageName()) && cachedVerCode > currentVerCode) {
                            hasValidCachedApk = true;
                        }
                    } catch (Exception ignored) {}
                }

                if (!hasValidCachedApk) {
                    updateNotification("Gemini Translator Updater", "Downloading update...", 0, true);
                    if (tempFile.exists()) tempFile.delete();

                    List<String> candidateUrls = new ArrayList<>();
                    if (finalDownloadUrl != null && !finalDownloadUrl.trim().isEmpty()) {
                        candidateUrls.add(finalDownloadUrl.trim());
                    }
                    if (isDebug) {
                        candidateUrls.add("https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTLD-Debug.apk");
                        candidateUrls.add("https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTranslator-Debug.apk");
                        candidateUrls.add("https://github.com/ExZyO/Gemini-Translator/releases/latest/download/app-debug.apk");
                    } else {
                        candidateUrls.add("https://github.com/ExZyO/Gemini-Translator/releases/latest/download/GeminiTranslator.apk");
                        candidateUrls.add("https://github.com/ExZyO/Gemini-Translator/releases/latest/download/app-release.apk");
                    }

                    boolean downloadSuccess = false;
                    String lastError = null;

                    for (String candidateUrlStr : candidateUrls) {
                        for (int attempt = 0; attempt < 2; attempt++) {
                            if (tempFile.exists()) tempFile.delete();
                            HttpURLConnection conn = null;
                            try {
                                URL url = new URL(candidateUrlStr);
                                int redirects = 0;

                                while (redirects < 10) {
                                    conn = (HttpURLConnection) url.openConnection();
                                    conn.setInstanceFollowRedirects(false);
                                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) GeminiTranslator/8.6");
                                    conn.setRequestProperty("Accept", "application/octet-stream, application/vnd.android.package-archive, */*");
                                    conn.setConnectTimeout(20000);
                                    conn.setReadTimeout(35000);
                                    conn.connect();

                                    int status = conn.getResponseCode();
                                    if (status == HttpURLConnection.HTTP_MOVED_TEMP || status == HttpURLConnection.HTTP_MOVED_PERM ||
                                        status == 307 || status == 308 || status == 302 || status == 301) {
                                        String newUrl = conn.getHeaderField("Location");
                                        conn.disconnect();
                                        if (newUrl == null || newUrl.isEmpty()) {
                                            throw new java.io.IOException("Update server redirected without Location header");
                                        }
                                        url = new URL(url, newUrl);
                                        redirects++;
                                    } else if (status >= 200 && status < 300) {
                                        break;
                                    } else {
                                        conn.disconnect();
                                        throw new java.io.IOException("HTTP " + status);
                                    }
                                }

                                int totalLength = conn.getContentLength();
                                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                                     OutputStream out = new FileOutputStream(tempFile)) {
                                    byte[] buf = new byte[8192];
                                    int count;
                                    long total = 0;
                                    long lastNotifTime = 0;
                                    while ((count = in.read(buf)) != -1) {
                                        total += count;
                                        out.write(buf, 0, count);
                                        long now = System.currentTimeMillis();
                                        if (totalLength > 0 && now - lastNotifTime > 500) {
                                            int progress = (int) ((total * 100) / totalLength);
                                            updateNotification("Gemini Translator Updater", "Downloading update (" + progress + "%)...", progress, true);
                                            lastNotifTime = now;
                                        }
                                    }
                                    out.flush();
                                }
                                conn.disconnect();

                                if (tempFile.length() > 2000000) {
                                    PackageInfo info = pm.getPackageArchiveInfo(tempFile.getAbsolutePath(), 0);
                                    if (info != null && info.packageName != null && info.packageName.equals(context.getPackageName())) {
                                        downloadSuccess = true;
                                        break;
                                    }
                                }
                            } catch (Exception e) {
                                lastError = e.getMessage();
                                Log.w(TAG, "Update candidate failed (" + candidateUrlStr + ", attempt " + attempt + "): " + lastError);
                                if (attempt == 0 && (lastError != null && (lastError.contains("404") || lastError.contains("503")))) {
                                    try { Thread.sleep(1500); } catch (InterruptedException ignored) {}
                                }
                            } finally {
                                if (conn != null) {
                                    try { conn.disconnect(); } catch (Exception ignored) {}
                                }
                            }
                        }
                        if (downloadSuccess) break;
                    }

                    if (!downloadSuccess) {
                        if (tempFile.exists()) tempFile.delete();
                        throw new java.io.IOException(lastError != null ? lastError : "Could not download a valid update APK from available mirrors.");
                    }

                    if (targetFile.exists()) targetFile.delete();
                    if (!tempFile.renameTo(targetFile)) {
                        try (InputStream fis = new FileInputStream(tempFile); OutputStream fos = new FileOutputStream(targetFile)) {
                            byte[] cBuf = new byte[8192];
                            int r;
                            while ((r = fis.read(cBuf)) != -1) fos.write(cBuf, 0, r);
                        }
                        tempFile.delete();
                    }
                }

                updateNotification("Gemini Translator Updater", "Download complete. Starting installation...", 100, false);

                // Trigger Android Package Installer with explicit URI permissions
                Uri apkUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", targetFile);
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                installIntent.addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
                installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
                installIntent.setClipData(android.content.ClipData.newRawUri("GeminiTranslatorUpdate", apkUri));

                // Explicitly grant permissions to resolved activities and all common OEM package installers
                try {
                    List<ResolveInfo> resInfoList = context.getPackageManager().queryIntentActivities(installIntent, PackageManager.MATCH_DEFAULT_ONLY);
                    for (ResolveInfo resolveInfo : resInfoList) {
                        String targetPkg = resolveInfo.activityInfo.packageName;
                        context.grantUriPermission(targetPkg, apkUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    }
                } catch (Exception ignored) {}

                String[] commonInstallers = {
                    "com.google.android.packageinstaller",
                    "com.android.packageinstaller",
                    "com.samsung.android.packageinstaller",
                    "com.miui.packageinstaller",
                    "com.coloros.packageinstaller",
                    "com.vivo.packageinstaller"
                };
                for (String pkg : commonInstallers) {
                    try {
                        context.grantUriPermission(pkg, apkUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } catch (Exception ignored) {}
                }

                if (getActivity() != null) {
                    getActivity().startActivity(installIntent);
                } else {
                    context.startActivity(installIntent);
                }

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("message", "Package installer launched");
                call.resolve(ret);

            } catch (Exception e) {
                Log.e(TAG, "APK Auto-install error: " + e.getMessage(), e);
                updateNotification("Gemini Translator Updater", "Update failed: " + e.getMessage(), 0, false);
                String msg = e.getMessage() != null ? e.getMessage() : "Unknown error";
                if (msg.startsWith("Failed to install update: ")) {
                    call.reject(msg);
                } else {
                    call.reject("Failed to install update: " + msg);
                }
            }
        }).start();
    }

    @PluginMethod
    public void fetchNative(PluginCall call) {
        String urlStr = call.getString("url");
        if (urlStr == null || urlStr.isEmpty()) {
            call.reject("Missing URL");
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = urlStr.replace("[", "%5B").replace("]", "%5D").replace(" ", "%20");
                JSObject customHeaders = call.getObject("headers");
                String method = call.getString("method", "GET").toUpperCase();
                int redirects = 0;
                int status = 0;

                while (redirects < 5) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod(method);
                    conn.setConnectTimeout(25000);
                    conn.setReadTimeout(25000);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("User-Agent", getDefaultUserAgent());
                    conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8");
                    conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9,ja;q=0.8");

                    try {
                        CookieManager cookieManager = CookieManager.getInstance();
                        if (cookieManager != null) {
                            String cookieUrl = currentUrl;
                            try {
                                java.net.URI uri = new java.net.URI(currentUrl);
                                cookieUrl = uri.getScheme() + "://" + uri.getHost();
                            } catch (Exception ignored) {}
                            String cookies = cookieManager.getCookie(cookieUrl);
                            if (cookies != null && !cookies.isEmpty()) {
                                conn.setRequestProperty("Cookie", cookies);
                            }
                        }
                    } catch (Throwable ignored) {}

                    if (customHeaders != null) {
                        Iterator<String> it = customHeaders.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            try {
                                conn.setRequestProperty(k, customHeaders.getString(k));
                            } catch (Exception ignored) {}
                        }
                    }

                    status = conn.getResponseCode();
                    if (status >= 300 && status < 400) {
                        String loc = conn.getHeaderField("Location");
                        if (loc != null && !loc.isEmpty()) {
                            if (!loc.startsWith("http")) {
                                loc = new URL(url, loc).toString();
                            }
                            String locLower = loc.toLowerCase();
                            if (locLower.contains("play.google.com") || locLower.contains("market://") || locLower.contains("apps.apple.com") || locLower.contains("/store/apps")) {
                                conn.disconnect();
                                break;
                            }
                            currentUrl = loc.replace("[", "%5B").replace("]", "%5D").replace(" ", "%20");
                            conn.disconnect();
                            redirects++;
                            continue;
                        }
                    }
                    break;
                }

                InputStream is = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                if (is == null) {
                    try { is = conn.getInputStream(); } catch (Exception ignored) {}
                }
                is = wrapDecompressStream(conn, is);
                StringBuilder sb = new StringBuilder();
                if (is != null) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line).append("\n");
                    }
                    reader.close();
                }

                JSObject ret = new JSObject();
                ret.put("success", status >= 200 && status < 400);
                ret.put("status", status);
                ret.put("data", sb.toString());
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Native fetch error: " + e.getMessage(), e);
                call.reject("Native fetch error: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        try {
            Context context = getContext();
            String fileName = call.getString("fileName", "book.epub");
            String path = call.getString("path", "");
            String mimeType = call.getString("mimeType", "application/epub+zip");

            File targetFile = null;
            if (path != null && !path.isEmpty()) targetFile = new File(path);
            if (targetFile == null || !targetFile.exists()) targetFile = new File(context.getCacheDir(), fileName);

            if (!targetFile.exists()) {
                call.reject("File not found to share: " + fileName);
                return;
            }

            Uri contentUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", targetFile);
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            Intent chooser = Intent.createChooser(shareIntent, "Save or Send " + fileName + " with...");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Share error: " + e.getMessage());
        }
    }

    @Override
    public void load() {
        super.load();
        ensureNativeTts();
        registerMediaActionReceiver();
    }

    private TextToSpeech nativeTts = null;
    private boolean isNativeTtsReady = false;
    private AudioManager audioManager = null;
    private AudioManager.OnAudioFocusChangeListener audioFocusChangeListener = null;
    private BroadcastReceiver noisyReceiver = null;
    private BroadcastReceiver mediaActionReceiver = null;
    private static final String TTS_NOTIFICATION_CHANNEL_ID = "gemini_reader_tts_channel";
    private static final int TTS_NOTIFICATION_ID = 9021;
    private String currentMediaTitle = "Novel Chapter";
    private String currentMediaArtist = "Gemini Reader";
    private boolean isMediaPlaying = false;

    private synchronized void ensureNativeTts() {
        if (nativeTts == null) {
            try {
                Context ctx = getContext();
                if (ctx != null) {
                    nativeTts = new TextToSpeech(ctx.getApplicationContext(), status -> {
                        if (status == TextToSpeech.SUCCESS) {
                            isNativeTtsReady = true;
                            setupTtsListener();
                            Log.d(TAG, "Native Android TextToSpeech initialized with UtteranceProgressListener!");
                        } else {
                            Log.e(TAG, "Native Android TextToSpeech initialization failed: " + status);
                        }
                    });
                }
            } catch (Exception e) {
                Log.e(TAG, "Error initializing TextToSpeech: " + e.getMessage());
            }
        }
    }

    private void setupTtsListener() {
        if (nativeTts != null) {
            nativeTts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    JSObject data = new JSObject();
                    data.put("utteranceId", utteranceId);
                    data.put("event", "start");
                    notifyListeners("nativeTtsStart", data);
                }

                @Override
                public void onDone(String utteranceId) {
                    JSObject data = new JSObject();
                    data.put("utteranceId", utteranceId);
                    data.put("event", "done");
                    notifyListeners("nativeTtsDone", data);
                }

                @Override
                public void onError(String utteranceId) {
                    JSObject data = new JSObject();
                    data.put("utteranceId", utteranceId);
                    data.put("event", "error");
                    notifyListeners("nativeTtsError", data);
                }

                @Override
                public void onError(String utteranceId, int errorCode) {
                    JSObject data = new JSObject();
                    data.put("utteranceId", utteranceId);
                    data.put("event", "error");
                    data.put("errorCode", errorCode);
                    notifyListeners("nativeTtsError", data);
                }

                @Override
                public void onStop(String utteranceId, boolean isInterrupted) {
                    JSObject data = new JSObject();
                    data.put("utteranceId", utteranceId);
                    data.put("event", "stop");
                    data.put("isInterrupted", isInterrupted);
                    notifyListeners("nativeTtsStop", data);
                }
            });
        }
    }

    private void registerMediaActionReceiver() {
        if (mediaActionReceiver == null) {
            mediaActionReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent == null || intent.getAction() == null) return;
                    String action = intent.getAction();
                    JSObject data = new JSObject();
                    if ("com.exzyo.geminitranslator.ACTION_TTS_PREV".equals(action)) {
                        data.put("action", "prev");
                        notifyListeners("nativeMediaAction", data);
                    } else if ("com.exzyo.geminitranslator.ACTION_TTS_PLAY_PAUSE".equals(action)) {
                        data.put("action", "play_pause");
                        notifyListeners("nativeMediaAction", data);
                    } else if ("com.exzyo.geminitranslator.ACTION_TTS_NEXT".equals(action)) {
                        data.put("action", "next");
                        notifyListeners("nativeMediaAction", data);
                    } else if ("com.exzyo.geminitranslator.ACTION_TTS_STOP".equals(action)) {
                        data.put("action", "stop");
                        notifyListeners("nativeMediaAction", data);
                        stopNativeTtsInternal();
                    }
                }
            };
            Context ctx = getContext();
            if (ctx != null) {
                IntentFilter filter = new IntentFilter();
                filter.addAction("com.exzyo.geminitranslator.ACTION_TTS_PREV");
                filter.addAction("com.exzyo.geminitranslator.ACTION_TTS_PLAY_PAUSE");
                filter.addAction("com.exzyo.geminitranslator.ACTION_TTS_NEXT");
                filter.addAction("com.exzyo.geminitranslator.ACTION_TTS_STOP");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    ctx.registerReceiver(mediaActionReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
                } else {
                    ctx.registerReceiver(mediaActionReceiver, filter);
                }
            }
        }
    }

    private boolean isAudioFocusDisabled = false;

    private void requestAudioFocus() {
        try {
            if (isAudioFocusDisabled) return;
            Context ctx = getContext();
            if (ctx == null) return;
            if (audioManager == null) {
                audioManager = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            }
            if (audioFocusChangeListener == null) {
                audioFocusChangeListener = focusChange -> {
                    if (isAudioFocusDisabled) return;
                    JSObject data = new JSObject();
                    switch (focusChange) {
                        case AudioManager.AUDIOFOCUS_LOSS:
                        case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                            data.put("action", "pause");
                            notifyListeners("nativeMediaAction", data);
                            break;
                        case AudioManager.AUDIOFOCUS_GAIN:
                            data.put("action", "resume");
                            notifyListeners("nativeMediaAction", data);
                            break;
                    }
                };
            }
            if (audioManager != null) {
                audioManager.requestAudioFocus(audioFocusChangeListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            }

            if (noisyReceiver == null) {
                noisyReceiver = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        if (isAudioFocusDisabled) return;
                        if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                            JSObject data = new JSObject();
                            data.put("action", "pause");
                            notifyListeners("nativeMediaAction", data);
                        }
                    }
                };
                ctx.registerReceiver(noisyReceiver, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
            }
        } catch (Exception e) {
            Log.w(TAG, "Error requesting audio focus: " + e.getMessage());
        }
    }

    private void abandonAudioFocus() {
        try {
            if (audioManager != null && audioFocusChangeListener != null) {
                audioManager.abandonAudioFocus(audioFocusChangeListener);
            }
            Context ctx = getContext();
            if (ctx != null && noisyReceiver != null) {
                try { ctx.unregisterReceiver(noisyReceiver); } catch (Exception ignored) {}
                noisyReceiver = null;
            }
        } catch (Exception e) {
            Log.w(TAG, "Error abandoning audio focus: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setDisableAudioFocus(PluginCall call) {
        isAudioFocusDisabled = call.getBoolean("disabled", false);
        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("disabled", isAudioFocusDisabled);
        call.resolve(ret);
    }

    private void updateMediaSessionAndNotification(boolean playing) {
        isMediaPlaying = playing;
        Context ctx = getContext();
        if (ctx == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                if (mediaSession == null) {
                    mediaSession = new MediaSession(ctx, "GeminiNovelReaderSession");
                    mediaSession.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
                    mediaSession.setCallback(new MediaSession.Callback() {
                        @Override
                        public void onPlay() {
                            JSObject data = new JSObject(); data.put("action", "play");
                            notifyListeners("nativeMediaAction", data);
                        }
                        @Override
                        public void onPause() {
                            JSObject data = new JSObject(); data.put("action", "pause");
                            notifyListeners("nativeMediaAction", data);
                        }
                        @Override
                        public void onSkipToNext() {
                            JSObject data = new JSObject(); data.put("action", "next");
                            notifyListeners("nativeMediaAction", data);
                        }
                        @Override
                        public void onSkipToPrevious() {
                            JSObject data = new JSObject(); data.put("action", "prev");
                            notifyListeners("nativeMediaAction", data);
                        }
                        @Override
                        public void onStop() {
                            JSObject data = new JSObject(); data.put("action", "stop");
                            notifyListeners("nativeMediaAction", data);
                            stopNativeTtsInternal();
                        }
                    });
                    mediaSession.setActive(true);
                }

                PlaybackState.Builder stateBuilder = new PlaybackState.Builder()
                    .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE |
                                PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT |
                                PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
                    .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                              PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1.0f);
                mediaSession.setPlaybackState(stateBuilder.build());

                MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, currentMediaTitle)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, currentMediaArtist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, currentMediaArtist);
                mediaSession.setMetadata(metaBuilder.build());
            } catch (Exception e) {
                Log.w(TAG, "Error updating MediaSession: " + e.getMessage());
            }
        }

        showMediaNotification(playing);
    }

    private void showMediaNotification(boolean playing) {
        try {
            Context ctx = getContext();
            if (ctx == null) return;
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    TTS_NOTIFICATION_CHANNEL_ID,
                    "Novel Audio & Read Aloud",
                    NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Controls for reading novels aloud");
                channel.setShowBadge(false);
                nm.createNotificationChannel(channel);
            }

            Intent openAppIntent = new Intent(ctx, getActivity().getClass());
            openAppIntent.setAction(Intent.ACTION_MAIN);
            openAppIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pOpenApp = PendingIntent.getActivity(ctx, 0, openAppIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT);

            Intent prevIntent = new Intent("com.exzyo.geminitranslator.ACTION_TTS_PREV");
            prevIntent.setPackage(ctx.getPackageName());
            PendingIntent pPrev = PendingIntent.getBroadcast(ctx, 1, prevIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT);

            Intent playPauseIntent = new Intent("com.exzyo.geminitranslator.ACTION_TTS_PLAY_PAUSE");
            playPauseIntent.setPackage(ctx.getPackageName());
            PendingIntent pPlayPause = PendingIntent.getBroadcast(ctx, 2, playPauseIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT);

            Intent nextIntent = new Intent("com.exzyo.geminitranslator.ACTION_TTS_NEXT");
            nextIntent.setPackage(ctx.getPackageName());
            PendingIntent pNext = PendingIntent.getBroadcast(ctx, 3, nextIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT);

            Intent stopIntent = new Intent("com.exzyo.geminitranslator.ACTION_TTS_STOP");
            stopIntent.setPackage(ctx.getPackageName());
            PendingIntent pStop = PendingIntent.getBroadcast(ctx, 4, stopIntent,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, TTS_NOTIFICATION_CHANNEL_ID)
                .setContentTitle(currentMediaTitle)
                .setContentText(currentMediaArtist)
                .setSubText("Read Aloud")
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentIntent(pOpenApp)
                .setOngoing(playing)
                .setAutoCancel(!playing)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .addAction(android.R.drawable.ic_media_previous, "Prev", pPrev)
                .addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pause" : "Play", pPlayPause)
                .addAction(android.R.drawable.ic_media_next, "Next", pNext)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Close", pStop);

            nm.notify(TTS_NOTIFICATION_ID, builder.build());
        } catch (Exception e) {
            Log.w(TAG, "Error showing media notification: " + e.getMessage());
        }
    }

    private void cancelMediaNotification() {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancel(TTS_NOTIFICATION_ID);
                }
            }
        } catch (Exception ignored) {}
    }

    private void stopNativeTtsInternal() {
        try {
            if (nativeTts != null) {
                nativeTts.stop();
            }
            abandonAudioFocus();
            cancelMediaNotification();
            isMediaPlaying = false;
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void getTtsEngines(PluginCall call) {
        try {
            ensureNativeTts();
            JSObject ret = new JSObject();
            JSArray enginesArray = new JSArray();
            String defaultEngine = nativeTts != null ? nativeTts.getDefaultEngine() : "";
            ret.put("defaultEngine", defaultEngine);

            java.util.Map<String, String> foundEngines = new java.util.LinkedHashMap<>();

            // 1. Query nativeTts.getEngines()
            if (nativeTts != null) {
                try {
                    List<TextToSpeech.EngineInfo> engines = nativeTts.getEngines();
                    if (engines != null) {
                        for (TextToSpeech.EngineInfo info : engines) {
                            if (info != null && info.name != null) {
                                foundEngines.put(info.name, info.label != null ? info.label : info.name);
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }

            // 2. Query PackageManager for android.intent.action.TTS_SERVICE (catches SherpaTTS, Piper, etc.)
            Context ctx = getContext();
            if (ctx != null) {
                try {
                    PackageManager pm = ctx.getPackageManager();
                    if (pm != null) {
                        Intent ttsIntent = new Intent("android.intent.action.TTS_SERVICE");
                        List<ResolveInfo> resolveInfos = pm.queryIntentServices(ttsIntent, PackageManager.MATCH_ALL);
                        if (resolveInfos != null) {
                            for (ResolveInfo ri : resolveInfos) {
                                if (ri != null && ri.serviceInfo != null && ri.serviceInfo.packageName != null) {
                                    String pkg = ri.serviceInfo.packageName;
                                    String label = ri.loadLabel(pm) != null ? ri.loadLabel(pm).toString() : pkg;
                                    foundEngines.put(pkg, label);
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }

            for (java.util.Map.Entry<String, String> entry : foundEngines.entrySet()) {
                JSObject item = new JSObject();
                item.put("name", entry.getKey());
                item.put("label", entry.getValue());
                item.put("isDefault", entry.getKey().equals(defaultEngine));
                enginesArray.put(item);
            }
            ret.put("engines", enginesArray);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to get TTS engines: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openSherpaApp(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                PackageManager pm = ctx.getPackageManager();
                if (pm != null) {
                    String[] knownSherpaPkgs = {
                        "com.k2fsa.sherpa.onnx.ttsengine",
                        "com.k2fsa.sherpa.onnx.ttsEngine",
                        "de.woheller69.ttsengine",
                        "de.woheller69.ttsEngine"
                    };
                    for (String pkg : knownSherpaPkgs) {
                        Intent launch = pm.getLaunchIntentForPackage(pkg);
                        if (launch != null) {
                            launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            ctx.startActivity(launch);
                            JSObject ret = new JSObject();
                            ret.put("success", true);
                            ret.put("package", pkg);
                            call.resolve(ret);
                            return;
                        }
                    }
                }
            }
            openTtsSettings(call);
        } catch (Exception e) {
            call.reject("Failed to open SherpaTTS: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getSystemTtsInfo(PluginCall call) {
        try {
            ensureNativeTts();
            JSObject ret = new JSObject();
            String defaultEngine = "";
            if (nativeTts != null) {
                defaultEngine = nativeTts.getDefaultEngine();
            }
            if (defaultEngine == null || defaultEngine.isEmpty()) {
                defaultEngine = "SYSTEM_DEFAULT";
            }
            ret.put("enginePackage", defaultEngine);

            String label = defaultEngine;
            try {
                Context ctx = getContext();
                if (ctx != null) {
                    PackageManager pm = ctx.getPackageManager();
                    android.content.pm.ApplicationInfo ai = pm.getApplicationInfo(defaultEngine, 0);
                    label = pm.getApplicationLabel(ai).toString();
                }
            } catch (Exception ignored) {}

            ret.put("engineLabel", label);
            ret.put("isReady", isNativeTtsReady);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && nativeTts != null) {
                try {
                    Voice currentVoice = nativeTts.getVoice();
                    if (currentVoice != null) {
                        ret.put("voiceName", currentVoice.getName());
                        ret.put("voiceLocale", currentVoice.getLocale() != null ? currentVoice.getLocale().toString() : "");
                    }
                } catch (Exception ignored) {}
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to get system TTS info: " + e.getMessage());
        }
    }

    @PluginMethod
    public void reloadSystemTts(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                stopNativeTtsInternal();
                if (nativeTts != null) {
                    try { nativeTts.shutdown(); } catch (Exception ignored) {}
                    nativeTts = null;
                    isNativeTtsReady = false;
                }
                nativeTts = new TextToSpeech(ctx.getApplicationContext(), status -> {
                    if (status == TextToSpeech.SUCCESS) {
                        isNativeTtsReady = true;
                        setupTtsListener();
                        Log.d(TAG, "Native Android TextToSpeech re-initialized to system default: " + nativeTts.getDefaultEngine());
                    } else {
                        Log.e(TAG, "Native Android TextToSpeech re-initialization failed: " + status);
                    }
                });

                // Wait briefly for init
                int waited = 0;
                while (!isNativeTtsReady && waited < 1200) {
                    try { Thread.sleep(50); } catch (InterruptedException ignored) {}
                    waited += 50;
                }
            }
            getSystemTtsInfo(call);
        } catch (Exception e) {
            call.reject("Failed to reload system TTS: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setTtsEngine(PluginCall call) {
        try {
            String engine = call.getString("engine", "");
            if (engine.isEmpty()) {
                call.reject("Engine package name is required");
                return;
            }
            Context ctx = getContext();
            if (ctx != null) {
                stopNativeTtsInternal();
                if (nativeTts != null) {
                    try { nativeTts.shutdown(); } catch (Exception ignored) {}
                    nativeTts = null;
                    isNativeTtsReady = false;
                }
                nativeTts = new TextToSpeech(ctx.getApplicationContext(), status -> {
                    if (status == TextToSpeech.SUCCESS) {
                        isNativeTtsReady = true;
                        setupTtsListener();
                        Log.d(TAG, "Switched native TTS engine to: " + engine);
                        JSObject ret = new JSObject();
                        ret.put("success", true);
                        ret.put("engine", engine);
                        call.resolve(ret);
                    } else {
                        Log.e(TAG, "Failed to initialize TTS engine: " + engine);
                        call.reject("Failed to initialize TTS engine: " + engine);
                    }
                }, engine);
            } else {
                call.reject("Context is null");
            }
        } catch (Exception e) {
            call.reject("Failed to set TTS engine: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getTtsVoices(PluginCall call) {
        try {
            ensureNativeTts();
            if (nativeTts != null && !isNativeTtsReady) {
                int waited = 0;
                while (!isNativeTtsReady && waited < 1500) {
                    try { Thread.sleep(50); } catch (InterruptedException ignored) {}
                    waited += 50;
                }
            }
            JSObject ret = new JSObject();
            JSArray voicesArray = new JSArray();
            if (nativeTts != null && isNativeTtsReady && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                Set<Voice> voices = nativeTts.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        JSObject item = new JSObject();
                        item.put("name", v.getName());
                        item.put("locale", v.getLocale() != null ? v.getLocale().toLanguageTag() : "");
                        item.put("requiresNetwork", v.isNetworkConnectionRequired());
                        item.put("latency", v.getLatency());
                        item.put("quality", v.getQuality());
                        voicesArray.put(item);
                    }
                }
            }
            ret.put("voices", voicesArray);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to get TTS voices: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openTtsSettings(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                Intent intent = new Intent("com.android.settings.TTS_SETTINGS");
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("success", true);
                call.resolve(ret);
                return;
            }
            call.reject("Context is null");
        } catch (Exception e) {
            try {
                Context ctx = getContext();
                Intent intent = new Intent(Settings.ACTION_SETTINGS);
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("success", true);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Failed to open TTS settings: " + ex.getMessage());
            }
        }
    }

    @PluginMethod
    public void setTtsVoice(PluginCall call) {
        try {
            ensureNativeTts();
            String voiceName = call.getString("voiceName", "");
            if (voiceName.isEmpty()) {
                call.reject("Voice name required");
                return;
            }
            if (nativeTts != null && isNativeTtsReady && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                Set<Voice> voices = nativeTts.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        if (v.getName().equalsIgnoreCase(voiceName)) {
                            nativeTts.setVoice(v);
                            JSObject ret = new JSObject();
                            ret.put("success", true);
                            ret.put("voiceName", voiceName);
                            call.resolve(ret);
                            return;
                        }
                    }
                }
            }
            call.reject("Voice not found: " + voiceName);
        } catch (Exception e) {
            call.reject("Failed to set TTS voice: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setMediaMetadata(PluginCall call) {
        try {
            currentMediaTitle = call.getString("title", currentMediaTitle);
            currentMediaArtist = call.getString("artist", currentMediaArtist);
            boolean playing = call.getBoolean("playing", isMediaPlaying);
            updateMediaSessionAndNotification(playing);
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to set media metadata: " + e.getMessage());
        }
    }

    @PluginMethod
    public void isNativeTtsAvailable(PluginCall call) {
        ensureNativeTts();
        JSObject ret = new JSObject();
        ret.put("available", nativeTts != null && isNativeTtsReady);
        call.resolve(ret);
    }

    @PluginMethod
    public void speakNativeTts(PluginCall call) {
        try {
            ensureNativeTts();
            String text = call.getString("text", "");
            String utteranceId = call.getString("utteranceId", "utt_" + System.currentTimeMillis());
            Double dRate = call.getDouble("rate", 1.0); float rate = dRate != null ? dRate.floatValue() : 1.0f;
            Double dPitch = call.getDouble("pitch", 1.0); float pitch = dPitch != null ? dPitch.floatValue() : 1.0f;
            String lang = call.getString("lang", "en");
            String voiceName = call.getString("voiceName", "");
            int delayMs = call.getInt("delayMs", 200); // 200ms DAC ramp-up buffer (Piper/Android hardware safety)

            if (text == null || text.trim().isEmpty()) {
                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("utteranceId", utteranceId);
                call.resolve(ret);
                return;
            }

            if (nativeTts != null) {
                if (!isNativeTtsReady) {
                    int waited = 0;
                    while (!isNativeTtsReady && waited < 1000) {
                        try { Thread.sleep(50); } catch (InterruptedException ignored) {}
                        waited += 50;
                    }
                }

                if (isNativeTtsReady) {
                    requestAudioFocus();
                    updateMediaSessionAndNotification(true);

                    // Set Voice if explicitly provided and not system default
                    if (voiceName != null && !voiceName.isEmpty() && !voiceName.equalsIgnoreCase("SYSTEM_DEFAULT") && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        try {
                            Set<Voice> voices = nativeTts.getVoices();
                            if (voices != null) {
                                for (Voice v : voices) {
                                    if (v.getName().equalsIgnoreCase(voiceName)) {
                                        nativeTts.setVoice(v);
                                        break;
                                    }
                                }
                            }
                        } catch (Exception ignored) {}
                    }
                    // Note: When voiceName is empty or "SYSTEM_DEFAULT", we do NOT call setLanguage() or setVoice().
                    // This preserves the exact voice and language chosen by the user in Android Settings (like Moon+ Reader).

                    nativeTts.setSpeechRate(rate);
                    nativeTts.setPitch(pitch);

                    // Optional hardware ramp-up delay before speech synthesis
                    if (delayMs > 0 && delayMs <= 500) {
                        try { Thread.sleep(delayMs); } catch (InterruptedException ignored) {}
                    }

                    int res;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        android.os.Bundle params = new android.os.Bundle();
                        params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId);
                        // Standard Android TTS speech rate is an Integer (rate * 100) under parameter "rate".
                        // Do NOT put a Float under "rate" as it causes ClassCastException inside the TTS service, resetting speed to 100 (1.0x).
                        params.putInt("rate", (int) (rate * 100));
                        params.putFloat("speechRate", rate);
                        res = nativeTts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                    } else {
                        java.util.HashMap<String, String> params = new java.util.HashMap<>();
                        params.put(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId);
                        params.put("rate", Integer.toString((int) (rate * 100)));
                        res = nativeTts.speak(text, TextToSpeech.QUEUE_FLUSH, params);
                    }

                    JSObject ret = new JSObject();
                    ret.put("success", res == TextToSpeech.SUCCESS);
                    ret.put("utteranceId", utteranceId);
                    call.resolve(ret);
                    return;
                }
            }
            call.reject("Native TTS not ready");
        } catch (Exception e) {
            call.reject("Native TTS error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setTtsSpeed(PluginCall call) {
        try {
            ensureNativeTts();
            Double dRate = call.getDouble("rate", 1.0);
            float rate = dRate != null ? dRate.floatValue() : 1.0f;
            if (nativeTts != null && isNativeTtsReady) {
                nativeTts.setSpeechRate(rate);
                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("rate", rate);
                call.resolve(ret);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to set TTS speed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopNativeTts(PluginCall call) {
        try {
            stopNativeTtsInternal();
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Stop TTS error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pauseNativeTts(PluginCall call) {
        try {
            if (nativeTts != null) {
                nativeTts.stop();
            }
            updateMediaSessionAndNotification(false);
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Pause TTS error: " + e.getMessage());
        }
    }

    private final java.util.Map<String, FileOutputStream> chunkStreams = new java.util.concurrent.ConcurrentHashMap<>();

    @PluginMethod
    public void saveBlobChunk(PluginCall call) {
        try {
            Context context = getContext();
            String transferId = call.getString("transferId", "default");
            String fileName = call.getString("fileName", "book.epub");
            String chunkBase64 = call.getString("chunkBase64", "");
            boolean isFirst = call.getBoolean("isFirst", false);
            boolean isLast = call.getBoolean("isLast", false);
            String mimeType = call.getString("mimeType", "application/epub+zip");
            if (fileName != null && fileName.toLowerCase().endsWith(".mrexpt")) {
                mimeType = "application/octet-stream";
            }
            boolean openChooser = call.getBoolean("openChooser", false);

            String subDir = call.getString("subDir", "");
            String treeUri = call.getString("treeUri", "");
            String fileUri = call.getString("fileUri", "");

            String safeTransferId = transferId.replaceAll("[^a-zA-Z0-9_-]", "");
            if (safeTransferId.isEmpty()) safeTransferId = "xfer_" + System.currentTimeMillis();
            File cacheFile = new File(context.getCacheDir(), "blob_xfer_" + safeTransferId + ".tmp");
            if (isFirst) {
                if (cacheFile.exists()) cacheFile.delete();
                FileOutputStream fos = new FileOutputStream(cacheFile, false);
                chunkStreams.put(transferId, fos);
            }

            FileOutputStream fos = chunkStreams.get(transferId);
            if (fos == null) {
                fos = new FileOutputStream(cacheFile, true);
                chunkStreams.put(transferId, fos);
            }

            if (chunkBase64 != null && !chunkBase64.isEmpty()) {
                byte[] chunkBytes = Base64.decode(chunkBase64, Base64.NO_WRAP);
                fos.write(chunkBytes);
                fos.flush();
            }

            if (isLast) {
                try {
                    fos.close();
                } catch (Exception ignored) {}
                chunkStreams.remove(transferId);

                if (!cacheFile.exists() || cacheFile.length() <= 0) {
                    throw new java.io.IOException("Staged file cache is empty or corrupted after chunk transfer.");
                }

                boolean safSaved = false;
                String savedPath = "/storage/emulated/0/Download/GeminiTranslator/" + fileName;
                boolean allowOverwrite = Boolean.TRUE.equals(call.getBoolean("allowOverwrite", false));
                boolean isContinuation = Boolean.TRUE.equals(call.getBoolean("isContinuation", false));

                // 0. Direct In-Place Document Overwrite (Picked EPUB File URI)
                if (fileUri != null && !fileUri.trim().isEmpty()) {
                    try {
                        Uri targetUri = Uri.parse(fileUri);

                        // Safety Net Layer 2: Pre-update snapshot backup (.bak) before in-place overwrite
                        try {
                            File backupDir = new File(context.getExternalFilesDir(null), "backups");
                            if (!backupDir.exists()) backupDir.mkdirs();
                            File bakFile = new File(backupDir, fileName + ".bak");
                            try (InputStream bakIn = context.getContentResolver().openInputStream(targetUri);
                                 FileOutputStream bakOut = new FileOutputStream(bakFile)) {
                                if (bakIn != null) {
                                    byte[] bBuf = new byte[65536];
                                    int bLen;
                                    while ((bLen = bakIn.read(bBuf)) > 0) bakOut.write(bBuf, 0, bLen);
                                    bakOut.flush();
                                    Log.i(TAG, "Created pre-update snapshot backup (.bak) at: " + bakFile.getAbsolutePath());
                                }
                            }
                        } catch (Exception bakErr) {
                            Log.w(TAG, "Pre-update backup warning: " + bakErr.getMessage());
                        }

                        OutputStream out = null;
                        try {
                            out = context.getContentResolver().openOutputStream(targetUri, "wt");
                        } catch (Throwable modeErr) {
                            out = context.getContentResolver().openOutputStream(targetUri, "w");
                        }
                        if (out != null) {
                            long totalWritten = 0;
                            try (InputStream in = new java.io.FileInputStream(cacheFile)) {
                                byte[] buf = new byte[65536];
                                int len;
                                while ((len = in.read(buf)) > 0) {
                                    out.write(buf, 0, len);
                                    totalWritten += len;
                                }
                                out.flush();
                            } finally {
                                try { out.close(); } catch (Exception ignored) {}
                            }
                            if (totalWritten > 0) {
                                safSaved = true;
                                savedPath = "Overwritten in-place: " + fileName;
                                Log.i(TAG, "Direct in-place overwrite successful for: " + fileUri);

                                // 1. Broadcast scan intent for the Content URI
                                try {
                                    Intent scanIntent = new Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE);
                                    scanIntent.setData(targetUri);
                                    context.sendBroadcast(scanIntent);
                                } catch (Throwable ignored) {}

                                // 2. Touch underlying disk file & notify MediaScanner so Moon+ Reader detects modification
                                try {
                                    String candidatePath = null;
                                    String rawId = null;
                                    try {
                                        rawId = DocumentsContract.getDocumentId(targetUri);
                                    } catch (Throwable ignored) {
                                        rawId = targetUri.getLastPathSegment();
                                    }
                                    if (rawId != null && rawId.contains(":")) {
                                        String sub = rawId.substring(rawId.indexOf(":") + 1);
                                        File f1 = new File("/storage/emulated/0", sub);
                                        if (f1.exists()) candidatePath = f1.getAbsolutePath();
                                        if (candidatePath == null) {
                                            String vol = rawId.substring(0, rawId.indexOf(":"));
                                            File f2 = new File("/storage/" + vol, sub);
                                            if (f2.exists()) candidatePath = f2.getAbsolutePath();
                                        }
                                    }
                                    if (candidatePath == null && subDir != null && !subDir.trim().isEmpty()) {
                                        String cleanSub = subDir.trim().replaceAll("^[\\\\/]+", "");
                                        File f3 = new File("/storage/emulated/0", cleanSub + "/" + fileName);
                                        if (f3.exists()) candidatePath = f3.getAbsolutePath();
                                    }
                                    if (candidatePath != null) {
                                        File f = new File(candidatePath);
                                        if (f.exists()) {
                                            f.setLastModified(System.currentTimeMillis());
                                            MediaScannerConnection.scanFile(context, new String[]{f.getAbsolutePath()}, new String[]{mimeType}, null);
                                            Log.i(TAG, "Refreshed disk file timestamp & MediaScanner for: " + candidatePath);
                                        }
                                    }
                                } catch (Throwable ignored) {}
                            }
                        }
                    } catch (Exception fileUriErr) {
                        Log.e(TAG, "Direct fileUri overwrite failed: " + fileUriErr.getMessage(), fileUriErr);
                    }
                }

                // 1. Direct SAF Document Tree Overwrite (Custom Novel Folder)
                if (!safSaved && treeUri != null && !treeUri.trim().isEmpty()) {
                    Uri targetDocUri = null;
                    boolean wasNewlyCreated = false;
                    try {
                        Uri parsedTree = Uri.parse(treeUri);
                        String treeDocId = DocumentsContract.getTreeDocumentId(parsedTree);
                        Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(parsedTree, treeDocId);
                        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(parsedTree, treeDocId);
                        java.util.HashSet<String> existingNames = new java.util.HashSet<>();

                        try (Cursor cursor = context.getContentResolver().query(
                                childrenUri,
                                new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                                null, null, null)) {
                            if (cursor != null) {
                                int idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                                int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                                while (cursor.moveToNext()) {
                                    String name = cursor.getString(nameIdx);
                                    if (name != null) {
                                        existingNames.add(name.toLowerCase());
                                        if (fileName.equalsIgnoreCase(name)) {
                                            String docId = cursor.getString(idIdx);
                                            targetDocUri = DocumentsContract.buildDocumentUriUsingTree(parsedTree, docId);
                                        }
                                    }
                                }
                            }
                        } catch (Exception queryErr) {
                            Log.w(TAG, "SAF children query warning: " + queryErr.getMessage());
                        }

                        // Same-Name Collision Protection: If a file with the same name exists,
                        // but this is a brand new download (not a continuation/overwrite),
                        // safely number the new file instead of blindly overwriting.
                        if (targetDocUri != null && !isContinuation && !allowOverwrite && (fileUri == null || fileUri.trim().isEmpty())) {
                            targetDocUri = null;
                            String baseName = fileName.toLowerCase().endsWith(".epub") ? fileName.substring(0, fileName.length() - 5) : fileName;
                            for (int counter = 1; counter <= 99; counter++) {
                                String candidate = baseName + " (" + counter + ").epub";
                                if (!existingNames.contains(candidate.toLowerCase())) {
                                    fileName = candidate;
                                    break;
                                }
                            }
                        }

                        if (targetDocUri == null) {
                            targetDocUri = DocumentsContract.createDocument(context.getContentResolver(), parentDocUri, mimeType, fileName);
                            wasNewlyCreated = (targetDocUri != null);
                        } else {
                            // Pre-update snapshot backup (.bak) for existing tree document
                            try {
                                File backupDir = new File(context.getExternalFilesDir(null), "backups");
                                if (!backupDir.exists()) backupDir.mkdirs();
                                File bakFile = new File(backupDir, fileName + ".bak");
                                try (InputStream bakIn = context.getContentResolver().openInputStream(targetDocUri);
                                     FileOutputStream bakOut = new FileOutputStream(bakFile)) {
                                    if (bakIn != null) {
                                        byte[] bBuf = new byte[65536];
                                        int bLen;
                                        while ((bLen = bakIn.read(bBuf)) > 0) bakOut.write(bBuf, 0, bLen);
                                        bakOut.flush();
                                        Log.i(TAG, "Created pre-update tree backup (.bak) at: " + bakFile.getAbsolutePath());
                                    }
                                }
                            } catch (Exception bakErr) {
                                Log.w(TAG, "Tree pre-update backup warning: " + bakErr.getMessage());
                            }
                        }

                        if (targetDocUri != null) {
                            OutputStream out = null;
                            try {
                                try {
                                    out = context.getContentResolver().openOutputStream(targetDocUri, "wt");
                                } catch (Throwable modeErr) {
                                    out = context.getContentResolver().openOutputStream(targetDocUri, "w");
                                }
                                if (out != null) {
                                    long totalWritten = 0;
                                    try (InputStream in = new java.io.FileInputStream(cacheFile)) {
                                        byte[] buf = new byte[65536];
                                        int len;
                                        while ((len = in.read(buf)) > 0) {
                                            out.write(buf, 0, len);
                                            totalWritten += len;
                                        }
                                        out.flush();
                                    }
                                    if (totalWritten > 0) {
                                        safSaved = true;
                                        savedPath = "Overwritten in custom novel folder: " + fileName;
                                    }
                                }
                            } finally {
                                if (out != null) {
                                    try { out.close(); } catch (Exception ignored) {}
                                }
                            }
                        }
                    } catch (Exception safErr) {
                        Log.e(TAG, "SAF write failed: " + safErr.getMessage(), safErr);
                        // CRITICAL PROTECTION: Only delete document if it was newly created during this session.
                        // NEVER delete a pre-existing user novel file!
                        if (wasNewlyCreated && targetDocUri != null && !safSaved) {
                            try {
                                DocumentsContract.deleteDocument(context.getContentResolver(), targetDocUri);
                                Log.i(TAG, "Deleted incomplete newly created document: " + targetDocUri);
                            } catch (Throwable delErr) {
                                Log.w(TAG, "Failed to delete incomplete document: " + delErr.getMessage());
                            }
                        }
                    }
                }

                // 2. Relative Subdirectory or Default Downloads (MediaStore API)
                if (!safSaved) {
                    String relativeSubDir = "GeminiTranslator";
                    if (subDir != null && !subDir.trim().isEmpty()) {
                        String clean = subDir.trim().replaceAll("^[\\\\/]+", "").replaceAll("[\\\\/]+$", "");
                        if (!clean.isEmpty()) {
                            if (clean.toLowerCase().startsWith("download/") || clean.toLowerCase().startsWith("downloads/")) {
                                relativeSubDir = clean.replaceFirst("^(?i)downloads?/", "");
                            } else {
                                relativeSubDir = clean;
                            }
                        }
                    }

                    boolean mediaStoreSaved = false;
                    savedPath = "/storage/emulated/0/Download/" + relativeSubDir + "/" + fileName;

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        try {
                            String targetRelativePath = Environment.DIRECTORY_DOWNLOADS + "/" + relativeSubDir;
                            try {
                                String selection = MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " +
                                                   MediaStore.MediaColumns.RELATIVE_PATH + " LIKE ?";
                                String[] selectionArgs = new String[]{fileName, targetRelativePath + "%"};
                                context.getContentResolver().delete(MediaStore.Downloads.EXTERNAL_CONTENT_URI, selection, selectionArgs);
                            } catch (Exception ignoredDelete) {}

                            ContentValues values = new ContentValues();
                            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                            values.put(MediaStore.MediaColumns.RELATIVE_PATH, targetRelativePath);
                            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                            Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                            if (uri != null) {
                                try (InputStream in = new java.io.FileInputStream(cacheFile); OutputStream out = context.getContentResolver().openOutputStream(uri, "w")) {
                                    byte[] buf = new byte[65536];
                                    int len;
                                    while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
                                    out.flush();
                                }
                                values.clear();
                                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                                context.getContentResolver().update(uri, values, null, null);
                                mediaStoreSaved = true;

                                try {
                                    File pubDownloads = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), relativeSubDir);
                                    File dest = new File(pubDownloads, fileName);
                                    if (dest.exists()) {
                                        MediaScannerConnection.scanFile(context, new String[]{dest.getAbsolutePath()}, new String[]{mimeType}, null);
                                    }
                                } catch (Exception ignoredScan) {}
                            }
                        } catch (Exception msErr) {
                            Log.w(TAG, "Chunked MediaStore save fallback: " + msErr.getMessage());
                        }
                    }

                    if (!mediaStoreSaved) {
                        try {
                            File pubDownloads = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), relativeSubDir);
                            if (pubDownloads.exists() || pubDownloads.mkdirs()) {
                                File dest = new File(pubDownloads, fileName);
                                try (InputStream in = new java.io.FileInputStream(cacheFile); OutputStream out = new FileOutputStream(dest)) {
                                    byte[] buf = new byte[65536];
                                    int len;
                                    while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
                                    out.flush();
                                }
                                MediaScannerConnection.scanFile(context, new String[]{dest.getAbsolutePath()}, new String[]{mimeType}, null);
                                savedPath = dest.getAbsolutePath();
                            }
                        } catch (Exception pubErr) {
                            Log.w(TAG, "Chunked public download save: " + pubErr.getMessage());
                        }
                    }
                }

                final boolean isSaf = safSaved;
                final String finalSub = (subDir != null && !subDir.trim().isEmpty()) ? subDir : "Download/GeminiTranslator";
                final String toastFileName = fileName;
                new Handler(Looper.getMainLooper()).post(() -> {
                    Toast.makeText(context, "Saved: " + toastFileName + "\n" + (isSaf ? "Novel Folder" : finalSub), Toast.LENGTH_LONG).show();
                });

                if (openChooser) {
                    try {
                        Uri contentUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", cacheFile);
                        Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                        viewIntent.setDataAndType(contentUri, mimeType);
                        viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        Intent chooser = Intent.createChooser(viewIntent, "Open " + fileName + " with...");
                        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(chooser);
                    } catch (Exception e) {}
                } else {
                    try { cacheFile.delete(); } catch (Exception ignored) {}
                }

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("path", savedPath);
                ret.put("fileName", fileName);
                call.resolve(ret);
                return;
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("chunkSaved", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "saveBlobChunk error: " + e.getMessage(), e);
            call.reject("Chunk save error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void saveAndOpenFile(PluginCall call) {
        try {
            Context context = getContext();
            String fileName = call.getString("fileName", "translated_book.epub");
            String base64Data = call.getString("base64", "");
            String mimeType = call.getString("mimeType", "application/epub+zip");
            if (fileName != null && fileName.toLowerCase().endsWith(".mrexpt")) {
                mimeType = "application/octet-stream";
            }

            if (base64Data == null || base64Data.isEmpty()) {
                call.reject("No file data provided");
                return;
            }

            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            String savedPath = "";
            Uri fileUri = null;
            boolean mediaStoreSaved = false;

            // 1. Android 10+ (API 29+) Scoped Storage via MediaStore
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    String targetRelativePath = Environment.DIRECTORY_DOWNLOADS + "/GeminiTranslator";
                    try {
                        String selection = MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " +
                                           MediaStore.MediaColumns.RELATIVE_PATH + " LIKE ?";
                        String[] selectionArgs = new String[]{fileName, targetRelativePath + "%"};
                        context.getContentResolver().delete(MediaStore.Downloads.EXTERNAL_CONTENT_URI, selection, selectionArgs);
                    } catch (Exception ignoredDelete) {}

                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, targetRelativePath);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        OutputStream os = context.getContentResolver().openOutputStream(uri, "wt");
                        if (os != null) {
                            os.write(bytes);
                            os.flush();
                            os.close();
                        }
                        values.clear();
                        values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        context.getContentResolver().update(uri, values, null, null);
                        fileUri = uri;
                        savedPath = "/storage/emulated/0/Download/GeminiTranslator/" + fileName;
                        mediaStoreSaved = true;
                        Log.d(TAG, " Saved file via MediaStore to: " + savedPath);

                        try {
                            File pubDownloads = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "GeminiTranslator");
                            File dest = new File(pubDownloads, fileName);
                            if (dest.exists()) {
                                MediaScannerConnection.scanFile(context, new String[]{dest.getAbsolutePath()}, new String[]{mimeType}, null);
                            }
                        } catch (Exception ignoredScan) {}
                    }
                } catch (Exception msErr) {
                    Log.w(TAG, "MediaStore save fallback: " + msErr.getMessage());
                }
            }

            // 2. Direct File System cache write (for in-app reader & file provider)
            File cacheFile = new File(context.getCacheDir(), fileName);
            try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                fos.write(bytes);
                fos.flush();
            }

            // 3. Fallback to public Download directory only if MediaStore wasn't used
            if (!mediaStoreSaved) {
                try {
                    File pubDownloads = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "GeminiTranslator");
                    if (pubDownloads.exists() || pubDownloads.mkdirs()) {
                        File dest = new File(pubDownloads, fileName);
                        try (FileOutputStream fos = new FileOutputStream(dest)) {
                            fos.write(bytes);
                            fos.flush();
                        }
                        MediaScannerConnection.scanFile(context, new String[]{dest.getAbsolutePath()}, new String[]{mimeType}, null);
                        savedPath = dest.getAbsolutePath();
                    }
                } catch (Exception pubErr) {
                    Log.w(TAG, "Public downloads direct write ignored: " + pubErr.getMessage());
                }
            }

            if (savedPath.isEmpty()) {
                savedPath = cacheFile.getAbsolutePath();
            }

            // Show Native Android Toast
            final String toastPath = savedPath;
            new Handler(Looper.getMainLooper()).post(() -> {
                Toast.makeText(context, " Saved: " + fileName + "\n Folder: Download/GeminiTranslator", Toast.LENGTH_LONG).show();
            });

            // Trigger System "Open With" Chooser only if explicitly requested
            boolean openChooser = call.getBoolean("openChooser", false);
            if (openChooser) {
                try {
                    Uri contentUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", cacheFile);
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                    viewIntent.setDataAndType(contentUri, mimeType);
                    viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                    Intent chooser = Intent.createChooser(viewIntent, "Open " + fileName + " with (Moon+ Reader / ReadEra)...");
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(chooser);
                } catch (Exception launchErr) {
                    Log.w(TAG, "Chooser launch optional notice: " + launchErr.getMessage());
                }
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("path", savedPath);
            ret.put("fileName", fileName);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Save file error: " + e.getMessage(), e);
            call.reject("Failed to save file: " + e.getMessage());
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // STORAGE ACCESS FRAMEWORK (SAF) DIRECTORY PICKER
    // ══════════════════════════════════════════════════════════════════════
    @PluginMethod
    public void chooseFolder(PluginCall call) {
        try {
            saveCall(call);
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            );
            startActivityForResult(call, intent, "folderPickerCallback");
        } catch (Exception e) {
            Log.e(TAG, "Failed to launch folder picker", e);
            call.reject("Could not open folder picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    public void folderPickerCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        try {
            if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null && result.getData().getData() != null) {
                Uri treeUri = result.getData().getData();
                Context context = getContext();
                try {
                    int takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    context.getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
                } catch (Exception e) {
                    Log.w(TAG, "takePersistableUriPermission warning: " + e.getMessage());
                }

                String docId = "";
                try {
                    docId = DocumentsContract.getTreeDocumentId(treeUri);
                } catch (Exception ignored) {
                    docId = treeUri.getLastPathSegment();
                }

                String displayPath = "/Selected Folder";
                if (docId != null && !docId.isEmpty()) {
                    if (docId.contains(":")) {
                        displayPath = "/" + docId.substring(docId.indexOf(":") + 1);
                    } else {
                        displayPath = "/" + docId;
                    }
                }

                JSObject ret = new JSObject();
                ret.put("treeUri", treeUri.toString());
                ret.put("displayPath", displayPath);
                call.resolve(ret);
            } else {
                call.reject("Folder selection canceled");
            }
        } catch (Exception e) {
            Log.e(TAG, "folderPickerCallback error: " + e.getMessage(), e);
            call.reject("Folder selection error: " + e.getMessage());
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // STORAGE ACCESS FRAMEWORK (SAF) DOCUMENT PICKER FOR IN-PLACE UPDATES
    // ══════════════════════════════════════════════════════════════════════
    @PluginMethod
    public void pickEpubFile(PluginCall call) {
        try {
            saveCall(call);
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                "application/epub+zip",
                "application/zip",
                "application/octet-stream",
                "*/*"
            });
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            );
            startActivityForResult(call, intent, "epubFilePickerCallback");
        } catch (Exception e) {
            Log.e(TAG, "Failed to launch epub picker", e);
            call.reject("Could not open file picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    public void epubFilePickerCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        try {
            if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null && result.getData().getData() != null) {
                Uri fileUri = result.getData().getData();
                Context context = getContext();
                try {
                    int takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    context.getContentResolver().takePersistableUriPermission(fileUri, takeFlags);
                } catch (Exception e) {
                    Log.w(TAG, "takePersistableUriPermission warning: " + e.getMessage());
                }

                String fileName = "book.epub";
                try (Cursor c = context.getContentResolver().query(fileUri, null, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        int nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                        if (nameIdx >= 0) {
                            String found = c.getString(nameIdx);
                            if (found != null && !found.trim().isEmpty()) fileName = found;
                        }
                    }
                } catch (Exception ignored) {}

                String docId = "";
                try {
                    docId = DocumentsContract.getDocumentId(fileUri);
                } catch (Exception ignored) {
                    docId = fileUri.getLastPathSegment();
                }

                String displayPath = "/Internal Storage";
                if (docId != null && !docId.isEmpty()) {
                    if (docId.contains(":")) {
                        displayPath = "/" + docId.substring(docId.indexOf(":") + 1);
                    } else {
                        displayPath = "/" + docId;
                    }
                }

                File cacheFile = new File(context.getCacheDir(), "picked_ongoing_epub.epub");
                if (cacheFile.exists()) cacheFile.delete();
                try (InputStream in = context.getContentResolver().openInputStream(fileUri);
                     FileOutputStream out = new FileOutputStream(cacheFile)) {
                    byte[] buf = new byte[65536];
                    int len;
                    while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
                    out.flush();
                }

                JSObject ret = new JSObject();
                ret.put("fileUri", fileUri.toString());
                ret.put("fileName", fileName);
                ret.put("displayPath", displayPath);
                ret.put("cachePath", cacheFile.getAbsolutePath());
                ret.put("fileSize", cacheFile.length());

                if (cacheFile.length() <= 15 * 1024 * 1024) {
                    byte[] bytes = new byte[(int) cacheFile.length()];
                    try (FileInputStream fis = new FileInputStream(cacheFile)) {
                        fis.read(bytes);
                    }
                    ret.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                }

                call.resolve(ret);
            } else {
                call.reject("File selection canceled");
            }
        } catch (Exception e) {
            Log.e(TAG, "epubFilePickerCallback error: " + e.getMessage(), e);
            call.reject("File selection error: " + e.getMessage());
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // POINTER MODE: READ EPUB DIRECTLY FROM DISK (MOON+ READER PARITY)
    // ══════════════════════════════════════════════════════════════════════
    @PluginMethod
    public void readEpubFile(PluginCall call) {
        try {
            Context context = getContext();
            String fileUriStr = call.getString("fileUri", "");
            String displayPath = call.getString("displayPath", "");
            if ((fileUriStr == null || fileUriStr.trim().isEmpty()) && (displayPath == null || displayPath.trim().isEmpty())) {
                call.reject("Neither fileUri nor displayPath provided");
                return;
            }

            InputStream in = null;
            if (fileUriStr != null && !fileUriStr.trim().isEmpty()) {
                try {
                    Uri uri = Uri.parse(fileUriStr);
                    in = context.getContentResolver().openInputStream(uri);
                } catch (Exception uriErr) {
                    Log.w(TAG, "Failed to open fileUri stream, attempting displayPath fallback: " + uriErr.getMessage());
                }
            }

            if (in == null && displayPath != null && !displayPath.trim().isEmpty()) {
                File directFile = null;
                if (displayPath.startsWith("/storage/")) {
                    directFile = new File(displayPath);
                } else if (displayPath.startsWith("/")) {
                    directFile = new File("/storage/emulated/0" + displayPath);
                } else {
                    directFile = new File("/storage/emulated/0/" + displayPath);
                }
                if (directFile != null && directFile.exists() && directFile.isFile()) {
                    in = new FileInputStream(directFile);
                }
            }

            if (in == null) {
                String fileName = call.getString("fileName", "");
                if (fileName == null || fileName.trim().isEmpty()) {
                    if (displayPath != null && !displayPath.trim().isEmpty()) {
                        fileName = new File(displayPath).getName();
                    }
                }
                if (fileName != null && !fileName.trim().isEmpty()) {
                    File backupDir = new File(context.getExternalFilesDir(null), "backups");
                    File bakFile = new File(backupDir, fileName + ".bak");
                    if (!bakFile.exists() && fileName.endsWith(".epub")) {
                        bakFile = new File(backupDir, fileName.substring(0, fileName.length() - 5) + ".bak");
                    }
                    if (bakFile.exists() && bakFile.length() > 0) {
                        try {
                            in = new FileInputStream(bakFile);
                            Log.i(TAG, "readEpubFile: Successfully fell back to snapshot backup (.bak) for: " + fileName);
                        } catch (Exception ignored) {}
                    }
                }
            }

            if (in == null) {
                call.reject("Could not open EPUB file stream from provided URI or path");
                return;
            }

            File cacheFile = new File(context.getCacheDir(), "read_pointer_epub.epub");
            if (cacheFile.exists()) cacheFile.delete();
            try (OutputStream out = new FileOutputStream(cacheFile)) {
                byte[] buf = new byte[65536];
                int len;
                while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
                out.flush();
            } finally {
                try { in.close(); } catch (Exception ignored) {}
            }

            long fileSize = cacheFile.length();
            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("fileSize", fileSize);
            ret.put("cachePath", cacheFile.getAbsolutePath());

            if (fileSize <= 30 * 1024 * 1024) {
                byte[] bytes = new byte[(int) fileSize];
                try (FileInputStream fis = new FileInputStream(cacheFile)) {
                    int readTotal = 0;
                    while (readTotal < fileSize) {
                        int r = fis.read(bytes, readTotal, (int) fileSize - readTotal);
                        if (r <= 0) break;
                        readTotal += r;
                    }
                }
                ret.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            }
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "readEpubFile error: " + e.getMessage(), e);
            call.reject("Read EPUB error: " + e.getMessage());
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // SAFETY NET: SNAPSHOT BACKUP VERIFICATION & 1-TAP ROLLBACK
    // ══════════════════════════════════════════════════════════════════════
    @PluginMethod
    public void hasFileBackup(PluginCall call) {
        try {
            Context context = getContext();
            String fileName = call.getString("fileName", "");
            if (fileName == null || fileName.trim().isEmpty()) {
                call.reject("fileName required");
                return;
            }
            File backupDir = new File(context.getExternalFilesDir(null), "backups");
            File bakFile = new File(backupDir, fileName + ".bak");
            JSObject ret = new JSObject();
            boolean exists = bakFile.exists() && bakFile.length() > 0;
            ret.put("exists", exists);
            ret.put("fileName", fileName);
            if (exists) {
                ret.put("size", bakFile.length());
                ret.put("lastModified", bakFile.lastModified());
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("hasFileBackup error: " + e.getMessage());
        }
    }

    @PluginMethod
    public void restoreFileBackup(PluginCall call) {
        try {
            Context context = getContext();
            String fileName = call.getString("fileName", "");
            String fileUriStr = call.getString("fileUri", "");
            if (fileName == null || fileName.trim().isEmpty()) {
                call.reject("fileName required");
                return;
            }
            File backupDir = new File(context.getExternalFilesDir(null), "backups");
            File bakFile = new File(backupDir, fileName + ".bak");
            if (!bakFile.exists() || bakFile.length() <= 0) {
                call.reject("No valid backup found for " + fileName);
                return;
            }

            boolean restored = false;
            if (fileUriStr != null && !fileUriStr.trim().isEmpty()) {
                Uri targetUri = Uri.parse(fileUriStr);
                OutputStream out = null;
                try {
                    out = context.getContentResolver().openOutputStream(targetUri, "wt");
                } catch (Throwable modeErr) {
                    out = context.getContentResolver().openOutputStream(targetUri, "w");
                }
                if (out != null) {
                    try (InputStream in = new FileInputStream(bakFile)) {
                        byte[] buf = new byte[65536];
                        int len;
                        while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
                        out.flush();
                        restored = true;
                    } catch (Exception e) {
                        Log.w(TAG, "Restore to fileUri failed: " + e.getMessage());
                    } finally {
                        try { out.close(); } catch (Exception ignored) {}
                    }
                }
            }

            if (!restored) {
                call.reject("Failed to restore backup to target location");
                return;
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("fileName", fileName);
            ret.put("restoredSize", bakFile.length());
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "restoreFileBackup error: " + e.getMessage(), e);
            call.reject("restoreFileBackup error: " + e.getMessage());
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    // EMBEDDED LIGHTWEIGHT LOCAL OPDS SERVER (Moon+ Reader Pro Net Library)
    // ══════════════════════════════════════════════════════════════════════
    private static OpdsServer opdsServer = null;

    @PluginMethod
    public void startOpdsServer(PluginCall call) {
        try {
            int port = call.getInt("port", 8080);
            if (opdsServer == null) {
                opdsServer = new OpdsServer(getContext());
            }
            boolean ok = opdsServer.start(port);
            JSObject ret = new JSObject();
            ret.put("running", ok);
            ret.put("port", opdsServer.getPort());
            ret.put("localUrl", "http://127.0.0.1:" + opdsServer.getPort() + "/opds");
            ret.put("wifiUrl", opdsServer.getWifiUrl());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to start OPDS server: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopOpdsServer(PluginCall call) {
        try {
            if (opdsServer != null) {
                opdsServer.stop();
            }
            JSObject ret = new JSObject();
            ret.put("running", false);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error stopping OPDS server: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getOpdsStatus(PluginCall call) {
        try {
            JSObject ret = new JSObject();
            if (opdsServer != null && opdsServer.isRunning()) {
                ret.put("running", true);
                ret.put("port", opdsServer.getPort());
                ret.put("localUrl", "http://127.0.0.1:" + opdsServer.getPort() + "/opds");
                ret.put("wifiUrl", opdsServer.getWifiUrl());
            } else {
                ret.put("running", false);
                ret.put("port", 8080);
                ret.put("localUrl", "http://127.0.0.1:8080/opds");
                ret.put("wifiUrl", "");
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error getting OPDS status: " + e.getMessage());
        }
    }

    @PluginMethod
    public void updateOpdsCatalog(PluginCall call) {
        try {
            String xml = call.getString("xml", "");
            if (opdsServer == null) {
                opdsServer = new OpdsServer(getContext());
            }
            opdsServer.updateCatalog(xml);
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error updating OPDS catalog: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        try {
            String url = call.getString("url");
            if (url == null || url.trim().isEmpty()) {
                call.reject("URL cannot be empty");
                return;
            }
            Context context = getContext();
            Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
            browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(browserIntent);
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Failed to open external URL: " + e.getMessage(), e);
            call.reject("Failed to open external browser: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setImmersiveMode(PluginCall call) {
        try {
            boolean enabled = call.getBoolean("enabled", true);
            Activity activity = getActivity();
            if (activity != null) {
                activity.runOnUiThread(() -> {
                    try {
                        android.view.Window window = activity.getWindow();
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            android.view.WindowManager.LayoutParams lp = window.getAttributes();
                            lp.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                            window.setAttributes(lp);
                        }
                        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false);
                        window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
                        window.getDecorView().setBackgroundColor(android.graphics.Color.parseColor("#030712"));

                        androidx.core.view.WindowInsetsControllerCompat controller =
                            androidx.core.view.WindowCompat.getInsetsController(window, window.getDecorView());
                        if (controller != null) {
                            if (enabled) {
                                controller.setSystemBarsBehavior(
                                    androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                                );
                                controller.hide(androidx.core.view.WindowInsetsCompat.Type.statusBars());
                            } else {
                                controller.show(androidx.core.view.WindowInsetsCompat.Type.statusBars());
                            }
                        }
                    } catch (Exception ex) {
                        Log.w(TAG, "Immersive mode error: " + ex.getMessage());
                    }
                });
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to toggle immersive mode: " + e.getMessage());
        }
    }

    private static final Object LOG_FILE_LOCK = new Object();
    private static final long MAX_DIAG_LOG_BYTES = 1024L * 1024L;
    private static final Pattern THREADTIME_LOG_PATTERN = Pattern.compile(
            "^(\\d{2}-\\d{2}\\s+\\d{2}:\\d{2}:\\d{2}\\.\\d{3})\\s+\\d+\\s+\\d+\\s+([VDIWEFA])\\s+([^:]+):\\s*(.*)$"
    );
    private static final Pattern AUTH_HEADER_SECRET = Pattern.compile("(?i)(Authorization\\s*:\\s*(?:Bearer|Token|Basic)\\s+)([^\\s\\r\\n]+)");
    private static final Pattern BEARER_TOKEN_SECRET = Pattern.compile("(?i)\\b(Bearer|Token)\\s+[A-Za-z0-9._~+/=-]{12,}");
    private static final Pattern GEMINI_KEY_SECRET = Pattern.compile("AIzaSy[A-Za-z0-9_-]{33}");
    private static final Pattern JSON_SECRET = Pattern.compile("(?i)(\"?(?:access_token|refresh_token|id_token|client_secret|session_id|api_key|apikey|password|token)\"?\\s*[:=]\\s*\"?)([^\"&,\\s\\}\\]]+)(\"?)");

    public static String sanitizeLogText(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String cleaned = GEMINI_KEY_SECRET.matcher(raw).replaceAll("AIzaSy***");
        cleaned = AUTH_HEADER_SECRET.matcher(cleaned).replaceAll("$1[REDACTED]");
        cleaned = BEARER_TOKEN_SECRET.matcher(cleaned).replaceAll("$1 [REDACTED]");
        cleaned = JSON_SECRET.matcher(cleaned).replaceAll("$1[REDACTED]$3");
        return cleaned;
    }

    private static void logChunkedToLogcat(String levelUpper, String tag, String msg) {
        String safeTag = "GeminiTL-" + (tag == null || tag.trim().isEmpty() ? "App" : tag.trim().replaceAll("[^A-Za-z0-9_.-]", "_"));
        if (safeTag.length() > 48) safeTag = safeTag.substring(0, 48);
        String text = msg == null ? "" : msg;
        final int chunkSize = 3500;
        int len = text.length();
        int offset = 0;
        do {
            int end = Math.min(len, offset + chunkSize);
            String part = text.substring(offset, end);
            if ("ERROR".equals(levelUpper) || "E".equals(levelUpper)) Log.e(safeTag, part);
            else if ("WARN".equals(levelUpper) || "W".equals(levelUpper)) Log.w(safeTag, part);
            else if ("DEBUG".equals(levelUpper) || "D".equals(levelUpper)) Log.d(safeTag, part);
            else Log.i(safeTag, part);
            offset = end;
        } while (offset < len);
    }

    public static void appendDiagnosticsLine(Context ctx, String level, String tag, String message) {
        String lvl = level == null ? "INFO" : level.trim().toUpperCase(Locale.US);
        String cleanTag = tag == null || tag.trim().isEmpty() ? "APP" : tag.trim();
        String safeMsg = sanitizeLogText(message == null ? "" : message);
        logChunkedToLogcat(lvl, cleanTag, safeMsg);
        if (ctx == null) return;
        try {
            File file = new File(ctx.getFilesDir(), "gemini_diagnostics.log");
            String stamp = new SimpleDateFormat("HH:mm:ss.SSS", Locale.US).format(new Date());
            String line = "[" + stamp + "] [" + lvl + "] [" + cleanTag + "] " + safeMsg + "\n";
            synchronized (LOG_FILE_LOCK) {
                if (file.exists() && file.length() > MAX_DIAG_LOG_BYTES) {
                    byte[] existing = new byte[(int) Math.min(file.length(), MAX_DIAG_LOG_BYTES)];
                    try (FileInputStream fis = new FileInputStream(file)) {
                        int read = fis.read(existing);
                        int start = Math.max(0, read - (512 * 1024));
                        try (FileOutputStream trimOut = new FileOutputStream(file, false)) {
                            trimOut.write(existing, start, Math.max(0, read - start));
                        }
                    }
                }
                try (FileOutputStream fos = new FileOutputStream(file, true)) {
                    fos.write(line.getBytes(StandardCharsets.UTF_8));
                }
            }
        } catch (Throwable ignored) {}
    }

    @PluginMethod
    public void adbLog(PluginCall call) {
        String level = call.getString("level", "INFO");
        String tag = call.getString("tag", "App");
        String message = call.getString("message", "");
        boolean writeFile = call.getBoolean("writeFile", true);
        if (writeFile) {
            appendDiagnosticsLine(getContext(), level, tag, message);
        } else {
            logChunkedToLogcat(level == null ? "INFO" : level.trim().toUpperCase(Locale.US), tag, sanitizeLogText(message));
        }
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void readProcessLogcat(PluginCall call) {
        int requestedMax = call.getInt("maxLines", 1500);
        final int maxLines = Math.max(100, Math.min(3000, requestedMax));
        new Thread(() -> {
            int pid = android.os.Process.myPid();
            List<String> rawLines = execLogcatCommand(new String[]{"logcat", "-d", "-v", "threadtime", "--pid=" + pid}, maxLines);
            if (rawLines.isEmpty()) {
                rawLines = execLogcatCommand(new String[]{"logcat", "-d", "-v", "threadtime", "-t", String.valueOf(maxLines)}, maxLines);
            }
            JSArray out = new JSArray();
            String lastLevel = "D";
            String lastTag = "System";
            for (String line : rawLines) {
                Matcher m = THREADTIME_LOG_PATTERN.matcher(line);
                JSObject item = new JSObject();
                if (m.find()) {
                    String fullTs = m.group(1);
                    int spIdx = fullTs.indexOf(' ');
                    String ts = spIdx >= 0 ? fullTs.substring(spIdx + 1) : fullTs;
                    String lvl = m.group(2) != null && !m.group(2).isEmpty() ? m.group(2) : "D";
                    String t = m.group(3) != null ? m.group(3).trim() : "System";
                    String msg = sanitizeLogText(m.group(4));
                    lastLevel = lvl;
                    lastTag = t;
                    item.put("timestamp", ts);
                    item.put("level", lvl);
                    item.put("tag", t);
                    item.put("message", msg);
                    item.put("raw", sanitizeLogText(line));
                } else {
                    item.put("timestamp", "");
                    item.put("level", lastLevel);
                    item.put("tag", lastTag);
                    String safeLine = sanitizeLogText(line);
                    item.put("message", safeLine);
                    item.put("raw", safeLine);
                }
                out.put(item);
            }
            JSObject ret = new JSObject();
            ret.put("pid", pid);
            ret.put("lines", out);
            ret.put("count", rawLines.size());
            call.resolve(ret);
        }, "GeminiLogcatReader").start();
    }

    private List<String> execLogcatCommand(String[] cmd, int maxLines) {
        java.lang.Process proc = null;
        try {
            proc = Runtime.getRuntime().exec(cmd);
            ArrayDeque<String> tail = new ArrayDeque<>(maxLines + 8);
            try (BufferedReader br = new BufferedReader(new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    if (!line.trim().isEmpty()) {
                        if (tail.size() >= maxLines) tail.removeFirst();
                        tail.addLast(line);
                    }
                }
            }
            return new ArrayList<>(tail);
        } catch (Exception e) {
            return new ArrayList<>();
        } finally {
            if (proc != null) {
                try { proc.destroy(); } catch (Exception ignored) {}
            }
        }
    }

    @PluginMethod
    public void clearProcessLogcat(PluginCall call) {
        new Thread(() -> {
            java.lang.Process proc = null;
            try {
                proc = Runtime.getRuntime().exec(new String[]{"logcat", "-c"});
                proc.waitFor();
            } catch (Exception ignored) {
            } finally {
                if (proc != null) {
                    try { proc.destroy(); } catch (Exception ignored) {}
                }
            }
            try {
                Context ctx = getContext();
                if (ctx != null) {
                    File file = new File(ctx.getFilesDir(), "gemini_diagnostics.log");
                    synchronized (LOG_FILE_LOCK) {
                        try (FileOutputStream fos = new FileOutputStream(file, false)) {
                            fos.write(new byte[0]);
                        }
                    }
                }
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        }, "GeminiLogcatClear").start();
    }

    @PluginMethod
    public void shareDiagnosticsFile(PluginCall call) {
        String text = call.getString("text", "");
        String version = call.getString("version", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("No logs to share");
            return;
        }
        new Thread(() -> {
            try {
                Context ctx = getContext();
                if (ctx == null) {
                    call.reject("Context unavailable");
                    return;
                }
                File logsDir = new File(ctx.getCacheDir(), "diagnostics");
                if (!logsDir.exists()) logsDir.mkdirs();
                File[] oldFiles = logsDir.listFiles();
                if (oldFiles != null && oldFiles.length > 3) {
                    java.util.Arrays.sort(oldFiles, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                    for (int i = 3; i < oldFiles.length; i++) {
                        try { oldFiles[i].delete(); } catch (Exception ignored) {}
                    }
                }
                String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
                String fileName = "gemini_diagnostics_" + stamp + ".txt";
                File outFile = new File(logsDir, fileName);
                try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
                    fos.write(sanitizeLogText(text).getBytes(StandardCharsets.UTF_8));
                }
                Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
                sendIntent.putExtra(Intent.EXTRA_SUBJECT, "Gemini Translator Diagnostics" + (version != null && !version.isEmpty() ? " (v" + version + ")" : ""));
                sendIntent.setClipData(ClipData.newRawUri("Gemini Diagnostics", uri));
                sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                Intent chooser = Intent.createChooser(sendIntent, "Share Gemini Diagnostics");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(chooser);

                JSObject ret = new JSObject();
                ret.put("success", true);
                ret.put("fileName", fileName);
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Failed to share diagnostics file: " + e.getMessage(), e);
                call.reject("Failed to share diagnostics: " + e.getMessage());
            }
        }, "GeminiDiagShare").start();
    }

    public static class OpdsServer {
        private ServerSocket serverSocket;
        private int port = 8080;
        private volatile boolean running = false;
        private Thread serverThread;
        private String catalogXml = "";
        private final Context context;

        public OpdsServer(Context context) {
            this.context = context;
        }

        public synchronized boolean start(int requestedPort) {
            if (running && serverSocket != null && !serverSocket.isClosed()) return true;
            this.port = requestedPort;
            try {
                serverSocket = new ServerSocket(this.port);
                serverSocket.setReuseAddress(true);
            } catch (Exception e1) {
                try {
                    this.port = 8085;
                    serverSocket = new ServerSocket(this.port);
                    serverSocket.setReuseAddress(true);
                } catch (Exception e2) {
                    Log.e("OpdsServer", "Cannot bind port 8080 or 8085", e2);
                    return false;
                }
            }
            running = true;
            serverThread = new Thread(this::runServer, "GeminiOpdsThread");
            serverThread.setDaemon(true);
            serverThread.start();
            return true;
        }

        public synchronized void stop() {
            running = false;
            if (serverSocket != null) {
                try { serverSocket.close(); } catch (Exception ignored) {}
                serverSocket = null;
            }
        }

        public boolean isRunning() {
            return running && serverSocket != null && !serverSocket.isClosed();
        }

        public int getPort() { return port; }

        public void updateCatalog(String xml) {
            if (xml != null) this.catalogXml = xml;
        }

        public String getWifiUrl() {
            try {
                Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
                while (interfaces.hasMoreElements()) {
                    NetworkInterface iface = interfaces.nextElement();
                    if (iface.isLoopback() || !iface.isUp()) continue;
                    Enumeration<InetAddress> addresses = iface.getInetAddresses();
                    while (addresses.hasMoreElements()) {
                        InetAddress addr = addresses.nextElement();
                        if (addr instanceof java.net.Inet4Address && !addr.isLoopbackAddress()) {
                            String host = addr.getHostAddress();
                            if (host != null && !host.startsWith("127.")) {
                                return "http://" + host + ":" + port + "/opds";
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
            return "";
        }

        private void runServer() {
            while (running && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    Socket socket = serverSocket.accept();
                    new Thread(() -> handleClient(socket)).start();
                } catch (Exception e) {
                    if (!running) break;
                }
            }
        }

        private void handleClient(Socket socket) {
            try (Socket s = socket;
                 InputStream in = socket.getInputStream();
                 OutputStream out = socket.getOutputStream();
                 BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {

                String line = reader.readLine();
                if (line == null || line.trim().isEmpty()) return;

                String[] parts = line.split(" ");
                if (parts.length < 2) return;
                String method = parts[0];
                String path = parts[1];

                while ((line = reader.readLine()) != null && !line.isEmpty()) {}

                if ("GET".equalsIgnoreCase(method)) {
                    if (path.startsWith("/opds") || path.equals("/") || path.startsWith("/catalog")) {
                        String xml = catalogXml;
                        if (xml == null || xml.trim().isEmpty()) {
                            xml = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" +
                                  "<feed xmlns=\"http://www.w3.org/2005/Atom\" xmlns:dc=\"http://purl.org/dc/terms/\" xmlns:opds=\"http://opds-spec.org/2010/catalog\">\n" +
                                  "  <id>urn:uuid:gemini-translator-opds</id>\n" +
                                  "  <title>Gemini Translator Library</title>\n" +
                                  "  <updated>" + new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(new java.util.Date()) + "</updated>\n" +
                                  "  <author><name>Gemini Translator</name></author>\n" +
                                  "</feed>";
                        }
                        byte[] bytes = xml.getBytes(StandardCharsets.UTF_8);
                        String header = "HTTP/1.1 200 OK\r\n" +
                                        "Content-Type: application/atom+xml;profile=opds-catalog;kind=acquisition;charset=utf-8\r\n" +
                                        "Access-Control-Allow-Origin: *\r\n" +
                                        "Content-Length: " + bytes.length + "\r\n" +
                                        "Connection: close\r\n\r\n";
                        out.write(header.getBytes(StandardCharsets.UTF_8));
                        out.write(bytes);
                        out.flush();
                    } else if (path.startsWith("/download/") || path.startsWith("/opds/download/")) {
                        String fileName = Uri.decode(path.substring(path.lastIndexOf('/') + 1));
                        File file = new File(context.getCacheDir(), fileName);
                        if (!file.exists()) {
                            File pubFile = new File(new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "GeminiTranslator"), fileName);
                            if (pubFile.exists()) file = pubFile;
                        }
                        if (file.exists()) {
                            long len = file.length();
                            String header = "HTTP/1.1 200 OK\r\n" +
                                            "Content-Type: application/epub+zip\r\n" +
                                            "Content-Disposition: attachment; filename=\"" + fileName + "\"\r\n" +
                                            "Access-Control-Allow-Origin: *\r\n" +
                                            "Content-Length: " + len + "\r\n" +
                                            "Connection: close\r\n\r\n";
                            out.write(header.getBytes(StandardCharsets.UTF_8));
                            try (InputStream fis = new java.io.FileInputStream(file)) {
                                byte[] buf = new byte[65536];
                                int r;
                                while ((r = fis.read(buf)) > 0) out.write(buf, 0, r);
                            }
                            out.flush();
                        } else {
                            String notFound = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            out.write(notFound.getBytes(StandardCharsets.UTF_8));
                            out.flush();
                        }
                    } else {
                        String ok = "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 17\r\nConnection: close\r\n\r\nGemini Translator";
                        out.write(ok.getBytes(StandardCharsets.UTF_8));
                        out.flush();
                    }
                }
            } catch (Exception ignored) {}
        }
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        try {
            if (audioActionReceiver != null && getContext() != null) {
                getContext().unregisterReceiver(audioActionReceiver);
                audioActionReceiver = null;
            }
        } catch (Exception ignored) {}
        try {
            if (mediaSession != null) {
                mediaSession.setActive(false);
                mediaSession.release();
                mediaSession = null;
            }
        } catch (Exception ignored) {}
        if (cachedCoverBitmap != null && !cachedCoverBitmap.isRecycled()) {
            try {
                cachedCoverBitmap.recycle();
            } catch (Exception ignored) {}
            cachedCoverBitmap = null;
        }
        releaseAudioWakeLock();
    }
}
