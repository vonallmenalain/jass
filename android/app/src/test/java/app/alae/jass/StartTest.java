package app.alae.jass;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Looper;

import androidx.core.content.FileProvider;

import java.io.File;
import java.util.Arrays;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAppWidgetManager;

/**
 * Die App starten – vom Widget und vom Symbol aus. Die Paketverwaltung ist
 * dabei so streng wie auf dem Telefon (StrengerePaketverwaltung).
 */
@RunWith(RobolectricTestRunner.class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi", shadows = StrengerePaketverwaltung.class)
public class StartTest {
    private Application app;
    private ShadowAppWidgetManager widgets;

    @Before
    public void vorbereiten() {
        app = RuntimeEnvironment.getApplication();
        widgets = shadowOf(AppWidgetManager.getInstance(app));
    }

    @Test
    public void vomWidgetOhneAbsturz() {
        int id = widgets.createWidget(TrumpfWidget.class, R.layout.widget_trumpf);
        int[] vorher = TrumpfWidget.hand(app, id);
        // genau der Intent, den der Knopf «Herz Trumpf» schickt
        assertTrue(widgets.getViewFor(id).findViewById(R.id.w_t1).performClick());
        Intent start = shadowOf(app).getNextStartedActivity();
        assertNotNull(start);

        ActivityController<StartActivity> a = Robolectric.buildActivity(StartActivity.class, start).setup();
        // die Hand ist gespielt: im Widget liegen neue Karten
        assertFalse(Arrays.equals(vorher, TrumpfWidget.hand(app, id)));
        assertFalse(a.get().getIntent().hasExtra(TrumpfWidget.EXTRA_WIDGET));
        a.pause().stop().destroy();
    }

    @Test
    public void vomSymbolOhneAbsturz() {
        Intent start = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .setClass(app, StartActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ActivityController<StartActivity> a = Robolectric.buildActivity(StartActivity.class, start).setup();
        a.pause().stop().destroy();
    }

    @Test
    public void qualitaetsmeldungVonChromeLaesstDieAppLeben() {
        ActivityController<StartActivity> a = Robolectric.buildActivity(StartActivity.class,
                new Intent(app, StartActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)).setup();
        Bundle meldung = new Bundle();
        meldung.putString("crash_reason", "Digital Asset Links verification failed on https://jass.alae.app");
        a.get().getCustomTabsCallback().extraCallbackWithResult("quality_enforcement.crash", meldung);
        // der QualityEnforcer der Bibliothek würfe hier eine RuntimeException
        shadowOf(Looper.getMainLooper()).idle();
        a.pause().stop().destroy();
    }

    @Test
    public void startbildKannAnChromeGehen() {
        // So gibt die App das Startbild an Chrome weiter (SplashImageTransferTask).
        File bild = new File(new File(app.getFilesDir(), "twa_splash"), "splash_image.png");
        Uri uri = FileProvider.getUriForFile(app, app.getString(R.string.datei_anbieter), bild);
        assertEquals("content", uri.getScheme());
        assertEquals(app.getString(R.string.datei_anbieter), uri.getAuthority());
    }
}
