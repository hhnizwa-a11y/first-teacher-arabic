/*
 * القلم الحي — نسخة سطح المكتب (Java Swing)
 * القلم يخرج من غطائه ويكتب «هدى» على الورقة كما في رأس تبويب «الملف الشخصي».
 * الطبقات من tools/pen_layers.py و tools/java_plates.py (بايثون):
 *   assets/java/profile-plate.png  pen-barrel.png  pen-cap.png  pen-ink.png  pen.json
 *
 *   نقرة على القلم أو مفتاح R: يكتب «هدى» من جديد       اسحب على الورقة: اكتب بيدك
 *   مفتاح C: امسح الورقة
 *
 * التشغيل (يحتاج JDK 17 أو أحدث) من مجلد الموقع:
 *   java tools/java/Qalam.java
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

public class Qalam extends JPanel {
    static final double NIB = 30, W_ANG = Math.toRadians(32), SPEED = 150;

    final BufferedImage plate, barrel, cap, ink, barrelSh, capSh, reveal, inkOut;
    final double[] band; final double half, barrelAng, capAng, bAx, bAy, cAx, cAy, barrelLen;
    final int inkX, inkY; final Color inkColor;
    final double[][] poly; final double[][][] strokes;

    // الوضع: x, y (الحلقة الذهبية)، a، lift، open
    double[] pose, from;
    double capOff = 0, stepT = 0, full = 0, t = 0; int revealed = 0, step = 0;
    final List<Object[]> plan = new ArrayList<>(); // {kind, dur, target|strokeIndex}
    final List<List<double[]>> free = new ArrayList<>();
    boolean drawing = false; double idleT = 0;
    long lastFrame = System.nanoTime();

    @SuppressWarnings("unchecked")
    Qalam(File assets) throws Exception {
        Map<String, Object> M = (Map<String, Object>) new Json(Files.readString(new File(assets, "pen.json").toPath(), StandardCharsets.UTF_8)).value();
        plate = ImageIO.read(new File(assets, "java/profile-plate.png"));
        barrel = ImageIO.read(new File(assets, "pen-barrel.png"));
        cap = ImageIO.read(new File(assets, "pen-cap.png"));
        ink = ImageIO.read(new File(assets, "pen-ink.png"));
        barrelSh = shadowOf(barrel); capSh = shadowOf(cap);
        Map<String, Object> pen = (Map<String, Object>) M.get("pen"), B = (Map<String, Object>) M.get("barrel"),
                C = (Map<String, Object>) M.get("capSprite"), I = (Map<String, Object>) M.get("ink"), P = (Map<String, Object>) M.get("paper");
        band = nums(pen.get("band")); half = num(pen.get("half"));
        barrelAng = Math.toRadians(num(B.get("angle"))); barrelLen = num(B.get("len")); bAx = num(B.get("ax")); bAy = num(B.get("ay"));
        capAng = Math.toRadians(num(C.get("angle"))); cAx = num(C.get("ax")); cAy = num(C.get("ay"));
        inkX = (int) num(I.get("x")); inkY = (int) num(I.get("y")); inkColor = Color.decode((String) I.get("color"));
        List<Object> pl = (List<Object>) P.get("poly"); poly = new double[pl.size()][];
        for (int i = 0; i < pl.size(); i++) poly[i] = nums(pl.get(i));
        List<Object> st = (List<Object>) M.get("strokes"); strokes = new double[st.size()][][];
        for (int i = 0; i < st.size(); i++) {
            List<Object> s = (List<Object>) st.get(i); strokes[i] = new double[s.size()][];
            for (int j = 0; j < s.size(); j++) strokes[i][j] = nums(s.get(j));
        }
        reveal = new BufferedImage(ink.getWidth(), ink.getHeight(), BufferedImage.TYPE_INT_ARGB);
        inkOut = new BufferedImage(ink.getWidth(), ink.getHeight(), BufferedImage.TYPE_INT_ARGB);
        pose = rest();

        setPreferredSize(new Dimension(plate.getWidth(), plate.getHeight()));
        setBackground(new Color(6, 46, 41));
        setFocusable(true);
        MouseAdapter m = new MouseAdapter() {
            @Override public void mousePressed(MouseEvent e) {
                Point2D p = toImage(e.getX(), e.getY());
                if (nearPen(p.getX(), p.getY())) { planWord(); return; }
                if (inPoly(p.getX(), p.getY())) {
                    drawing = true; idleT = 0; finishNow();
                    List<double[]> s = new ArrayList<>(); s.add(new double[]{p.getX(), p.getY()}); free.add(s);
                    pose = writing(p.getX(), p.getY(), 0);
                }
            }
            @Override public void mouseDragged(MouseEvent e) {
                if (!drawing) return;
                Point2D p = toImage(e.getX(), e.getY());
                free.get(free.size() - 1).add(new double[]{p.getX(), p.getY()});
                pose = writing(p.getX(), p.getY(), 0);
            }
            @Override public void mouseReleased(MouseEvent e) {
                if (!drawing) return;
                drawing = false; idleT = 0;
                pose = writing(pose[0] - Math.cos(W_ANG) * NIB, pose[1] - Math.sin(W_ANG) * NIB, .45);
            }
            @Override public void mouseMoved(MouseEvent e) {
                Point2D p = toImage(e.getX(), e.getY());
                setCursor(Cursor.getPredefinedCursor(nearPen(p.getX(), p.getY()) ? Cursor.HAND_CURSOR
                        : inPoly(p.getX(), p.getY()) ? Cursor.CROSSHAIR_CURSOR : Cursor.DEFAULT_CURSOR));
            }
        };
        addMouseListener(m); addMouseMotionListener(m);
        addKeyListener(new KeyAdapter() {
            @Override public void keyPressed(KeyEvent e) {
                if (e.getKeyCode() == KeyEvent.VK_R) planWord();
                if (e.getKeyCode() == KeyEvent.VK_C) { free.clear(); revealed = 0; full = 0; plan.clear(); pose = rest(); capOff = 0; }
            }
        });
        new javax.swing.Timer(16, e -> { tick(); repaint(); }).start();
        planWord();
    }

    /* ظل القصاصة: صورة سوداء بشفافيتها، مموّهة مرة واحدة */
    static BufferedImage shadowOf(BufferedImage src) {
        int pad = 8, w = src.getWidth() + pad * 2, h = src.getHeight() + pad * 2;
        BufferedImage s = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < src.getHeight(); y++) for (int x = 0; x < src.getWidth(); x++)
            s.setRGB(x + pad, y + pad, (src.getRGB(x, y) >>> 24) << 24);
        float[] k = new float[49]; Arrays.fill(k, 1 / 49f);
        return new ConvolveOp(new Kernel(7, 7, k), ConvolveOp.EDGE_NO_OP, null).filter(s, null);
    }

    static double num(Object o) { return ((Number) o).doubleValue(); }
    @SuppressWarnings("unchecked") static double[] nums(Object o) {
        List<Object> l = (List<Object>) o; double[] r = new double[l.size()];
        for (int i = 0; i < r.length; i++) r[i] = num(l.get(i));
        return r;
    }

    double scale() { return Math.min(getWidth() / (double) plate.getWidth(), getHeight() / (double) plate.getHeight()); }
    double offX() { return (getWidth() - plate.getWidth() * scale()) / 2; }
    double offY() { return (getHeight() - plate.getHeight() * scale()) / 2; }
    Point2D toImage(int x, int y) { return new Point2D.Double((x - offX()) / scale(), (y - offY()) / scale()); }
    boolean inPoly(double x, double y) {
        boolean c = false;
        for (int i = 0, j = poly.length - 1; i < poly.length; j = i++)
            if ((poly[i][1] > y) != (poly[j][1] > y) && x < (poly[j][0] - poly[i][0]) * (y - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
        return c;
    }
    boolean nearPen(double x, double y) {
        double bx = pose[0] + Math.cos(pose[2]) * barrelLen / 2, by = pose[1] + Math.sin(pose[2]) * barrelLen / 2;
        return Math.hypot(x - bx, y - by) < barrelLen * .6;
    }

    double[] rest() { return new double[]{band[0], band[1], barrelAng, 0, 0}; }
    double[] writing(double tx, double ty, double lift) { return new double[]{tx + Math.cos(W_ANG) * NIB, ty + Math.sin(W_ANG) * NIB, W_ANG, lift, 1}; }
    static double ease(double t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    static double angLerp(double a, double b, double t) {
        double d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t;
    }
    static double[] blend(double[] p, double[] q, double t) {
        return new double[]{p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, angLerp(p[2], q[2], t), p[3] + (q[3] - p[3]) * t, p[4] + (q[4] - p[4]) * t};
    }

    /* خطة الكتابة: انزع الغطاء، ثم لكل جرّة: تحرّك، انزل، اكتب، ارفع؛ ثم ارجع وأغلق */
    void planWord() {
        plan.clear(); revealed = 0; full = 0;
        plan.add(new Object[]{"uncap", .8, null});
        for (int i = 0; i < strokes.length; i++) {
            double[][] s = strokes[i]; double[] a = s[0];
            plan.add(new Object[]{"move", i > 0 ? .32 : 1.1, writing(a[0], a[1], i > 0 ? .45 : 1)});
            plan.add(new Object[]{"down", .12, writing(a[0], a[1], 0)});
            double L = 0; for (int j = 1; j < s.length; j++) L += Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]);
            plan.add(new Object[]{"write", Math.max(.25, L / SPEED), i});
            double[] e = s[s.length - 1];
            plan.add(new Object[]{"up", .12, writing(e[0], e[1], .45)});
        }
        plan.add(new Object[]{"settle", .5, null});
        double[] back = rest(); back[3] = 1; back[4] = 1;
        plan.add(new Object[]{"move", 1.1, back});
        plan.add(new Object[]{"recap", .7, null});
        step = 0; stepT = 0; from = pose;
    }
    void finishNow() { if (!plan.isEmpty()) { plan.clear(); full = 1; revealed = Integer.MAX_VALUE; capOff = 46; } }
    int strokeOffset(int i) { int n = 0; for (int k = 0; k < i; k++) n += strokes[k].length; return n; }

    void tick() {
        long now = System.nanoTime();
        double dt = Math.min(.12, (now - lastFrame) / 1e9); lastFrame = now; t += dt;
        // بعد الكتابة الحرة يرجع القلم إلى مكانه ويُغلق
        if (!drawing && plan.isEmpty() && pose[4] > .5 && (idleT += dt) > 1.4) {
            double[] back = rest(); back[3] = 1; back[4] = 1;
            plan.add(new Object[]{"move", 1.1, back}); plan.add(new Object[]{"recap", .7, null});
            step = 0; stepT = 0; from = pose;
        }
        if (drawing || plan.isEmpty()) return;
        Object[] st = plan.get(step);
        String k = (String) st[0]; double d = (double) st[1];
        stepT += dt;
        double tt = Math.min(1, stepT / d), e = ease(tt);
        switch (k) {
            case "uncap" -> { capOff = 46 * e; pose = rest(); pose[3] = e; pose[4] = e; }
            case "recap" -> { capOff = 46 * (1 - e); pose = rest(); pose[3] = 1 - e; pose[4] = 1 - e; }
            case "write" -> {
                int si = (int) st[2]; double[][] s = strokes[si];
                int idx = Math.min(s.length - 1, (int) Math.floor(tt * (s.length - 1)));
                double[] p = s[idx], q = s[Math.min(s.length - 1, idx + 1)]; double f = tt * (s.length - 1) - idx;
                pose = writing(p[0] + (q[0] - p[0]) * f + Math.sin(stepT * 37) * .25, p[1] + (q[1] - p[1]) * f, 0);
                revealed = strokeOffset(si) + idx + 1;
            }
            case "settle" -> full = e;
            default -> pose = blend(from, (double[]) st[2], e);
        }
        if (tt >= 1) {
            if (k.equals("write")) revealed = strokeOffset((int) st[2] + 1);
            step++; stepT = 0; from = pose;
            if (step >= plan.size()) { plan.clear(); if (revealed > 0) full = 1; idleT = 0; }
        }
    }

    void composeInk() {
        Graphics2D r = reveal.createGraphics();
        r.setComposite(AlphaComposite.Clear); r.fillRect(0, 0, reveal.getWidth(), reveal.getHeight());
        r.setComposite(AlphaComposite.SrcOver);
        r.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        r.setColor(Color.BLACK);
        int n = 0;
        outer:
        for (double[][] s : strokes) for (double[] p : s) {
            if (n++ >= revealed) break outer;
            double rr = p[2] + 1.2;
            r.fill(new Ellipse2D.Double(p[0] - inkX - rr, p[1] - inkY - rr, rr * 2, rr * 2));
        }
        if (full > 0) { r.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, (float) full)); r.fillRect(0, 0, reveal.getWidth(), reveal.getHeight()); }
        r.dispose();
        Graphics2D o = inkOut.createGraphics();
        o.setComposite(AlphaComposite.Clear); o.fillRect(0, 0, inkOut.getWidth(), inkOut.getHeight());
        o.setComposite(AlphaComposite.SrcOver); o.drawImage(reveal, 0, 0, null);
        o.setComposite(AlphaComposite.SrcIn); o.drawImage(ink, 0, 0, null);
        o.dispose();
    }

    void sprite(Graphics2D g0, BufferedImage img, BufferedImage sh, double ax, double ay, double x, double y, double a, double lift) {
        Graphics2D g = (Graphics2D) g0.create();
        double k = 1 + .07 * lift;
        Graphics2D s = (Graphics2D) g.create();
        s.translate(x + 4 + 14 * lift, y + 3 + 10 * lift); s.rotate(a); s.scale(k, k);
        s.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, (float) (.5 - .2 * lift)));
        s.drawImage(sh, (int) (-ax - 8), (int) (-ay - 8), null); s.dispose();
        g.translate(x, y); g.rotate(a); g.scale(k, k);
        g.drawImage(img, (int) -ax, (int) -ay, null);
        g.dispose();
    }

    void nib(Graphics2D g0, double[] p) {
        if (p[4] < .05) return;
        Graphics2D g = (Graphics2D) g0.create();
        double k = 1 + .07 * p[3], h = half;
        g.translate(p[0], p[1]); g.rotate(p[2] + Math.PI); g.scale(k, k);
        g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, (float) Math.min(1, p[4] * 1.5)));
        Path2D grip = new Path2D.Double();
        grip.moveTo(0, -h * .78); grip.lineTo(11, -h * .62); grip.lineTo(11, h * .62); grip.lineTo(0, h * .78); grip.closePath();
        g.setPaint(new LinearGradientPaint(0, (float) -h, 0, (float) h, new float[]{0, .35f, .55f, 1},
                new Color[]{new Color(0x2a1d12), new Color(0x6b4a2c), new Color(0x1a120b), new Color(0x0b0806)}));
        g.fill(grip);
        Path2D n = new Path2D.Double();
        n.moveTo(10, -h * .58); n.quadTo(22, -h * .45, NIB, 0); n.quadTo(22, h * .45, 10, h * .58); n.closePath();
        g.setPaint(new LinearGradientPaint(0, (float) -h, 0, (float) h, new float[]{0, .4f, .6f, 1},
                new Color[]{new Color(0x8a6a2a), new Color(0xf3dd9a), new Color(0xc9a24f), new Color(0x6b4f1c)}));
        g.fill(n);
        g.setColor(new Color(40, 28, 10, 216)); g.setStroke(new BasicStroke(.8f));
        g.draw(new Line2D.Double(17, 0, NIB, 0));
        g.fill(new Ellipse2D.Double(15.3, -1.2, 2.4, 2.4));
        g.dispose();
    }

    @Override protected void paintComponent(Graphics g0) {
        super.paintComponent(g0);
        Graphics2D g = (Graphics2D) g0.create();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
        g.translate(offX(), offY()); g.scale(scale(), scale());
        g.drawImage(plate, 0, 0, null);

        composeInk();
        g.drawImage(inkOut, inkX, inkY, null);
        if (!free.isEmpty()) {
            Graphics2D f = (Graphics2D) g.create();
            Path2D pp = new Path2D.Double(); pp.moveTo(poly[0][0], poly[0][1]);
            for (int i = 1; i < poly.length; i++) pp.lineTo(poly[i][0], poly[i][1]);
            pp.closePath(); f.clip(pp);
            f.setColor(new Color(inkColor.getRed(), inkColor.getGreen(), inkColor.getBlue(), 225));
            f.setStroke(new BasicStroke(4.2f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            for (List<double[]> s : free) {
                if (s.size() < 2) { double[] p = s.get(0); f.fill(new Ellipse2D.Double(p[0] - 2.1, p[1] - 2.1, 4.2, 4.2)); continue; }
                Path2D sp = new Path2D.Double(); sp.moveTo(s.get(0)[0], s.get(0)[1]);
                for (int i = 1; i < s.size() - 1; i++)
                    sp.quadTo(s.get(i)[0], s.get(i)[1], (s.get(i)[0] + s.get(i + 1)[0]) / 2, (s.get(i)[1] + s.get(i + 1)[1]) / 2);
                sp.lineTo(s.get(s.size() - 1)[0], s.get(s.size() - 1)[1]);
                f.draw(sp);
            }
            f.dispose();
        }

        double cx = band[0] + Math.cos(capAng) * capOff, cy = band[1] + Math.sin(capAng) * capOff;
        double capLift = pose[4] > .02 && pose[4] < .98 ? .4 : 0;
        if (pose[4] > .5) sprite(g, cap, capSh, cAx, cAy, cx, cy, capAng, capLift);
        nib(g, pose);
        sprite(g, barrel, barrelSh, bAx, bAy, pose[0], pose[1], pose[2], pose[3]);
        if (pose[4] <= .5) sprite(g, cap, capSh, cAx, cAy, cx, cy, capAng, capLift);
        g.dispose();
    }

    /* قارئ JSON صغير (أرقام ونصوص وقوائم وكائنات) — يكفي لملف pen.json */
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

    static File findAssets(String[] args) {
        for (String p : new String[]{args.length > 0 ? args[0] : "assets", "assets", "../../assets"}) {
            File f = new File(p); if (new File(f, "pen.json").exists()) return f;
        }
        return null;
    }

    public static void main(String[] args) throws Exception {
        File a = findAssets(args);
        if (a == null) { System.err.println("لم أجد مجلد assets — شغّله من مجلد الموقع أو مرّر مساره."); System.exit(1); }
        Qalam q = new Qalam(a);
        SwingUtilities.invokeLater(() -> {
            JFrame fr = new JFrame("القلم يكتب «هدى» — سجل المعلمة الأولى   (R: من جديد · C: امسح · اسحب على الورقة)");
            fr.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
            fr.add(q); fr.pack(); fr.setLocationRelativeTo(null); fr.setVisible(true);
            q.requestFocusInWindow();
        });
    }
}
