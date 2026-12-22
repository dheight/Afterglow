package com.afterglow.overlay;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String ENTRY = "https://appassets.androidplatform.net/assets/index.html";
    private WebView webView;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!"appassets.androidplatform.net".equals(url.getHost()) || !"https".equals(url.getScheme())) return null;
                if (!"GET".equals(request.getMethod()) || url.getPort() != -1) return missing();
                if ("/public-feed".equals(url.getPath())) return PublicFeeds.fetch(url);
                return asset(url.getEncodedPath());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame() || ENTRY.equals(request.getUrl().toString())) return false;
                Uri target = request.getUrl();
                if ("appassets.androidplatform.net".equals(target.getHost()) && "/open-link".equals(target.getPath())) {
                    String address = target.getQueryParameter("url");
                    if (address != null) {
                        Uri link = Uri.parse(address);
                        if ("https".equals(link.getScheme()) && link.getHost() != null && link.getUserInfo() == null) {
                            try { startActivity(new Intent(Intent.ACTION_VIEW, link)); }
                            catch (ActivityNotFoundException unavailable) { /* No browser is installed. */ }
                        }
                    }
                }
                return true;
            }
        });

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff171b2c);
        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets area = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                );
                view.setPadding(area.left, area.top, area.right, area.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        root.requestApplyInsets();
        webView.loadUrl(ENTRY);
    }

    private WebResourceResponse asset(String route) {
        if (route == null || !route.matches("/assets/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\\.(?:html|css|js)")) return missing();
        String path = route.substring("/assets/".length());
        String type = path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : "text/javascript";
        try {
            return new WebResourceResponse(type, "UTF-8", getAssets().open(path));
        } catch (IOException unavailable) {
            return missing();
        }
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        setContentView(new FrameLayout(this));
        webView.destroy();
        super.onDestroy();
    }
}
