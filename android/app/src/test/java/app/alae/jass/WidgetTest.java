package app.alae.jass;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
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

import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;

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
    private Application app;
    private ShadowAppWidgetManager widgets;

    @Before
    public void vorbereiten() {
        app = RuntimeEnvironment.getApplication();
        widgets = shadowOf(AppWidgetManager.getInstance(app));
    }

    private int neuesWidget() {
        return widgets.createWidget(TrumpfWidget.class, R.layout.widget_trumpf);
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
        // bleibt, bis man wählt oder neu mischt
        assertArrayEquals(hand, TrumpfWidget.hand(app, id));
    }

    @Test
    public void knopfOeffnetDieAppMitHandUndWahl() {
        int id = neuesWidget();
        String hand = Hand.text(TrumpfWidget.hand(app, id));
        String[] wahl = Hand.WAHL;
        int[] knoepfe = {R.id.w_t0, R.id.w_t1, R.id.w_t2, R.id.w_t3, R.id.w_obe, R.id.w_une};
        for (int i = 0; i < knoepfe.length; i++) {
            assertTrue(widgets.getViewFor(id).findViewById(knoepfe[i]).performClick());
            Intent start = shadowOf(app).getNextStartedActivity();
            assertNotNull(wahl[i], start);
            assertEquals(StartActivity.class.getName(), start.getComponent().getClassName());
            assertEquals(Intent.ACTION_VIEW, start.getAction());
            assertEquals("https://jass.alae.app/index.html?quick=" + hand + "&wahl=" + wahl[i], start.getDataString());
            assertEquals(id, start.getIntExtra(TrumpfWidget.EXTRA_WIDGET, -1));
            assertTrue((start.getFlags() & Intent.FLAG_ACTIVITY_NEW_TASK) != 0);
        }
        // auf die Karten: dieselbe Hand, ohne Wahl
        assertTrue(widgets.getViewFor(id).findViewById(R.id.karten).performClick());
        assertEquals("https://jass.alae.app/index.html?quick=" + hand, shadowOf(app).getNextStartedActivity().getDataString());
    }

    @Test
    public void nachDerWahlUndMitNeuGibtEsNeueKarten() {
        int id = neuesWidget();
        int[] vorher = TrumpfWidget.hand(app, id);
        TrumpfWidget.neueHand(app, id); // das macht StartActivity, wenn sie vom Widget kommt
        int[] nachWahl = TrumpfWidget.hand(app, id);
        assertFalse(Arrays.equals(vorher, nachWahl));
        assertEquals(Hand.name(nachWahl[0]), widgets.getViewFor(id).findViewById(R.id.k0).getContentDescription());

        // Knopf «Neue Karten»
        assertTrue(widgets.getViewFor(id).findViewById(R.id.neu).performClick());
        Intent neu = shadowOf(app).getBroadcastIntents().get(shadowOf(app).getBroadcastIntents().size() - 1);
        assertEquals(TrumpfWidget.AKTION_NEU, neu.getAction());
        new TrumpfWidget().onReceive(app, neu);
        assertFalse(Arrays.equals(nachWahl, TrumpfWidget.hand(app, id)));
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
        assertEquals(null, v.findViewById(R.id.titel));
        for (int k : new int[] {R.id.w_t0, R.id.w_t3, R.id.w_obe, R.id.w_une, R.id.neu, R.id.karten}) assertNotNull(v.findViewById(k));
    }

    @Test
    public void bild() throws Exception {
        String ordner = System.getProperty("widget.bild");
        if (ordner == null) return;
        new File(ordner).mkdirs();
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
