package app.lesysteme;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/**
 * Orion AI : l'interface est une page web embarquée dans l'app (assets/index.html),
 * reliée au téléphone par le pont {@link Bridge} (réseau, micro, voix, agenda, rappels).
 */
public class MainActivity extends Activity {
    /** Journal de diagnostic des images (version de diagnostic). */
    static final StringBuffer DIAG = new StringBuffer();
    // Journal de diagnostic : seulement dans la version de diagnostic (-diag), jamais dans la version normale.
    static void diag(String t) { if (Cle.DIAG && DIAG.length() < 6000) DIAG.append(t).append("\n"); }

    /** Vrai si l'APK est signé avec notre certificat (une copie modifiée puis re-signée par quelqu'un d'autre est refusée).
     *  Installée depuis Google Play, l'app est re-signée par Google : pas de vérification dans ce cas. */
    private boolean signatureOk() {
        try {
            String inst = Build.VERSION.SDK_INT >= 30 ? getPackageManager().getInstallSourceInfo(getPackageName()).getInstallingPackageName()
                : getPackageManager().getInstallerPackageName(getPackageName());
            if ("com.android.vending".equals(inst)) return true;
            android.content.pm.Signature[] sigs;
            if (Build.VERSION.SDK_INT >= 28) {
                android.content.pm.SigningInfo si = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES).signingInfo;
                sigs = si.hasMultipleSigners() ? si.getApkContentsSigners() : si.getSigningCertificateHistory();
            } else {
                sigs = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES).signatures;
            }
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            for (android.content.pm.Signature sg : sigs) {
                byte[] h = md.digest(sg.toByteArray());
                StringBuilder hex = new StringBuilder();
                for (byte b : h) hex.append(String.format("%02X", b));
                if (hex.toString().equalsIgnoreCase(Cle.EMPREINTE)) return true;
            }
        } catch (Exception e) { return false; }
        return false;
    }


    static final int REQ_PERMS = 41;
    static final int REQ_DICTEE = 42;
    static final int REQ_ENREGISTRER = 43; // sauvegarde de la partie : choisir où écrire le fichier
    static final int REQ_OUVRIR = 44;      // sauvegarde de la partie : choisir le fichier à importer
    private static final int FOND = 0xFF04060C;

    /** Retour de la fenêtre de dictée Google (secours du micro) et du sélecteur de fichiers (sauvegarde de la partie). */
    @Override
    protected void onActivityResult(int code, int resultat, Intent data) {
        super.onActivityResult(code, resultat, data);
        if ((code == REQ_ENREGISTRER || code == REQ_OUVRIR) && bridge != null) { bridge.resultatFichier(code, resultat, data); return; }
        if (code != REQ_DICTEE || bridge == null) return;
        java.util.ArrayList<String> r = resultat == RESULT_OK && data != null
                ? data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS) : null;
        bridge.resultatDictee(r != null && !r.isEmpty() ? r.get(0) : "");
    }

    WebView web;
    Bridge bridge;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled(false); // pas d'inspection de la page depuis un PC
        if (!signatureOk()) {
            android.widget.TextView t = new android.widget.TextView(this);
            t.setText("Cette copie d'Orion AI a été modifiée par quelqu'un d'autre : elle ne peut pas s'ouvrir.\n\nThis copy of Orion AI was modified by someone else: it can't open.\n\ngithub.com/pelthune/Orion-AI");
            t.setTextColor(Color.WHITE); t.setBackgroundColor(Color.BLACK); t.setPadding(48, 160, 48, 48); t.setTextSize(17);
            setContentView(t);
            return;
        }
        getWindow().setStatusBarColor(FOND);
        getWindow().setNavigationBarColor(FOND);

        web = new WebView(this);
        web.setBackgroundColor(FOND);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        // La page vient des ressources de l'app (file:///android_asset, toujours permis) :
        // aucun accès aux autres fichiers du téléphone ni aux contenus d'autres apps.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setSupportMultipleWindows(false);

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                if (m.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR || m.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.WARNING) diag("CONSOLE " + m.message());
                return false;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return ouvrirDehors(req.getUrl());
            }
            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, android.webkit.WebResourceError err) {
                diag("ERREUR " + req.getUrl() + " : " + err.getErrorCode() + " " + err.getDescription());
            }
            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse r) {
                diag("HTTP " + req.getUrl() + " : " + r.getStatusCode());
            }
            // Images du jeu (dossier img des ressources) : servies directement par l'app,
            // sans dépendre des règles d'accès aux fichiers du WebView.
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                String p = u.getPath();
                if (!"https".equals(u.getScheme()) || !"fonts.googleapis.com".equals(u.getHost())) diag("DEMANDE " + u);
                if (p == null || p.contains("..")) return null;
                String nom;
                if ("https".equals(u.getScheme()) && "appassets.androidplatform.net".equals(u.getHost()) && p.startsWith("/img/")) nom = p.substring(1);
                else if ("file".equals(u.getScheme()) && p.startsWith("/android_asset/img/")) nom = p.substring("/android_asset/".length());
                else return null;
                String type = nom.endsWith(".png") ? "image/png" : nom.endsWith(".jpg") || nom.endsWith(".jpeg") ? "image/jpeg" : nom.endsWith(".webp") ? "image/webp" : nom.endsWith(".js") ? "text/javascript" : null;
                if (type == null) return null;
                try {
                    java.io.InputStream in = getAssets().open(nom);
                    diag("SERVIE " + nom + " (" + in.available() + " octets)");
                    return new WebResourceResponse(type, null, in);
                } catch (java.io.IOException e) {
                    diag("INTROUVABLE " + nom + " : " + e);
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Introuvable", null, new java.io.ByteArrayInputStream(new byte[0]));
                }
            }
        });

        bridge = new Bridge(this);
        web.addJavascriptInterface(bridge, "SystemeNative");
        setContentView(encadrer(web));

        if (state != null) web.restoreState(state);
        else web.loadUrl("file:///android_asset/index.html");

        noterRetourAuth(getIntent());
        demanderNotifications();
    }

    /**
     * Depuis Android 15/16, l'app occupe tout l'écran, barres système comprises. La page est placée dans un cadre
     * qui laisse la place des barres, de l'encoche et du clavier, pour que rien ne soit caché.
     */
    private View encadrer(View page) {
        FrameLayout cadre = new FrameLayout(this);
        cadre.setBackgroundColor(FOND);
        cadre.addView(page);
        if (Build.VERSION.SDK_INT >= 35) {
            cadre.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets i = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        return cadre;
    }

    // ---------------------------------------------------------------- connexion Google
    // Le navigateur revient sur app.lesysteme://auth?code=… ; la page échange ce code
    // (avec le secret PKCE qu'elle seule connaît) contre une session de synchro.
    private String retourAuth = null;

    private void noterRetourAuth(Intent i) {
        Uri u = i != null ? i.getData() : null;
        if (u == null || !"app.lesysteme".equals(u.getScheme()) || !"auth".equals(u.getHost())) return;
        synchronized (this) { retourAuth = u.toString(); }
        if (i != null) i.setData(null);
        appelerJs("window.__nativeAuth && window.__nativeAuth()");
    }

    synchronized String prendreRetourAuth() { String r = retourAuth; retourAuth = null; return r == null ? "" : r; }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        noterRetourAuth(intent);
    }

    /** Les liens https (Google, YouTube, Google Agenda…) s'ouvrent dans le navigateur ou l'app concernée. */
    private boolean ouvrirDehors(Uri uri) {
        String scheme = uri.getScheme();
        if ("file".equals(scheme)) return false;
        if ("https".equals(scheme) || "http".equals(scheme)) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (ActivityNotFoundException ignored) { }
        }
        return true;
    }

    private void demanderNotifications() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_PERMS);
        }
    }

    /** Appelée par le pont : demande une permission, la réponse revient à la page via __nativePerm. */
    void demanderPermission(String... perms) {
        runOnUiThread(() -> requestPermissions(perms, REQ_PERMS));
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        for (int i = 0; i < perms.length; i++) {
            boolean ok = i < results.length && results[i] == PackageManager.PERMISSION_GRANTED;
            appelerJs("window.__nativePerm && window.__nativePerm(" + JSONObject.quote(perms[i]) + "," + ok + ")");
        }
    }

    void appelerJs(String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // L'app est ouverte : les rappels déjà affichés dans la barre du téléphone n'ont plus à s'accumuler.
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancelAll();
        appelerJs("window.__nativeResume && window.__nativeResume()");
        appelerJs("window.__nativeVoices && window.__nativeVoices()"); // voix ajoutées dans les réglages d'Android
    }

    @Override
    protected void onDestroy() {
        if (bridge != null) bridge.fermer();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        // D'abord la page : une fenêtre ouverte (ex. « Mon personnage ») se ferme au lieu de quitter l'appli.
        web.evaluateJavascript("(function(){try{return !!(window.orionBack && window.orionBack());}catch(e){return false;}})()", r -> {
            if ("true".equals(r)) return;
            if (web != null && web.canGoBack()) web.goBack();
            else super.onBackPressed();
        });
    }

    static int couleurFond() { return Color.rgb(4, 6, 12); }
}
