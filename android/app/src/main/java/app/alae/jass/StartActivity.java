package app.alae.jass;

import android.appwidget.AppWidgetManager;
import android.os.Bundle;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsCallback;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Öffnet Jass als Trusted Web Activity. Kommt der Aufruf aus dem Widget, ist
 * die Hand dort gespielt: Das Widget bekommt gleich neue Karten, damit beim
 * Zurückkommen eine neue Frage wartet. Die Seite selbst zeigt die Analyse.
 */
public class StartActivity extends LauncherActivity {
    private static final String TAG = "Jass";

    @Override
    protected void onCreate(Bundle zustand) {
        int widget = getIntent().getIntExtra(TrumpfWidget.EXTRA_WIDGET, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (zustand == null && widget != AppWidgetManager.INVALID_APPWIDGET_ID) {
            getIntent().removeExtra(TrumpfWidget.EXTRA_WIDGET);
            try {
                TrumpfWidget.neueHand(this, widget);
            } catch (RuntimeException e) {
                // neue Karten sind nett, aber kein Grund, die App nicht zu öffnen
                Log.w(TAG, "Widget nicht neu gemischt", e);
            }
        }
        super.onCreate(zustand);
    }

    /**
     * Chrome meldet Verstösse gegen die TWA-Qualitätsregeln (Seite mit 404,
     * offline nicht erreichbar, Digital Asset Links nicht bestätigt). Der
     * QualityEnforcer der Bibliothek lässt die App dann absichtlich abstürzen.
     * Hier nur protokollieren: Chrome zeigt die Seite trotzdem – notfalls mit
     * Adressleiste, was man sieht und beheben kann.
     */
    @Override
    protected CustomTabsCallback getCustomTabsCallback() {
        return new CustomTabsCallback() {
            @Nullable
            @Override
            public Bundle extraCallbackWithResult(@NonNull String name, @Nullable Bundle args) {
                String grund = args != null ? args.getString("crash_reason") : null;
                if (grund != null) Log.w(TAG, "Chrome meldet: " + grund);
                return null;
            }
        };
    }
}
