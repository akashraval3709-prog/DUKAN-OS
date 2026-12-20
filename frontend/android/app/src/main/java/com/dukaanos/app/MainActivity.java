package com.dukaanos.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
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

                    // Keep Capacitor local bundle origin inside WebView
                    if ("https".equals(scheme) && "localhost".equals(host)) {
                        return super.shouldOverrideUrlLoading(view, request);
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
            });
        }
    }
}
