package app.alae.jass;

import android.content.Context;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.TimeUnit;

/**
 * Rechnet wie die Sandbox auf dem Telefon, nur mit Node: die drei Skripte aus
 * den Assets der App nacheinander in einem leeren JavaScript-Kontext, dann
 * genau der Aufruf von Computer.aufruf(). So prüfen die Tests die ganze
 * Kette Java → JavaScript → Antwort im Widget, ohne Android System WebView.
 */
final class NodeRechner implements Computer.Rechner {
    int aufrufe;

    static boolean vorhanden() {
        try {
            Process p = new ProcessBuilder("node", "--version").redirectErrorStream(true).start();
            p.getInputStream().readAllBytes();
            return p.waitFor(20, TimeUnit.SECONDS) && p.exitValue() == 0;
        } catch (IOException | InterruptedException e) {
            return false;
        }
    }

    @Override
    public String rechne(Context context, int[] hand) throws Exception {
        aufrufe++;
        File ordner = Files.createTempDirectory("widget").toFile();
        StringBuilder js = new StringBuilder("const vm = require('vm'), fs = require('fs'); const ctx = vm.createContext({});\n");
        for (String datei : Computer.SKRIPTE) {
            File f = new File(ordner, new File(datei).getName());
            Files.write(f.toPath(), Computer.lies(context, datei).getBytes(StandardCharsets.UTF_8));
            js.append("vm.runInContext(fs.readFileSync(").append(text(f.getAbsolutePath())).append(", 'utf8'), ctx);\n");
        }
        js.append("process.stdout.write(String(vm.runInContext(").append(text(Computer.aufruf(hand))).append(", ctx)));\n");
        Process p = new ProcessBuilder("node", "-e", js.toString()).redirectErrorStream(false).start();
        String aus = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        String fehler = new String(p.getErrorStream().readAllBytes(), StandardCharsets.UTF_8);
        if (!p.waitFor(60, TimeUnit.SECONDS) || p.exitValue() != 0) throw new IllegalStateException("node: " + fehler);
        return aus;
    }

    private static String text(String s) {
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'";
    }
}
