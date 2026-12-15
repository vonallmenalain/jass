package app.alae.jass;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Random;

import org.junit.Test;

/** Die Hand muss genau so aussehen und im Link stehen wie in der Web-App. */
public class HandTest {
    private static int karte(int farbe, int wert) { return farbe * 9 + wert; }

    private static final int S = 0, H = 1, K = 2, E = 3;
    private static final int W6 = 0, W9 = 3, WB = 5, WK = 7, WA = 8;

    @Test
    public void neueHandHatNeunVerschiedeneKartenSortiert() {
        Random zufall = new Random(7);
        for (int n = 0; n < 500; n++) {
            int[] hand = Hand.neu(zufall);
            assertEquals(9, hand.length);
            boolean[] gesehen = new boolean[36];
            for (int k : hand) {
                assertTrue(k >= 0 && k < 36);
                assertTrue("doppelt: " + k, !gesehen[k]);
                gesehen[k] = true;
            }
            assertArrayEquals(Hand.sortiere(hand), hand);
        }
    }

    @Test
    public void sortiertWieJassEngine() {
        // gleich wie tests/engine.test.js «Hand sortieren»
        int[] hand = {karte(S, W6), karte(H, W9), karte(H, WB), karte(H, WA), karte(K, WA), karte(E, W6), karte(E, WK)};
        int[] erwartet = {karte(S, W6), karte(H, WA), karte(H, WB), karte(H, W9), karte(K, WA), karte(E, WK), karte(E, W6)};
        assertArrayEquals(erwartet, Hand.sortiere(hand));
    }

    @Test
    public void linkWieHandAusText() {
        int[] hand = {0, 5, 12, 17, 20, 26, 31, 33, 35};
        assertEquals("0.5.12.17.20.26.31.33.35", Hand.text(hand));
        assertArrayEquals(hand, Hand.ausText("0.5.12.17.20.26.31.33.35"));
        // gleich wie tests/engine.test.js «Hand aus einem Link»
        String[] falsch = {null, "", "0.5.12", "0.5.12.17.20.26.31.33.36", "0.0.12.17.20.26.31.33.35",
                "0.5.12.17.20.26.31.33.35.1", "0.5.12.17.20.26.31.33.x", "-1.5.12.17.20.26.31.33.35"};
        for (String x : falsch) assertNull(x, Hand.ausText(x));
        assertEquals("https://jass.alae.app/index.html?quick=0.5.12.17.20.26.31.33.35&wahl=T1", Hand.adresse(hand, "T1"));
        assertEquals("https://jass.alae.app/index.html?quick=0.5.12.17.20.26.31.33.35", Hand.adresse(hand, null));
    }

    @Test
    public void namen() {
        assertEquals("Schaufel Sechs", Hand.name(0));
        assertEquals("Herz Bauer", Hand.name(karte(H, WB)));
        assertEquals("Ecke Ass", Hand.name(35));
    }

    @Test
    public void namenDerAnsagen() {
        org.junit.Assert.assertEquals("Herz Trumpf", Hand.wahlName("T1"));
        org.junit.Assert.assertEquals("Undenufe", Hand.wahlName("UNE"));
        org.junit.Assert.assertNull(Hand.wahlName("SLO"));
        org.junit.Assert.assertNull(Hand.wahlName(null));
    }
}
