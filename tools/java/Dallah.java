/*
 * القهوة الحية — نسخة سطح المكتب (Java Swing)
 * الدلّة تميل وتصبّ القهوة في الفنجان تحتها، ويتصاعد البخار، كما في رأس تبويب «حلقات النقاش».
 * الطبقات من tools/coffee_layers.py و tools/java_plates.py (بايثون):
 *   assets/java/circles-plate.png  dallah.png  coffee.json
 *
 *   نقرة على الدلّة أو مفتاح P: صبّ        نقرة على الفنجان أو مفتاح S: ارتشف
 *   حرّك المؤشر في البخار فيتمايل معه
 *
 * التشغيل (يحتاج JDK 17 أو أحدث) من مجلد الموقع:
 *   java tools/java/Dallah.java
 */
import javax.imageio.ImageIO;
import javax.swing.*;
import java.awt.*;
import java.awt.event.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.awt.image.ConvolveOp;
import java.awt.image.Kernel;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.List;

public class Dallah extends JPanel {
    final BufferedImage plate, spr, sprSh;
    final double dx, dy, pivX, pivY, spX, spY, tiltDeg;
    final double cupX, cupY, cupRx, cupRy, eY, eRx, eRy, fY, fRx, fRy;
    final Color coffee;

    double tilt = 0, flow = 0, level = 0, t = 0, clock = 0, sipFrom, sipTo, slosh = 0, sloshV = 0;
    String phase = "idle";
    double px = -1e4, py = -1e4, pvx = 0;
    final Random rnd = new Random();
    final List<double[]> steam = new ArrayList<>();   // x, y, vy, r, a, life, ph, vx
    final List<double[]> ripples = new ArrayList<>(); // r, a
    final List<double[]> drops = new ArrayList<>();   // x, y, vx, vy, life
    long lastFrame = System.nanoTime();

    @SuppressWarnings("unchecked")
    Dallah(File assets) throws Exception {
        Map<String, Object> M = (Map<String, Object>) new Json(Files.readString(new File(assets, "coffee.json").toPath(), StandardCharsets.UTF_8)).value();
        plate = ImageIO.read(new File(assets, "java/circles-plate.png"));
        spr = ImageIO.read(new File(assets, "dallah.png"));
        sprSh = shadowOf(spr);
        Map<String, Object> D = (Map<String, Object>) M.get("dallah"), C = (Map<String, Object>) M.get("cup"),
                E = (Map<String, Object>) C.get("empty"), F = (Map<String, Object>) C.get("full");
        dx = num(D.get("x")); dy = num(D.get("y"));
        double[] pv = nums(M.get("pivot")), sp = nums(M.get("spout"));
        pivX = pv[0]; pivY = pv[1]; spX = sp[0]; spY = sp[1]; tiltDeg = num(M.get("tilt"));
        cupX = num(C.get("cx")); cupY = num(C.get("cy")); cupRx = num(C.get("rx")); cupRy = num(C.get("ry"));
        eY = num(E.get("cy")); eRx = num(E.get("rx")); eRy = num(E.get("ry"));
        fY = num(F.get("cy")); fRx = num(F.get("rx")); fRy = num(F.get("ry"));
        coffee = Color.decode((String) M.get("coffee"));

        setPreferredSize(new Dimension(plate.getWidth(), plate.getHeight()));
        setBackground(new Color(6, 46, 41));
        setFocusable(true);
        MouseAdapter m = new MouseAdapter() {
            @Override public void mouseMoved(MouseEvent e) {
                Point2D p = toImage(e.getX(), e.getY());
                pvx = pvx * .5 + (p.getX() - px) * 4; px = p.getX(); py = p.getY();
                setCursor(Cursor.getPredefinedCursor(overCup(px, py) || overDallah(px, py) ? Cursor.HAND_CURSOR : Cursor.DEFAULT_CURSOR));
            }
            @Override public void mouseExited(MouseEvent e) { px = py = -1e4; }
            @Override public void mouseClicked(MouseEvent e) {
                Point2D p = toImage(e.getX(), e.getY());
                if (overCup(p.getX(), p.getY())) sip(); else if (overDallah(p.getX(), p.getY())) pour();
            }
        };
        addMouseListener(m); addMouseMotionListener(m);
        addKeyListener(new KeyAdapter() {
            @Override public void keyPressed(KeyEvent e) {
                if (e.getKeyCode() == KeyEvent.VK_P) pour();
                if (e.getKeyCode() == KeyEvent.VK_S) sip();
            }
        });
        new javax.swing.Timer(16, e -> { step(); repaint(); }).start();
        new javax.swing.Timer(600, e -> pour()) {{ setRepeats(false); }}.start();
    }

    static BufferedImage shadowOf(BufferedImage src) {
        int pad = 8, w = src.getWidth() + pad * 2, h = src.getHeight() + pad * 2;
        BufferedImage s = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < src.getHeight(); y++) for (int x = 0; x < src.getWidth(); x++)
            s.setRGB(x + pad, y + pad, (src.getRGB(x, y) >>> 24) << 24);
        float[] k = new float[81]; Arrays.fill(k, 1 / 81f);
        return new ConvolveOp(new Kernel(9, 9, k), ConvolveOp.EDGE_NO_OP, null).filter(s, null);
    }
    static double num(Object o) { return ((Number) o).doubleValue(); }
    @SuppressWarnings("unchecked") static double[] nums(Object o) {
        List<Object> l = (List<Object>) o; double[] r = new double[l.size()];
        for (int i = 0; i < r.length; i++) r[i] = num(l.get(i));
        return r;
    }
    static double ease(double t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    static double clamp(double v, double a, double b) { return Math.min(b, Math.max(a, v)); }
    static double lerp(double a, double b, double t) { return a + (b - a) * t; }
    static Color c(int r, int g, int b, double a) { return new Color(r, g, b, (int) clamp(a * 255, 0, 255)); }

    double scale() { return Math.min(getWidth() / (double) plate.getWidth(), getHeight() / (double) plate.getHeight()); }
    double offX() { return (getWidth() - plate.getWidth() * scale()) / 2; }
    double offY() { return (getHeight() - plate.getHeight() * scale()) / 2; }
    Point2D toImage(int x, int y) { return new Point2D.Double((x - offX()) / scale(), (y - offY()) / scale()); }
    boolean overCup(double x, double y) { return Math.pow((x - cupX) / (cupRx + 6), 2) + Math.pow((y - cupY - 6) / (cupRy + 16), 2) <= 1; }
    boolean overDallah(double x, double y) {
        return x >= dx && x <= dx + spr.getWidth() && y >= dy && y <= dy + spr.getHeight() - 20 && !overCup(x, y);
    }
    double[] spoutTip() {
        double a = Math.toRadians(tiltDeg * tilt), ox = spX - pivX, oy = spY - pivY;
        return new double[]{pivX + ox * Math.cos(a) - oy * Math.sin(a), pivY + ox * Math.sin(a) + oy * Math.cos(a)};
    }
    double[] surface() { return new double[]{cupX, lerp(eY, fY, level), lerp(eRx, fRx, level), lerp(eRy, fRy, level)}; }
    double[] landing(double[] sf) { return new double[]{sf[0] + 4, sf[1] - sf[3] * .15}; }

    void pour() { if (!phase.equals("tiltIn") && !phase.equals("pour")) { phase = "tiltIn"; t = 0; } }
    void sip() {
        if (level <= .02) { pour(); return; }
        if (!phase.equals("idle")) return;
        phase = "sip"; t = 0; sipFrom = level; sipTo = Math.max(0, level - .34); sloshV += .9;
    }

    void step() {
        long now = System.nanoTime();
        double dt = Math.min(.1, (now - lastFrame) / 1e9); lastFrame = now;
        clock += dt; t += dt;
        switch (phase) {
            case "tiltIn" -> { tilt = ease(clamp(t / .8, 0, 1)); if (t >= .8) { phase = "pour"; t = 0; } }
            case "pour" -> {
                flow = clamp(t / .25, 0, 1) * clamp((2.6 - t) / .35, 0, 1);
                level = Math.min(1, level + dt * .44 * flow);
                if (flow > .2 && rnd.nextDouble() < dt * 14) ripples.add(new double[]{2, .5});
                if (flow > .5 && rnd.nextDouble() < dt * 10) drops.add(new double[]{0, 0, (rnd.nextDouble() - .5) * 40, -40 - rnd.nextDouble() * 40, .5});
                if (t >= 2.6 || level >= 1) { phase = "tiltOut"; t = 0; flow = 0; }
            }
            case "tiltOut" -> { tilt = 1 - ease(clamp(t / .8, 0, 1)); if (t >= .8) { phase = "idle"; tilt = 0; } }
            case "sip" -> { level = lerp(sipFrom, sipTo, ease(clamp(t / .9, 0, 1))); if (t >= .9) phase = "idle"; }
            default -> { }
        }
        sloshV += (-slosh * 30 - sloshV * 4) * dt; slosh += sloshV * dt;
        if (level > .25 && rnd.nextDouble() < dt * 9 * level) {
            double[] sf = surface();
            steam.add(new double[]{sf[0] + (rnd.nextDouble() - .5) * sf[2], sf[1], -(10 + rnd.nextDouble() * 10), 4 + rnd.nextDouble() * 4, 0, 0, rnd.nextDouble() * 6, 0});
        }
        for (Iterator<double[]> it = steam.iterator(); it.hasNext(); ) {
            double[] p = it.next(); p[5] += dt;
            double d = Math.hypot(p[0] - px, p[1] - py);
            if (d < 60) p[7] += pvx * .02 * (1 - d / 60);
            p[7] *= Math.pow(.2, dt);
            p[0] += (Math.sin(clock * 1.7 + p[6] + p[5] * 2) * 6 + p[7]) * dt; p[1] += p[2] * dt; p[3] += 7 * dt;
            p[4] = Math.min(.16, p[5] * .4) * clamp(1 - p[5] / 3.2, 0, 1);
            if (p[5] > 3.2) it.remove();
        }
        for (Iterator<double[]> it = ripples.iterator(); it.hasNext(); ) { double[] r = it.next(); r[0] += 26 * dt; r[1] -= dt * .9; if (r[1] <= 0) it.remove(); }
        for (Iterator<double[]> it = drops.iterator(); it.hasNext(); ) {
            double[] d = it.next(); d[3] += 300 * dt; d[0] += d[2] * dt; d[1] += d[3] * dt; d[4] -= dt;
            if (d[4] <= 0 || d[1] > 2) it.remove();
        }
        pvx *= Math.pow(.05, dt);
    }

    void drawCoffee(Graphics2D g0) {
        if (level <= .003) return;
        Graphics2D g = (Graphics2D) g0.create();
        double[] sf = surface();
        g.clip(new Ellipse2D.Double(cupX - cupRx, cupY - cupRy, cupRx * 2, cupRy * 2));
        AffineTransform keep = g.getTransform();
        g.rotate(slosh * .08, sf[0], sf[1]);
        Ellipse2D body = new Ellipse2D.Double(sf[0] - sf[2], sf[1] - sf[3], sf[2] * 2, sf[3] * 2);
        g.setPaint(new RadialGradientPaint(new Point2D.Double(sf[0], sf[1]), (float) (sf[2] * 1.1), new Point2D.Double(sf[0] - sf[2] * .2, sf[1] - sf[3] * .3),
                new float[]{0, .55f, 1}, new Color[]{new Color(0xc99a52), new Color(0xa87632), new Color(0x5a3812)}, MultipleGradientPaint.CycleMethod.NO_CYCLE));
        g.fill(body);
        g.setColor(c(60, 35, 10, .55)); g.setStroke(new BasicStroke(1.4f));
        g.draw(new Ellipse2D.Double(sf[0] - sf[2] + .7, sf[1] - sf[3] + .7, sf[2] * 2 - 1.4, sf[3] * 2 - 1.4));
        g.setTransform(keep);
        g.setColor(c(255, 236, 190, .45)); g.setStroke(new BasicStroke(1.6f));
        double hx = sf[0] + slosh * 3, rx = sf[2] * .62, ry = sf[3] * .5;
        g.draw(new Arc2D.Double(hx - rx, sf[1] - ry, rx * 2, ry * 2, -200, -75, Arc2D.OPEN)); // من 200° إلى 275° باتجاه الساعة
        double[] l = landing(sf);
        g.setStroke(new BasicStroke(1f));
        for (double[] r : ripples) {
            g.setColor(c(255, 225, 170, r[1] * .6));
            double ry2 = r[0] * sf[3] / sf[2];
            g.draw(new Ellipse2D.Double(l[0] - r[0], l[1] - ry2, r[0] * 2, ry2 * 2));
        }
        g.dispose();
    }

    void drawDallah(Graphics2D g0) {
        Graphics2D g = (Graphics2D) g0.create();
        g.rotate(Math.toRadians(tiltDeg * tilt), pivX, pivY);
        if (tilt > 0) {
            Graphics2D s = (Graphics2D) g.create();
            s.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, (float) (.35 * tilt)));
            s.drawImage(sprSh, (int) (dx - 8 + 4 * tilt), (int) (dy - 8 + 2 * tilt), null);
            s.dispose();
        }
        g.drawImage(spr, (int) dx, (int) dy, null);
        g.dispose();
    }

    void drawStream(Graphics2D g0) {
        if (flow <= .01) return;
        Graphics2D g = (Graphics2D) g0.create();
        double[] tip = spoutTip(), l = landing(surface());
        double w = 3.6 * flow;
        CubicCurve2D cv = new CubicCurve2D.Double(tip[0], tip[1], tip[0] + 10, tip[1] + 6, l[0] + 4, l[1] - 22, l[0], l[1]);
        g.setColor(c(70, 40, 10, .35)); g.setStroke(new BasicStroke((float) (w + 1.4), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND)); g.draw(cv);
        g.setPaint(new GradientPaint((float) tip[0], (float) tip[1], new Color(0xc99446), (float) l[0], (float) l[1], coffee));
        g.setStroke(new BasicStroke((float) w, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND)); g.draw(cv);
        g.setColor(c(255, 232, 180, .7));
        g.setStroke(new BasicStroke((float) Math.max(.6, w * .3), BasicStroke.CAP_BUTT, BasicStroke.JOIN_ROUND, 10, new float[]{3, 5}, (float) (-clock * 90 % 8 + 8)));
        g.draw(new CubicCurve2D.Double(tip[0] - .6, tip[1], tip[0] + 9.4, tip[1] + 6, l[0] + 3.4, l[1] - 22, l[0] - .6, l[1]));
        g.setColor(coffee);
        for (double[] d : drops) g.fill(new Ellipse2D.Double(l[0] + d[0] * .1 - .9, l[1] + d[1] * .1 - .9, 1.8, 1.8));
        g.dispose();
    }

    void drawSteam(Graphics2D g) {
        for (double[] p : steam) {
            if (p[4] <= .002) continue;
            g.setPaint(new RadialGradientPaint(new Point2D.Double(p[0], p[1]), (float) p[3],
                    new float[]{0, 1}, new Color[]{c(255, 248, 235, p[4]), c(255, 248, 235, 0)}));
            g.fill(new Ellipse2D.Double(p[0] - p[3], p[1] - p[3], p[3] * 2, p[3] * 2));
        }
    }

    @Override protected void paintComponent(Graphics g0) {
        super.paintComponent(g0);
        Graphics2D g = (Graphics2D) g0.create();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
        g.translate(offX(), offY()); g.scale(scale(), scale());
        g.drawImage(plate, 0, 0, null);
        drawCoffee(g);
        drawDallah(g);
        drawStream(g);
        drawSteam(g);
        g.dispose();
    }

    /* قارئ JSON صغير — يكفي لملف coffee.json */
    static final class Json {
        final String s; int i = 0;
        Json(String s) { this.s = s; }
        Object value() {
            ws(); char c = s.charAt(i);
            if (c == '{') { Map<String, Object> m = new LinkedHashMap<>(); i++; ws();
                if (s.charAt(i) == '}') { i++; return m; }
                while (true) { ws(); String k = (String) value(); ws(); i++; m.put(k, value()); ws(); if (s.charAt(i++) == '}') return m; } }
            if (c == '[') { List<Object> l = new ArrayList<>(); i++; ws();
                if (s.charAt(i) == ']') { i++; return l; }
                while (true) { l.add(value()); ws(); if (s.charAt(i++) == ']') return l; } }
            if (c == '"') { StringBuilder b = new StringBuilder(); i++;
                while (s.charAt(i) != '"') { if (s.charAt(i) == '\\') i++; b.append(s.charAt(i++)); } i++; return b.toString(); }
            if (s.startsWith("true", i)) { i += 4; return true; }
            if (s.startsWith("false", i)) { i += 5; return false; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            int j = i; while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            return Double.parseDouble(s.substring(j, i));
        }
        void ws() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
    }

    public static void main(String[] args) throws Exception {
        File a = null;
        for (String p : new String[]{args.length > 0 ? args[0] : "assets", "assets", "../../assets"})
            if (new File(p, "coffee.json").exists()) { a = new File(p); break; }
        if (a == null) { System.err.println("لم أجد مجلد assets — شغّله من مجلد الموقع أو مرّر مساره."); System.exit(1); }
        Dallah d = new Dallah(a);
        SwingUtilities.invokeLater(() -> {
            JFrame fr = new JFrame("الدلّة تصبّ القهوة — سجل المعلمة الأولى   (P: صبّ · S: ارتشف)");
            fr.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
            fr.add(d); fr.pack(); fr.setLocationRelativeTo(null); fr.setVisible(true);
            d.requestFocusInWindow();
        });
    }
}
