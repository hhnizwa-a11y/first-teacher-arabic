'use strict';
/* تفاعل الصفحة: حركة دخول التبويب، إبراز الجديد وما وصل من جهاز آخر، احتفال الإنجاز،
   اختصارات لوحة المفاتيح، نافذة المساعدة، وزر العودة إلى أعلى الصفحة.
   لا يغيّر هذا الملف شيئًا من بيانات السجل: كله عرض فوق ما يرسمه app.js */
(() => {
  const A = window.ftApp;
  if (!A) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const main = $('#main');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => calm.matches;
  const sel = (attr, id) => `[${attr}="${CSS.escape(id)}"]`;

  /* صنف مؤقت يُشغّل حركة ثم يُزال */
  function mark(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;            // تُعاد الحركة إن كان الصنف موجودًا
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }

  /* ---------- دخول التبويب ---------- */
  let enterT = 0;
  function enter() {
    clearTimeout(enterT);
    if (still()) return;
    main.classList.add('entering');
    enterT = setTimeout(() => main.classList.remove('entering'), 1300);
    countUp();
  }
  /* أرقام الواجهة تعدّ من الصفر إلى قيمتها */
  function countUp() {
    const items = [];
    $$('.pulse .v, .ring span', main).forEach(el => {
      const node = el.firstChild;
      if (!node || node.nodeType !== 3) return;
      const m = /^(\d+)(%?)$/.exec(node.nodeValue.trim());
      if (m && +m[1] > 1) items.push({ node, to: +m[1], tail: m[2], end: node.nodeValue });
    });
    if (!items.length) return;
    const t0 = performance.now(), D = 800;
    let done = false;
    const fin = () => { if (done) return; done = true; items.forEach(i => { if (i.node.isConnected) i.node.nodeValue = i.end; }); };
    const tick = now => {
      if (done) return;
      const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
      items.forEach(i => { if (i.node.isConnected) i.node.nodeValue = Math.round(i.to * e) + i.tail; });
      if (k < 1) requestAnimationFrame(tick); else fin();
    };
    items.forEach(i => { i.node.nodeValue = '0' + i.tail; });
    requestAnimationFrame(tick);
    setTimeout(fin, D + 400);       // الصفحة المخفية لا تُشغّل الإطارات: تُكتب القيمة النهائية على أي حال
  }
  /* نتيجة البحث: يُمرَّر إلى الصف أو المرفق ويُبرَز */
  function hit(d) {
    const el = d.row ? $(sel('data-row', d.row), main) : $(sel('data-aid', d.att), main);
    if (!el) return;
    setTimeout(() => {
      if (!el.isConnected) return;
      el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
      mark(el, 'jump-hit', 2600);
    }, 80);
  }
  document.addEventListener('ft:render', e => {
    // إعادة الرسم داخل التبويب نفسه لا تُعيد حركة الدخول
    clearTimeout(enterT); main.classList.remove('entering');
    if (e.detail && e.detail.row && !still()) mark($(sel('data-row', e.detail.row), main), 'row-new', 2300);
  });
  document.addEventListener('ft:route', e => {
    enter();
    if (e.detail && (e.detail.row || e.detail.att)) hit(e.detail);
  });

  /* ---------- حذف صف: ينطوي ثم يُحذف ---------- */
  function out(el) {
    if (still() || !el || !el.isConnected) return Promise.resolve();
    el.classList.add('row-out');
    return new Promise(res => setTimeout(res, 210));
  }

  /* ---------- ما تغيّر بعد تحديث من جهاز آخر ---------- */
  const val = el => el.type === 'checkbox' ? (el.checked ? '1' : '') : (el.value ?? el.textContent ?? '');
  function snap() {
    const m = new Map();
    $$('[data-row]', main).forEach(el => { if (el.dataset.row) m.set('r:' + el.dataset.row, $$('input, select, textarea, .ro', el).map(val).join('\u0001')); });
    $$('[data-aid]', main).forEach(el => m.set('a:' + el.dataset.aid, '1'));
    $$('[data-f], [data-m], [data-task], [data-tt]', main).forEach(el => m.set('c:' + (el.dataset.f || el.dataset.m || el.dataset.task || el.dataset.tt), val(el)));
    $$('.pulse a', main).forEach((el, i) => m.set('p:' + i, el.textContent));
    return { sec: A.current, m };
  }
  /* يُبرز ما اختلف عن اللقطة السابقة في التبويب نفسه، ويعيد عدد ما تغيّر */
  function flash(prev) {
    if (!prev || prev.sec !== A.current) return 0;
    const now = snap().m;
    let n = 0;
    const lit = el => { if (el && !still()) mark(el, 'row-flash', 2400); };
    now.forEach((v, k) => {
      if (prev.m.get(k) === v) return;
      n++;
      const id = k.slice(2);
      if (k[0] === 'r') lit($(sel('data-row', id), main));
      else if (k[0] === 'a') lit($(sel('data-aid', id), main));
      else if (k[0] === 'p') lit($$('.pulse a', main)[+id]);
      else {
        const el = $(`${sel('data-f', id)}, ${sel('data-m', id)}, ${sel('data-task', id)}, ${sel('data-tt', id)}`, main);
        lit(el && (el.closest('.fld, td, .task') || el));
      }
    });
    prev.m.forEach((v, k) => { if (!now.has(k)) n++; });   // ما حُذف يُحسب تغيّرًا وإن لم يبقَ ما يُبرَز
    return n;
  }

  /* ---------- احتفال صغير ---------- */
  const COLORS = ['var(--gold)', 'var(--emerald)', '#E2C36E', 'var(--dot)', 'var(--ok)'];
  function burst(el, big) {
    if (still() || !el || !el.isConnected) return;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, n = big ? 28 : 12;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      const size = (big ? 5 : 4) + Math.random() * (big ? 6 : 4);
      const ang = Math.random() * Math.PI * 2, dist = (big ? 70 : 30) + Math.random() * (big ? 100 : 34);
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist + (big ? 40 : 14);
      const dur = (big ? 900 : 620) + Math.random() * 320;
      s.className = 'ft-spark';
      s.style.cssText = `left:${cx - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px;background:${COLORS[i % COLORS.length]}`;
      document.body.appendChild(s);
      if (s.animate) s.animate(
        [{ transform: 'translate(0, 0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(.2)`, opacity: 0 }],
        { duration: dur, easing: 'cubic-bezier(.15, .7, .3, 1)', fill: 'forwards' });
      setTimeout(() => s.remove(), dur + 80);
    }
  }
  /* يعمل بعد معالج app.js للحدث نفسه: صنف «all-done» وصنف الحالة محدَّثان */
  document.addEventListener('change', e => {
    const el = e.target;
    if (!el.closest || !el.closest('#main') || A.MODE === 'view') return;
    if (el.matches('[data-task]')) {
      if (!el.checked) return;
      mark(el, 'pop', 400);
      const dom = el.closest('[data-dom]');
      if (dom && dom.classList.contains('all-done')) {
        burst($('.count', dom) || el, true);
        A.toast($('#main [data-dom]:not(.all-done)') ? `اكتمل مجال «${A.esc($('h2', dom).textContent)}»` : 'اكتملت المهام الأساسية كلها');
      } else burst(el);
    } else if (el.matches('select[data-st]') && el.classList.contains('st-ok')) burst(el);
  });
  /* اكتمل رفع مرفق: app.js وضع «just-done» على بطاقته قبل وصول الحدث إلى هنا */
  document.addEventListener('ft:up', e => {
    const card = $(sel('data-aid', e.detail.id), main);
    if (!card || !card.classList.contains('just-done') || card.dataset.cele) return;
    card.dataset.cele = '1';
    burst($('.att-badge', card) || card);
    setTimeout(() => card.classList.remove('just-done'), 1500);
  });

  /* ---------- لوحة المفاتيح ---------- */
  const q = $('#q'), box = $('#results');
  const inField = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const focusSearch = () => { q.focus(); q.select(); };
  /* الجدول المدرسي: الأسهم وEnter تنقل بين الخلايا كما في الجداول الحسابية */
  function ttKeys(e, el) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const td = el.closest('td'), tr = td.parentElement, col = [...tr.children].indexOf(td);
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    let to = null;
    if (e.key === 'ArrowDown' || e.key === 'Enter') to = tr.nextElementSibling && tr.nextElementSibling.children[col];
    else if (e.key === 'ArrowUp') to = tr.previousElementSibling && tr.previousElementSibling.children[col];
    else if (e.key === 'ArrowLeft' && atEnd) to = td.nextElementSibling;         // في الجدول العربي «التالي» إلى اليسار
    else if (e.key === 'ArrowRight' && atStart) to = td.previousElementSibling;
    const inp = to && $('input', to);
    if (inp) { e.preventDefault(); inp.focus(); inp.select(); }
  }
  document.addEventListener('keydown', e => {
    if (e.isComposing || document.body.classList.contains('locked')) return;
    const el = e.target, dlg = $('#dlg'), mod = e.ctrlKey || e.metaKey;
    if (dlg && dlg.open) return;                // الحوار المفتوح له مفاتيحه
    if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyK') { e.preventDefault(); focusSearch(); return; }
    if (!mod && !e.altKey && !inField(el)) {
      // على لوحة المفاتيح العربية يكتب مفتاح «/» حرفًا عربيًّا، ومعه Shift علامة الاستفهام «؟»: المفتاح نفسه يعمل في الحالين
      if (e.key === '/' || (e.code === 'Slash' && !e.shiftKey && /^[ء-ي]$/.test(e.key))) { e.preventDefault(); focusSearch(); return; }
      if (e.key === '?' || e.key === '؟') { e.preventDefault(); help(); return; }
    }
    if (mod && e.key === 'Enter' && A.MODE !== 'view') {
      const sheet = el.closest && el.closest('#main .sheet');
      const add = (sheet && $('[data-add]', sheet)) || $('[data-add]', main);
      if (add) { e.preventDefault(); add.click(); }
      return;
    }
    if (el.matches && el.matches('input[data-tt]')) ttKeys(e, el);
  });
  /* نتائج البحث بالأسهم */
  q.addEventListener('keydown', e => {
    const btns = $$('button', box);
    if (box.hidden || !btns.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[0].focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); btns[0].click(); }
  });
  box.addEventListener('keydown', e => {
    const btns = $$('button', box), i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (btns[i + 1] || btns[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) q.focus(); else btns[i - 1].focus(); }
    else if (e.key === 'Escape') { box.hidden = true; q.focus(); }
  });

  /* ---------- نافذة المساعدة ---------- */
  function help() {
    const mode = A.MODE, kb = matchMedia('(hover: hover) and (pointer: fine)').matches, M = MAC ? '⌘' : 'Ctrl';
    const li = a => `<ul>${a.filter(Boolean).map(t => `<li><span>${t}</span></li>`).join('')}</ul>`;
    const key = (keys, text) => `<li><span class="keys">${keys.map(k => `<kbd>${k}</kbd>`).join('')}</span><span>${text}</span></li>`;
    const saving = mode === 'edit' ? [
      'كل ما تكتبه يُحفظ تلقائيًّا على هذا الجهاز ثم في السحابة، ويظهر على أي جهاز تدخل منه بكلمة مرور التحرير.',
      'سطر الحالة أعلى الصفحة يخبرك أين وصل الحفظ: «محفوظ في السحابة» تعني أن كل شيء وصل.',
      'دون اتصال تكتب كالعادة، ويُرفع ما كتبته حين يعود الاتصال.',
      'إذا عُدّل السجل من جهاز آخر وصل التعديل هنا تلقائيًّا، وأُبرز ما تغيّر في التبويب المفتوح.'
    ] : mode === 'view' ? [
      'تتصفح السجل للاطلاع فقط، ويتحدّث تلقائيًّا كلما عُدّل.',
      'ما يتغيّر في التبويب المفتوح يُبرَز بلون أخضر لحظة وصوله.'
    ] : [
      'كل ما تكتبه يُحفظ تلقائيًّا في هذا المتصفح على هذا الجهاز وحده.',
      'احفظ نسخة احتياطية كل أسبوع من القائمة الجانبية، وضعها في مكان آمن خارج المتصفح.'
    ];
    const files = [
      mode !== 'view' && 'أرفق الصور وملفات PDF وWord وExcel وPowerPoint والتسجيلات الصوتية والمقاطع القصيرة من زر «إرفاق ملف» أسفل كل تبويب.',
      mode !== 'view' && (kb ? 'اسحب الملفات إلى أي مكان في الصفحة وأفلتها، أو الصق صورة منسوخة.' : 'من الهاتف يمكن التقاط صورة بالكاميرا وإرفاقها مباشرة.'),
      mode === 'edit' && 'على كل بطاقة حالة رفعها: أبقِ الصفحة مفتوحة حتى تظهر «محفوظ في السحابة». وإن تعذّر الرفع ظهر زر «إعادة المحاولة».',
      `انقر الصورة أو المقطع أو التسجيل لعرضه داخل الصفحة، وتنقّل بين المرفقات ${kb ? 'بالسهمين أو بالسحب' : 'بالسحب يمينًا ويسارًا'}.`,
      'زر التنزيل على كل بطاقة يحفظ الملف على جهازك.'
    ];
    const keys = kb ? `<h3>اختصارات لوحة المفاتيح</h3><ul>${[
      key(['/'], `البحث في السجل، ومثله ${M} + K`),
      key(['↓', '↑', 'Enter'], 'التنقل بين نتائج البحث وفتح المختارة'),
      mode !== 'view' && key([M, 'Enter'], 'إضافة سجل جديد إلى جدول التبويب المفتوح'),
      mode !== 'view' && key(['←', '→', '↑', '↓'], 'التنقل بين خلايا الجدول المدرسي'),
      key(['←', '→'], 'التالي والسابق في معرض المرفقات'),
      key(['Esc'], 'إغلاق النافذة المفتوحة'),
      key(['?'], 'فتح هذه النافذة')
    ].filter(Boolean).join('')}</ul>` : '';
    A.info('المساعدة والاختصارات', `<h3>الحفظ</h3>${li(saving)}<h3>المرفقات</h3>${li(files)}${keys}`);
  }

  /* ---------- العودة إلى أعلى الصفحة ---------- */
  const top = document.createElement('button');
  top.type = 'button'; top.id = 'totop'; top.tabIndex = -1; top.title = 'أعلى الصفحة';
  top.setAttribute('aria-label', 'العودة إلى أعلى الصفحة');
  top.innerHTML = A.icon('top');
  top.onclick = () => scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
  document.body.appendChild(top);
  let scT = 0;
  addEventListener('scroll', () => {
    if (scT) return;
    scT = setTimeout(() => { scT = 0; const on = scrollY > 600; top.classList.toggle('on', on); top.tabIndex = on ? 0 : -1; }, 120);
  }, { passive: true });

  window.ftLive = { out, help, snap, flash, burst };
  enter();   // أول رسم سبق تحميل هذا الملف
})();
