package app.alae.jass;

import android.content.Context;

/** Gibt immer dieselbe Antwort (oder einen Fehler) – für Ansichten und Bilder. */
final class FesterRechner implements Computer.Rechner {
    static final String HERZ = "{\"liste\":["
            + "{\"c\":\"T1\",\"p\":87.4,\"name\":\"Herz Trumpf\"},{\"c\":\"OBE\",\"p\":79.6,\"name\":\"Obenabe\"},"
            + "{\"c\":\"T3\",\"p\":71,\"name\":\"Ecke Trumpf\"},{\"c\":\"UNE\",\"p\":66.2,\"name\":\"Undenufe\"},"
            + "{\"c\":\"T0\",\"p\":60.1,\"name\":\"Schaufel Trumpf\"},{\"c\":\"T2\",\"p\":58,\"name\":\"Kreuz Trumpf\"}],"
            + "\"grund\":\"Vier Trümpfe mit Buur und Nell. Das ist ein guter Trumpf.\",\"n\":2400}";

    /** die längste Faustregel (137 Zeichen) – passt der Text auch im kleinen Widget? */
    static final String LANG = HERZ.replace("Vier Trümpfe mit Buur und Nell. Das ist ein guter Trumpf.",
            "Vier Trümpfe mit Trumpf-Ass. Dazu ein Ass in einer anderen Farbe. Ohne Buur und Nell ist ein Trumpf gefährlich – die Gegner stechen dich.");

    final String antwort;
    int aufrufe;

    FesterRechner(String antwort) { this.antwort = antwort; }

    @Override
    public String rechne(Context context, int[] hand) {
        aufrufe++;
        if (antwort == null) throw new UnsupportedOperationException("keine Sandbox");
        return antwort;
    }
}
