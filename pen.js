/* القلم الكاتب — HTML5 Canvas
   في رأس تبويب «البيانات الشخصية والمهنية»: القلم يُنزع غطاؤه ويكتب «هدى» على الشهادة ثم يعود.
   طبقاته من tools/pen_layers.py (بايثون):
   - انقر القلم أو زر «اكتب هدى من جديد» ليعيد الكتابة
   - اسحب بالمؤشر أو بإصبعك على الورقة فيكتب القلم ما تخطّه، و«امسح الورقة» يمحوه */
(() => {
  'use strict';
  const TAB_IMG = 't-profile';
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  let M = null; // pen.json
  const IMG = {};
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const ready = fetch('assets/pen.json?v=1').then(r => r.json()).then(async j => {
    M = j;
    [IMG.barrel, IMG.cap, IMG.ink] = await Promise.all(['pen-barrel', 'pen-cap', 'pen-ink'].map(n => load(`assets/${n}.png?v=1`)));
  });

  const rad = d => d * Math.PI / 180;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const angLerp = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };

  const NIB = 30;               // طول السن والمقبض بنقاط الصورة
  const W_ANG = rad(32);        // ميل القلم وهو يكتب: ظهره نحو أسفل اليمين
  const SPEED = 150;            // سرعة الكتابة (نقطة صورة في الثانية)

  let head = null, stage, cv, ctx, revealC, rctx, inkOut, octx, raf = 0, visible = false;
  const S = {
    pose: null, capOff: 0,       // موضع القلم الحالي، وإزاحة الغطاء عن موضعه
    plan: [], step: 0, stepT: 0, // خطوات الحركة
    revealed: 0, full: 0,        // كم نقطة من مسار الحبر ظهرت، وظهور الكلمة كاملة
    free: [], drawing: false, idleT: 0
  };

  /* ---------- الهندسة ---------- */
  function geo() {
    const W = stage.clientWidth, H = stage.clientHeight, s = Math.max(W / M.img.w, H / M.img.h);
    return { W, H, s, ox: 0, oy: (H - M.img.h * s) / 2 };
  }
  const toImg = (g, x, y) => [(x - g.ox) / g.s, (y - g.oy) / g.s];
  function local(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function inPoly(x, y, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function nearPen(ix, iy) {
    const p = S.pose; if (!p) return false;
    const L = M.barrel.len, bx = p.x + Math.cos(p.a) * L / 2, by = p.y + Math.sin(p.a) * L / 2;
    return Math.hypot(ix - bx, iy - by) < L * .6;
  }

  /* ---------- أوضاع القلم: (x,y) موضع الحلقة الذهبية، a اتجاه الجسم منها، lift ارتفاعه، open نزع الغطاء ---------- */
  const rest = () => ({ x: M.pen.band[0], y: M.pen.band[1], a: rad(M.barrel.angle), lift: 0, open: 0 });
  function writing(tx, ty, lift) { // السن عند (tx,ty)
    return { x: tx + Math.cos(W_ANG) * NIB, y: ty + Math.sin(W_ANG) * NIB, a: W_ANG, lift, open: 1 };
  }
  const blend = (p, q, t) => ({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t), a: angLerp(p.a, q.a, t), lift: lerp(p.lift, q.lift, t), open: lerp(p.open, q.open, t) });

  /* ---------- خطة الكتابة ---------- */
  function planWord() {
    const P = [], st = M.strokes;
    S.revealed = 0; S.full = 0;
    P.push({ k: 'uncap', d: .8 });
    let from = null;
    st.forEach((s, i) => {
      const a = s[0];
      P.push({ k: 'move', d: i ? .32 : 1.1, to: writing(a[0], a[1], i ? .45 : 1) });
      P.push({ k: 'down', d: .12, to: writing(a[0], a[1], 0) });
      let L = 0; for (let j = 1; j < s.length; j++) L += Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]);
      P.push({ k: 'write', d: Math.max(.25, L / SPEED), stroke: i });
      from = s[s.length - 1];
      P.push({ k: 'up', d: .12, to: writing(from[0], from[1], .45) });
    });
    P.push({ k: 'settle', d: .5 });
    P.push({ k: 'move', d: 1.1, to: { ...rest(), open: 1, lift: 1 } });
    P.push({ k: 'recap', d: .7 });
    S.plan = P; S.step = 0; S.stepT = 0; S.from = S.pose;
    wake();
  }
  function finish() { // الحالة النهائية دون حركة
    S.plan = []; S.pose = rest(); S.capOff = 0; S.full = 1; S.revealed = Infinity;
  }

  function strokeOffset(i) { let n = 0; for (let k = 0; k < i; k++) n += M.strokes[k].length; return n; }

  function advance(dt) {
    if (S.drawing || !S.plan.length) return false;
    const st = S.plan[S.step];
    if (!st) return false;
    S.stepT += dt;
    const t = Math.min(1, S.stepT / st.d), e = ease(t);
    if (st.k === 'uncap') { S.capOff = 46 * e; S.pose = { ...rest(), lift: e, open: e }; }
    else if (st.k === 'recap') { S.capOff = 46 * (1 - e); S.pose = { ...rest(), lift: 1 - e, open: 1 - e }; }
    else if (st.to) S.pose = blend(S.from, st.to, e);
    else if (st.k === 'write') {
      const s = M.strokes[st.stroke], idx = Math.min(s.length - 1, Math.floor(t * (s.length - 1)));
      const p = s[idx], q = s[Math.min(s.length - 1, idx + 1)], f = t * (s.length - 1) - idx;
      const jig = Math.sin(S.stepT * 37) * .25;
      S.pose = writing(lerp(p[0], q[0], f) + jig, lerp(p[1], q[1], f), 0);
      S.revealed = strokeOffset(st.stroke) + idx + 1;
    } else if (st.k === 'settle') S.full = e;
    if (t >= 1) {
      if (st.k === 'write') S.revealed = strokeOffset(st.stroke + 1);
      S.step++; S.stepT = 0; S.from = S.pose;
      if (S.step >= S.plan.length) { S.plan = []; S.full = 1; return false; }
    }
    return true;
  }

  /* ---------- الرسم ---------- */
  function drawSprite(img, meta, x, y, a, lift, g) {
    ctx.save();
    ctx.translate(g.ox + x * g.s, g.oy + y * g.s);
    ctx.rotate(a);
    const k = g.s * (1 + .07 * lift);
    ctx.scale(k, k);
    ctx.shadowColor = `rgba(0,0,0,${.5 - .15 * lift})`;
    ctx.shadowBlur = (3 + 10 * lift) * g.s;
    ctx.shadowOffsetX = (4 + 14 * lift) * g.s; ctx.shadowOffsetY = (3 + 10 * lift) * g.s;
    ctx.drawImage(img, -meta.ax, -meta.ay);
    ctx.restore();
  }
  function drawNib(p, g) { // المقبض الأسود والسن الذهبي من الحلقة نحو طرف الكتابة
    if (p.open < .05) return;
    const k = g.s * (1 + .07 * p.lift), h = M.pen.half;
    ctx.save();
    ctx.translate(g.ox + p.x * g.s, g.oy + p.y * g.s);
    ctx.rotate(p.a + Math.PI);
    ctx.scale(k, k);
    ctx.globalAlpha = Math.min(1, p.open * 1.5);
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 6; ctx.shadowOffsetX = 5; ctx.shadowOffsetY = 4;
    // المقبض
    let gr = ctx.createLinearGradient(0, -h, 0, h);
    gr.addColorStop(0, '#2a1d12'); gr.addColorStop(.35, '#6b4a2c'); gr.addColorStop(.55, '#1a120b'); gr.addColorStop(1, '#0b0806');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(0, -h * .78); ctx.lineTo(11, -h * .62); ctx.lineTo(11, h * .62); ctx.lineTo(0, h * .78); ctx.closePath(); ctx.fill();
    // السن
    gr = ctx.createLinearGradient(0, -h, 0, h);
    gr.addColorStop(0, '#8a6a2a'); gr.addColorStop(.4, '#f3dd9a'); gr.addColorStop(.6, '#c9a24f'); gr.addColorStop(1, '#6b4f1c');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(10, -h * .58); ctx.quadraticCurveTo(22, -h * .45, NIB, 0); ctx.quadraticCurveTo(22, h * .45, 10, h * .58); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(40,28,10,.85)'; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(NIB, 0); ctx.stroke();
    ctx.fillStyle = 'rgba(40,28,10,.85)'; ctx.beginPath(); ctx.arc(16.5, 0, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function composeInk() {
    const I = M.ink;
    rctx.clearRect(0, 0, I.w, I.h);
    rctx.fillStyle = '#000';
    let n = 0;
    outer: for (const s of M.strokes) for (const p of s) {
      if (n++ >= S.revealed) break outer;
      rctx.beginPath(); rctx.arc(p[0] - I.x, p[1] - I.y, p[2] + 1.2, 0, Math.PI * 2); rctx.fill();
    }
    if (S.full > 0) { rctx.globalAlpha = S.full; rctx.fillRect(0, 0, I.w, I.h); rctx.globalAlpha = 1; }
    octx.clearRect(0, 0, I.w, I.h);
    octx.globalCompositeOperation = 'source-over';
    octx.drawImage(revealC, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.drawImage(IMG.ink, 0, 0);
  }

  function draw() {
    const g = geo(), dpr = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(g.W * dpr), ch = Math.round(g.H * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.W, g.H);

    // الحبر: الكلمة، ثم ما خطّه المستخدم
    composeInk();
    ctx.save();
    ctx.translate(g.ox, g.oy); ctx.scale(g.s, g.s);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(inkOut, M.ink.x, M.ink.y);
    if (S.free.length) {
      ctx.beginPath();
      M.paper.poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath(); ctx.clip();
      ctx.strokeStyle = M.ink.color; ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = 4.2;
      for (const s of S.free) {
        if (s.length < 2) { const [x, y] = s[0]; ctx.beginPath(); ctx.arc(x, y, 2.1, 0, Math.PI * 2); ctx.fillStyle = M.ink.color; ctx.fill(); continue; }
        ctx.beginPath(); ctx.moveTo(s[0][0], s[0][1]);
        for (let i = 1; i < s.length - 1; i++) ctx.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2);
        ctx.lineTo(s[s.length - 1][0], s[s.length - 1][1]); ctx.stroke();
      }
    }
    ctx.restore();

    // الغطاء والقلم: الغطاء فوق الجسم وهو مغلق، وتحته على الطاولة وهو مفتوح
    const p = S.pose, ca = rad(M.capSprite.angle);
    const cx = M.pen.band[0] + Math.cos(ca) * S.capOff, cy = M.pen.band[1] + Math.sin(ca) * S.capOff;
    const capLift = p.open > .02 && p.open < .98 ? .4 : 0;
    if (p.open > .5) drawSprite(IMG.cap, M.capSprite, cx, cy, ca, capLift, g);
    drawNib(p, g);
    drawSprite(IMG.barrel, M.barrel, p.x, p.y, p.a, p.lift, g);
    if (p.open <= .5) drawSprite(IMG.cap, M.capSprite, cx, cy, ca, capLift, g);
  }

  /* ---------- الحلقة ---------- */
  let last = 0;
  function loop(now) {
    raf = 0;
    if (!head || !head.isConnected || !visible || document.hidden) return;
    const dt = Math.min(.1, last ? (now - last) / 1000 : 1 / 60); last = now;
    let busy = advance(dt);
    if (!S.drawing && S.idleT > 0) { // بعد الكتابة الحرة يعود القلم إلى مكانه
      S.idleT -= dt; busy = true;
      if (S.idleT <= 0) { S.idleT = 0; S.from = S.pose; S.plan = [{ k: 'move', d: 1, to: { ...rest(), open: 1, lift: 1 } }, { k: 'recap', d: .7 }]; S.step = 0; S.stepT = 0; }
    }
    draw();
    if (busy || S.drawing) raf = requestAnimationFrame(loop);
  }
  function wake() { if (!raf && head && visible && !document.hidden && M) { last = 0; raf = requestAnimationFrame(loop); } }
  document.addEventListener('visibilitychange', wake);

  /* ---------- التركيب ---------- */
  let io = null;
  async function attach(h) {
    if (h.dataset.pen) return;
    h.dataset.pen = '1';
    try { await ready; } catch (e) { return; }
    head = h;
    h.classList.add('pen-live');
    stage = document.createElement('div');
    stage.className = 'pen-stage'; stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = '<div class="pen-plate"></div><canvas></canvas><div class="pen-shade"></div>';
    h.prepend(stage);
    cv = stage.querySelector('canvas'); ctx = cv.getContext('2d');
    revealC = Object.assign(document.createElement('canvas'), { width: M.ink.w, height: M.ink.h }); rctx = revealC.getContext('2d');
    inkOut = Object.assign(document.createElement('canvas'), { width: M.ink.w, height: M.ink.h }); octx = inkOut.getContext('2d');

    const box = document.createElement('div');
    box.className = 'pen-ctl no-print';
    box.innerHTML = '<button type="button" class="pen-btn" data-pen="again">اكتب «هدى» من جديد</button><button type="button" class="pen-btn" data-pen="clear">امسح الورقة</button><span class="pen-hint">اسحب على الورقة ليكتب القلم بخطّك</span>';
    h.append(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-pen]'); if (!b) return;
      S.free = [];
      if (RM.matches) { finish(); wake(); draw(); return; }
      if (b.dataset.pen === 'again') { S.pose = S.pose || rest(); planWord(); }
      else { S.revealed = 0; S.full = 0; draw(); }
    });

    const g0 = () => geo();
    h.addEventListener('pointerdown', e => {
      if (e.target.closest('button,a,input')) return;
      const [x, y] = local(e), [ix, iy] = toImg(g0(), x, y);
      if (nearPen(ix, iy) && !S.plan.length) { S.free = []; planWord(); return; }
      if (!inPoly(ix, iy, M.paper.poly) || S.plan.length) return;
      S.drawing = true; S.idleT = 0; S.capOff = 46;
      S.free.push([[ix, iy]]);
      S.pose = writing(ix, iy, 0);
      h.setPointerCapture(e.pointerId); e.preventDefault(); wake();
    });
    h.addEventListener('pointermove', e => {
      const [x, y] = local(e), [ix, iy] = toImg(g0(), x, y);
      h.classList.toggle('pen-hover', !S.drawing && (nearPen(ix, iy) || inPoly(ix, iy, M.paper.poly)));
      if (!S.drawing) return;
      const s = S.free[S.free.length - 1], q = s[s.length - 1];
      if (Math.hypot(ix - q[0], iy - q[1]) > 1.2) s.push([ix, iy]);
      S.pose = writing(ix, iy, 0);
    });
    const up = () => { if (!S.drawing) return; S.drawing = false; S.idleT = 1.4; S.pose = { ...S.pose, lift: .5 }; wake(); };
    h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);

    // يكتب أول مرة في الزيارة، ثم تبقى الكلمة مكتوبة
    let played = false;
    try { played = sessionStorage.getItem('ftPen_played') === '1'; } catch (e) {}
    S.pose = rest(); S.capOff = 0;
    if (played || RM.matches) finish();
    if (io) io.disconnect();
    io = new IntersectionObserver(es => {
      visible = es[0].isIntersecting;
      if (visible && !played && !RM.matches) {
        played = true;
        try { sessionStorage.setItem('ftPen_played', '1'); } catch (e) {}
        setTimeout(planWord, 450);
      }
      if (visible) { draw(); wake(); }
    }, { threshold: .4 });
    io.observe(h);
    new ResizeObserver(() => { if (visible) draw(); }).observe(stage);
  }

  function scan() {
    const h = [...document.querySelectorAll('.sec-head')].find(x => (x.getAttribute('style') || '').includes(TAB_IMG));
    if (h) attach(h);
  }
  const start = () => {
    scan();
    new MutationObserver(scan).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
