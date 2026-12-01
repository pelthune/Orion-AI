package app.lesysteme;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Après un redémarrage du téléphone (ou une mise à jour de l'app), Android efface les rappels programmés :
 * on les reprogramme à partir de la dernière liste enregistrée, sans attendre que l'app soit rouverte.
 */
public class DemarrageReceiver extends BroadcastReceiver {
    private static final long JOUR = 24L * 60 * 60 * 1000;

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        try {
            JSONArray liste = new JSONArray(ctx.getSharedPreferences("systeme", Context.MODE_PRIVATE).getString("rappels", "[]"));
            long maintenant = System.currentTimeMillis();
            for (int i = 0; i < liste.length(); i++) {
                JSONObject r = liste.getJSONObject(i);
                long at = (long) r.optDouble("at", 0);
                if (r.optBoolean("repeat") && at > 0) {
                    while (at <= maintenant) at += JOUR; // rappel quotidien : prochaine occurrence
                    r.put("at", at);
                }
                ReminderReceiver.programmer(ctx, r);
            }
        } catch (Exception ignored) { }
    }
}
