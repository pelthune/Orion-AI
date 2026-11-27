package app.lesysteme;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** Affiche un rappel du Système à l'heure prévue, même si l'app est fermée. */
public class ReminderReceiver extends BroadcastReceiver {

    static final String CANAL = "rappels";
    private static final long JOUR = 24L * 60 * 60 * 1000;

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String id = intent.getStringExtra("id");
        String titre = intent.getStringExtra("title");
        String texte = intent.getStringExtra("body");
        boolean repeat = intent.getBooleanExtra("repeat", false);
        long at = intent.getLongExtra("at", 0);

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CANAL, "Rappels du Système", NotificationManager.IMPORTANCE_HIGH));
        Intent ouvrir = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, ouvrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(ctx, CANAL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(titre == null ? "Le Système" : titre)
                .setContentText(texte == null ? "" : texte)
                .setStyle(new Notification.BigTextStyle().bigText(texte == null ? "" : texte))
                .setColor(0xFF58B8FF)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        nm.notify(id == null ? 1 : id.hashCode(), n);

        // Les rappels réguliers (repas, coucher) se reprogramment tout seuls pour le lendemain.
        if (repeat && at > 0) {
            try {
                JSONObject o = new JSONObject();
                o.put("id", id); o.put("title", titre); o.put("body", texte); o.put("repeat", true);
                long next = at;
                while (next <= System.currentTimeMillis()) next += JOUR;
                o.put("at", next);
                programmer(ctx, o);
            } catch (Exception ignored) { }
        }
    }

    static PendingIntent intention(Context ctx, JSONObject r, int flags) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        i.putExtra("id", r.optString("id"));
        i.putExtra("title", r.optString("title"));
        i.putExtra("body", r.optString("body"));
        i.putExtra("repeat", r.optBoolean("repeat"));
        i.putExtra("at", (long) r.optDouble("at", 0));
        return PendingIntent.getBroadcast(ctx, r.optString("id").hashCode(), i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    static void programmer(Context ctx, JSONObject r) {
        long at = (long) r.optDouble("at", 0);
        if (at <= System.currentTimeMillis()) return;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intention(ctx, r, PendingIntent.FLAG_UPDATE_CURRENT));
    }
}
