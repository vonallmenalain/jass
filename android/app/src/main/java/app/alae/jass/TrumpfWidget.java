package app.alae.jass;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;

import java.security.SecureRandom;

/**
 * Widget «Was trumpfst du?» – Quick Trumpf von der Startseite auf dem
 * Android-Startbildschirm. Neun Karten, sechs Knöpfe (vier Farben, Obenabe,
 * Undenufe). Ein Knopf öffnet die App mit dieser Hand und der Wahl
 * (index.html?quick=…&wahl=…); dort rechnet der Computer und zeigt, was er
 * getrumpft hätte. Danach liegen im Widget neue Karten (StartActivity).
 */
public class TrumpfWidget extends AppWidgetProvider {
    static final String EXTRA_WIDGET = "app.alae.jass.WIDGET";
    static final String AKTION_NEU = "app.alae.jass.NEUE_KARTEN";
    private static final String SPEICHER = "trumpf_widget";

    private static final int[] KNOPF = {R.id.w_t0, R.id.w_t1, R.id.w_t2, R.id.w_t3, R.id.w_obe, R.id.w_une};
    private static final int[] PLATZ = {R.id.k0, R.id.k1, R.id.k2, R.id.k3, R.id.k4, R.id.k5, R.id.k6, R.id.k7, R.id.k8};
    // Index = Karte (Farbe × 9 + Wert), Bilder aus werkzeuge/android-bilder.py
    private static final int[] STREIFEN = {
            R.drawable.streifen_00, R.drawable.streifen_01, R.drawable.streifen_02, R.drawable.streifen_03, R.drawable.streifen_04, R.drawable.streifen_05, R.drawable.streifen_06, R.drawable.streifen_07, R.drawable.streifen_08,
            R.drawable.streifen_09, R.drawable.streifen_10, R.drawable.streifen_11, R.drawable.streifen_12, R.drawable.streifen_13, R.drawable.streifen_14, R.drawable.streifen_15, R.drawable.streifen_16, R.drawable.streifen_17,
            R.drawable.streifen_18, R.drawable.streifen_19, R.drawable.streifen_20, R.drawable.streifen_21, R.drawable.streifen_22, R.drawable.streifen_23, R.drawable.streifen_24, R.drawable.streifen_25, R.drawable.streifen_26,
            R.drawable.streifen_27, R.drawable.streifen_28, R.drawable.streifen_29, R.drawable.streifen_30, R.drawable.streifen_31, R.drawable.streifen_32, R.drawable.streifen_33, R.drawable.streifen_34, R.drawable.streifen_35,
    };
    private static final int[] KARTE = {
            R.drawable.karte_00, R.drawable.karte_01, R.drawable.karte_02, R.drawable.karte_03, R.drawable.karte_04, R.drawable.karte_05, R.drawable.karte_06, R.drawable.karte_07, R.drawable.karte_08,
            R.drawable.karte_09, R.drawable.karte_10, R.drawable.karte_11, R.drawable.karte_12, R.drawable.karte_13, R.drawable.karte_14, R.drawable.karte_15, R.drawable.karte_16, R.drawable.karte_17,
            R.drawable.karte_18, R.drawable.karte_19, R.drawable.karte_20, R.drawable.karte_21, R.drawable.karte_22, R.drawable.karte_23, R.drawable.karte_24, R.drawable.karte_25, R.drawable.karte_26,
            R.drawable.karte_27, R.drawable.karte_28, R.drawable.karte_29, R.drawable.karte_30, R.drawable.karte_31, R.drawable.karte_32, R.drawable.karte_33, R.drawable.karte_34, R.drawable.karte_35,
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgets) {
        for (int id : widgets) manager.updateAppWidget(id, ansicht(context, id, hand(context, id)));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle optionen) {
        // grösser oder kleiner gezogen: vielleicht passt jetzt die andere Ansicht
        manager.updateAppWidget(id, ansicht(context, id, hand(context, id)));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (AKTION_NEU.equals(intent.getAction())) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (id != AppWidgetManager.INVALID_APPWIDGET_ID) neueHand(context, id);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onDeleted(Context context, int[] widgets) {
        SharedPreferences.Editor e = speicher(context).edit();
        for (int id : widgets) e.remove(schluessel(id));
        e.apply();
    }

    /** Neue Karten für dieses Widget, gleich anzeigen. */
    static void neueHand(Context context, int id) {
        int[] hand = Hand.neu(new SecureRandom());
        speicher(context).edit().putString(schluessel(id), Hand.text(hand)).apply();
        AppWidgetManager.getInstance(context).updateAppWidget(id, ansicht(context, id, hand));
    }

    /** Die Karten dieses Widgets (beim ersten Mal neue). */
    static int[] hand(Context context, int id) {
        int[] hand = Hand.ausText(speicher(context).getString(schluessel(id), null));
        if (hand != null) return hand;
        hand = Hand.neu(new SecureRandom());
        speicher(context).edit().putString(schluessel(id), Hand.text(hand)).apply();
        return hand;
    }

    /**
     * Passt die Ansicht mit Titel in diese Grösse (dp, hochkant)? Die Karten
     * werden mit der Breite grösser: neun im Fächer sind 5.96 Kartenbreiten,
     * eine Karte ist 1.5625-mal so hoch wie breit. Dazu Rand 24, Titel 42 und
     * Knöpfe 96 – sonst die kompakte Ansicht ohne Titel (42 weniger).
     */
    static boolean kompakt(int breiteDp, int hoeheDp) {
        if (breiteDp <= 0 || hoeheDp <= 0) return false;
        double karte = (breiteDp - 24) / 5.96 * 1.5625;
        return hoeheDp < 162 + karte;
    }

    static RemoteViews ansicht(Context context, int id, int[] hand) {
        Bundle o = AppWidgetManager.getInstance(context).getAppWidgetOptions(id);
        boolean klein = o != null && kompakt(o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
                o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT));
        RemoteViews v = new RemoteViews(context.getPackageName(), klein ? R.layout.widget_trumpf_kompakt : R.layout.widget_trumpf);
        for (int i = 0; i < 9; i++) {
            v.setImageViewResource(PLATZ[i], i == 8 ? KARTE[hand[i]] : STREIFEN[hand[i]]);
            v.setContentDescription(PLATZ[i], Hand.name(hand[i]));
        }
        for (int i = 0; i < KNOPF.length; i++) {
            v.setOnClickPendingIntent(KNOPF[i], oeffnen(context, id, i, Hand.adresse(hand, Hand.WAHL[i])));
        }
        // Auf die Karten tippen: dieselbe Hand in der App, dort wählen.
        v.setOnClickPendingIntent(R.id.karten, oeffnen(context, id, KNOPF.length, Hand.adresse(hand, null)));
        Intent neu = new Intent(context, TrumpfWidget.class)
                .setAction(AKTION_NEU)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        v.setOnClickPendingIntent(R.id.neu, PendingIntent.getBroadcast(context, code(id, 15), neu,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    private static PendingIntent oeffnen(Context context, int id, int nr, String adresse) {
        // Neue Aufgabe: Eine offene Jass-App zeigt sofort diese Hand.
        Intent i = new Intent(context, StartActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse(adresse))
                .putExtra(EXTRA_WIDGET, id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(context, code(id, nr), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static int code(int id, int nr) { return id * 16 + nr; }

    private static String schluessel(int id) { return "hand_" + id; }

    private static SharedPreferences speicher(Context context) {
        return context.getSharedPreferences(SPEICHER, Context.MODE_PRIVATE);
    }
}
