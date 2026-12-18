package app.lesysteme;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.CalendarContract;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.content.ClipData;
import android.content.ClipboardManager;

import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ConcurrentHashMap;

/** Pont entre la page (JavaScript) et le téléphone. Chaque méthode @JavascriptInterface est appelée par la page. */
public class Bridge {

    private static final String PREFS = "systeme";

    /**
     * Fournisseurs d'IA : clé enregistrée, seul serveur autorisé à la recevoir, en-tête utilisé.
     * « anthropic:ab12cd » désigne la clé Anthropic du profil ab12cd : chaque profil a ses propres clés.
     */
    private static String[] fournisseur(String p) {
        if (p == null) return null;
        String base = p, profil = "";
        int i = p.indexOf(':');
        if (i >= 0) {
            base = p.substring(0, i);
            profil = p.substring(i + 1);
            if (!profil.matches("[A-Za-z0-9]{1,24}")) return null;
        }
        String suffixe = profil.isEmpty() ? "" : "_" + profil;
        if ("anthropic".equals(base)) return new String[]{"anthropic_api_key" + suffixe, "api.anthropic.com", "x-api-key"};
        if ("gemini".equals(base)) return new String[]{"gemini_api_key" + suffixe, "generativelanguage.googleapis.com", "x-goog-api-key"};
        if ("openrouter".equals(base)) return new String[]{"openrouter_api_key" + suffixe, "openrouter.ai", "Authorization", "Bearer "};
        // Offres gratuites au format compatible OpenAI. « geminilibre » réutilise la clé Google déjà enregistrée.
        if ("geminilibre".equals(base)) return new String[]{"gemini_api_key" + suffixe, "generativelanguage.googleapis.com", "Authorization", "Bearer "};
        if ("groq".equals(base)) return new String[]{"groq_api_key" + suffixe, "api.groq.com", "Authorization", "Bearer "};
        if ("mistral".equals(base)) return new String[]{"mistral_api_key" + suffixe, "api.mistral.ai", "Authorization", "Bearer "};
        if ("cohere".equals(base)) return new String[]{"cohere_api_key" + suffixe, "api.cohere.ai", "Authorization", "Bearer "};
        if ("nvidia".equals(base)) return new String[]{"nvidia_api_key" + suffixe, "integrate.api.nvidia.com", "Authorization", "Bearer "};
        return null;
    }

    /** Seuls serveurs que l'app a le droit de contacter : les fournisseurs d'IA et les projets Supabase (synchro). */
    static boolean hoteAutorise(String h) {
        if (h == null) return false;
        h = h.toLowerCase(Locale.ROOT);
        return h.equals("api.anthropic.com") || h.equals("generativelanguage.googleapis.com") || h.equals("openrouter.ai")
                || h.equals("api.groq.com") || h.equals("api.mistral.ai") || h.equals("api.cohere.ai") || h.equals("integrate.api.nvidia.com")
                || h.matches("[a-z0-9-]{1,63}\\.supabase\\.co");
    }

    // ---------------------------------------------------------------- clés API chiffrées (coffre-fort matériel d'Android)
    // Les clés sont chiffrées en AES-256-GCM avec une clé maître générée dans l'Android Keystore :
    // elle ne quitte jamais la puce de sécurité du téléphone, donc une copie du fichier des réglages ne suffit pas.
    private static final String ALIAS = "systeme_cles";

    private static SecretKey cleMaitre() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return g.generateKey();
    }

    private static String chiffrer(String s) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, cleMaitre());
        byte[] ct = c.doFinal(s.getBytes(StandardCharsets.UTF_8));
        return "v1:" + Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP);
    }

    private static String dechiffrer(String v) {
        if (v == null || v.isEmpty()) return "";
        if (!v.startsWith("v1:")) return v; // ancienne clé enregistrée en clair (rechiffrée à la lecture)
        try {
            String[] p = v.split(":");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, cleMaitre(), new GCMParameterSpec(128, Base64.decode(p[1], Base64.NO_WRAP)));
            return new String(c.doFinal(Base64.decode(p[2], Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception e) { return ""; }
    }

    private String lireCle(String prefKey) {
        String v = prefs.getString(prefKey, "");
        String k = dechiffrer(v);
        if (!v.isEmpty() && !v.startsWith("v1:")) ecrireCle(prefKey, k);
        return k;
    }

    private void ecrireCle(String prefKey, String k) {
        if (k == null || k.trim().isEmpty()) { prefs.edit().remove(prefKey).apply(); return; }
        try { prefs.edit().putString(prefKey, chiffrer(k.trim())).apply(); }
        catch (Exception e) { prefs.edit().putString(prefKey, k.trim()).apply(); } // téléphone sans coffre-fort : en clair, dans l'espace privé de l'app
    }

    private final MainActivity act;
    private final SharedPreferences prefs;
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    private TextToSpeech tts;
    private boolean ttsPret = false;
    private SpeechRecognizer reco;

    Bridge(MainActivity act) {
        this.act = act;
        this.prefs = act.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        tts = new TextToSpeech(act, status -> {
            ttsPret = status == TextToSpeech.SUCCESS;
            if (ttsPret) {
                tts.setLanguage(Locale.FRANCE);
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) { js("__nativeSpeak", id, "start"); }
                    @Override public void onDone(String id) { js("__nativeSpeak", id, "end"); }
                    @Override public void onError(String id) { js("__nativeSpeak", id, "end"); }
                });
                act.appelerJs("window.__nativeVoices && window.__nativeVoices()");
            }
        });
    }

    void fermer() {
        pool.shutdownNow();
        if (tts != null) tts.shutdown();
        act.runOnUiThread(() -> { if (reco != null) reco.destroy(); });
    }

    private void js(String fn, String a, String b) {
        act.appelerJs("window." + fn + " && window." + fn + "(" + JSONObject.quote(a) + "," + JSONObject.quote(b) + ")");
    }

    private boolean permis(String p) { return act.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    // ---------------------------------------------------------------- réseau

    /**
     * Requête HTTP faite par le téléphone (pas de restriction de navigateur).
     * Si keyProvider vaut "anthropic", "gemini" ou "openrouter", la clé de ce fournisseur est ajoutée ici : la page ne la voit
     * jamais, et elle n'est envoyée qu'au serveur officiel de ce fournisseur.
     * Réponse : window.__nativeHttp(id, statut, corps).
     */
    @JavascriptInterface
    public void http(String id, String method, String url, String headersJson, String body, String keyProvider) {
        pool.execute(() -> {
            int status = 0;
            String text;
            HttpURLConnection c = null;
            try {
                URL u = verifier(url);
                c = (HttpURLConnection) u.openConnection();
                preparer(c, u, method, headersJson, body, keyProvider);
                status = c.getResponseCode();
                InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                text = lire(in);
            } catch (IllegalStateException e) {
                status = -2; text = String.valueOf(e.getMessage());
            } catch (Exception e) {
                status = -1; text = String.valueOf(e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
            act.appelerJs("window.__nativeHttp && window.__nativeHttp(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(text == null ? "" : text) + ")");
        });
    }

    /** Adresse autorisée : https uniquement, et seulement les serveurs officiels connus. */
    private static URL verifier(String url) throws Exception {
        URL u = new URL(url);
        if (!"https".equals(u.getProtocol())) throw new IllegalArgumentException("https uniquement");
        if (!hoteAutorise(u.getHost())) throw new IllegalArgumentException("serveur non autorisé : " + u.getHost());
        return u;
    }

    /** Méthode, délais, en-têtes, clé du fournisseur (seulement vers son serveur officiel) et corps de la requête. */
    private void preparer(HttpURLConnection c, URL u, String method, String headersJson, String body, String keyProvider) throws Exception {
        c.setRequestMethod(method);
        c.setConnectTimeout(20000);
        c.setReadTimeout(180000);
        JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
        java.util.Iterator<String> it = h.keys();
        while (it.hasNext()) { String k = it.next(); c.setRequestProperty(k, h.getString(k)); }
        if (keyProvider != null && !keyProvider.isEmpty()) {
            String[] f = fournisseur(keyProvider);
            if (f == null) throw new IllegalArgumentException("fournisseur inconnu");
            if (!f[1].equals(u.getHost())) throw new IllegalArgumentException("clé réservée à " + f[1]);
            String key = lireCle(f[0]);
            if (key.isEmpty()) throw new IllegalStateException("no_key");
            c.setRequestProperty(f[2], (f.length > 3 ? f[3] : "") + key);
        }
        if (body != null && !body.isEmpty()) {
            c.setDoOutput(true);
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(b.length);
            try (OutputStream os = c.getOutputStream()) { os.write(b); }
        }
    }

    /** Requêtes en streaming en cours (clé : id de la requête), pour pouvoir les couper. */
    private final ConcurrentHashMap<String, HttpURLConnection> flux = new ConcurrentHashMap<>();

    /**
     * Comme http(), mais quand le serveur répond en flux (text/event-stream), la réponse arrive dans la page
     * au fur et à mesure : window.__nativeHttpChunk(id, lignes), par paquets (une douzaine par seconde au plus,
     * pour ménager les petits téléphones), puis window.__nativeHttp(id, statut, "") à la fin.
     * Sinon (erreur, ou serveur qui ignore le streaming), tout le corps arrive d'un coup dans __nativeHttp, comme avec http().
     */
    @JavascriptInterface
    public void httpStream(String id, String method, String url, String headersJson, String body, String keyProvider) {
        pool.execute(() -> {
            int status = 0;
            String text = "";
            HttpURLConnection c = null;
            try {
                URL u = verifier(url);
                c = (HttpURLConnection) u.openConnection();
                flux.put(id, c);
                preparer(c, u, method, headersJson, body, keyProvider);
                status = c.getResponseCode();
                String type = c.getContentType() == null ? "" : c.getContentType().toLowerCase(Locale.ROOT);
                if (status == 200 && type.contains("text/event-stream")) {
                    try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                        StringBuilder paquet = new StringBuilder();
                        long dernier = System.currentTimeMillis();
                        String ligne;
                        while ((ligne = r.readLine()) != null) {
                            paquet.append(ligne).append('\n');
                            long t = System.currentTimeMillis();
                            // On envoie quand plus rien n'est en attente (après 80 ms), au plus tard toutes les 300 ms, ou si le paquet grossit.
                            if (paquet.length() > 16000 || t - dernier >= 300 || (t - dernier >= 80 && !r.ready())) {
                                envoyerPaquet(id, paquet);
                                dernier = t;
                            }
                        }
                        envoyerPaquet(id, paquet);
                    }
                } else {
                    InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    text = lire(in);
                }
            } catch (IllegalStateException e) {
                status = -2; text = String.valueOf(e.getMessage());
            } catch (Exception e) {
                status = -1; text = String.valueOf(e.getMessage());
            } finally {
                flux.remove(id);
                if (c != null) c.disconnect();
            }
            act.appelerJs("window.__nativeHttp && window.__nativeHttp(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(text == null ? "" : text) + ")");
        });
    }

    private void envoyerPaquet(String id, StringBuilder paquet) {
        if (paquet.length() == 0) return;
        act.appelerJs("window.__nativeHttpChunk && window.__nativeHttpChunk(" + JSONObject.quote(id) + "," + JSONObject.quote(paquet.toString()) + ")");
        paquet.setLength(0);
    }

    /** Coupe une requête en streaming (modèle trop lent, ou message annulé dans l'app) : son fil est libéré tout de suite. */
    @JavascriptInterface
    public void httpCancel(String id) {
        HttpURLConnection c = id == null ? null : flux.remove(id);
        if (c != null) new Thread(c::disconnect).start();
    }

    private static String lire(InputStream in) throws java.io.IOException {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    // ---------------------------------------------------------------- connexion guidée à une IA
    /** Refuse un mauvais copier-coller, et surtout la clé d'un AUTRE fournisseur (elle partirait au mauvais serveur). */
    private static boolean cleValide(String base, String k) {
        if ("anthropic".equals(base)) return k.matches("sk-ant-[A-Za-z0-9_\\-]{20,300}");
        if ("openrouter".equals(base)) return k.matches("sk-or-[A-Za-z0-9_\\-]{20,300}");
        if ("groq".equals(base)) return k.matches("gsk_[A-Za-z0-9]{20,300}");
        if ("nvidia".equals(base)) return k.matches("nvapi-[A-Za-z0-9_\\-]{20,300}");
        if (k.startsWith("sk-ant-") || k.startsWith("sk-or-") || k.startsWith("gsk_") || k.startsWith("nvapi-")) return false;
        if (base.startsWith("gemini")) return k.matches("[A-Za-z0-9_.\\-]{30,300}");
        return !k.startsWith("AIza") && k.matches("[A-Za-z0-9_.\\-]{20,300}");
    }

    /** « Coller ma clé » : la clé passe du presse-papiers au coffre sans jamais être montrée à la page. */
    @JavascriptInterface
    public String collerCle(String p) {
        String[] f = fournisseur(p);
        if (f == null) return "format";
        try {
            ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData d = cm == null ? null : cm.getPrimaryClip();
            CharSequence t = d == null || d.getItemCount() == 0 ? null : d.getItemAt(0).getText();
            String k = t == null ? "" : t.toString().trim();
            if (k.isEmpty()) return "vide";
            if (!cleValide(p.split(":")[0], k)) return "format";
            ecrireCle(f[0], k);
            // La clé est rangée : on vide le presse-papiers pour qu'aucune autre appli ne puisse la lire ensuite.
            try {
                if (android.os.Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip();
                else cm.setPrimaryClip(ClipData.newPlainText("", ""));
            } catch (Exception ignored) { }
            return "ok";
        } catch (Exception e) { return "vide"; }
    }

    /** Clé masquée pour l'affichage (« gsk_••••3F9a ») : la page ne reçoit jamais la clé entière. */
    @JavascriptInterface
    public String cleMasquee(String p) {
        String[] f = fournisseur(p);
        if (f == null) return "";
        String k = lireCle(f[0]);
        if (k.length() < 12) return k.isEmpty() ? "" : "••••";
        return k.substring(0, 4) + "••••" + k.substring(k.length() - 4);
    }

    private volatile ServerSocket serveurIa;

    private static String b64url(byte[] b) { return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }
    private static String aleatoire() { byte[] b = new byte[32]; new SecureRandom().nextBytes(b); return b64url(b); }

    private static void repondre(Socket c, String statut, String message) throws java.io.IOException {
        byte[] page = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
                + "<title>Orion AI</title><body style='font-family:sans-serif;background:#04060c;color:#dcefff;text-align:center;padding:40px 20px'>"
                + "<h2>" + message + "</h2><p><a id=r style='display:inline-block;margin-top:12px;padding:16px 28px;border:2px solid #58b8ff;border-radius:10px;color:#58b8ff;font-size:20px;text-decoration:none' href='app.lesysteme://ia'>Revenir dans Orion AI · Back to Orion AI</a></p>"
                + "<p style='color:#8aa0b8;font-size:14px'>Si l'appli ne s'ouvre pas, reviens-y depuis la liste des applis récentes. · If the app doesn't open, switch back to it from your recent apps.</p>"
                + "<script>setTimeout(function(){location.href='app.lesysteme://ia'},600)</script>")
                .getBytes(StandardCharsets.UTF_8);
        OutputStream os = c.getOutputStream();
        os.write(("HTTP/1.1 " + statut + "\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: "
                + page.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        os.write(page);
        os.flush();
    }

    /** Échange le code reçu contre une clé OpenRouter (preuve PKCE : seul ce téléphone connaît le secret). */
    private static String echanger(String code, String secret) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("https://openrouter.ai/api/v1/auth/keys").openConnection();
        try {
            c.setRequestMethod("POST");
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Content-Type", "application/json");
            c.setDoOutput(true);
            JSONObject corps = new JSONObject().put("code", code).put("code_verifier", secret).put("code_challenge_method", "S256");
            try (OutputStream os = c.getOutputStream()) { os.write(corps.toString().getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() != 200) throw new java.io.IOException("echange refuse");
            return new JSONObject(lire(c.getInputStream())).getString("key");
        } finally { c.disconnect(); }
    }

    /** Connexion à OpenRouter sans copier-coller : le navigateur revient sur une adresse locale du téléphone, ouverte quelques minutes. */
    @JavascriptInterface
    public void connecterOpenRouter(String p) {
        String[] f = fournisseur(p);
        if (f == null || !"openrouter".equals(p.split(":")[0])) return;
        ServerSocket ancien = serveurIa;
        if (ancien != null) try { ancien.close(); } catch (Exception ignored) { }
        new Thread(() -> {
            String erreur = "La connexion n'a pas abouti : recommence.";
            ServerSocket s = null;
            try {
                s = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1")); // accessible seulement depuis ce téléphone
                serveurIa = s;
                String secret = aleatoire(), etat = aleatoire();
                String defi = b64url(MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.US_ASCII)));
                openUrl("https://openrouter.ai/auth?callback_url=" + Uri.encode("http://localhost:" + s.getLocalPort() + "/orion")
                        + "&code_challenge=" + defi + "&code_challenge_method=S256&state=" + etat + "&key_label=" + Uri.encode("Orion AI"));
                long fin = System.currentTimeMillis() + 600000;
                while (System.currentTimeMillis() < fin) {
                    s.setSoTimeout((int) Math.max(1000, fin - System.currentTimeMillis()));
                    try (Socket c = s.accept()) {
                        c.setSoTimeout(3000);
                        String ligne = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.US_ASCII)).readLine();
                        String[] mots = ligne == null ? new String[0] : ligne.split(" ");
                        Uri u = mots.length > 1 ? Uri.parse("http://localhost" + mots[1]) : null;
                        if (u == null || !"/orion".equals(u.getPath()) || !etat.equals(u.getQueryParameter("state"))) {
                            repondre(c, "404 Not Found", "Page inconnue.");
                            continue;
                        }
                        String code = u.getQueryParameter("code");
                        if (code == null) {
                            erreur = "Connexion refusée sur OpenRouter.";
                            repondre(c, "200 OK", "Connexion annulée. · Connection cancelled.");
                            break;
                        }
                        try {
                            ecrireCle(f[0], echanger(code, secret));
                            erreur = "";
                            repondre(c, "200 OK", "C'est connecté ! · Connected!");
                        } catch (Exception e) {
                            repondre(c, "200 OK", "La connexion n'a pas abouti. · The connection failed.");
                        }
                        break;
                    } catch (java.net.SocketTimeoutException attente) {
                        // connexion ouverte par le navigateur sans rien envoyer : on continue d'attendre
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (s != null) try { s.close(); } catch (Exception ignored) { }
            }
            if (s != null && serveurIa != s) return; // remplacée par une nouvelle tentative
            act.appelerJs("window.__nativeOrAuth && window.__nativeOrAuth(" + JSONObject.quote(erreur) + ")");
        }).start();
    }

    // ---------------------------------------------------------------- clé API (gardée dans l'app, jamais renvoyée à la page)

    /** Diagnostic des images : journal du WebView + test de décodage d'une image des ressources. */
    @JavascriptInterface public String diag() {
        String t;
        try (java.io.InputStream in = act.getAssets().open("img/avatar-01.jpg")) {
            android.graphics.Bitmap b = android.graphics.BitmapFactory.decodeStream(in);
            t = b == null ? "DECODAGE avatar-01.jpg : échec" : "DECODAGE avatar-01.jpg : " + b.getWidth() + "x" + b.getHeight();
        } catch (Exception e) { t = "DECODAGE avatar-01.jpg : " + e; }
        return t + "\nWebView : " + (android.os.Build.VERSION.SDK_INT >= 26 && android.webkit.WebView.getCurrentWebViewPackage() != null ? android.webkit.WebView.getCurrentWebViewPackage().packageName + " " + android.webkit.WebView.getCurrentWebViewPackage().versionName : "?") + "\n" + MainActivity.DIAG;
    }
    @JavascriptInterface public boolean hasKey(String p) { String[] f = fournisseur(p); return f != null && !lireCle(f[0]).isEmpty(); }
    @JavascriptInterface public void setKey(String p, String k) { String[] f = fournisseur(p); if (f != null) ecrireCle(f[0], k); }
    @JavascriptInterface public void clearKey(String p) { String[] f = fournisseur(p); if (f != null) prefs.edit().remove(f[0]).apply(); }

    // ---------------------------------------------------------------- voix (synthèse vocale du téléphone)

    @JavascriptInterface
    public String voices() {
        JSONArray a = new JSONArray();
        try {
            if (ttsPret && tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) {
                    if (v.getFeatures() != null && v.getFeatures().contains("notInstalled")) continue;
                    JSONObject o = new JSONObject();
                    o.put("name", v.getName());
                    o.put("lang", v.getLocale().toLanguageTag());
                    o.put("network", v.isNetworkConnectionRequired());
                    a.put(o);
                }
            }
        } catch (Exception ignored) { }
        return a.toString();
    }

    /** Langue choisie dans l'app : "fr" ou "en" (voix par défaut et dictée). */
    private volatile String langue = "fr";
    @JavascriptInterface
    public void setLangue(String l) { langue = "en".equals(l) ? "en" : "fr"; }
    private Locale locale() { return "en".equals(langue) ? Locale.UK : Locale.FRANCE; }
    private String tagDictee() { return "en".equals(langue) ? "en-GB" : "fr-FR"; }

    @JavascriptInterface
    public void speak(String id, String text, String voiceName, float rate, float pitch) {
        if (!ttsPret) { js("__nativeSpeak", id, "end"); return; }
        try {
            Voice choisie = null;
            if (voiceName != null && !voiceName.isEmpty() && tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) if (v.getName().equals(voiceName)) { choisie = v; break; }
            }
            if (choisie != null) tts.setVoice(choisie); else tts.setLanguage(locale());
            tts.setSpeechRate(rate <= 0 ? 1f : rate);
            tts.setPitch(pitch <= 0 ? 1f : pitch);
            Bundle p = new Bundle();
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, id);
        } catch (Exception e) {
            js("__nativeSpeak", id, "end");
        }
    }

    @JavascriptInterface public void stopSpeak() { if (ttsPret) tts.stop(); }

    /** Ouvre les réglages de synthèse vocale d'Android (pour télécharger des voix françaises ou anglaises). */
    @JavascriptInterface
    public void ttsSettings() {
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent("com.android.settings.TTS_SETTINGS")); return; } catch (Exception ignored) { }
            try { act.startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)); } catch (Exception ignored) { }
        });
    }

    // ---------------------------------------------------------------- micro (reconnaissance vocale du téléphone)

    /** Réglage « Supprimer les animations » du téléphone (échelle de durée des animations à 0). */
    @JavascriptInterface
    public boolean animationsReduites() {
        try { return Settings.Global.getFloat(act.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f; }
        catch (Exception e) { return false; }
    }

    /** Événements renvoyés : __nativeDict(type, texte) avec type = ready | partial | final | end | error | rms (volume du micro). */
    @JavascriptInterface
    public void startListening() {
        if (!permis(Manifest.permission.RECORD_AUDIO)) {
            act.demanderPermission(Manifest.permission.RECORD_AUDIO);
            js("__nativeDict", "error", "permission");
            return;
        }
        act.runOnUiThread(() -> {
            if (ttsPret) tts.stop();
            // Selon les téléphones, le service de reconnaissance intégré est absent ou capricieux :
            // dans ce cas, on passe directement par la fenêtre de dictée Google, qui marche presque partout.
            if (!SpeechRecognizer.isRecognitionAvailable(act)) { dicteeSysteme(); return; }
            // Un nouveau service à chaque écoute : évite les erreurs « occupé » ou « client » d'une écoute précédente.
            if (reco != null) { try { reco.cancel(); reco.destroy(); } catch (Exception ignored) { } reco = null; }
            final boolean[] pret = {false};
            final long[] dernierVolume = {0}; // dernier envoi du volume à la page (ms depuis le démarrage)
            reco = SpeechRecognizer.createSpeechRecognizer(act);
            reco.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { pret[0] = true; js("__nativeDict", "ready", ""); }
                @Override public void onBeginningOfSpeech() { }
                // Volume du micro pour le halo d'Orion : au plus un envoi toutes les 100 ms (10 par seconde).
                @Override public void onRmsChanged(float v) {
                    long t = SystemClock.uptimeMillis();
                    if (t - dernierVolume[0] < 100) return;
                    dernierVolume[0] = t;
                    js("__nativeDict", "rms", String.valueOf(Math.round(v * 10) / 10f));
                }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onError(int err) {
                    if (err == SpeechRecognizer.ERROR_NO_MATCH || err == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { js("__nativeDict", "error", "nomatch"); return; }
                    if (err == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { js("__nativeDict", "error", "permission"); return; }
                    // Toute autre erreur (service occupé, absent, langue indisponible…) : fenêtre de dictée Google.
                    dicteeSysteme();
                }
                @Override public void onResults(Bundle b) {
                    ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    js("__nativeDict", "final", r != null && !r.isEmpty() ? r.get(0) : "");
                    js("__nativeDict", "end", "");
                }
                @Override public void onPartialResults(Bundle b) {
                    ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (r != null && !r.isEmpty()) js("__nativeDict", "partial", r.get(0));
                }
                @Override public void onEvent(int t, Bundle b) { }
            });
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, tagDictee());
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, act.getPackageName());
            try { reco.startListening(i); } catch (Exception e) { dicteeSysteme(); }
        });
    }

    /** Fenêtre de dictée Google : le texte revient par MainActivity.onActivityResult. */
    private void dicteeSysteme() {
        act.runOnUiThread(() -> {
            if (reco != null) { try { reco.destroy(); } catch (Exception ignored) { } reco = null; }
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, tagDictee());
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, "en".equals(langue) ? "Talk to Orion" : "Parle à Orion");
            try {
                act.startActivityForResult(i, MainActivity.REQ_DICTEE);
                js("__nativeDict", "ready", "");
            } catch (Exception e) {
                js("__nativeDict", "error", "unavailable");
            }
        });
    }

    /** Résultat de la fenêtre de dictée Google. */
    void resultatDictee(String texte) {
        if (texte == null || texte.isEmpty()) { js("__nativeDict", "error", "nomatch"); return; }
        js("__nativeDict", "final", texte);
        js("__nativeDict", "end", "");
    }

    @JavascriptInterface
    public void stopListening() { act.runOnUiThread(() -> { if (reco != null) reco.stopListening(); }); }

    // ---------------------------------------------------------------- sauvegarde de la partie (fichier choisi par le joueur)

    private static final int MAX_FICHIER = 20 * 1024 * 1024;
    private volatile String aEnregistrer = null;

    /** Enregistre la sauvegarde (texte JSON préparé par la page, sans clé API) là où le joueur le choisit.
     *  Réponse : window.__nativeFile("saved" | "cancel" | "error", ""). */
    @JavascriptInterface
    public void saveFile(String nom, String contenu) {
        aEnregistrer = contenu;
        act.runOnUiThread(() -> {
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("application/json");
            i.putExtra(Intent.EXTRA_TITLE, nom == null ? "orion.json" : nom);
            try { act.startActivityForResult(i, MainActivity.REQ_ENREGISTRER); }
            catch (Exception e) { aEnregistrer = null; js("__nativeFile", "error", ""); }
        });
    }

    /** Ouvre un fichier choisi par le joueur. Réponse : window.__nativeFile("opened", texte) ou ("cancel" | "toobig" | "error", ""). */
    @JavascriptInterface
    public void openFile() {
        act.runOnUiThread(() -> {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            try { act.startActivityForResult(i, MainActivity.REQ_OUVRIR); }
            catch (Exception e) { js("__nativeFile", "error", ""); }
        });
    }

    /** Retour du sélecteur de fichiers (MainActivity.onActivityResult). */
    void resultatFichier(int code, int resultat, Intent data) {
        final Uri uri = resultat == android.app.Activity.RESULT_OK && data != null ? data.getData() : null;
        if (code == MainActivity.REQ_ENREGISTRER) {
            final String contenu = aEnregistrer;
            aEnregistrer = null;
            if (uri == null || contenu == null) { js("__nativeFile", "cancel", ""); return; }
            pool.execute(() -> {
                OutputStream o = null;
                try {
                    try { o = act.getContentResolver().openOutputStream(uri, "wt"); }
                    catch (Exception e) { o = act.getContentResolver().openOutputStream(uri, "w"); }
                    if (o == null) throw new java.io.IOException("flux");
                    o.write(contenu.getBytes(StandardCharsets.UTF_8));
                    o.flush();
                    js("__nativeFile", "saved", "");
                } catch (Exception e) {
                    js("__nativeFile", "error", "");
                } finally {
                    if (o != null) try { o.close(); } catch (Exception ignored) { }
                }
            });
            return;
        }
        if (uri == null) { js("__nativeFile", "cancel", ""); return; }
        pool.execute(() -> {
            InputStream in = null;
            try {
                in = act.getContentResolver().openInputStream(uri);
                if (in == null) throw new java.io.IOException("flux");
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) {
                    b.write(buf, 0, n);
                    if (b.size() > MAX_FICHIER) { js("__nativeFile", "toobig", ""); return; }
                }
                js("__nativeFile", "opened", new String(b.toByteArray(), StandardCharsets.UTF_8));
            } catch (Exception e) {
                js("__nativeFile", "error", "");
            } finally {
                if (in != null) try { in.close(); } catch (Exception ignored) { }
            }
        });
    }

    // ---------------------------------------------------------------- agenda du téléphone (comptes Google inclus)

    /** Liste les rendez-vous entre deux instants (ms). Réponse : __nativeCal(id, ok, json). */
    @JavascriptInterface
    public void calList(String id, double startMs, double endMs) {
        if (!permis(Manifest.permission.READ_CALENDAR) || !permis(Manifest.permission.WRITE_CALENDAR)) {
            act.demanderPermission(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR);
            calReponse(id, false, "permission");
            return;
        }
        pool.execute(() -> {
            JSONArray out = new JSONArray();
            Cursor c = null;
            try {
                Uri.Builder b = CalendarContract.Instances.CONTENT_URI.buildUpon();
                ContentUris.appendId(b, (long) startMs);
                ContentUris.appendId(b, (long) endMs);
                String[] cols = {CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END,
                        CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.EVENT_LOCATION, CalendarContract.Instances.EVENT_ID,
                        CalendarContract.Instances.CALENDAR_ACCESS_LEVEL, CalendarContract.Instances.RRULE, CalendarContract.Instances.ORIGINAL_ID};
                c = act.getContentResolver().query(b.build(), cols, CalendarContract.Instances.VISIBLE + "=1", null,
                        CalendarContract.Instances.BEGIN + " ASC");
                while (c != null && c.moveToNext() && out.length() < 40) {
                    JSONObject o = new JSONObject();
                    o.put("titre", c.getString(0) == null ? "" : c.getString(0));
                    o.put("debut", c.getLong(1));
                    o.put("fin", c.getLong(2));
                    o.put("journee", c.getInt(3) == 1);
                    o.put("lieu", c.getString(4) == null ? "" : c.getString(4));
                    o.put("id", String.valueOf(c.getLong(5)));
                    o.put("modifiable", c.getInt(6) >= CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR);
                    o.put("repetitif", (c.getString(7) != null && !c.getString(7).isEmpty()) || !c.isNull(8));
                    out.put(o);
                }
                calReponse(id, true, out.toString());
            } catch (Exception e) {
                calReponse(id, false, String.valueOf(e.getMessage()));
            } finally {
                if (c != null) c.close();
            }
        });
    }

    /** Ajoute un rendez-vous dans l'agenda principal du téléphone (le joueur a confirmé dans la page). */
    @JavascriptInterface
    public void calInsert(String id, String json) {
        if (!permis(Manifest.permission.WRITE_CALENDAR)) {
            act.demanderPermission(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR);
            calReponse(id, false, "permission");
            return;
        }
        pool.execute(() -> {
            try {
                JSONObject e = new JSONObject(json);
                long calId = agendaPrincipal();
                if (calId < 0) { calReponse(id, false, "Aucun agenda modifiable trouvé sur ce téléphone."); return; }
                ContentValues v = new ContentValues();
                v.put(CalendarContract.Events.CALENDAR_ID, calId);
                v.put(CalendarContract.Events.TITLE, e.optString("titre"));
                boolean jour = e.optBoolean("journee", false);
                v.put(CalendarContract.Events.ALL_DAY, jour ? 1 : 0);
                v.put(CalendarContract.Events.DTSTART, (long) e.getDouble("debut"));
                v.put(CalendarContract.Events.DTEND, (long) e.getDouble("fin"));
                v.put(CalendarContract.Events.EVENT_TIMEZONE, jour ? "UTC" : TimeZone.getDefault().getID());
                if (!e.optString("lieu").isEmpty()) v.put(CalendarContract.Events.EVENT_LOCATION, e.optString("lieu"));
                if (!e.optString("notes").isEmpty()) v.put(CalendarContract.Events.DESCRIPTION, e.optString("notes"));
                Uri u = act.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v);
                if (u != null) {
                    ContentValues r = new ContentValues();
                    r.put(CalendarContract.Reminders.EVENT_ID, ContentUris.parseId(u));
                    r.put(CalendarContract.Reminders.MINUTES, 30);
                    r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                    act.getContentResolver().insert(CalendarContract.Reminders.CONTENT_URI, r);
                }
                calReponse(id, u != null, u != null ? "{}" : "L'agenda a refusé l'ajout.");
            } catch (Exception ex) {
                calReponse(id, false, String.valueOf(ex.getMessage()));
            }
        });
    }

    /**
     * Vérifie qu'un rendez-vous peut être changé par l'app. Renvoie null si oui, sinon la raison.
     * Les rendez-vous répétitifs sont exclus : un changement toucherait toute la série.
     */
    private String refusModif(long eventId, long[] ancien) {
        String[] cols = {CalendarContract.Events.CALENDAR_ACCESS_LEVEL, CalendarContract.Events.RRULE, CalendarContract.Events.ORIGINAL_ID,
                CalendarContract.Events.DTSTART, CalendarContract.Events.DTEND, CalendarContract.Events.ALL_DAY};
        try (Cursor c = act.getContentResolver().query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId), cols, null, null, null)) {
            if (c == null || !c.moveToFirst()) return "Rendez-vous introuvable : relis l'agenda pour avoir son identifiant.";
            if (c.getInt(0) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR) return "Ce rendez-vous est dans un agenda en lecture seule : il ne peut pas être modifié.";
            if ((c.getString(1) != null && !c.getString(1).isEmpty()) || !c.isNull(2)) return "C'est un rendez-vous répétitif : modifie-le directement dans Google Agenda, pour choisir entre cette date et toute la série.";
            if (ancien != null) { ancien[0] = c.getLong(3); ancien[1] = c.isNull(4) ? c.getLong(3) + 3600000L : c.getLong(4); ancien[2] = c.getInt(5); }
            return null;
        }
    }

    /** Modifie un rendez-vous existant (le joueur a confirmé dans la page). Seuls les champs présents changent. */
    @JavascriptInterface
    public void calUpdate(String id, String eventId, String json) {
        if (!permis(Manifest.permission.WRITE_CALENDAR)) {
            act.demanderPermission(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR);
            calReponse(id, false, "permission");
            return;
        }
        pool.execute(() -> {
            try {
                long ev = Long.parseLong(eventId);
                long[] ancien = new long[3];
                String refus = refusModif(ev, ancien);
                if (refus != null) { calReponse(id, false, refus); return; }
                JSONObject e = new JSONObject(json);
                ContentValues v = new ContentValues();
                if (e.has("titre")) v.put(CalendarContract.Events.TITLE, e.getString("titre"));
                if (e.has("lieu")) v.put(CalendarContract.Events.EVENT_LOCATION, e.getString("lieu"));
                if (e.has("notes")) v.put(CalendarContract.Events.DESCRIPTION, e.getString("notes"));
                if (e.has("debut") || e.has("journee")) {
                    boolean jour = e.has("journee") ? e.getBoolean("journee") : ancien[2] == 1;
                    long debut = e.has("debut") ? (long) e.getDouble("debut") : ancien[0];
                    // Sans nouvelle fin, la durée d'origine est gardée.
                    long fin = e.has("fin") ? (long) e.getDouble("fin") : debut + Math.max(60000L, ancien[1] - ancien[0]);
                    if (fin <= debut) fin = debut + (jour ? 86400000L : 3600000L);
                    v.put(CalendarContract.Events.ALL_DAY, jour ? 1 : 0);
                    v.put(CalendarContract.Events.DTSTART, debut);
                    v.put(CalendarContract.Events.DTEND, fin);
                    v.put(CalendarContract.Events.EVENT_TIMEZONE, jour ? "UTC" : TimeZone.getDefault().getID());
                } else if (e.has("fin")) {
                    v.put(CalendarContract.Events.DTEND, (long) e.getDouble("fin"));
                }
                if (v.size() == 0) { calReponse(id, false, "Rien à modifier."); return; }
                int n = act.getContentResolver().update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, ev), v, null, null);
                calReponse(id, n > 0, n > 0 ? "{}" : "L'agenda a refusé la modification.");
            } catch (Exception ex) {
                calReponse(id, false, String.valueOf(ex.getMessage()));
            }
        });
    }

    /** Supprime un rendez-vous existant (le joueur a confirmé dans la page). */
    @JavascriptInterface
    public void calDelete(String id, String eventId) {
        if (!permis(Manifest.permission.WRITE_CALENDAR)) {
            act.demanderPermission(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR);
            calReponse(id, false, "permission");
            return;
        }
        pool.execute(() -> {
            try {
                long ev = Long.parseLong(eventId);
                String refus = refusModif(ev, null);
                if (refus != null) { calReponse(id, false, refus); return; }
                int n = act.getContentResolver().delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, ev), null, null);
                calReponse(id, n > 0, n > 0 ? "{}" : "L'agenda a refusé la suppression.");
            } catch (Exception ex) {
                calReponse(id, false, String.valueOf(ex.getMessage()));
            }
        });
    }

    private long agendaPrincipal() {
        ContentResolver cr = act.getContentResolver();
        String[] cols = {CalendarContract.Calendars._ID, CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.ACCOUNT_TYPE};
        long meilleur = -1; int score = -1;
        try (Cursor c = cr.query(CalendarContract.Calendars.CONTENT_URI, cols,
                CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + ">=" + CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR
                        + " AND " + CalendarContract.Calendars.VISIBLE + "=1", null, null)) {
            while (c != null && c.moveToNext()) {
                int s = (c.getInt(1) == 1 ? 2 : 0) + ("com.google".equals(c.getString(2)) ? 1 : 0);
                if (s > score) { score = s; meilleur = c.getLong(0); }
            }
        } catch (Exception ignored) { }
        return meilleur;
    }

    private void calReponse(String id, boolean ok, String json) {
        act.appelerJs("window.__nativeCal && window.__nativeCal(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(json) + ")");
    }

    // ---------------------------------------------------------------- rappels (notifications, même app fermée)

    /** Remplace tous les rappels programmés. json = [{id, at (ms), title, body, repeat}]. */
    @JavascriptInterface
    public void setReminders(String json) {
        try {
            AlarmManager am = (AlarmManager) act.getSystemService(Context.ALARM_SERVICE);
            String anciens = prefs.getString("rappels", "[]");
            JSONArray old = new JSONArray(anciens);
            for (int i = 0; i < old.length(); i++) {
                am.cancel(ReminderReceiver.intention(act, old.getJSONObject(i), PendingIntent.FLAG_UPDATE_CURRENT));
            }
            JSONArray nv = new JSONArray(json);
            for (int i = 0; i < nv.length(); i++) ReminderReceiver.programmer(act, nv.getJSONObject(i));
            prefs.edit().putString("rappels", nv.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** Alerte immédiate dans la barre de notifications (l'app est en arrière-plan). */
    @JavascriptInterface
    public void notifier(String titre, String texte) {
        ReminderReceiver.afficher(act, "alerte-" + System.currentTimeMillis(), titre, texte);
    }

    /** {"notif": notifications autorisées, "exact": rappels à l'heure pile autorisés} */
    @JavascriptInterface
    public String etatNotifs() {
        boolean notif = ((android.app.NotificationManager) act.getSystemService(Context.NOTIFICATION_SERVICE)).areNotificationsEnabled();
        boolean exact = android.os.Build.VERSION.SDK_INT < 31 || ((AlarmManager) act.getSystemService(Context.ALARM_SERVICE)).canScheduleExactAlarms();
        return "{\"notif\":" + notif + ",\"exact\":" + exact + "}";
    }

    /** Ouvre le bon écran des réglages du téléphone : notifications, rappels exacts ou page de l'app (batterie). */
    @JavascriptInterface
    public void reglagesNotifs(String quoi) {
        try {
            Intent i;
            Uri pkg = Uri.parse("package:" + act.getPackageName());
            if ("exact".equals(quoi) && android.os.Build.VERSION.SDK_INT >= 31) i = new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
            else if ("batterie".equals(quoi)) i = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
            else { i = new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS); i.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, act.getPackageName()); }
            act.startActivity(i);
        } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void openUrl(String url) {
        if (url == null || !url.startsWith("https://")) return;
        try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { }
    }

    // ---------------------------------------------------------------- connexion Google (retour du navigateur)

    /** Lien de retour app.lesysteme://auth?… reçu après la connexion Google, lu une seule fois par la page. */
    @JavascriptInterface
    public String authRetour() { return act.prendreRetourAuth(); }
}
