package com.nowopc.mobile;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;

    private static final String DOWNLOAD_BRIDGE =
            "(function(){if(window.__nowopcAndroidDl)return;window.__nowopcAndroidDl=1;" +
            "var oc=window.URL.createObjectURL.bind(window.URL);var blobs=Object.create(null);" +
            "window.URL.createObjectURL=function(b){var u=oc(b);try{blobs[u]=b;}catch(e){}return u;};" +
            "var click=window.HTMLAnchorElement&&HTMLAnchorElement.prototype.click;" +
            "if(click){HTMLAnchorElement.prototype.click=function(){try{" +
            "var h=this.href||'';if((h.indexOf('blob:')===0||h.indexOf('data:')===0)&&this.hasAttribute('download')){" +
            "var name=this.getAttribute('download')||'nowopc-export';var b=blobs[h];" +
            "if(b){var r=new FileReader();r.onload=function(){var s=String(r.result||'');var i=s.indexOf(',');" +
            "window.NowopcNative.saveBase64(name,b.type||'application/octet-stream',i>=0?s.slice(i+1):'');};r.readAsDataURL(b);return;}" +
            "if(h.indexOf('data:')===0){var i=h.indexOf(',');var meta=h.slice(5,i);var mime=meta.split(';')[0]||'application/octet-stream';" +
            "window.NowopcNative.saveBase64(name,mime,h.slice(i+1));return;}" +
            "}}catch(e){}return click.apply(this,arguments);};}" +
            "})();";

    private static final String BACK_JS =
            "(function(){try{" +
            "var gate=document.querySelector('#roleGate.show');" +
            "if(gate){var skip=gate.querySelector('[data-role-skip]');" +
            "if(skip&&skip.offsetParent!==null){skip.click();return 'gate-skip';}return 'gate';}" +
            "var modal=document.querySelector('#modalRoot .modal-layer.show');" +
            "if(modal){var close=modal.querySelector('[data-close-modal],.modal-close');" +
            "if(close){close.click();return 'modal';}return 'modal';}" +
            "var side=document.querySelector('#sidebar.open');" +
            "if(side){var navClose=document.querySelector('[data-close-nav]');" +
            "if(navClose){navClose.click();return 'nav';}return 'nav';}" +
            "if(location.hash&&location.hash!=='#overview'){location.hash='#overview';return 'home';}" +
            "return 'exit';}catch(e){return 'exit';}})();";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(241, 246, 255));
        window.setNavigationBarColor(Color.WHITE);
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(241, 246, 255));

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        if (Build.VERSION.SDK_INT >= 21) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        web.addJavascriptInterface(new NativeBridge(), "NowopcNative");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                try {
                    view.evaluateJavascript(DOWNLOAD_BRIDGE, null);
                } catch (Exception ignored) {
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    filePathCallback = null;
                    toast("当前设备没有可用的文件选择器");
                    return false;
                }
                return true;
            }
        });

        setContentView(web);
        web.loadUrl("file:///android_asset/app/index.html#overview");
    }

    private boolean handleUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null || scheme.equals("file") || scheme.equals("about")
                || scheme.equals("blob") || scheme.equals("data") || scheme.equals("javascript")) {
            return false;
        }
        if (scheme.equals("http") || scheme.equals("https")) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                startActivity(intent);
            } catch (Exception ignored) {
                toast("没有可打开这个链接的应用");
            }
            return true;
        }
        if (scheme.equals("mailto") || scheme.equals("tel")) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
                toast("没有可处理这个链接的应用");
            }
            return true;
        }
        return true;
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (value != null && value.contains("exit")) {
                    finish();
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("NowopcNative");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void toast(final String text) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, text, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private String safeFileName(String raw) {
        String name = (raw == null || raw.trim().length() == 0) ? "nowopc-export" : raw.trim();
        name = name.replace('\\', '_').replace('/', '_').replace(':', '_')
                .replace('*', '_').replace('?', '_').replace('"', '_')
                .replace('<', '_').replace('>', '_').replace('|', '_');
        if (name.length() > 120) name = name.substring(0, 120);
        return name;
    }

    private class NativeBridge {

        @JavascriptInterface
        public void saveBase64(String rawName, String mime, String data) {
            final String name = safeFileName(rawName);
            final String type = (mime == null || mime.length() == 0) ? "application/octet-stream" : mime;
            try {
                byte[] bytes = Base64.decode(data == null ? "" : data, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NOWOPC");
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IllegalStateException("无法创建下载文件");
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    if (os == null) throw new IllegalStateException("无法写入下载文件");
                    os.write(bytes);
                    os.close();
                    values.clear();
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(uri, values, null, null);
                    toast("已保存到 下载/NOWOPC/" + name);
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = getFilesDir();
                    if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("无法创建目录");
                    File out = new File(dir, name);
                    FileOutputStream fos = new FileOutputStream(out);
                    fos.write(bytes);
                    fos.close();
                    toast("已保存：" + out.getAbsolutePath());
                }
            } catch (Exception e) {
                toast("保存失败，请重试");
            }
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (url == null) return;
            handleUrl(Uri.parse(url));
        }

        @JavascriptInterface
        public String getVersion() {
            return "1.0.0";
        }
    }
}
