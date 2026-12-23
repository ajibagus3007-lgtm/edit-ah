package id.editah.studio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    private static final String PREFS_NAME = "editah_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private LinearLayout connectLayout;
    private EditText urlInput;
    private TextView statusText;
    private ValueCallback<Uri[]> filePathCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#111318"));

        connectLayout = buildConnectView();
        webView = buildWebView();
        webView.setVisibility(View.GONE);

        root.addView(connectLayout, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
        ));
        root.addView(webView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String savedUrl = prefs.getString(KEY_SERVER_URL, "");
        if (savedUrl != null && savedUrl.length() > 0) {
            urlInput.setText(savedUrl);
            openStudioUrl(savedUrl);
        }
    }

    private LinearLayout buildConnectView() {
        int pad = dp(24);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(pad, pad, pad, pad);
        box.setBackgroundColor(Color.parseColor("#111318"));

        TextView badge = new TextView(this);
        badge.setText("EditAh!");
        badge.setTextColor(Color.parseColor("#FFFDF9"));
        badge.setTextSize(32);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setGravity(Gravity.CENTER);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#FF6B1A"));
        badgeBg.setCornerRadius(dp(22));
        badge.setBackground(badgeBg);
        badge.setPadding(dp(24), dp(14), dp(24), dp(14));
        box.addView(badge);

        TextView title = new TextView(this);
        title.setText(R.string.connect_title);
        title.setTextColor(Color.parseColor("#FFFDF9"));
        title.setTextSize(18);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        titleLp.topMargin = dp(20);
        box.addView(title, titleLp);

        TextView desc = new TextView(this);
        desc.setText(R.string.connect_desc);
        desc.setTextColor(Color.parseColor("#A1A1AA"));
        desc.setTextSize(14);
        desc.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams descLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        descLp.topMargin = dp(8);
        box.addView(desc, descLp);

        urlInput = new EditText(this);
        urlInput.setHint(R.string.connect_hint);
        urlInput.setHintTextColor(Color.parseColor("#71717A"));
        urlInput.setTextColor(Color.parseColor("#FFFDF9"));
        urlInput.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        urlInput.setSingleLine(true);
        GradientDrawable inputBg = new GradientDrawable();
        inputBg.setColor(Color.parseColor("#181C23"));
        inputBg.setCornerRadius(dp(12));
        inputBg.setStroke(dp(1), Color.parseColor("#272C36"));
        urlInput.setBackground(inputBg);
        urlInput.setPadding(dp(16), dp(14), dp(16), dp(14));
        LinearLayout.LayoutParams inputLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        inputLp.topMargin = dp(24);
        box.addView(urlInput, inputLp);

        Button btn = new Button(this);
        btn.setText(R.string.connect_btn);
        btn.setAllCaps(false);
        btn.setTextColor(Color.parseColor("#111318"));
        btn.setTextSize(15);
        btn.setTypeface(null, Typeface.BOLD);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#FF6B1A"));
        btnBg.setCornerRadius(dp(12));
        btn.setBackground(btnBg);
        btn.setPadding(dp(16), dp(14), dp(16), dp(14));
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        btnLp.topMargin = dp(14);
        btn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String raw = urlInput.getText().toString().trim();
                if (raw.length() == 0) {
                    statusText.setText("Silakan masukkan alamat LAN terlebih dahulu.");
                    return;
                }
                if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
                    raw = "http://" + raw;
                }
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                        .edit()
                        .putString(KEY_SERVER_URL, raw)
                        .apply();
                openStudioUrl(raw);
            }
        });
        box.addView(btn, btnLp);

        statusText = new TextView(this);
        statusText.setTextColor(Color.parseColor("#FFB703"));
        statusText.setTextSize(12);
        statusText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams statusLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        statusLp.topMargin = dp(14);
        box.addView(statusText, statusLp);

        return box;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView buildWebView() {
        WebView wv = new WebView(this);
        wv.setBackgroundColor(Color.parseColor("#111318"));

        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showConnectView("Tidak dapat terhubung ke laptop. Pastikan EditAh-Mobile-LAN.cmd aktif dan satu Wi-Fi.");
                }
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        return wv;
    }

    private void openStudioUrl(String url) {
        statusText.setText("Menghubungkan ke " + url + "...");
        connectLayout.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(url);
    }

    private void showConnectView(String message) {
        webView.setVisibility(View.GONE);
        connectLayout.setVisibility(View.VISIBLE);
        statusText.setText(message);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                String dataString = data.getDataString();
                if (dataString != null) {
                    results = new Uri[]{Uri.parse(dataString)};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView.getVisibility() == View.VISIBLE && webView.canGoBack()) {
            webView.goBack();
        } else if (webView.getVisibility() == View.VISIBLE) {
            showConnectView("Ganti alamat server atau tekan kembali sekali lagi untuk keluar.");
        } else {
            super.onBackPressed();
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
