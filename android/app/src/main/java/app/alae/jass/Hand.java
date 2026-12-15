package app.alae.jass;

import java.util.Random;

/**
 * Neun Karten für «Was trumpfst du?» – gleich codiert wie in jass-engine.js:
 * Karte = Farbe × 9 + Wert, Farben Schaufel, Herz, Kreuz, Ecke, Werte 6 … Ass.
 */
final class Hand {
    static final String SEITE = "https://jass.alae.app/index.html";

    /** Ansagen der Knöpfe im Widget, wie JassEngine.MODI. */
    static final String[] WAHL = {"T0", "T1", "T2", "T3", "OBE", "UNE"};
    /** wie JassEngine.MODI[…].lang */
    static final String[] WAHL_NAME = {"Schaufel Trumpf", "Herz Trumpf", "Kreuz Trumpf", "Ecke Trumpf", "Obenabe", "Undenufe"};

    private static final String[] FARBEN = {"Schaufel", "Herz", "Kreuz", "Ecke"};
    private static final String[] WERTE = {"Sechs", "Sieben", "Acht", "Neun", "Zehn", "Bauer", "Dame", "König", "Ass"};

    private Hand() {}

    static int farbe(int karte) { return karte / 9; }

    static int wert(int karte) { return karte % 9; }

    /** Name einer Ansage (T1 → Herz Trumpf), null wenn unbekannt. */
    static String wahlName(String code) {
        for (int i = 0; i < WAHL.length; i++) if (WAHL[i].equals(code)) return WAHL_NAME[i];
        return null;
    }

    static String name(int karte) { return FARBEN[farbe(karte)] + " " + WERTE[wert(karte)]; }

    /** Neun zufällige Karten aus den 36, sortiert wie auf der Startseite. */
    static int[] neu(Random zufall) {
        int[] deck = new int[36];
        for (int i = 0; i < 36; i++) deck[i] = i;
        for (int i = 35; i > 0; i--) {
            int j = zufall.nextInt(i + 1);
            int t = deck[i];
            deck[i] = deck[j];
            deck[j] = t;
        }
        int[] hand = new int[9];
        System.arraycopy(deck, 0, hand, 0, 9);
        return sortiere(hand);
    }

    /** Wie JassEngine.sortiereHand: nach Farbe, in der Farbe die höchste zuerst. */
    static int[] sortiere(int[] hand) {
        Integer[] h = new Integer[hand.length];
        for (int i = 0; i < hand.length; i++) h[i] = hand[i];
        java.util.Arrays.sort(h, (a, b) -> farbe(a) != farbe(b) ? farbe(a) - farbe(b) : wert(b) - wert(a));
        int[] aus = new int[h.length];
        for (int i = 0; i < h.length; i++) aus[i] = h[i];
        return aus;
    }

    /** «3.14.22…» – so steht die Hand im Link und im Speicher. */
    static String text(int[] hand) {
        StringBuilder s = new StringBuilder();
        for (int k : hand) {
            if (s.length() > 0) s.append('.');
            s.append(k);
        }
        return s.toString();
    }

    /** Genau neun verschiedene Karten, sonst null (wie JassEngine.handAusText). */
    static int[] ausText(String text) {
        if (text == null || !text.matches("\\d{1,2}(\\.\\d{1,2}){8}")) return null;
        String[] teile = text.split("\\.");
        int[] hand = new int[9];
        boolean[] gesehen = new boolean[36];
        for (int i = 0; i < 9; i++) {
            int k = Integer.parseInt(teile[i]);
            if (k > 35 || gesehen[k]) return null;
            gesehen[k] = true;
            hand[i] = k;
        }
        return hand;
    }

    /** Startseite mit dieser Hand; mit Wahl gleich die Antwort des Computers. */
    static String adresse(int[] hand, String wahl) {
        return SEITE + "?quick=" + text(hand) + (wahl != null ? "&wahl=" + wahl : "");
    }
}
