package com.dukaanos.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.text.TextUtils;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(InAppUpdaterPlugin.class);
        registerPlugin(WhatsAppDirectPlugin.class);
        registerPlugin(SecureStoragePlugin.class);
        super.onCreate(savedInstanceState);

        // Keep status bar (#1E3940 Dark Slate) cleanly above the WebView so headers never overlap
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        getWindow().setStatusBarColor(Color.parseColor("#1E3940"));
        getWindow().setNavigationBarColor(Color.parseColor("#FFFFFF"));

        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        insetsController.setAppearanceLightStatusBars(false);
        insetsController.setAppearanceLightNavigationBars(true);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

            webView.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri url = request.getUrl();
                    if (url == null) return true;

                    String scheme = url.getScheme() != null ? url.getScheme().toLowerCase(Locale.US) : "";
                    String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.US) : "";
                    String path = url.getPath() != null ? url.getPath().toLowerCase(Locale.US) : "";

                    // Keep Capacitor local origin and trusted DukaanOS Live Cloud UI inside WebView
                    if ("https".equals(scheme)
                            && ("localhost".equals(host) || "dukan-os.pages.dev".equals(host))
                            && !path.endsWith(".apk")) {
                        return false;
                    }

                    // Delegate safe intents to OS apps (UPI, WhatsApp, Dialer, or trusted HTTPS APK updates)
                    boolean isSafeExternalIntent =
                        "upi".equals(scheme)
                        || "whatsapp".equals(scheme)
                        || "tel".equals(scheme)
                        || ("https".equals(scheme) && "wa.me".equals(host))
                        || ("https".equals(scheme) && "dukan-os.pages.dev".equals(host) && path.endsWith(".apk"));

                    if (isSafeExternalIntent) {
                        try {
                            Intent intent = new Intent(Intent.ACTION_VIEW, url);
                            startActivity(intent);
                        } catch (Exception ignored) {
                            // Ignore if target app is not installed
                        }
                        return true;
                    }

                    // Block unknown/cleartext URLs or file:// schemes from hijacking WebView
                    return true;
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request != null && request.isForMainFrame()) {
                        String code = (error != null && error.getDescription() != null)
                            ? error.getDescription().toString()
                            : "ERR_INTERNET_DISCONNECTED";
                        String safeCode = TextUtils.htmlEncode(code);
                        String offlineHtml =
                            "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
                            + "background:#1E3940;color:#fff;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box;}"
                            + ".card{background:#fff;color:#0F1F24;max-width:360px;width:100%;border-radius:20px;padding:28px 22px;"
                            + "text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.28);}"
                            + ".logo{width:60px;height:60px;border-radius:16px;background:#E9631A;color:#fff;font-weight:800;"
                            + "font-size:28px;display:flex;align-items:center;justify-content:center;margin:0 auto 14px;}"
                            + "h2{margin:0 0 8px;font-size:18px;}p{margin:0 0 14px;font-size:13px;line-height:1.55;color:#5B6B73;}"
                            + ".code{display:inline-block;background:#FEF2F2;color:#B91C1C;border:1px solid #FECACA;border-radius:999px;"
                            + "padding:4px 10px;font-size:11px;font-weight:700;font-family:monospace;margin-bottom:16px;}"
                            + "button{width:100%;border:0;border-radius:12px;padding:13px 16px;background:#E9631A;color:#fff;"
                            + "font-size:14px;font-weight:700;cursor:pointer;}</style></head><body>"
                            + "<div class='card'><div class='logo'>D</div>"
                            + "<h2>ઇન્ટરનેટ બંધ છે · No Internet</h2>"
                            + "<p>DukaanOS ની લાઇવ અપડેટ અને બિલિંગ/ડેટા લોડ કરવા માટે કૃપા કરીને Mobile Data અથવા Wi-Fi ચાલુ કરો.</p>"
                            + "<div class='code'>" + safeCode + "</div>"
                            + "<button onclick=\"window.location.replace('https://dukan-os.pages.dev/')\">ફરી પ્રયાસ કરો · Retry</button>"
                            + "</div></body></html>";
                        view.loadDataWithBaseURL(
                            "https://dukan-os.pages.dev/",
                            offlineHtml,
                            "text/html",
                            "UTF-8",
                            null
                        );
                        return;
                    }
                    super.onReceivedError(view, request, error);
                }
            });
        }
    }
}
