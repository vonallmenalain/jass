package app.alae.jass;

import android.content.Context;
import android.graphics.Typeface;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;

import androidx.javascriptengine.JavaScriptIsolate;
import androidx.javascriptengine.JavaScriptSandbox;

import com.google.common.util.concurrent.ListenableFuture;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

/**
 * Was der Computer zu einer Hand angesagt hätte – im Widget, ohne die App zu
 * öffnen. Gerechnet wird mit denselben Dateien wie auf der Website
 * (jass-engine.js, jass-bot.js und src/main/js/widget-rechnung.js, vom Build
 * unter assets/widget/ abgelegt), in der JavaScript-Sandbox von Android
 * System WebView. Wo es die nicht gibt, zeigt «Details» die Antwort in Jass.
 */
final class Computer {
    private Computer() { }

    /** Rechnet eine Hand und gibt das JSON von widgetRechnung() zurück. */
    interface Rechner {
        String rechne(Context context, int[] hand) throws Exception;
    }

    /** In Tests durch einen Rechner ohne Sandbox ersetzt. */
    static Rechner rechner = new Sandbox();

    static final String[] SKRIPTE = {"widget/jass-engine.js", "widget/jass-bot.js", "widget/widget-rechnung.js"};

    /** Android System WebView rechnet – getrennt von der App, ohne Fenster. */
    static final class Sandbox implements Rechner {
        @Override
        public String rechne(Context context, int[] hand) throws Exception {
            if (!JavaScriptSandbox.isSupported()) {
                throw new UnsupportedOperationException("JavaScriptSandbox fehlt (Android System WebView zu alt)");
            }
            ListenableFuture<JavaScriptSandbox> verbindung = JavaScriptSandbox.createConnectedInstanceAsync(context.getApplicationContext());
            JavaScriptSandbox verbunden;
            try {
                verbunden = verbindung.get(10, TimeUnit.SECONDS);
            } catch (Exception e) {
                // sonst bleibt die Verbindung hängen und die nächste Rechnung
                // scheitert mit «Binding to already bound service»
                verbindung.cancel(true);
                throw e;
            }
            try (JavaScriptSandbox sandbox = verbunden;
                 JavaScriptIsolate isolate = sandbox.createIsolate()) {
                for (String datei : SKRIPTE) {
                    isolate.evaluateJavaScriptAsync(lies(context, datei)).get(10, TimeUnit.SECONDS);
                }
                // widget-rechnung.js hört nach 15 s von selbst auf
                return isolate.evaluateJavaScriptAsync(aufruf(hand)).get(25, TimeUnit.SECONDS);
            }
        }
    }

    static String aufruf(int[] hand) {
        StringBuilder s = new StringBuilder("widgetRechnung([");
        for (int i = 0; i < hand.length; i++) s.append(i == 0 ? "" : ",").append(hand[i]);
        return s.append("])").toString();
    }

    static String lies(Context context, String datei) throws IOException {
        try (InputStream ein = context.getAssets().open(datei)) {
            ByteArrayOutputStream aus = new ByteArrayOutputStream();
            byte[] puffer = new byte[16384];
            for (int n; (n = ein.read(puffer)) > 0; ) aus.write(puffer, 0, n);
            return new String(aus.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    /** Die Ansagen nach Punkten (die beste zuerst) und der Grund zur besten. */
    static final class Antwort {
        final String[] codes;
        final double[] punkte;
        final String[] namen;
        final String grund;

        private Antwort(String[] codes, double[] punkte, String[] namen, String grund) {
            this.codes = codes;
            this.punkte = punkte;
            this.namen = namen;
            this.grund = grund;
        }

        static Antwort aus(JSONObject o) throws JSONException {
            JSONArray liste = o.getJSONArray("liste");
            if (liste.length() == 0) throw new JSONException("leere Liste");
            int n = liste.length();
            String[] codes = new String[n], namen = new String[n];
            double[] punkte = new double[n];
            for (int i = 0; i < n; i++) {
                JSONObject x = liste.getJSONObject(i);
                codes[i] = x.getString("c");
                punkte[i] = x.getDouble("p");
                namen[i] = x.getString("name");
            }
            return new Antwort(codes, punkte, namen, o.optString("grund", ""));
        }

        String beste() { return codes[0]; }

        private int index(String code) {
            for (int i = 0; i < codes.length; i++) if (codes[i].equals(code)) return i;
            return 0;
        }

        /**
         * Der Text im Widget – kurz, wie Quick Trumpf auf der Startseite:
         * «✓ Wie der Computer: Herz Trumpf» + «Ø 87 Punkte.» oder
         * «Der Computer: Obenabe – du: Herz Trumpf» + «Ø 95 statt 80 Punkte.»,
         * dahinter die Faustregel zur Wahl des Computers.
         */
        CharSequence text(String wahl, int farbeLeise, int farbeRichtig) {
            int b = 0, m = index(wahl);
            SpannableStringBuilder s = new SpannableStringBuilder();
            String zahl;
            if (m == b) {
                fett(s, "✓ Wie der Computer: " + namen[b]);
                s.setSpan(new ForegroundColorSpan(farbeRichtig), 0, 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                zahl = "Ø " + Math.round(punkte[b]) + " Punkte.";
            } else {
                fett(s, "Der Computer: " + namen[b]);
                s.append(" – du: ").append(namen[m]);
                zahl = "Ø " + Math.round(punkte[b]) + " statt " + Math.round(punkte[m]) + " Punkte.";
            }
            leise(s, "\n" + zahl + (grund.isEmpty() ? "" : " " + grund), farbeLeise);
            return s;
        }
    }

    /** Solange der Computer rechnet – oder wenn er hier nicht rechnen kann. */
    static CharSequence wartet(String wahlName, boolean fehler, int farbeLeise) {
        SpannableStringBuilder s = new SpannableStringBuilder();
        fett(s, "Du: " + wahlName);
        leise(s, fehler
                ? "\nDer Computer kann hier nicht rechnen – «Details» zeigt seine Wahl in Jass."
                : "\nDer Computer rechnet …", farbeLeise);
        return s;
    }

    private static void fett(SpannableStringBuilder s, String text) {
        int a = s.length();
        s.append(text);
        s.setSpan(new StyleSpan(Typeface.BOLD), a, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }

    private static void leise(SpannableStringBuilder s, String text, int farbe) {
        int a = s.length();
        s.append(text);
        s.setSpan(new ForegroundColorSpan(farbe), a, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }
}
