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
import android.provider.CalendarContract;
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

import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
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
        return null;
    }

    /** Seuls serveurs que l'app a le droit de contacter : les fournisseurs d'IA et les projets Supabase (synchro). */
    static boolean hoteAutorise(String h) {
        if (h == null) return false;
        h = h.toLowerCase(Locale.ROOT);
        return h.equals("api.anthropic.com") || h.equals("generativelanguage.googleapis.com") || h.equals("openrouter.ai")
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
                URL u = new URL(url);
                if (!"https".equals(u.getProtocol())) throw new IllegalArgumentException("https uniquement");
                if (!hoteAutorise(u.getHost())) throw new IllegalArgumentException("serveur non autorisé : " + u.getHost());
                c = (HttpURLConnection) u.openConnection();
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

    private static String lire(InputStream in) throws java.io.IOException {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    // ---------------------------------------------------------------- clé API (gardée dans l'app, jamais renvoyée à la page)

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

    @JavascriptInterface
    public void speak(String id, String text, String voiceName, float rate, float pitch) {
        if (!ttsPret) { js("__nativeSpeak", id, "end"); return; }
        try {
            Voice choisie = null;
            if (voiceName != null && !voiceName.isEmpty() && tts.getVoices() != null) {
                for (Voice v : tts.getVoices()) if (v.getName().equals(voiceName)) { choisie = v; break; }
            }
            if (choisie != null) tts.setVoice(choisie); else tts.setLanguage(Locale.FRANCE);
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

    /** Événements renvoyés : __nativeDict(type, texte) avec type = ready | partial | final | end | error. */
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
            reco = SpeechRecognizer.createSpeechRecognizer(act);
            reco.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { pret[0] = true; js("__nativeDict", "ready", ""); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float v) { }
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
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fr-FR");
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
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fr-FR");
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Parle à Jarvis");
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
                        CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.EVENT_LOCATION};
                c = act.getContentResolver().query(b.build(), cols, CalendarContract.Instances.VISIBLE + "=1", null,
                        CalendarContract.Instances.BEGIN + " ASC");
                while (c != null && c.moveToNext() && out.length() < 40) {
                    JSONObject o = new JSONObject();
                    o.put("titre", c.getString(0) == null ? "" : c.getString(0));
                    o.put("debut", c.getLong(1));
                    o.put("fin", c.getLong(2));
                    o.put("journee", c.getInt(3) == 1);
                    o.put("lieu", c.getString(4) == null ? "" : c.getString(4));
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
