'use strict';
/* ضبط الأسطر العربية بالكشيدة (التطويل ـ) كما يفعل المنضّد العربي، بدل توسيع الفراغات وحدها.
   يمسّ العرض فقط: النص الأصلي يُحفظ ويُعاد منه في كل مرة، والنسخ يحذف التطويل.
   القواعد: التطويل بين حرفين متصلين فقط، لا في «لا»، لا في أول الكلمة ولا آخرها، نحو ثلثي الكلمة،
   أطول الكلمات أولًا وحتى 1.4em للكلمة، السطر الأخير على طوله، وإن قفزت كلمة إلى سطر آخر أُلغي الضبط. */
(() => {
  const TARGETS = '.sec-head p, .keep p, .notice > div, .hint, .att-note, .task > span';
  const ROOTS = ['#main', '#notice'];
  const TATWEEL = 'ـ';
  const JOINS = new Set([...'بتثجحخسشصضطظعغفقكلمنهيئ']);   // حروف تتصل بما بعدها
  const LETTER = /[ء-غف-ي]/;
  const MARK = /[ً-ٰٟ]/;                        // الحركات
  const ALEFS = new Set([...'اأإآ']);
  const orig = new WeakMap();                                  // العنصر ← HTML الأصلي
  const lastW = new WeakMap();

  /* مواضع الإدخال الممكنة في الكلمة: الفهرس الذي يُدرج عنده التطويل */
  function slots(word) {
    if (/[0-9٠-٩A-Za-z]/.test(word)) return [];
    const ch = [...word], out = [];
    const bases = ch.map((c, i) => (LETTER.test(c) ? i : -1)).filter(i => i >= 0);
    if (bases.length < 3) return [];
    for (let b = 0; b < bases.length - 1; b++) {
      const i = bases[b], n = bases[b + 1];
      if (!JOINS.has(ch[i])) continue;
      if (ch[i] === 'ل' && ALEFS.has(ch[n])) continue;         // لا تكسر لام ألف
      if (ch.slice(i + 1, n).some(c => !MARK.test(c))) continue; // بينهما شيء غير الحركات
      out.push({ at: n, rank: Math.abs((b + 1) / bases.length - 2 / 3) });
    }
    // الأقرب إلى ثلثي الكلمة أولًا
    return out.sort((a, b) => a.rank - b.rank).map(s => ch.slice(0, s.at).join('').length);
  }

  function unitOf(el) {
    const p = document.createElement('span');
    p.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    el.appendChild(p);
    p.textContent = 'ب' + TATWEEL.repeat(10) + 'ب'; const a = p.offsetWidth;
    p.textContent = 'بب'; const b = p.offsetWidth;
    p.remove();
    return (a - b) / 10;
  }

  function wrapWords(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    const spans = [];
    for (const t of nodes) {
      if (!t.nodeValue.trim()) continue;
      const frag = document.createDocumentFragment();
      for (const part of t.nodeValue.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
        const s = document.createElement('span'); s.className = 'kw'; s.textContent = part;
        frag.appendChild(s); spans.push(s);
      }
      t.replaceWith(frag);
    }
    return spans;
  }

  function lines(spans) {
    const out = [];
    for (const s of spans) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.top - s.offsetTop) < 4) last.spans.push(s);
      else out.push({ top: s.offsetTop, spans: [s] });
    }
    return out;
  }

  function justify(el) {
    if (!el.isConnected) return;
    if (!orig.has(el)) orig.set(el, el.innerHTML);
    el.innerHTML = orig.get(el);
    el.classList.remove('is-justified');
    const cs = getComputedStyle(el);
    if (cs.direction !== 'rtl' || !['start', 'right', 'justify'].includes(cs.textAlign)) return;
    const fs = parseFloat(cs.fontSize) || 16;
    const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (avail < fs * 14) return;
    const keep = el.style.textAlign; el.style.textAlign = 'start';
    const spans = wrapWords(el);
    const ls = lines(spans);
    if (ls.length < 2) { el.innerHTML = orig.get(el); el.style.textAlign = keep; return; }
    const unit = unitOf(el);
    if (!(unit > 0.5)) { el.innerHTML = orig.get(el); el.style.textAlign = keep; return; }
    const before = spans.map(s => s.offsetTop);
    const perWord = Math.max(1, Math.min(4, Math.floor((fs * 1.4) / unit))); // 2–4 تطويلات للكلمة، والباقي للفراغات
    for (const ln of ls.slice(0, -1)) {                      // السطر الأخير على طوله
      const left = Math.min(...ln.spans.map(s => s.offsetLeft));
      const right = Math.max(...ln.spans.map(s => s.offsetLeft + s.offsetWidth));
      let n = Math.floor((avail - (right - left) - 4) / (unit * 1.15));
      if (n <= 0) continue;
      const cand = ln.spans.map(s => ({ s, at: slots(s.textContent) })).filter(c => c.at.length)
        .sort((a, b) => b.s.textContent.length - a.s.textContent.length);
      for (const c of cand) {
        if (n <= 0) break;
        const k = Math.min(perWord, n), t = c.s.textContent, at = c.at[0];
        c.s.textContent = t.slice(0, at) + TATWEEL.repeat(k) + t.slice(at);
        n -= k;
      }
    }
    el.style.textAlign = keep;
    const moved = lines(spans).length !== ls.length || spans.some((s, i) => Math.abs(s.offsetTop - before[i]) >= 4);
    if (moved) { el.innerHTML = orig.get(el); return; }      // قفزت كلمة: بلا كشيدة
    el.classList.add('is-justified');
  }

  /* يُعاد الضبط إذا تغيّر عرض الكتلة */
  let rT;
  const ro = new ResizeObserver(entries => {
    const changed = entries.filter(e => {
      if (!e.target.isConnected) { ro.unobserve(e.target); return false; }
      const w = Math.round(e.contentRect.width), was = lastW.get(e.target);
      lastW.set(e.target, w);
      return was !== undefined && was !== w;
    }).map(e => e.target);
    if (!changed.length) return;
    clearTimeout(rT); rT = setTimeout(() => run(changed), 120);
  });

  let mo, busy = false;
  function run(list) {
    if (document.documentElement.lang !== 'ar') return;
    busy = true; mo && mo.disconnect();
    for (const el of list) {
      try { justify(el); } catch (e) { if (orig.has(el)) el.innerHTML = orig.get(el); }
      if (!lastW.has(el)) { lastW.set(el, undefined); ro.observe(el); }
    }
    watch(); busy = false;
  }
  const fresh = () => ROOTS.flatMap(r => [...document.querySelectorAll(`${r} :is(${TARGETS})`)]).filter(el => !orig.has(el) && !el.closest('[data-no-justify]'));
  let mT;
  function watch() {
    mo ||= new MutationObserver(() => { if (busy) return; clearTimeout(mT); mT = setTimeout(() => run(fresh()), 60); });
    ROOTS.forEach(r => { const el = document.querySelector(r); if (el) mo.observe(el, { childList: true, subtree: true }); });
  }

  // النسخ بلا تطويل
  document.addEventListener('copy', e => {
    const sel = getSelection(), txt = sel && sel.toString();
    if (!txt || !txt.includes(TATWEEL)) return;
    e.clipboardData.setData('text/plain', txt.replace(/ـ/g, ''));
    e.preventDefault();
  });

  const start = () => { run(fresh()); watch(); };
  // بعد تحميل الخطوط، لأن عرض الكلمات يتغيّر معها
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    // كل ما ضُبط قبل تحميل الخط يُعاد قياسه
    run(ROOTS.flatMap(r => [...document.querySelectorAll(`${r} :is(${TARGETS})`)]));
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.justifyArabic = () => run(ROOTS.flatMap(r => [...document.querySelectorAll(`${r} :is(${TARGETS})`)]));
})();
