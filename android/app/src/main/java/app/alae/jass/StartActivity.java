package app.alae.jass;

import android.appwidget.AppWidgetManager;
import android.os.Bundle;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Öffnet Jass als Trusted Web Activity. Kommt der Aufruf aus dem Widget, ist
 * die Hand dort gespielt: Das Widget bekommt gleich neue Karten, damit beim
 * Zurückkommen eine neue Frage wartet. Die Seite selbst zeigt die Analyse.
 */
public class StartActivity extends LauncherActivity {
    @Override
    protected void onCreate(Bundle zustand) {
        int widget = getIntent().getIntExtra(TrumpfWidget.EXTRA_WIDGET, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (zustand == null && widget != AppWidgetManager.INVALID_APPWIDGET_ID) {
            getIntent().removeExtra(TrumpfWidget.EXTRA_WIDGET);
            TrumpfWidget.neueHand(this, widget);
        }
        super.onCreate(zustand);
    }
}
