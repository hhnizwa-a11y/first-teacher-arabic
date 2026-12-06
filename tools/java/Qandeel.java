/*
 * القنديل الحي — نسخة سطح المكتب (Java Swing)
 * القنديل نفسه من صورة الموقع (assets/lamp-java.png، يصنعها tools/lamp_layers.py)
 * واللهب يُرسم حيًّا كما في الموقع:
 *   نقرة على القنديل: إشعال / إطفاء          العجلة: رفع الفتيل وخفضه
 *   حرّك المؤشر قرب اللهب فيميل عنه، ومرّره بسرعة فوقه فينطفئ
 *
 * التشغيل (يحتاج JDK 17 أو أحدث):
 *   java tools/java/Qandeel.java              من مجلد الموقع (يقرأ assets/lamp-java.png و lamp-java-off.png)
 *   أو: javac Qandeel.java && java Qandeel <مسار lamp-java.png>
 */
import javax.imageio.ImageIO;
import javax.swing.*;
import java.awt.*;
import java.awt.event.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.File;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Random;

public class Qandeel extends JPanel {
    // نقاط اللهب ومقبض الفتيل داخل القصاصة (من assets/lamp.json)
    static final double FLAME_X = 151, FLAME_BASE = 206, FLAME_W = 40, FLAME_H = 62;

    final BufferedImage lit, off;
    boolean on = true;
    double level = 1, wick = 1, lean = 0, gust = 0, t = 0, noise = 0, noiseV = 0;
    double px = -1e4, py = -1e4, vx = 0;
    long lastMove = 0, lastFrame = System.nanoTime();
    final Random rnd = new Random();
    final List<double[]> smoke = new ArrayList<>();  // x, y, vx, vy, r, a, age, phase
    final List<double[]> embers = new ArrayList<>(); // x, y, vx, vy, life

    Qandeel(BufferedImage img, BufferedImage offImg) {
        lit = img;
        off = offImg != null ? offImg : darken(img);
        setPreferredSize(new Dimension(img.getWidth(), img.getHeight()));
        setBackground(new Color(6, 46, 41));

        MouseAdapter m = new MouseAdapter() {
            @Override public void mouseMoved(MouseEvent e) {
                long now = System.currentTimeMillis();
                double dtm = Math.max(8, now - lastMove);
                Point2D p = toImage(e.getX(), e.getY());
                vx = vx * .5 + ((p.getX() - px) / dtm * 1000) * .5;
                px = p.getX(); py = p.getY(); lastMove = now;
            }
            @Override public void mouseExited(MouseEvent e) { px = py = -1e4; }
            @Override public void mouseClicked(MouseEvent e) { setOn(!on, false); }
            @Override public void mouseWheelMoved(MouseWheelEvent e) {
                if (!on) setOn(true, false);
                wick = Math.max(.45, Math.min(1.5, wick - Math.signum(e.getPreciseWheelRotation()) * .08));
            }
        };
        addMouseListener(m); addMouseMotionListener(m); addMouseWheelListener(m);
        setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        new Timer(16, e -> { step(); repaint(); }).start();
    }

    /* المشهد مطفأ: عتمة أقوى قرب القنديل وعلى الأسطح اللامعة */
    static BufferedImage darken(BufferedImage src) {
        BufferedImage out = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < src.getHeight(); y++) for (int x = 0; x < src.getWidth(); x++) {
            int c = src.getRGB(x, y), r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255;
            double d = Math.hypot(x - FLAME_X, (y - FLAME_BASE + FLAME_H / 2) / 1.15);
            double fall = Math.exp(-Math.pow(d / 300, 2));
            double lum = (.299 * r + .587 * g + .114 * b) / 255, warm = Math.max(0, (r - b) / 255.0);
            double shine = Math.max(0, (lum - .2) / .8) * (.35 + .65 * warm);
            double k = 1 - Math.min(.9, .88 * fall * (.3 + .7 * shine) + .3);
            out.setRGB(x, y, (int) (r * k) << 16 | (int) (g * k) << 8 | (int) (b * k));
        }
        return out;
    }

    void setOn(boolean v, boolean blow) {
        if (on == v) return;
        on = v;
        if (!v) for (int i = 0; i < (blow ? 14 : 9); i++)
            smoke.add(new double[]{(rnd.nextDouble() - .5) * 6, 0, (rnd.nextDouble() - .5) * .25, -(.55 + rnd.nextDouble() * .5), 4 + rnd.nextDouble() * 5, .38, -i * 5, rnd.nextDouble() * 6});
        else level = Math.max(level, .04);
    }

    double scale() { return Math.min(getWidth() / (double) lit.getWidth(), getHeight() / (double) lit.getHeight()); }
    double offX() { return (getWidth() - lit.getWidth() * scale()) / 2; }
    double offY() { return (getHeight() - lit.getHeight() * scale()) / 2; }
    Point2D toImage(int x, int y) { return new Point2D.Double((x - offX()) / scale(), (y - offY()) / scale()); }

    void step() {
        long now = System.nanoTime();
        double dt = Math.min(.12, (now - lastFrame) / 1e9);
        lastFrame = now; t += dt;
        level += ((on ? 1 : 0) - level) * Math.min(1, (on ? .9 : 2.6) * dt);

        noiseV += (rnd.nextDouble() - .5) * .06 * dt * 60 - noise * .02 * dt * 60;
        noiseV *= .9; noise += noiseV;

        double push = 0, dx = FLAME_X - px, dy = (FLAME_BASE - FLAME_H * .6) - py, d = Math.hypot(dx, dy);
        if (d < 190) {
            double near = 1 - d / 190;
            push = Math.signum(dx == 0 ? 1 : dx) * near * near * (.35 + Math.min(1.6, Math.abs(vx) / 900));
            if (on && level > .7 && d < 46 && Math.abs(vx) > 1500) setOn(false, true);
        }
        double fl = flicker();
        gust += (push - gust) * Math.min(1, 6 * dt);
        lean += (gust + fl * .6 - lean) * Math.min(1, 9 * dt);
        vx *= Math.pow(.02, dt);

        if (level > .8 && rnd.nextDouble() < dt * (.6 + wick * 1.4))
            embers.add(new double[]{(rnd.nextDouble() - .5) * 8, -10, (rnd.nextDouble() - .5) * .35, -(.9 + rnd.nextDouble() * 1.1), 1});
        for (Iterator<double[]> it = embers.iterator(); it.hasNext(); ) {
            double[] e = it.next();
            e[0] += (e[2] + lean * .6) * dt * 60; e[1] += e[3] * dt * 60; e[4] -= dt * .9;
            if (e[4] <= 0) it.remove();
        }
        for (Iterator<double[]> it = smoke.iterator(); it.hasNext(); ) {
            double[] p = it.next();
            p[6] += dt * 60;
            if (p[6] < 0) continue;
            p[0] += (p[2] + Math.sin(p[6] * .05 + p[7]) * .35) * dt * 60; p[1] += p[3] * dt * 60;
            p[4] += .09 * dt * 60; p[5] -= .0028 * dt * 60;
            if (p[5] <= 0) it.remove();
        }
    }

    double flicker() {
        return Math.sin(t * 7.3) * .035 + Math.sin(t * 13.1 + 1.7) * .025 + Math.sin(t * 2.1) * .03 + noise * .25;
    }

    static Color c(int r, int g, int b, double a) { return new Color(r, g, b, (int) Math.max(0, Math.min(255, a * 255))); }

    @Override protected void paintComponent(Graphics g0) {
        super.paintComponent(g0);
        Graphics2D g = (Graphics2D) g0.create();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.translate(offX(), offY());
        g.scale(scale(), scale());
        int w = lit.getWidth(), h = lit.getHeight();

        double fl = flicker(), bright = level * (.55 + .45 * wick) * (1 + fl * .9);
        g.drawImage(lit, 0, 0, null);
        float offA = (float) Math.max(0, Math.min(1, 1 - bright * 1.08));
        g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, offA));
        g.drawImage(off, 0, 0, null);
        g.setComposite(AlphaComposite.SrcOver);

        double fx = FLAME_X, fb = FLAME_BASE;
        if (level > .01) {
            double fh = FLAME_H * (.55 + .62 * wick) * Math.pow(level, .7) * (1 + fl * .6);
            double fw = FLAME_W * .6 * (.75 + .3 * wick) * Math.pow(level, .5) * (1 - fl * .25);
            double tipX = fx + lean * fh * .9;

            // وهج الزجاجة
            float gr = (float) (fh * 2.4);
            g.setPaint(new RadialGradientPaint(new Point2D.Double(fx, fb - fh * .45), gr,
                    new float[]{0, .4f, 1}, new Color[]{c(255, 214, 140, .7 * bright), c(255, 160, 70, .22 * bright), c(255, 140, 60, 0)}));
            g.fill(new Ellipse2D.Double(fx - gr, fb - fh * .45 - gr * 1.2, gr * 2, gr * 2.4));

            // الأزرق عند الفتيل (تحت اللهب)
            g.setPaint(new RadialGradientPaint(new Point2D.Double(fx, fb), (float) (fw * .6),
                    new float[]{0, 1}, new Color[]{c(80, 120, 255, .3 * level), c(80, 120, 255, 0)}));
            g.fill(new Ellipse2D.Double(fx - fw * .5, fb - fw * .35, fw, fw * .55));

            // طبقات اللهب: خارجية برتقالية، ووسطى ذهبية، وقلب أبيض
            double[][] layers = {{1.12, 1.3}, {1, 1}, {.62, .62}};
            Color[][] cols = {
                    {c(255, 140, 40, .5 * level), c(255, 100, 20, 0)},
                    {c(255, 200, 90, .95 * level), c(255, 150, 50, .15 * level)},
                    {c(255, 255, 240, level), c(255, 236, 170, .75 * level)}};
            for (int i = 0; i < 3; i++) {
                double k = layers[i][0], lw = fw * layers[i][1], lh = fh * k, tx = fx + (tipX - fx) * k, ty = fb - lh;
                Path2D p = new Path2D.Double();
                p.moveTo(fx, fb + lw * .12);
                p.curveTo(fx - lw * 1.15, fb - lh * .05, fx - lw * .75 + (tx - fx) * .35, fb - lh * .62, tx, ty);
                p.curveTo(fx + lw * .75 + (tx - fx) * .35, fb - lh * .62, fx + lw * 1.15, fb - lh * .05, fx, fb + lw * .12);
                p.closePath();
                g.setPaint(new GradientPaint((float) fx, (float) (fb - lh * .25), cols[i][0], (float) tx, (float) ty, cols[i][1]));
                g.fill(p);
            }
        }
        for (double[] e : embers) {
            g.setColor(c(255, (int) (170 + 60 * e[4]), 90, e[4]));
            double r = Math.max(.8, 1.6 * e[4]);
            g.fill(new Ellipse2D.Double(fx + e[0] - r, fb - FLAME_H + e[1] - r, r * 2, r * 2));
        }
        for (double[] p : smoke) {
            if (p[6] < 0) continue;
            float r = (float) (p[4] * 2.4);
            g.setPaint(new RadialGradientPaint(new Point2D.Double(fx + p[0], fb + p[1]), r,
                    new float[]{0, 1}, new Color[]{c(205, 200, 190, p[5]), c(205, 200, 190, 0)}));
            g.fill(new Ellipse2D.Double(fx + p[0] - r, fb + p[1] - r, r * 2, r * 2));
        }
        g.dispose();
    }

    public static void main(String[] args) throws Exception {
        File f = new File(args.length > 0 ? args[0] : "assets/lamp-java.png");
        if (!f.exists()) f = new File("../../assets/lamp-java.png");
        BufferedImage img = f.exists() ? ImageIO.read(f) : null;
        if (img == null) { System.err.println("لم أجد lamp-java.png — مرّر مساره."); System.exit(1); }
        File fo = new File(f.getParentFile(), "lamp-java-off.png");
        BufferedImage offImg = fo.exists() ? ImageIO.read(fo) : null; // لوح الإطفاء من بايثون
        SwingUtilities.invokeLater(() -> {
            JFrame fr = new JFrame("القنديل — سجل المعلمة الأولى");
            fr.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
            fr.add(new Qandeel(img, offImg));
            fr.pack();
            fr.setLocationRelativeTo(null);
            fr.setVisible(true);
        });
    }
}
