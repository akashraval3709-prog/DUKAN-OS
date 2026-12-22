package com.dukaanos.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "InAppUpdater")
public class InAppUpdaterPlugin extends Plugin {

    private static final Set<String> ALLOWED_APK_HOSTS = new HashSet<>(Arrays.asList(
        "dukan-os.pages.dev",
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    ));

    private static final long MAX_APK_BYTES = 100L * 1024L * 1024L;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isDownloading = new AtomicBoolean(false);
    private volatile File pendingApkFile = null;

    private boolean isTrustedApkUrl(String urlStr) {
        if (urlStr == null || urlStr.trim().isEmpty()) return false;
        Uri uri = Uri.parse(urlStr.trim());
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";
        return "https".equals(scheme) && ALLOWED_APK_HOSTS.contains(host);
    }

    private void emitProgress(String stage, int percent, long downloadedBytes, long totalBytes) {
        JSObject data = new JSObject();
        data.put("stage", stage);
        data.put("percent", percent);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        notifyListeners("updateProgress", data);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (!isTrustedApkUrl(rawUrl)) {
            call.reject("Untrusted update download URL");
            return;
        }
        if (!isDownloading.compareAndSet(false, true)) {
            call.reject("Update download already in progress");
            return;
        }

        emitProgress("connecting", 0, 0, 0);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = rawUrl.trim();
                int redirects = 0;

                while (true) {
                    if (!isTrustedApkUrl(currentUrl)) {
                        throw new SecurityException("Blocked redirect to untrusted host");
                    }
                    URL target = new URL(currentUrl);
                    conn = (HttpURLConnection) target.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(60000);
                    conn.setRequestProperty("User-Agent", "DukaanOS-Android-Updater/2.2");
                    conn.connect();

                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == 307
                            || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (loc == null || redirects >= 5) {
                            throw new IllegalStateException("Invalid APK redirect chain");
                        }
                        currentUrl = new URL(target, loc).toString();
                        redirects++;
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new IllegalStateException("Server returned HTTP " + code);
                    }
                    break;
                }

                long totalBytes = conn.getContentLengthLong();
                if (totalBytes > MAX_APK_BYTES) {
                    throw new IllegalStateException("APK exceeds max size limit");
                }

                File updateDir = new File(getContext().getCacheDir(), "updates");
                if (!updateDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    updateDir.mkdirs();
                }
                File partFile = new File(updateDir, "DukaanOS-update.apk.part");
                File finalApk = new File(updateDir, "DukaanOS-update.apk");

                byte[] buffer = new byte[16384];
                long downloaded = 0;
                int lastPercent = -1;
                long lastEmitMs = 0;

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(partFile, false)) {
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        downloaded += read;
                        if (downloaded > MAX_APK_BYTES) {
                            throw new IllegalStateException("APK stream exceeded max size limit");
                        }
                        out.write(buffer, 0, read);

                        int pct = totalBytes > 0 ? (int) Math.min(99, (downloaded * 100L) / totalBytes) : 0;
                        long now = System.currentTimeMillis();
                        if (pct != lastPercent && (now - lastEmitMs >= 120 || pct >= 99)) {
                            lastPercent = pct;
                            lastEmitMs = now;
                            emitProgress("downloading", pct, downloaded, totalBytes);
                        }
                    }
                    out.flush();
                }

                if (downloaded < 100_000L || !hasZipMagic(partFile)) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                    throw new IllegalStateException("Downloaded file is not a valid Android APK");
                }

                if (finalApk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalApk.delete();
                }
                if (!partFile.renameTo(finalApk)) {
                    throw new IllegalStateException("Failed to prepare APK file for install");
                }

                pendingApkFile = finalApk;
                emitProgress("ready", 100, downloaded, downloaded);

                getActivity().runOnUiThread(() -> launchInstallerOrRequestPermission(finalApk, call));
            } catch (Exception e) {
                emitProgress("error", 0, 0, 0);
                call.reject(e.getMessage() != null ? e.getMessage() : "Download failed");
            } finally {
                if (conn != null) conn.disconnect();
                isDownloading.set(false);
            }
        });
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : pInfo.versionCode;
            String name = pInfo.versionName != null ? pInfo.versionName : "1.0.0";
            JSObject ret = new JSObject();
            ret.put("versionCode", (int) code);
            ret.put("versionName", name);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to read installed app version: " + e.getMessage());
        }
    }

    @PluginMethod
    public void retryPendingInstall(PluginCall call) {
        if (pendingApkFile == null || !pendingApkFile.exists()) {
            call.reject("No downloaded update ready");
            return;
        }
        getActivity().runOnUiThread(() -> launchInstallerOrRequestPermission(pendingApkFile, call));
    }

    private boolean hasZipMagic(File f) {
        byte[] hdr = new byte[2];
        try (FileInputStream fis = new FileInputStream(f)) {
            int n = fis.read(hdr);
            return n == 2 && hdr[0] == 0x50 && hdr[1] == 0x4B; // 'PK'
        } catch (Exception e) {
            return false;
        }
    }

    private void launchInstallerOrRequestPermission(File apkFile, PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            emitProgress("permission_needed", 100, apkFile.length(), apkFile.length());
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName())
            );
            startActivityForResult(call, permIntent, "handleInstallPermissionResult");
            return;
        }
        launchApkInstallPrompt(apkFile, call);
    }

    @ActivityCallback
    private void handleInstallPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            emitProgress("permission_denied", 100, 0, 0);
            call.reject("Allow 'Install unknown apps' permission for DukaanOS to update in-app.");
            return;
        }
        if (pendingApkFile != null && pendingApkFile.exists()) {
            launchApkInstallPrompt(pendingApkFile, call);
        } else {
            call.reject("Update APK not found. Please tap Update Now again.");
        }
    }

    private void launchApkInstallPrompt(File apkFile, PluginCall call) {
        try {
            emitProgress("installing", 100, apkFile.length(), apkFile.length());
            Context ctx = getContext();
            Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(installIntent);

            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not open Android updater: " + e.getMessage());
        }
    }
}
