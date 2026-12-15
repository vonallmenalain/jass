package app.alae.jass;

import android.os.Bundle;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsCallback;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Öffnet Jass als Trusted Web Activity – vom App-Symbol «Jass Widget» und von
 * «Details» im Widget (dann mit index.html?quick=…&wahl=…).
 */
public class StartActivity extends LauncherActivity {
    private static final String TAG = "Jass";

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
