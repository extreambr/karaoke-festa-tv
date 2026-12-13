package br.bruno.karaoke.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.Inet4Address;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Tela única do app: liga o servidor do karaokê (Node.js embutido) e mostra o telão num WebView.
 * O organizador controla pelo celular (página /admin com PIN); o controle remoto faz o básico.
 */
public class MainActivity extends Activity {

    static {
        System.loadLibrary("native-lib");
    }

    public native int startNodeWithArguments(String[] arguments);

    private static boolean nodeStarted = false;
    private WebView web;
    private TextView status;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private File dataDir;
    private long startedAt;
    private boolean loaded = false;
    private long lastBack = 0;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#120a2a"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#120a2a"));
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(24);
        status.setGravity(Gravity.CENTER);
        status.setText("🎤 Iniciando o karaokê…");
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        root.addView(status, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                request.deny(); // a TV não usa microfone nem câmera
            }
        });
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        dataDir = new File(getFilesDir(), "data");
        dataDir.mkdirs();

        if (!nodeStarted) {
            nodeStarted = true;
            new File(dataDir, "runtime.json").delete();
            final String ip = localIp();
            Thread t = new Thread(null, () -> {
                try {
                    String project = extractProject();
                    startNodeWithArguments(new String[]{"node", project + "/main-android.js", dataDir.getAbsolutePath(), ip});
                } catch (Throwable e) {
                    handler.post(() -> status.setText("Erro ao iniciar: " + e.getMessage()));
                }
            }, "node", 16 * 1024 * 1024);
            t.start();
        }
        startedAt = System.currentTimeMillis();
        pollRuntime();
    }

    /** Espera o servidor escrever runtime.json (porta e token) e abre o telão. */
    private void pollRuntime() {
        if (loaded) return;
        File f = new File(dataDir, "runtime.json");
        if (f.exists()) {
            try {
                StringBuilder sb = new StringBuilder();
                BufferedReader r = new BufferedReader(new FileReader(f));
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
                r.close();
                JSONObject j = new JSONObject(sb.toString());
                String url = "http://127.0.0.1:" + j.getInt("port") + "/screen?token=" + j.getString("token") + "&tv=1";
                loaded = true;
                web.loadUrl(url);
                handler.postDelayed(() -> { status.setVisibility(View.GONE); web.requestFocus(); }, 1200);
                return;
            } catch (Exception ignored) { /* arquivo ainda sendo escrito */ }
        }
        long waited = System.currentTimeMillis() - startedAt;
        if (waited > 15000) status.setText("🎤 Iniciando o karaokê…\n(a primeira vez demora um pouco mais)");
        if (waited > 120000) { status.setText("Não foi possível iniciar o karaokê.\nFeche o app e abra de novo."); return; }
        handler.postDelayed(this::pollRuntime, 300);
    }

    /** Copia o servidor (assets/nodejs-project.zip) para o armazenamento do app quando o app é instalado ou atualizado. */
    private String extractProject() throws Exception {
        File dir = new File(getFilesDir(), "nodejs-project");
        File marker = new File(getFilesDir(), "nodejs-project.version");
        PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
        String version = String.valueOf(pi.lastUpdateTime);
        if (dir.exists() && marker.exists() && version.equals(readText(marker))) return dir.getAbsolutePath();
        deleteRecursive(dir);
        File base = getFilesDir();
        try (InputStream in = getAssets().open("nodejs-project.zip"); ZipInputStream zip = new ZipInputStream(in)) {
            ZipEntry e;
            byte[] buf = new byte[65536];
            while ((e = zip.getNextEntry()) != null) {
                File out = new File(base, e.getName());
                if (!out.getCanonicalPath().startsWith(base.getCanonicalPath())) continue;
                if (e.isDirectory()) { out.mkdirs(); continue; }
                out.getParentFile().mkdirs();
                try (FileOutputStream fo = new FileOutputStream(out)) {
                    int n;
                    while ((n = zip.read(buf)) > 0) fo.write(buf, 0, n);
                }
            }
        }
        try (FileOutputStream fo = new FileOutputStream(marker)) { fo.write(version.getBytes()); }
        return dir.getAbsolutePath();
    }

    private static String readText(File f) {
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int n = in.read(b);
            return new String(b, 0, Math.max(0, n));
        } catch (IOException e) { return ""; }
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteRecursive(k);
        f.delete();
    }

    /** IP da TV na rede (o Node do Android nem sempre consegue ler as interfaces). */
    private String localIp() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork();
            if (n != null) {
                LinkProperties lp = cm.getLinkProperties(n);
                if (lp != null) for (LinkAddress a : lp.getLinkAddresses()) {
                    if (a.getAddress() instanceof Inet4Address && !a.getAddress().isLoopbackAddress()) return a.getAddress().getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            int ip = wm.getConnectionInfo().getIpAddress();
            if (ip != 0) return (ip & 0xff) + "." + (ip >> 8 & 0xff) + "." + (ip >> 16 & 0xff) + "." + (ip >> 24 & 0xff);
        } catch (Exception ignored) { }
        return "";
    }

    private void js(String code) {
        if (loaded) web.evaluateJavascript(code, null);
    }

    /** Teclas de mídia e Menu do controle remoto vão direto para o telão. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getAction() == KeyEvent.ACTION_DOWN && loaded) {
            switch (e.getKeyCode()) {
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                case KeyEvent.KEYCODE_MEDIA_PLAY:
                case KeyEvent.KEYCODE_MEDIA_PAUSE:
                    js("window.tvKey && tvKey('MediaPlayPause')"); return true;
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                case KeyEvent.KEYCODE_MEDIA_NEXT:
                    js("window.tvKey && tvKey('MediaFastForward')"); return true;
                case KeyEvent.KEYCODE_MEDIA_REWIND:
                case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                    js("window.tvKey && tvKey('MediaRewind')"); return true;
                case KeyEvent.KEYCODE_MENU:
                    js("window.tvKey && tvKey('Menu')"); return true;
            }
        }
        return super.dispatchKeyEvent(e);
    }

    /** Voltar: fecha o menu do telão; apertando duas vezes, sai do app. */
    @Override
    public void onBackPressed() {
        if (!loaded) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.tvBack ? tvBack() : false", value -> {
            if ("true".equals(value)) return;
            long now = System.currentTimeMillis();
            if (now - lastBack < 2500) {
                finishAffinity();
                System.exit(0); // encerra o servidor junto
            } else {
                lastBack = now;
                Toast.makeText(this, "Aperte Voltar de novo para sair do karaokê", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
}
