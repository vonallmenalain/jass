package app.alae.jass;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONException;
import org.json.JSONObject;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

/**
 * Widget «Was trumpfst du?» – Quick Trumpf von der Startseite auf dem
 * Android-Startbildschirm. Neun Karten, sechs Knöpfe (vier Farben, Obenabe,
 * Undenufe). Ein Knopf zeigt gleich im Widget, was der Computer angesagt
 * hätte (Computer.java), mit «Nächstes Blatt» für neue Karten und «Details»
 * für die ganze Auswertung in Jass (index.html?quick=…&wahl=…).
 *
 * Der Computer rechnet jede neue Hand gleich im Hintergrund – meist steht die
 * Antwort schon bereit, wenn man wählt. Gespeichert pro Widget: die Hand,
 * die Wahl (fehlt, solange gefragt wird) und die Rechnung zur Hand.
 */
public class TrumpfWidget extends AppWidgetProvider {
    static final String AKTION_NEU = "app.alae.jass.NEUE_KARTEN";
    static final String AKTION_WAHL = "app.alae.jass.WAHL";
    static final String EXTRA_WAHL = "app.alae.jass.WAHL";
    private static final String SPEICHER = "trumpf_widget";
    private static final String TAG = "Jass";

    /** Eine Rechnung nach der anderen (es gibt nur eine Sandbox); in Tests direkt. */
    static Executor arbeit = Executors.newSingleThreadExecutor();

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
        List<Integer> offen = new ArrayList<>();
        for (int id : widgets) {
            manager.updateAppWidget(id, ansicht(context, id, hand(context, id)));
            if (rechnung(context, id) == null) offen.add(id);
        }
        rechneImHintergrund(context, offen);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle optionen) {
        // grösser oder kleiner gezogen: vielleicht passt jetzt die andere Ansicht
        manager.updateAppWidget(id, ansicht(context, id, hand(context, id)));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String aktion = intent.getAction();
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (AKTION_NEU.equals(aktion) || AKTION_WAHL.equals(aktion)) {
            if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return;
            if (AKTION_NEU.equals(aktion)) neueHand(context, id);
            else waehle(context, id, intent.getStringExtra(EXTRA_WAHL));
            if (rechnung(context, id) == null) rechneImHintergrund(context, Collections.singletonList(id));
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onDeleted(Context context, int[] widgets) {
        SharedPreferences.Editor e = speicher(context).edit();
        for (int id : widgets) e.remove(schluessel(id)).remove(wahlSchluessel(id)).remove(rechnungSchluessel(id));
        e.apply();
    }

    /** Neue Karten für dieses Widget, gleich anzeigen (wieder mit Knöpfen). */
    static void neueHand(Context context, int id) {
        int[] hand = Hand.neu(new SecureRandom());
        speicher(context).edit()
                .putString(schluessel(id), Hand.text(hand))
                .remove(wahlSchluessel(id))
                .remove(rechnungSchluessel(id))
                .apply();
        AppWidgetManager.getInstance(context).updateAppWidget(id, ansicht(context, id, hand));
    }

    /** Trumpf gewählt: die Antwort des Computers zeigen (oder dass er rechnet). */
    static void waehle(Context context, int id, String wahl) {
        if (Hand.wahlName(wahl) == null) return;
        speicher(context).edit().putString(wahlSchluessel(id), wahl).apply();
        AppWidgetManager.getInstance(context).updateAppWidget(id, ansicht(context, id, hand(context, id)));
    }

    /** Die Karten dieses Widgets (beim ersten Mal neue). */
    static int[] hand(Context context, int id) {
        int[] hand = Hand.ausText(speicher(context).getString(schluessel(id), null));
        if (hand != null) return hand;
        hand = Hand.neu(new SecureRandom());
        speicher(context).edit().putString(schluessel(id), Hand.text(hand)).apply();
        return hand;
    }

    /** Was der Computer zur aktuellen Hand gerechnet hat – null, solange nichts da ist. */
    static JSONObject rechnung(Context context, int id) {
        String text = speicher(context).getString(rechnungSchluessel(id), null);
        if (text == null) return null;
        try {
            JSONObject r = new JSONObject(text);
            return Hand.text(hand(context, id)).equals(r.optString("hand")) ? r : null;
        } catch (JSONException e) {
            return null;
        }
    }

    /**
     * Rechnet im Hintergrund, was noch fehlt. Der Empfänger bleibt dafür offen
     * (goAsync), sonst darf Android den Prozess beenden, bevor es fertig ist.
     */
    private void rechneImHintergrund(Context context, List<Integer> widgets) {
        if (widgets.isEmpty()) return;
        Context app = context.getApplicationContext();
        BroadcastReceiver.PendingResult offen = goAsync();
        arbeit.execute(() -> {
            try {
                for (int id : widgets) rechne(app, id);
            } finally {
                if (offen != null) offen.finish();
            }
        });
    }

    /** Rechnet die Hand dieses Widgets (falls noch nötig) und zeigt das Ergebnis. */
    static void rechne(Context context, int id) {
        int[] hand = hand(context, id);
        String text = Hand.text(hand);
        if (rechnung(context, id) == null) {
            JSONObject r;
            try {
                r = new JSONObject(Computer.rechner.rechne(context, hand));
                Computer.Antwort.aus(r); // vollständig?
            } catch (Exception e) {
                Log.w(TAG, "Der Computer konnte nicht rechnen", e);
                r = new JSONObject();
                try { r.put("fehler", String.valueOf(e)); } catch (JSONException ignored) { }
            }
            // Inzwischen neue Karten? Dann gilt die Rechnung nicht mehr.
            if (!text.equals(Hand.text(hand(context, id)))) return;
            try { r.put("hand", text); } catch (JSONException ignored) { }
            speicher(context).edit().putString(rechnungSchluessel(id), r.toString()).apply();
        }
        AppWidgetManager.getInstance(context).updateAppWidget(id, ansicht(context, id, hand));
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
        String wahl = speicher(context).getString(wahlSchluessel(id), null);
        if (Hand.wahlName(wahl) == null) wahl = null;
        // neue Karten: oben das Symbol, nach der Antwort «Nächstes Blatt»
        PendingIntent neu = PendingIntent.getBroadcast(context, code(id, 15),
                new Intent(context, TrumpfWidget.class).setAction(AKTION_NEU).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.neu, neu);
        v.setViewVisibility(R.id.wahl, wahl == null ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.antwort, wahl == null ? View.GONE : View.VISIBLE);
        if (wahl == null) {
            for (int i = 0; i < KNOPF.length; i++) {
                Intent w = new Intent(context, TrumpfWidget.class)
                        .setAction(AKTION_WAHL)
                        .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                        .putExtra(EXTRA_WAHL, Hand.WAHL[i]);
                v.setOnClickPendingIntent(KNOPF[i], PendingIntent.getBroadcast(context, code(id, i), w,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            }
            // Auf die Karten tippen: dieselbe Hand in Jass, dort wählen.
            v.setOnClickPendingIntent(R.id.karten, oeffnen(context, id, 6, Hand.adresse(hand, null)));
            return v;
        }
        // Gewählt: die Antwort des Computers. «Details» (und die Karten, der
        // Text) öffnen Jass mit Hand und Wahl – dort alle Ansagen mit Punkten.
        PendingIntent details = oeffnen(context, id, 7, Hand.adresse(hand, wahl));
        v.setOnClickPendingIntent(R.id.details, details);
        v.setOnClickPendingIntent(R.id.ergebnis, details);
        v.setOnClickPendingIntent(R.id.karten, details);
        v.setOnClickPendingIntent(R.id.naechstes, neu);
        int leise = context.getColor(R.color.leise), richtig = context.getColor(R.color.richtig);
        JSONObject r = rechnung(context, id);
        CharSequence text;
        try {
            text = r == null || r.has("fehler")
                    ? Computer.wartet(Hand.wahlName(wahl), r != null, leise)
                    : Computer.Antwort.aus(r).text(wahl, leise, richtig);
        } catch (JSONException e) {
            text = Computer.wartet(Hand.wahlName(wahl), true, leise);
        }
        v.setTextViewText(R.id.ergebnis, text);
        v.setContentDescription(R.id.ergebnis, text.toString());
        return v;
    }

    private static PendingIntent oeffnen(Context context, int id, int nr, String adresse) {
        // Neue Aufgabe: Eine offene Jass-App zeigt sofort diese Hand.
        Intent i = new Intent(context, StartActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse(adresse))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(context, code(id, nr), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static int code(int id, int nr) { return id * 16 + nr; }

    private static String schluessel(int id) { return "hand_" + id; }

    private static String wahlSchluessel(int id) { return "wahl_" + id; }

    private static String rechnungSchluessel(int id) { return "computer_" + id; }

    private static SharedPreferences speicher(Context context) {
        return context.getSharedPreferences(SPEICHER, Context.MODE_PRIVATE);
    }
}
