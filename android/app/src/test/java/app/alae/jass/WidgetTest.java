package app.alae.jass;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assume.assumeTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.os.Bundle;
import android.view.View;
import android.widget.ImageView;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.List;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowAppWidgetManager;

/**
 * Das Widget wie auf dem Startbildschirm: Robolectric baut es aus den
 * RemoteViews auf. Mit echter Android-Grafik entsteht dazu ein Bild
 * (build/widget/*.png), damit man sieht, wie es aussieht.
 */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
public class WidgetTest {
    private static final int[] KNOEPFE = {R.id.w_t0, R.id.w_t1, R.id.w_t2, R.id.w_t3, R.id.w_obe, R.id.w_une};
    private Application app;
    private ShadowAppWidgetManager widgets;
    private Computer.Rechner vorher;

    @Before
    public void vorbereiten() {
        app = RuntimeEnvironment.getApplication();
        widgets = shadowOf(AppWidgetManager.getInstance(app));
        vorher = Computer.rechner;
        // nie die echte Sandbox (gibt es in Robolectric nicht); im Test gleich rechnen
        Computer.rechner = new FesterRechner(FesterRechner.HERZ);
        TrumpfWidget.arbeit = Runnable::run;
    }

    @After
    public void aufraeumen() {
        Computer.rechner = vorher;
    }

    private int neuesWidget() {
        return widgets.createWidget(TrumpfWidget.class, R.layout.widget_trumpf);
    }

    /** Tippt auf eine Ansicht im Widget und stellt den Broadcast zu (wie Android). */
    private Intent tippe(int id, int ansicht) {
        assertTrue(widgets.getViewFor(id).findViewById(ansicht).performClick());
        List<Intent> b = shadowOf(app).getBroadcastIntents();
        Intent i = b.get(b.size() - 1);
        new TrumpfWidget().onReceive(app, i);
        return i;
    }

    private String text(int id) {
        return ((TextView) widgets.getViewFor(id).findViewById(R.id.ergebnis)).getText().toString();
    }

    private boolean sichtbar(int id, int ansicht) {
        return widgets.getViewFor(id).findViewById(ansicht).getVisibility() == View.VISIBLE;
    }

    @Test
    public void zeigtDieGespeicherteHand() {
        int id = neuesWidget();
        int[] hand = TrumpfWidget.hand(app, id);
        View v = widgets.getViewFor(id);
        for (int i = 0; i < 9; i++) {
            ImageView karte = v.findViewById(app.getResources().getIdentifier("k" + i, "id", app.getPackageName()));
            assertEquals(Hand.name(hand[i]), karte.getContentDescription());
        }
        // bleibt, bis man neu mischt
        assertArrayEquals(hand, TrumpfWidget.hand(app, id));
        assertTrue(sichtbar(id, R.id.wahl));
        assertFalse(sichtbar(id, R.id.antwort));
    }

    @Test
    public void wieDerComputerDirektImWidget() {
        Computer.rechner = new FesterRechner(FesterRechner.HERZ);
        int id = neuesWidget();
        String hand = Hand.text(TrumpfWidget.hand(app, id));
        Intent wahl = tippe(id, R.id.w_t1);
        assertEquals(TrumpfWidget.AKTION_WAHL, wahl.getAction());
        assertEquals("T1", wahl.getStringExtra(TrumpfWidget.EXTRA_WAHL));
        // die Knöpfe sind weg, die Antwort steht da
        assertFalse(sichtbar(id, R.id.wahl));
        assertTrue(sichtbar(id, R.id.antwort));
        assertEquals("✓ Wie der Computer: Herz Trumpf\nØ 87 Punkte. Vier Trümpfe mit Buur und Nell. Das ist ein guter Trumpf.", text(id));
        // «Details»: dieselbe Hand mit der Wahl in Jass
        assertTrue(widgets.getViewFor(id).findViewById(R.id.details).performClick());
        Intent start = shadowOf(app).getNextStartedActivity();
        assertEquals(StartActivity.class.getName(), start.getComponent().getClassName());
        assertEquals(Intent.ACTION_VIEW, start.getAction());
        assertEquals("https://jass.alae.app/index.html?quick=" + hand + "&wahl=T1", start.getDataString());
        assertTrue((start.getFlags() & Intent.FLAG_ACTIVITY_NEW_TASK) != 0);
    }

    @Test
    public void andereWahlZeigtDenUnterschied() {
        Computer.rechner = new FesterRechner(FesterRechner.HERZ);
        int id = neuesWidget();
        tippe(id, R.id.w_obe);
        assertEquals("Der Computer: Herz Trumpf – du: Obenabe\nØ 87 statt 80 Punkte. Vier Trümpfe mit Buur und Nell. Das ist ein guter Trumpf.", text(id));
    }

    @Test
    public void jederKnopfWaehltSeineAnsage() {
        Computer.rechner = new FesterRechner(FesterRechner.HERZ);
        for (int i = 0; i < KNOEPFE.length; i++) {
            int id = neuesWidget();
            Intent wahl = tippe(id, KNOEPFE[i]);
            assertEquals(Hand.WAHL[i], wahl.getStringExtra(TrumpfWidget.EXTRA_WAHL));
            assertEquals(id, wahl.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1));
            assertTrue(text(id), text(id).contains(Hand.WAHL_NAME[i]));
        }
    }

    @Test
    public void naechstesBlattRechnetSchonVoraus() {
        FesterRechner rechner = new FesterRechner(FesterRechner.HERZ);
        Computer.rechner = rechner;
        int id = neuesWidget();
        int[] erste = TrumpfWidget.hand(app, id);
        tippe(id, R.id.w_t1);
        assertEquals(1, rechner.aufrufe);

        Intent neu = tippe(id, R.id.naechstes);
        assertEquals(TrumpfWidget.AKTION_NEU, neu.getAction());
        assertFalse(Arrays.equals(erste, TrumpfWidget.hand(app, id)));
        assertTrue(sichtbar(id, R.id.wahl));      // wieder fragen
        assertEquals(2, rechner.aufrufe);          // die neue Hand ist schon gerechnet …
        tippe(id, R.id.w_t3);
        assertEquals(2, rechner.aufrufe);          // … und die Antwort kommt sofort
        assertTrue(text(id), text(id).startsWith("Der Computer: Herz Trumpf – du: Ecke Trumpf"));
    }

    @Test
    public void ohneSandboxFuehrtDetailsInDieApp() {
        Computer.rechner = new FesterRechner(null);
        int id = neuesWidget();
        tippe(id, R.id.w_t2);
        assertEquals("Du: Kreuz Trumpf\nDer Computer kann hier nicht rechnen – «Details» zeigt seine Wahl in Jass.", text(id));
        assertTrue(widgets.getViewFor(id).findViewById(R.id.details).performClick());
        assertTrue(shadowOf(app).getNextStartedActivity().getDataString().endsWith("&wahl=T2"));
    }

    @Test
    public void rechnetNochZeigtDieWahl() {
        // die Rechnung steht hinten an (anderer Thread auf dem Telefon)
        Computer.rechner = new FesterRechner(FesterRechner.HERZ);
        List<Runnable> warten = new java.util.ArrayList<>();
        TrumpfWidget.arbeit = warten::add;
        int id = neuesWidget();
        tippe(id, R.id.w_une);
        assertEquals("Du: Undenufe\nDer Computer rechnet …", text(id));
        for (Runnable r : warten) r.run();
        assertTrue(text(id), text(id).startsWith("Der Computer: Herz Trumpf – du: Undenufe"));
    }

    @Test
    public void rechnungZuAltenKartenZaehltNicht() {
        int id = neuesWidget();
        TrumpfWidget.neueHand(app, id); // noch nicht gerechnet
        Computer.rechner = (context, hand) -> {
            TrumpfWidget.neueHand(context, id); // während des Rechnens neu gemischt
            return FesterRechner.HERZ;
        };
        TrumpfWidget.rechne(app, id);
        assertNull(TrumpfWidget.rechnung(app, id));
    }

    @Test
    public void mitDemEchtenComputer() throws Exception {
        assumeTrue("node fehlt", NodeRechner.vorhanden());
        NodeRechner rechner = new NodeRechner();
        Computer.rechner = rechner;
        int id = neuesWidget();
        tippe(id, R.id.w_t0);
        JSONObject r = TrumpfWidget.rechnung(app, id);
        assertNotNull(r);
        assertEquals(1, rechner.aufrufe);
        assertEquals(6, r.getJSONArray("liste").length());
        assertTrue(r.getInt("n") >= 2400);
        String beste = r.getJSONArray("liste").getJSONObject(0).getString("name");
        assertTrue(text(id), text(id).startsWith(beste.equals("Schaufel Trumpf") ? "✓ Wie der Computer: Schaufel Trumpf" : "Der Computer: " + beste + " – du: Schaufel Trumpf"));
    }

    @Test
    public void wenigPlatzGibtDieKompakteAnsicht() {
        assertFalse(TrumpfWidget.kompakt(0, 0));          // Grösse unbekannt
        assertFalse(TrumpfWidget.kompakt(380, 300));      // 4 × 3
        assertFalse(TrumpfWidget.kompakt(250, 230));
        assertTrue(TrumpfWidget.kompakt(250, 200));
        assertTrue(TrumpfWidget.kompakt(380, 240));       // breit, aber niedrig
        // die kompakte Ansicht hat keinen Titel, aber alle Knöpfe
        int id = neuesWidget();
        Bundle o = new Bundle();
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 190);
        AppWidgetManager.getInstance(app).updateAppWidgetOptions(id, o);
        AppWidgetManager.getInstance(app).updateAppWidget(id, TrumpfWidget.ansicht(app, id, TrumpfWidget.hand(app, id)));
        View v = widgets.getViewFor(id);
        assertNull(v.findViewById(R.id.titel));
        for (int k : new int[] {R.id.w_t0, R.id.w_t3, R.id.w_obe, R.id.w_une, R.id.neu, R.id.karten, R.id.naechstes, R.id.details, R.id.ergebnis}) {
            assertNotNull(v.findViewById(k));
        }
    }

    @Test
    public void bild() throws Exception {
        String ordner = System.getProperty("widget.bild");
        if (ordner == null) return;
        new File(ordner).mkdirs();
        Computer.rechner = new FesterRechner(FesterRechner.HERZ);
        int id = neuesWidget();
        // dieselbe Hand wie in der Vorschau (layout/widget_trumpf.xml)
        int[] hand = {7, 17, 14, 13, 12, 26, 19, 33, 27};
        AppWidgetManager.getInstance(app).updateAppWidget(id, TrumpfWidget.ansicht(app, id, hand));
        // 4 × 3 Felder auf einem gewöhnlichen Telefon
        speichere(groesse(id, hand, 380, 300), 380, 300, new File(ordner, "widget-4x3.png"), true);
        // Vorschau für die Widget-Auswahl (ältere Android-Versionen)
        speichere(groesse(id, hand, 330, 250), 330, 250, new File(ordner, "widget_vorschau.png"), false);
        // wenig Platz: kompakt, ohne Titel
        speichere(groesse(id, hand, 250, 190), 250, 190, new File(ordner, "widget-klein.png"), true);
        speichere(groesse(id, hand, 380, 220), 380, 220, new File(ordner, "widget-breit-niedrig.png"), true);
        // nach der Wahl: die Antwort im Widget (gleich wie der Computer / anders / rechnet noch)
        String text = Hand.text(hand);
        app.getSharedPreferences("trumpf_widget", 0).edit().putString("hand_" + id, text).commit();
        TrumpfWidget.rechne(app, id);
        TrumpfWidget.waehle(app, id, "T1");
        speichere(groesse(id, hand, 380, 300), 380, 300, new File(ordner, "widget-antwort-4x3.png"), true);
        speichere(groesse(id, hand, 380, 220), 380, 220, new File(ordner, "widget-antwort-breit-niedrig.png"), true);
        TrumpfWidget.waehle(app, id, "OBE");
        speichere(groesse(id, hand, 250, 190), 250, 190, new File(ordner, "widget-antwort-klein.png"), true);
        speichere(groesse(id, hand, 380, 220), 380, 220, new File(ordner, "widget-antwort-anders.png"), true);
        app.getSharedPreferences("trumpf_widget", 0).edit().remove("computer_" + id).commit();
        speichere(groesse(id, hand, 380, 220), 380, 220, new File(ordner, "widget-rechnet.png"), true);
        // der längste Grund, im kleinsten Widget
        Computer.rechner = new FesterRechner(FesterRechner.LANG);
        TrumpfWidget.rechne(app, id);
        speichere(groesse(id, hand, 250, 190), 250, 190, new File(ordner, "widget-antwort-lang-klein.png"), true);
    }

    private View groesse(int id, int[] hand, int breiteDp, int hoeheDp) {
        Bundle o = new Bundle();
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, breiteDp);
        o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, hoeheDp);
        AppWidgetManager.getInstance(app).updateAppWidgetOptions(id, o);
        AppWidgetManager.getInstance(app).updateAppWidget(id, TrumpfWidget.ansicht(app, id, hand));
        return widgets.getViewFor(id);
    }

    private void speichere(View v, int breiteDp, int hoeheDp, File datei, boolean mitHintergrund) throws Exception {
        float d = app.getResources().getDisplayMetrics().density;
        int rand = mitHintergrund ? Math.round(16 * d) : 0;
        int w = Math.round(breiteDp * d), h = Math.round(hoeheDp * d);
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, h);
        Bitmap bild = Bitmap.createBitmap(w + 2 * rand, h + 2 * rand, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bild);
        if (mitHintergrund) {
            // etwas wie ein Hintergrundbild
            Paint p = new Paint();
            p.setShader(new LinearGradient(0, 0, bild.getWidth(), bild.getHeight(), 0xff3b2a5e, 0xff1f4e5a, Shader.TileMode.CLAMP));
            c.drawRect(0, 0, bild.getWidth(), bild.getHeight(), p);
        }
        c.translate(rand, rand);
        v.draw(c);
        try (FileOutputStream aus = new FileOutputStream(datei)) {
            bild.compress(Bitmap.CompressFormat.PNG, 100, aus);
        }
    }
}
