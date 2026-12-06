/* القهوة الحية — HTML5 Canvas
   في رأس تبويب «حلقات النقاش»: الدلّة تميل وتصبّ القهوة في الفنجان تحتها، ويتصاعد البخار.
   طبقاتها من tools/coffee_layers.py (بايثون):
   - انقر الدلّة أو «صبّ القهوة» لتصبّ، وانقر الفنجان أو «ارتشف» لتشرب منه رشفة
   - حرّك المؤشر في البخار فيتمايل معه */
(() => {
  'use strict';
  const TAB_IMG = 't-circles';
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  let M = null, SPR = null;
  const ready = (window.COFFEE_JSON ? Promise.resolve(window.COFFEE_JSON) : fetch('assets/coffee.json?v=1').then(r => r.json()))
    .then(j => new Promise((ok, no) => { M = j; SPR = new Image(); SPR.onload = ok; SPR.onerror = no; SPR.src = 'assets/dallah.png?v=1'; }));

  const rad = d => d * Math.PI / 180;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  let head = null, stage, cv, ctx, raf = 0, visible = false;
  const S = {
    tilt: 0, flow: 0, level: 0,     // ميل الدلّة (0..1)، قوة السيل، امتلاء الفنجان (0..1)
    phase: 'idle', t: 0,            // idle | tiltIn | pour | tiltOut | sip
    sipFrom: 0, sipTo: 0, slosh: 0, sloshV: 0,
    steam: [], ripples: [], drops: [], clock: 0,
    px: -1e4, py: -1e4, pvx: 0
  };

  /* ---------- الهندسة ---------- */
  function geo() {
    const W = stage.clientWidth, H = stage.clientHeight, s = Math.max(W / M.img.w, H / M.img.h);
    return { W, H, s, ox: 0, oy: (H - M.img.h * s) / 2 };
  }
  const toImg = (g, x, y) => [(x - g.ox) / g.s, (y - g.oy) / g.s];
  function local(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function spoutTip() { // طرف البزبوز بعد الميل
    const a = rad(M.tilt * S.tilt), [px, py] = M.pivot, dx = M.spout[0] - px, dy = M.spout[1] - py;
    return [px + dx * Math.cos(a) - dy * Math.sin(a), py + dx * Math.sin(a) + dy * Math.cos(a)];
  }
  function surface() { // سطح القهوة في الفنجان حسب الامتلاء
    const C = M.cup, k = S.level;
    return { cx: C.cx, cy: lerp(C.empty.cy, C.full.cy, k), rx: lerp(C.empty.rx, C.full.rx, k), ry: lerp(C.empty.ry, C.full.ry, k) };
  }
  const overCup = (ix, iy) => ((ix - M.cup.cx) / (M.cup.rx + 6)) ** 2 + ((iy - M.cup.cy - 6) / (M.cup.ry + 16)) ** 2 <= 1;
  const overDallah = (ix, iy) => { const D = M.dallah; return ix >= D.x && ix <= D.x + D.w && iy >= D.y && iy <= D.y + D.h - 20 && !overCup(ix, iy); };

  /* ---------- الأفعال ---------- */
  function pour() {
    if (S.phase === 'tiltIn' || S.phase === 'pour') return;
    if (RM.matches) { S.level = 1; S.phase = 'idle'; draw(); return; }
    S.phase = 'tiltIn'; S.t = 0; wake();
  }
  function sip() {
    if (S.level <= .02 || S.phase !== 'idle') { if (S.level <= .02) pour(); return; }
    S.phase = 'sip'; S.t = 0; S.sipFrom = S.level; S.sipTo = Math.max(0, S.level - .34);
    S.sloshV += .9; wake();
  }

  function step(dt) {
    S.clock += dt; S.t += dt;
    if (S.phase === 'tiltIn') {
      S.tilt = ease(clamp(S.t / .8, 0, 1));
      if (S.t >= .8) { S.phase = 'pour'; S.t = 0; }
    } else if (S.phase === 'pour') {
      S.flow = clamp(S.t / .25, 0, 1) * clamp((2.6 - S.t) / .35, 0, 1);
      S.level = Math.min(1, S.level + dt * .44 * S.flow);
      if (S.flow > .2 && Math.random() < dt * 14) S.ripples.push({ r: 2, a: .5 });
      if (S.flow > .5 && Math.random() < dt * 10) S.drops.push({ x: 0, y: 0, vx: (Math.random() - .5) * 40, vy: -40 - Math.random() * 40, life: .5 });
      if (S.t >= 2.6 || S.level >= 1) { S.phase = 'tiltOut'; S.t = 0; S.flow = 0; }
    } else if (S.phase === 'tiltOut') {
      S.tilt = 1 - ease(clamp(S.t / .8, 0, 1));
      if (S.t >= .8) { S.phase = 'idle'; S.tilt = 0; }
    } else if (S.phase === 'sip') {
      S.level = lerp(S.sipFrom, S.sipTo, ease(clamp(S.t / .9, 0, 1)));
      if (S.t >= .9) S.phase = 'idle';
    }
    // تموّج السطح
    S.sloshV += (-S.slosh * 30 - S.sloshV * 4) * dt; S.slosh += S.sloshV * dt;
    // البخار من القهوة الساخنة
    if (!RM.matches && S.level > .25 && Math.random() < dt * 9 * S.level) {
      const sf = surface();
      S.steam.push({ x: sf.cx + (Math.random() - .5) * sf.rx, y: sf.cy, vy: -(10 + Math.random() * 10), r: 4 + Math.random() * 4, a: 0, life: 0, ph: Math.random() * 6, vx: 0 });
    }
    for (let i = S.steam.length - 1; i >= 0; i--) {
      const p = S.steam[i]; p.life += dt;
      const d = Math.hypot(p.x - S.px, p.y - S.py);
      if (d < 60) p.vx += S.pvx * .02 * (1 - d / 60);
      p.vx *= Math.pow(.2, dt);
      p.x += (Math.sin(S.clock * 1.7 + p.ph + p.life * 2) * 6 + p.vx) * dt; p.y += p.vy * dt; p.r += 7 * dt;
      p.a = Math.min(.16, p.life * .4) * clamp(1 - p.life / 3.2, 0, 1);
      if (p.life > 3.2) S.steam.splice(i, 1);
    }
    for (let i = S.ripples.length - 1; i >= 0; i--) { const r = S.ripples[i]; r.r += 26 * dt; r.a -= dt * .9; if (r.a <= 0) S.ripples.splice(i, 1); }
    for (let i = S.drops.length - 1; i >= 0; i--) { const d = S.drops[i]; d.vy += 300 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; if (d.life <= 0 || d.y > 2) S.drops.splice(i, 1); }
    S.pvx *= Math.pow(.05, dt);
    return S.phase !== 'idle' || S.steam.length || S.ripples.length || Math.abs(S.sloshV) > .01 || S.level > .25;
  }

  /* ---------- الرسم ---------- */
  function drawCoffee() {
    if (S.level <= .003) return;
    const C = M.cup, sf = surface();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(C.cx, C.cy, C.rx, C.ry, 0, 0, Math.PI * 2); ctx.clip();
    // جسم القهوة: ذهبي بالهيل والزعفران، أغمق عند الحواف
    let gr = ctx.createRadialGradient(sf.cx - sf.rx * .2, sf.cy - sf.ry * .3, 1, sf.cx, sf.cy, sf.rx * 1.1);
    gr.addColorStop(0, '#c99a52'); gr.addColorStop(.55, '#a87632'); gr.addColorStop(1, '#5a3812');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.ellipse(sf.cx, sf.cy, sf.rx, sf.ry, S.slosh * .08, 0, Math.PI * 2); ctx.fill();
    // حافة السطح عند جدار الفنجان
    ctx.strokeStyle = 'rgba(60,35,10,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(sf.cx, sf.cy, sf.rx - .7, sf.ry - .7, S.slosh * .08, 0, Math.PI * 2); ctx.stroke();
    // لمعة
    ctx.strokeStyle = 'rgba(255,236,190,.45)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(sf.cx + S.slosh * 3, sf.cy, sf.rx * .62, sf.ry * .5, 0, rad(200), rad(275)); ctx.stroke();
    // دوائر التموّج حيث يسقط السيل
    const [hx, hy] = landing(sf);
    for (const r of S.ripples) {
      ctx.strokeStyle = `rgba(255,225,170,${r.a * .6})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(hx, hy, r.r, r.r * sf.ry / sf.rx, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  function landing(sf) { return [sf.cx + 4, sf.cy - sf.ry * .15]; }

  function drawStream() {
    if (S.flow <= .01) return;
    const [tx, ty] = spoutTip(), sf = surface(), [hx, hy] = landing(sf);
    const w = 3.6 * S.flow;
    const c1x = tx + 10, c1y = ty + 6, c2x = hx + 4, c2y = hy - 22;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(70,40,10,.35)'; ctx.lineWidth = w + 1.4;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, hx, hy); ctx.stroke();
    const gr = ctx.createLinearGradient(tx, ty, hx, hy);
    gr.addColorStop(0, '#c99446'); gr.addColorStop(1, M.coffee);
    ctx.strokeStyle = gr; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.bezierCurveTo(c1x, c1y, c2x, c2y, hx, hy); ctx.stroke();
    // خيط لامع يجري في السيل
    ctx.setLineDash([3, 5]); ctx.lineDashOffset = -S.clock * 90;
    ctx.strokeStyle = 'rgba(255,232,180,.7)'; ctx.lineWidth = Math.max(.6, w * .3);
    ctx.beginPath(); ctx.moveTo(tx - .6, ty); ctx.bezierCurveTo(c1x - .6, c1y, c2x - .6, c2y, hx - .6, hy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = M.coffee;
    for (const d of S.drops) { ctx.beginPath(); ctx.arc(hx + d.x * .1, hy + d.y * .1, .9, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  function drawDallah() {
    const D = M.dallah, [px, py] = M.pivot;
    ctx.save();
    ctx.translate(px, py); ctx.rotate(rad(M.tilt * S.tilt)); ctx.translate(-px, -py);
    if (S.tilt > 0) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 8 * S.tilt; ctx.shadowOffsetX = 4 * S.tilt; ctx.shadowOffsetY = 2 * S.tilt; }
    ctx.drawImage(SPR, D.x, D.y);
    ctx.restore();
  }

  function drawSteam() {
    for (const p of S.steam) {
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      gr.addColorStop(0, `rgba(255,248,235,${p.a})`); gr.addColorStop(1, 'rgba(255,248,235,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function draw() {
    const g = geo(), dpr = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(g.W * dpr), ch = Math.round(g.H * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.W, g.H);
    ctx.translate(g.ox, g.oy); ctx.scale(g.s, g.s);
    drawCoffee();
    drawDallah();
    drawStream();
    drawSteam();
  }

  let last = 0;
  function loop(now) {
    raf = 0;
    if (!head || !head.isConnected || !visible || document.hidden) return;
    const dt = Math.min(.1, last ? (now - last) / 1000 : 1 / 60); last = now;
    const busy = step(dt);
    draw();
    if (busy) raf = requestAnimationFrame(loop);
  }
  function wake() { if (!raf && head && visible && !document.hidden && M) { last = 0; raf = requestAnimationFrame(loop); } }
  document.addEventListener('visibilitychange', wake);

  /* ---------- التركيب ---------- */
  let io = null;
  async function attach(h) {
    if (h.dataset.coffee) return;
    h.dataset.coffee = '1';
    try { await ready; } catch (e) { return; }
    head = h;
    h.classList.add('fx-live');
    stage = document.createElement('div');
    stage.className = 'fx-stage'; stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = '<div class="fx-plate" style="--plate:url(assets/t-circles-plate.webp)"></div><canvas></canvas><div class="fx-shade"></div>';
    h.prepend(stage);
    cv = stage.querySelector('canvas'); ctx = cv.getContext('2d');

    const box = document.createElement('div');
    box.className = 'fx-ctl no-print';
    box.innerHTML = '<button type="button" class="fx-btn" data-cf="pour">صبّ القهوة</button><button type="button" class="fx-btn" data-cf="sip">ارتشف</button><span class="fx-hint">انقر الدلّة لتصبّ، والفنجان لترتشف</span>';
    h.append(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-cf]'); if (!b) return;
      (b.dataset.cf === 'pour' ? pour : sip)();
    });

    h.addEventListener('pointermove', e => {
      const g = geo(), [x, y] = local(e), [ix, iy] = toImg(g, x, y);
      S.pvx = S.pvx * .5 + (ix - S.px) * 4; S.px = ix; S.py = iy;
      h.classList.toggle('fx-hover', overCup(ix, iy) || overDallah(ix, iy));
      if (S.steam.length) wake();
    });
    h.addEventListener('pointerleave', () => { S.px = S.py = -1e4; h.classList.remove('fx-hover'); });
    h.addEventListener('click', e => {
      if (e.target.closest('button,a,input')) return;
      const [x, y] = local(e), [ix, iy] = toImg(geo(), x, y);
      if (overCup(ix, iy)) sip(); else if (overDallah(ix, iy)) pour();
    });

    let played = false;
    try { played = sessionStorage.getItem('ftCoffee_played') === '1'; } catch (e) {}
    if (played || RM.matches) S.level = 1;
    if (io) io.disconnect();
    io = new IntersectionObserver(es => {
      visible = es[0].isIntersecting;
      if (visible && !played) {
        played = true;
        try { sessionStorage.setItem('ftCoffee_played', '1'); } catch (e) {}
        if (!RM.matches) setTimeout(pour, 500);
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
