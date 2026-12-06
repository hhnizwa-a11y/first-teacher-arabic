/* القنديل الحي — HTML5 Canvas
   اللهب يُرسم حيًّا فوق صورة الواجهة (لوحاها من tools/lamp_layers.py بالبايثون):
   - انقر القنديل لتشعله أو تطفئه، أو استعمل زر «القنديل» في الواجهة
   - مرّر العجلة فوقه أو اسحب مقبض الفتيل (أو منزلق «الفتيل») لرفع اللهب وخفضه
   - حرّك المؤشر قرب اللهب فيميل عنه، ومرّره عليه بسرعة فيطفئه كأنك نفخته
   - وهو مطفأ يصير المؤشر شمعة صغيرة تضيء ما حولها */
(() => {
  'use strict';
  let META = {
    img: { w: 1920, h: 1072 },
    flame: { cx: 151, base: 206, w: 40, h: 62 },
    lamp: { x: 7, y: 0, w: 288, h: 653 },
    knob: { x: 243, y: 268, r: 22 }
  };
  fetch('assets/lamp.json?v=1').then(r => (r.ok ? r.json() : null)).then(j => { if (j && j.flame) META = j; }).catch(() => {});

  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const store = {
    get(k, d) { try { const v = localStorage.getItem('ftLamp_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ftLamp_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  const st = {
    on: store.get('on', true),
    wick: store.get('wick', 1),      // 0.45 … 1.5
    level: store.get('on', true) ? 1 : 0, // سطوع فعلي يلحق بـ on
    lean: 0, gust: 0,                // ميل اللهب، وهبّة الهواء من حركة المؤشر
    px: -1e4, py: -1e4, vx: 0, inside: false, lastMove: 0,
    smoke: [], embers: [], t: 0, noise: 0, noiseV: 0
  };

  let hero = null, stage, offLayer, cv, ctx, btn, range, hint, raf = 0, visible = true, dragKnob = null;

  /* ---------- الهندسة: نقاط الصورة ← نقاط اللوحة (cover، مثبتة يسارًا ووسطًا) ---------- */
  function geo() {
    const W = stage.clientWidth, H = stage.clientHeight, iw = META.img.w, ih = META.img.h;
    const s = Math.max(W / iw, H / ih);
    return { W, H, s, ox: 0, oy: (H - ih * s) / 2 };
  }
  const P = (g, x, y) => [g.ox + x * g.s, g.oy + y * g.s];

  function local(e) {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function overLamp(x, y) {
    const g = geo(), L = META.lamp, [ax, ay] = P(g, L.x, L.y), [bx, by] = P(g, L.x + L.w, L.y + L.h);
    return x >= ax && x <= bx && y >= ay && y <= by;
  }
  function overKnob(x, y) {
    const g = geo(), K = META.knob, [kx, ky] = P(g, K.x, K.y);
    return Math.hypot(x - kx, y - ky) <= Math.max(16, K.r * g.s * 1.4);
  }

  /* ---------- الحالة ---------- */
  function setOn(v, why) {
    if (st.on === v) return;
    st.on = v; store.set('on', v);
    if (!v) puffSmoke(why === 'blow' ? 1.6 : 1);
    else st.level = Math.max(st.level, .04); // شرارة الإشعال
    sync(); wake();
  }
  function setWick(v) {
    st.wick = Math.min(1.5, Math.max(.45, v)); store.set('wick', +st.wick.toFixed(2));
    if (range) range.value = st.wick;
    wake();
  }
  function sync() {
    if (!hero) return;
    hero.classList.toggle('lamp-out', !st.on);
    if (btn) {
      btn.setAttribute('aria-pressed', String(st.on));
      btn.querySelector('span').textContent = st.on ? 'أطفئ القنديل' : 'أشعل القنديل';
    }
    if (hint) hint.textContent = st.on ? 'مرّر المؤشر قرب اللهب، واستعمل العجلة فوق القنديل لرفع الفتيل' : 'انقر القنديل لإشعاله';
  }

  /* ---------- الدخان والشرر ---------- */
  function puffSmoke(k) {
    if (RM.matches) return;
    for (let i = 0; i < 9 * k; i++) {
      st.smoke.push({ x: (Math.random() - .5) * 6, y: 0, vx: (Math.random() - .5) * .25, vy: -(.55 + Math.random() * .5), r: 4 + Math.random() * 5, a: .38, age: -i * 5, ph: Math.random() * 6 });
    }
  }
  function spawnEmber() {
    st.embers.push({ x: (Math.random() - .5) * 8, y: -10, vx: (Math.random() - .5) * .35, vy: -(.9 + Math.random() * 1.1), life: 1 });
  }

  /* ---------- الرسم ---------- */
  function flameNoise(dt) {
    // تذبذب ناعم: مجموع موجات + مشي عشوائي محدود
    st.noiseV += (Math.random() - .5) * .06 * dt - st.noise * .02 * dt;
    st.noiseV *= .9; st.noise += st.noiseV;
    const t = st.t, calm = RM.matches ? .25 : 1;
    return calm * (Math.sin(t * 7.3) * .035 + Math.sin(t * 13.1 + 1.7) * .025 + Math.sin(t * 2.1) * .03 + st.noise * .25);
  }

  function draw(dt) {
    const g = geo(), dpr = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(g.W * dpr), ch = Math.round(g.H * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.W, g.H);

    const F = META.flame, [fx, fb] = P(g, F.cx, F.base), s = g.s;
    // السطوع يلحق بالحالة: الإشعال يأخذ ثانية ونصفًا، والإطفاء أسرع
    const target = st.on ? 1 : 0, rate = st.on ? .9 : 2.6;
    st.level += (target - st.level) * Math.min(1, rate * dt);
    if (Math.abs(target - st.level) < .002) st.level = target;

    const fl = flameNoise(dt);
    const wickK = .55 + .45 * st.wick; // أثر الفتيل في الضوء
    const bright = st.level * wickK * (1 + fl * .9);

    // ضوء الغرفة: اللوح المطفأ يظهر بقدر ما يخفت اللهب
    offLayer.style.opacity = String(Math.min(1, Math.max(0, 1 - bright * 1.08)).toFixed(3));
    hero.style.setProperty('--lamp', Math.max(0, bright).toFixed(3));

    // الريح: المؤشر قرب اللهب يدفعه بعيدًا، والسرعة تزيد الدفع
    let push = 0;
    if (st.inside) {
      const dx = fx - st.px, dy = (fb - F.h * s * .6) - st.py, d = Math.hypot(dx, dy), R = 190 * Math.max(.6, s * 1.6);
      if (d < R) {
        const near = 1 - d / R;
        push = Math.sign(dx || 1) * near * near * (.35 + Math.min(1.6, Math.abs(st.vx) / 900));
        // مرور سريع فوق اللهب = نفخة تطفئه
        if (st.on && st.level > .7 && d < 46 * Math.max(.7, s * 1.8) && Math.abs(st.vx) > 1500 && !RM.matches) setOn(false, 'blow');
      }
    }
    st.gust += (push - st.gust) * Math.min(1, 6 * dt);
    st.lean += (st.gust + fl * .6 - st.lean) * Math.min(1, 9 * dt);
    st.vx *= Math.pow(.02, dt);

    ctx.globalCompositeOperation = 'lighter';
    if (st.level > .01) {
      const fh = F.h * s * (.55 + .62 * st.wick) * Math.pow(st.level, .7) * (1 + fl * .6);
      const fw = F.w * s * .6 * (.75 + .3 * st.wick) * Math.pow(st.level, .5) * (1 - fl * .25);
      const tipX = fx + st.lean * fh * .9, tipY = fb - fh;

      // وهج الغرفة الكبير
      let gr = ctx.createRadialGradient(fx, fb - fh * .5, 0, fx, fb - fh * .5, 520 * s * 1.2 + 60);
      gr.addColorStop(0, `rgba(255,170,80,${.2 * bright})`);
      gr.addColorStop(.35, `rgba(255,130,50,${.08 * bright})`);
      gr.addColorStop(1, 'rgba(255,110,40,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, g.W, g.H);

      // وهج الزجاجة
      gr = ctx.createRadialGradient(fx, fb - fh * .45, 0, fx, fb - fh * .45, fh * 2.2);
      gr.addColorStop(0, `rgba(255,214,140,${.75 * bright})`);
      gr.addColorStop(.4, `rgba(255,160,70,${.26 * bright})`);
      gr.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(fx, fb - fh * .45, fh * 2.2, fh * 2.6, 0, 0, Math.PI * 2); ctx.fill();

      // جسم اللهب: قطرة مقلوبة بثلاث طبقات
      const shape = (k, kw) => {
        const w = fw * kw, h = fh * k, tx = fx + (tipX - fx) * k, ty = fb - h;
        ctx.beginPath();
        ctx.moveTo(fx, fb + w * .12);
        ctx.bezierCurveTo(fx - w * 1.15, fb - h * .05, fx - w * .75 + (tx - fx) * .35, fb - h * .62, tx, ty);
        ctx.bezierCurveTo(fx + w * .75 + (tx - fx) * .35, fb - h * .62, fx + w * 1.15, fb - h * .05, fx, fb + w * .12);
        ctx.closePath();
      };
      gr = ctx.createLinearGradient(fx, fb, tipX, tipY);
      gr.addColorStop(0, `rgba(255,120,30,${.55 * st.level})`);
      gr.addColorStop(.5, `rgba(255,150,40,${.45 * st.level})`);
      gr.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = gr; shape(1.12, 1.3); ctx.fill();

      gr = ctx.createLinearGradient(fx, fb, tipX, tipY);
      gr.addColorStop(0, `rgba(255,220,120,${.95 * st.level})`);
      gr.addColorStop(.55, `rgba(255,190,80,${.85 * st.level})`);
      gr.addColorStop(1, `rgba(255,150,50,${.1 * st.level})`);
      ctx.fillStyle = gr; shape(1, 1); ctx.fill();

      gr = ctx.createRadialGradient(fx, fb - fh * .3, 0, fx, fb - fh * .3, fw * 1.1);
      gr.addColorStop(0, `rgba(255,255,245,${st.level})`);
      gr.addColorStop(.6, `rgba(255,245,200,${.85 * st.level})`);
      gr.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = gr; shape(.62, .62); ctx.fill();

      // الأزرق عند الفتيل
      ctx.globalCompositeOperation = 'source-over';
      gr = ctx.createRadialGradient(fx, fb, 0, fx, fb, fw * .9);
      gr.addColorStop(0, `rgba(70,110,255,${.35 * st.level})`);
      gr.addColorStop(1, 'rgba(70,110,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(fx, fb - fw * .1, fw * .75, fw * .45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';

      // الشرر
      if (!RM.matches && st.level > .8 && Math.random() < dt * (.6 + st.wick * 1.4)) spawnEmber();
    }

    // الشرر يصعد ويخبو داخل الزجاجة
    for (let i = st.embers.length - 1; i >= 0; i--) {
      const e = st.embers[i];
      e.x += (e.vx + st.lean * .6) * dt * 60; e.y += e.vy * dt * 60; e.life -= dt * .9;
      if (e.life <= 0) { st.embers.splice(i, 1); continue; }
      const ex = fx + e.x * s * 2, ey = fb - F.h * s + e.y * s * 2;
      ctx.fillStyle = `rgba(255,${170 + 60 * e.life | 0},90,${e.life})`;
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(.8, 1.6 * s * 2 * e.life), 0, Math.PI * 2); ctx.fill();
    }

    // الدخان بعد الإطفاء
    ctx.globalCompositeOperation = 'source-over';
    for (let i = st.smoke.length - 1; i >= 0; i--) {
      const p = st.smoke[i];
      p.age += dt * 60;
      if (p.age < 0) continue;
      p.x += (p.vx + Math.sin(p.age * .05 + p.ph) * .35) * dt * 60; p.y += p.vy * dt * 60; p.r += .09 * dt * 60; p.a -= .0028 * dt * 60;
      if (p.a <= 0) { st.smoke.splice(i, 1); continue; }
      const sx = fx + p.x * s * 2, sy = fb + p.y * s * 2;
      const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, p.r * s * 2.4);
      gr.addColorStop(0, `rgba(205,200,190,${p.a})`); gr.addColorStop(1, 'rgba(205,200,190,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy, p.r * s * 2.4, 0, Math.PI * 2); ctx.fill();
    }

    // القنديل مطفأ: المؤشر شمعة يد صغيرة
    if (st.inside && st.level < .9) {
      const k = 1 - st.level / .9;
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(st.px, st.py, 0, st.px, st.py, 150);
      gr.addColorStop(0, `rgba(255,190,110,${.22 * k})`); gr.addColorStop(1, 'rgba(255,160,80,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(st.px, st.py, 150, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- الحلقة: تعمل فقط والواجهة ظاهرة ---------- */
  let last = 0;
  function loop(now) {
    raf = 0;
    if (!hero || !hero.isConnected || !visible || document.hidden) return;
    const dt = Math.min(.12, last ? (now - last) / 1000 : 1 / 60); last = now;
    st.t += dt;
    draw(dt);
    raf = requestAnimationFrame(loop);
  }
  function wake() { if (!raf && hero && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } }
  document.addEventListener('visibilitychange', wake);
  RM.addEventListener && RM.addEventListener('change', wake);

  /* ---------- التركيب على الواجهة (تُعاد كتابتها عند كل تنقّل) ---------- */
  let io = null;
  function attach(h) {
    if (h.dataset.lamp) return;
    h.dataset.lamp = '1'; hero = h;
    h.classList.add('lamp-live');
    stage = document.createElement('div');
    stage.className = 'lamp-stage'; stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = '<div class="lamp-plate lamp-lit"></div><div class="lamp-plate lamp-off"></div><canvas></canvas><div class="lamp-shade"></div>';
    h.prepend(stage);
    offLayer = stage.querySelector('.lamp-off'); cv = stage.querySelector('canvas'); ctx = cv.getContext('2d');

    const acts = h.querySelector('.hero-actions');
    if (acts) {
      const box = document.createElement('div');
      box.className = 'lamp-ctl no-print';
      box.innerHTML = `<button type="button" class="btn ghost lamp-btn" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c2.6 3 3.6 5.2 3.6 7.1A3.6 3.6 0 0 1 12 12.7a3.6 3.6 0 0 1-3.6-3.6C8.4 7.2 9.4 5 12 2Z"/><path d="M7 15h10l-1.2 6H8.2L7 15Z"/></svg><span>أطفئ القنديل</span></button>
        <label class="lamp-wick"><span>الفتيل</span><input type="range" min="0.45" max="1.5" step="0.05" aria-label="ارتفاع الفتيل"></label>
        <p class="lamp-hint" aria-live="polite"></p>`;
      acts.after(box);
      btn = box.querySelector('.lamp-btn'); range = box.querySelector('input'); hint = box.querySelector('.lamp-hint');
      range.value = st.wick;
      btn.addEventListener('click', () => setOn(!st.on));
      range.addEventListener('input', () => setWick(+range.value));
    }

    h.addEventListener('pointermove', e => {
      const [x, y] = local(e), now = performance.now(), dtm = Math.max(8, now - st.lastMove);
      if (st.inside) st.vx = st.vx * .5 + ((x - st.px) / dtm * 1000) * .5;
      st.px = x; st.py = y; st.inside = true; st.lastMove = now;
      if (dragKnob) { setWick(dragKnob.w + (dragKnob.y - y) / 90); return; }
      h.classList.toggle('lamp-hover', overLamp(x, y) || overKnob(x, y));
      wake();
    });
    h.addEventListener('pointerleave', () => { st.inside = false; h.classList.remove('lamp-hover'); });
    h.addEventListener('pointerdown', e => {
      if (e.target.closest('a,button,input,label')) return;
      const [x, y] = local(e);
      if (overKnob(x, y)) { dragKnob = { y, w: st.wick }; h.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    h.addEventListener('pointerup', e => {
      const [x, y] = local(e);
      if (dragKnob) { const moved = Math.abs(dragKnob.y - y) > 4; dragKnob = null; if (moved) return; }
      if (e.target.closest('a,button,input,label')) return;
      if (overLamp(x, y) || overKnob(x, y)) setOn(!st.on);
    });
    h.addEventListener('wheel', e => {
      const [x, y] = local(e);
      if (!(overLamp(x, y) || overKnob(x, y))) return;
      e.preventDefault();
      if (!st.on) setOn(true);
      setWick(st.wick - Math.sign(e.deltaY) * .08);
    }, { passive: false });

    if (io) io.disconnect();
    io = new IntersectionObserver(es => { visible = es[0].isIntersecting; wake(); });
    io.observe(h);
    sync(); wake();
  }

  /* ---------- رؤوس التبويبات: ضوء دافئ يتبع المؤشر ---------- */
  document.addEventListener('pointermove', e => {
    const head = e.target.closest && e.target.closest('.sec-head');
    if (!head) return;
    const r = head.getBoundingClientRect();
    head.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
    head.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
  }, { passive: true });

  function scan() { const h = document.querySelector('.hero'); if (h) attach(h); }
  const start = () => {
    scan();
    const main = document.getElementById('main') || document.body;
    new MutationObserver(scan).observe(main, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
