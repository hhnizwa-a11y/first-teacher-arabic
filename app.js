'use strict';
/* سجل المعلمة الأولى — اللغة العربية
   نسخة العمل على جهاز المستخدم: النصوص في localStorage، والمرفقات في IndexedDB.
   وحين يدخل المحرّر بكلمة المرور يرفع cloud.js السجل ومرفقاته إلى السحابة، فتظهر على كل جهاز.
   دون دخول يبقى التخزين مربوطًا بالمتصفح والجهاز وحده. */

const KEY = 'ftRecord_huda_v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
/* العدد والمعدود: واحد، اثنان، ثم الجمع من 3 إلى 10، والمفرد المنصوب من 11 إلى 99، والمفرد بعد المئة */
const cnt = (n, one, two, few, many, hund = many.replace(/ًا$/, '')) => {
  if (n === 1) return one;
  if (n === 2) return two;
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? few : r >= 11 ? many : hund}`;
};
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const SCHOOL_MONTHS = ['أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر', 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو'];
const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
const PERIODS = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة'];
const STATUS = ['لم يبدأ', 'جارٍ التنفيذ', 'تم التنفيذ', 'تأجّل'];
const SKILLS = ['الاستماع', 'التحدث', 'القراءة', 'الكتابة', 'النحو والصرف', 'الإملاء', 'الخط', 'البلاغة والنصوص'];
const ST_CLASS = {
  'تم التنفيذ': 'ok', 'جارٍ التنفيذ': 'mid', 'تأجّل': 'no',
  'تحسّن واضح': 'ok', 'أتقن المهارة': 'ok', 'تحسّن جزئي': 'mid',
  'ملتزمة': 'ok', 'ملتزم': 'ok', 'التزام جزئي': 'mid', 'غير ملتزمة': 'no', 'غير ملتزم': 'no'
};
const DOMAINS = ['الإنجاز الدراسي', 'التدريس والتقويم', 'النمو الشخصي', 'القيادة والإدارة والحوكمة', 'مناخ المدرسة وبيئة التعلم'];
const TASKS = [
  { title: 'التخطيط والإعداد', items: ['إعداد خطة سنوية شاملة لعمل القسم', 'المشاركة في إعداد الخطة المدرسية العامة', 'متابعة الخطط الفصلية واليومية وتوجيه أصحابها', 'توزيع المقررات والجدول الدراسي على القسم', 'حصر الاحتياجات من الوسائل والكتب المدرسية'] },
  { title: 'الإشراف والمتابعة', items: ['تنفيذ الزيارات الصفية التوجيهية والتقويمية', 'متابعة الأداء داخل الغرفة الصفية', 'الاطلاع المستمر على أعمال الطلبة وكراساتهم', 'متابعة تفعيل مركز مصادر التعلم والمكتبة', 'إجراء المداولات الفردية وتقديم التغذية الراجعة'] },
  { title: 'التنمية المهنية', items: ['تحديد الاحتياجات التدريبية للقسم', 'تخطيط المشاغل وأوراق العمل الداخلية وتنفيذها', 'تشجيع تبادل الزيارات والدروس التطبيقية', 'عقد حلقات النقاش ومجتمعات التعلم المهني', 'تشجيع البحث الإجرائي والابتكار التربوي'] },
  { title: 'التقويم والمهام الإدارية', items: ['متابعة أدوات التقويم المستمر والاختبارات', 'تحليل نتائج الطلبة ووضع الخطط العلاجية والإثرائية', 'تقييم الأداء فنيًّا ورفع التقارير الدورية', 'إدارة اجتماعات القسم وتدوين المحاضر', 'نقل التعاميم والنشرات الواردة وتوضيحها'] }
];

/* ---------- الحالة ---------- */
const DEF = () => ({
  v: 1,
  meta: { name: 'هدى العزرية', subject: 'اللغة العربية', year: '2026 / 2027', school: '', gov: '', fem: true },
  f: {}, L: {}, tasks: {}, tt: {}, att: {}, lastBackup: '', theme: 'light'
});
/* هل يحفظ هذا المتصفح أصلًا؟ (التصفح الخاص في بعض المتصفحات يرفض الكتابة) */
const STORAGE_OK = (() => { try { localStorage.setItem('__ft_t', '1'); localStorage.removeItem('__ft_t'); return true; } catch (e) { return false; } })();
/* متصفح داخل تطبيق (إنستغرام، فيسبوك، سناب…): تخزينه منفصل عن Safari وChrome */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|Line\/|WhatsApp|Twitter|LinkedInApp|; wv\)/i.test(navigator.userAgent);
let S = load();
/* local: بلا سحابة. edit: محرّر متصل بالسحابة. view: اطلاع فقط (cloud.js يغيّرها بعد الدخول) */
let MODE = 'local';
const CLOUD = () => !!(window.ftCloud && window.ftCloud.on);
function load() {
  const d = DEF();
  let txt = null;
  try {
    txt = localStorage.getItem(KEY);
    const raw = JSON.parse(txt || 'null');
    if (raw && typeof raw === 'object') return merge(d, raw);
  } catch (e) {
    // نص تالف: يُحفظ جانبًا حتى لا يكتب فوقه أول حفظ جديد
    try { if (txt) localStorage.setItem(KEY + '_damaged_' + Date.now(), txt); } catch (e2) { /* لا مساحة */ }
  }
  return d;
}
function merge(d, raw) {
  return {
    ...d, ...raw,
    meta: { ...d.meta, ...(raw.meta || {}) },
    f: raw.f || {}, L: raw.L || {}, tasks: raw.tasks || {}, tt: raw.tt || {}, att: raw.att || {}
  };
}
let saveT = 0;
const hhmm = t => `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
function setSaved(ok, text) {
  const el = $('#saved');
  el.className = ok ? 'ok' : 'err';
  el.title = text;
  el.innerHTML = `${icon(ok ? 'check' : 'warn')}<span>${text}</span>`;
}
function save() { clearTimeout(saveT); saveT = setTimeout(flush, 250); }
function flush() {
  clearTimeout(saveT); saveT = 0;
  if (MODE === 'view') return; // المطّلع لا يكتب شيئًا
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    setSaved(true, `حُفظ على هذا الجهاز ${hhmm(new Date())}`);
    persistOnce();
  } catch (e) { setSaved(false, 'تعذّر الحفظ: التخزين معطّل في هذا المتصفح أو ممتلئ'); }
  if (MODE === 'edit' && window.ftCloud) window.ftCloud.changed();
}
// لا يضيع آخر ما كُتب إذا أُغلقت الصفحة قبل انتهاء مهلة الحفظ
addEventListener('pagehide', () => { if (saveT) flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) flush(); });
// طلب «تخزين دائم» حتى لا يمسح المتصفح البيانات عند امتلاء الجهاز أو بعد مدة من عدم الزيارة
let persistAsked = false;
function persistOnce() {
  if (persistAsked || !navigator.storage || !navigator.storage.persist) return;
  persistAsked = true;
  navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
}

/* ---------- المرفقات: الملفات في IndexedDB، وبياناتها الوصفية في S.att ---------- */
const MAX_FILE = 30 * 1024 * 1024, MAX_CLOUD = 20 * 1024 * 1024;
const maxFile = () => (CLOUD() ? MAX_CLOUD : MAX_FILE);
const KIND = { img: 'صورة', pdf: 'PDF', doc: 'Word', xls: 'Excel', ppt: 'PowerPoint', aud: 'صوت', vid: 'فيديو', file: 'ملف' };
const BADGE = { pdf: 'PDF', doc: 'W', xls: 'X', ppt: 'P' };
const PLAYABLE = ['img', 'vid', 'aud'];
// ملفات تشغيلية لا مكان لها في سجل مهني
const BLOCKED = /\.(exe|msi|bat|cmd|com|scr|pif|vbs|vbe|js|jse|wsf|wsh|ps1|jar|apk|dmg|lnk|reg|hta|cpl|dll)$/i;
let dbP = null;
function db() {
  return dbP ||= new Promise((res, rej) => {
    const r = indexedDB.open('ftRecord_huda_files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbP = null; rej(r.error); };
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('files', mode), req = fn(tx.objectStore('files'));
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}
const fileGet = id => idb('readonly', s => s.get(id));
const filePut = (id, rec) => idb('readwrite', s => s.put(rec, id));
const fileDel = id => idb('readwrite', s => s.delete(id));
const fileClear = () => idb('readwrite', s => s.clear());
const fileKeys = () => idb('readonly', s => s.getAllKeys());
const atts = id => (S.att[id] ||= []);
const allAtts = () => Object.entries(S.att).flatMap(([sec, list]) => list.map(a => ({ sec, a })));

/* كل ملف يُقبل ويُصنَّف، عدا الملفات التشغيلية */
function kindOf(f) {
  const n = (f.name || '').toLowerCase(), t = (f.type || '').toLowerCase();
  if (BLOCKED.test(n)) return null;
  if (t.startsWith('image/') || /\.(jpe?g|png|gif|webp|heic|heif|bmp|svg)$/.test(n)) return 'img';
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (/\.(docx?|dotx?|rtf|odt)$/.test(n) || t.includes('word') || t === 'application/msword') return 'doc';
  if (/\.(xlsx?|xlsm|csv|ods)$/.test(n) || t.includes('spreadsheet') || t.includes('ms-excel')) return 'xls';
  if (/\.(pptx?|ppsx?|odp)$/.test(n) || t.includes('presentation') || t.includes('ms-powerpoint')) return 'ppt';
  if (t.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|oga|aac|opus|amr|wma)$/.test(n)) return 'aud';
  if (t.startsWith('video/') || /\.(mp4|m4v|mov|webm|3gp|mkv|avi)$/.test(n)) return 'vid';
  return 'file';
}
const extOf = n => { const m = /\.([a-z0-9]{1,4})$/i.exec(n || ''); return m ? m[1].toUpperCase() : ''; };
function fmtSize(b) { return b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} ك.ب` : `${(b / 1048576).toFixed(1)} م.ب`; }

/* صور الهاتف كبيرة (3–6 م.ب): تُصغَّر إلى 2000 بكسل حتى يتسع الجهاز والنسخة الاحتياطية */
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size < 900e3) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return { name: file.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', size: blob.size, blob };
  } catch (e) { return file; } finally { URL.revokeObjectURL(url); }
}

async function addFiles(secId, fileList) {
  const files = [...(fileList || [])];
  if (!files.length || MODE === 'view') return;
  if (!STORAGE_OK && MODE !== 'edit') { toast('هذا المتصفح لا يحفظ البيانات، فلن تُحفظ المرفقات', false, true); return; }
  let added = 0; const skipped = [];
  toast(`جارٍ إرفاق ${cnt(files.length, 'الملف', 'الملفين', 'ملفات', 'ملفًا')}…`);
  for (const f of files) {
    const kind = kindOf(f);
    if (!kind) { skipped.push(`«${esc(f.name)}» ملف تشغيلي لا يُرفق`); continue; }
    if (f.size > maxFile()) { skipped.push(`«${esc(f.name)}» أكبر من ${maxFile() / 1048576} م.ب`); continue; }
    try {
      const x = kind === 'img' ? await shrinkImage(f) : f;
      const blob = x.blob || x, type = x.type || f.type || (kind === 'pdf' ? 'application/pdf' : 'application/octet-stream');
      const id = uid(), data = await blob.arrayBuffer();
      let onDevice = true;
      try { await filePut(id, { name: x.name, type, data }); } catch (e) {
        if (MODE !== 'edit') throw e;   // لا مكان على الجهاز ولا سحابة
        onDevice = false;               // لم يتسع الجهاز: يُرفع إلى السحابة من الذاكرة مباشرة
      }
      const meta = { id, name: x.name, type, kind, size: data.byteLength, at: new Date().toISOString() };
      atts(secId).push(meta);
      if (window.ftCloud) window.ftCloud.upload(secId, meta, onDevice ? null : data);
      added++;
      save();
      if (current === secId) refreshAtt(secId);   // تظهر البطاقة فور إضافتها، وعليها حالة الرفع
    } catch (e) { skipped.push(`«${esc(f.name)}» لم يُحفظ (مساحة الجهاز؟)`); }
  }
  persistOnce();
  const tail = MODE === 'edit' ? (added === 1 ? '، وجارٍ رفعه إلى السحابة' : added === 2 ? '، وجارٍ رفعهما إلى السحابة' : '، وجارٍ رفعها إلى السحابة') : '';
  const msg = added ? `أُرفق ${cnt(added, 'الملف', 'الملفان', 'ملفات', 'ملفًا')}` + tail : 'لم يُرفق شيء';
  // ما رُفض من الملفات يبقى ظاهرًا حتى يُقرأ، فلا يطرده إشعار اكتمال الرفع
  toast(skipped.length ? `${msg}. ${skipped.join('، ')}` : msg, false, skipped.length > 0);
}

/* حالة المرفق في السحابة: محفوظ، يُرفع الآن، ينتظر، تعذّر */
const UP_ICON = { done: 'cloud', up: 'cloud-up', wait: 'cloud-up', err: 'warn', away: 'warn' };
function upInfo(a) {
  if (MODE === 'local' || !window.ftCloud || !window.ftCloud.upState) return null;
  if (a.up) return { st: 'done', text: 'محفوظ في السحابة' };
  const u = MODE === 'edit' ? window.ftCloud.upState(a.id) : null;
  if (!u) return { st: 'away', text: 'لم يكتمل رفعه من الجهاز الذي أُرفق منه' };
  if (u.st === 'err') return { st: 'err', p: u.p, text: 'تعذّر الرفع' };
  if (u.st === 'wait') return { st: 'wait', p: u.p, text: 'بانتظار الرفع' };
  return { st: 'up', p: u.p, text: navigator.onLine ? 'يُرفع إلى السحابة' : 'يُرفع عند عودة الاتصال' };
}
/* تحديث البطاقة في مكانها: لا تُعاد رسمًا حتى لا تومض الصورة */
function paintUp(id) {
  const card = $(`#main [data-aid="${id}"]`), hit = allAtts().find(x => x.a.id === id);
  if (!card || !hit) return;
  const u = upInfo(hit.a), el = $('.att-up', card), was = card.dataset.up;
  if (!u) { delete card.dataset.up; return; }
  card.dataset.up = u.st;
  card.style.setProperty('--up', (u.p ?? 0) + '%');
  const use = $('.att-badge use', card);
  if (use) use.setAttribute('href', '#i-' + UP_ICON[u.st]);
  if (el) { el.dataset.p = u.p ?? 0; if (el.textContent !== u.text) el.textContent = u.text; }
  // اكتمل الرفع للتوّ: ومضة على البطاقة، وإن رُفع الملف من الذاكرة يُجلب رابطه الآن
  if (u.st === 'done' && ['up', 'wait', 'err'].includes(was)) {
    card.classList.add('just-done');
    card.classList.remove('missing');
    if (!urls.has(id)) hydrate();
  }
}
document.addEventListener('ft:up', e => paintUp(e.detail.id));
addEventListener('online', () => $$('#main [data-aid]').forEach(c => paintUp(c.dataset.aid)));
addEventListener('offline', () => $$('#main [data-aid]').forEach(c => paintUp(c.dataset.aid)));

/* روابط الملفات المعروضة في التبويب الحالي */
const urls = new Map();
function dropUrls() { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); }
async function hydrate() {
  for (const card of $$('#main [data-aid]')) {
    const id = card.dataset.aid;
    let u = urls.get(id);
    if (!u) {
      let rec = await fileGet(id).catch(() => null);
      const note = $('.att-up', card), was = note.textContent;
      if (!rec && CLOUD()) {
        card.dataset.up = 'down'; note.textContent = 'جارٍ التنزيل من السحابة…';
        rec = await window.ftCloud.fetch(id).catch(() => null);
        note.textContent = was; paintUp(id);
      }
      if (!rec) {
        const meta = allAtts().find(x => x.a.id === id);
        // ملف يُرفع الآن من الذاكرة ليس مفقودًا: حالته على البطاقة
        if (meta && window.ftCloud && window.ftCloud.upState && window.ftCloud.upState(id)) continue;
        card.classList.add('missing');
        if (!(CLOUD() && meta && !meta.a.up)) { delete card.dataset.up; note.textContent = CLOUD() ? 'تعذّر تنزيله من السحابة الآن' : 'الملف غير موجود على هذا الجهاز'; }
        continue;
      }
      u = URL.createObjectURL(new Blob([rec.data], { type: rec.type }));
      urls.set(id, u);
    }
    if (!card.isConnected) continue;
    $$('a[data-href]', card).forEach(a => { a.href = u; });
    const img = $('img', card);
    if (img && !img.src) { img.onerror = () => img.remove(); img.src = u; }
  }
}
function attCard(secId, a) {
  const when = fmtDate((a.at || '').slice(0, 10)), kind = KIND[a.kind] ? a.kind : 'file';
  const ph = kind === 'img' ? `<img alt="" loading="lazy" decoding="async"><span class="att-ph">${icon('image')}</span>`
    : kind === 'aud' ? `<span class="att-ph">${icon('audio')}</span>`
    : kind === 'vid' ? `<span class="att-ph">${icon('video')}</span>`
    : `<span class="att-ph">${icon('file')}<b>${BADGE[kind] || esc(extOf(a.name)) || '•'}</b></span>`;
  // الصورة والصوت والفيديو تُعرض داخل الصفحة؛ PDF يفتح في تبويب جديد؛ وما لا يفتحه المتصفح يُنزَّل
  const open = PLAYABLE.includes(kind) ? `data-attview="${secId}:${a.id}"` : kind === 'pdf' ? 'target="_blank" rel="noopener"' : `download="${esc(a.name)}"`;
  const u = upInfo(a);
  return `<li class="att-card k-${kind}" data-aid="${a.id}"${u ? ` data-up="${u.st}" style="--up:${u.p ?? 0}%"` : ''}>
    <a class="att-open" data-href ${open} aria-label="فتح ${esc(a.name)}">${ph}<i class="att-badge" aria-hidden="true">${icon(u ? UP_ICON[u.st] : 'cloud')}</i></a>
    <div class="att-meta"><b dir="auto" title="${esc(a.name)}">${esc(a.name)}</b><small>${KIND[kind]}، ${fmtSize(a.size)}${when ? '، ' + when : ''}</small><small class="att-up" data-p="${u ? u.p ?? 0 : 0}">${u ? u.text : ''}</small></div>
    <div class="att-acts"><button type="button" class="att-retry" data-upretry="${a.id}">${icon('retry')}إعادة المحاولة</button><a class="del dl" data-href download="${esc(a.name)}" aria-label="تنزيل ${esc(a.name)}" title="تنزيل">${icon('down')}</a><button type="button" class="del" data-attdel="${secId}:${a.id}" aria-label="حذف ${esc(a.name)}" title="حذف">${icon('trash')}</button></div>
  </li>`;
}
function attBlock(s, mode) {
  const list = S.att[s.id] || [];
  if (mode === 'print') {
    return list.length ? `<section class="sheet"><div class="block-head"><h2>المرفقات</h2></div><ol class="att-list">${list.map(a => `<li>${esc(a.name)} <small>(${KIND[a.kind] || KIND.file})</small></li>`).join('')}</ol></section>` : '';
  }
  if (MODE === 'view' && !list.length) return '';   // المطّلع لا يرى دعوة إلى الإرفاق في تبويب لا مرفقات فيه
  return `<section class="sheet att" data-att="${s.id}">
    <div class="block-head"><h2>${icon('clip')}المرفقات</h2><span class="count">${list.length ? cnt(list.length, 'ملف واحد', 'ملفان', 'ملفات', 'ملفًا') : ''}</span><button type="button" class="btn small" data-attadd="${s.id}">${icon('plus')}إرفاق ملف</button></div>
    ${list.length ? `<ul class="att-grid">${list.map(a => attCard(s.id, a)).join('')}</ul>`
      : `<div class="empty">أرفق صور الأنشطة والاجتماعات، وملفات PDF وWord وExcel وPowerPoint، والتسجيلات الصوتية والمقاطع القصيرة الخاصة بهذا التبويب.<br><button type="button" class="btn ghost small" data-attadd="${s.id}">${icon('clip')}اختيار ملف أو التقاط صورة</button></div>`}
    <p class="att-note">${CLOUD() ? 'تُرفع المرفقات إلى السحابة وتظهر على كل جهاز يدخل إلى السجل، وعلى كل بطاقة حالتها: أبقِ الصفحة مفتوحة حتى تظهر «محفوظ في السحابة». الصور الكبيرة تُصغَّر تلقائيًّا، وحد الملف 20 م.ب.' : 'تُحفظ المرفقات على هذا الجهاز وحده، وتدخل في «حفظ نسخة احتياطية». الصور الكبيرة تُصغَّر تلقائيًّا، وحد الملف 30 م.ب.'} يمكن سحب الملفات إلى الصفحة وإفلاتها، أو لصق صورة منسوخة.</p>
  </section>`;
}
function refreshAtt(secId) {
  const el = $(`#main [data-att="${secId}"]`);
  if (!el) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = attBlock(secById(secId)).trim();
  if (tmp.firstElementChild) el.replaceWith(tmp.firstElementChild); else el.remove();
  renderNav(); hydrate();
}
/* ملفات على الجهاز لا يشير إليها السجل (بقيت من سجل كُتب قبل المزامنة): تُضاف مرفقاتٍ إلى تبويب يختاره المستخدم */
const extFor = t => t === 'application/pdf' ? 'pdf' : /wordprocessingml/.test(t) ? 'docx' : /spreadsheetml/.test(t) ? 'xlsx' : /presentationml/.test(t) ? 'pptx'
  : /^(image|audio|video)\//.test(t) ? t.split('/')[1].replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '').slice(0, 4) : '';
async function adopt(secId, ids) {
  let n = 0;
  for (const id of ids) {
    if (allAtts().some(x => x.a.id === id)) continue;
    const rec = await fileGet(id).catch(() => null);
    if (!rec || !rec.data) continue;
    const type = rec.type || 'application/octet-stream', ext = extFor(type);
    const name = rec.name || `ملف-${String(id).slice(-4)}${ext ? '.' + ext : ''}`;
    const t = parseInt(String(id).slice(0, -4), 36);   // المعرّف يبدأ بوقت الإرفاق
    const at = new Date(t > 1.5e12 && t <= Date.now() ? t : Date.now()).toISOString();
    const meta = { id, name, type, kind: kindOf({ name, type }) || 'file', size: rec.data.byteLength, at };
    atts(secId).push(meta);
    if (window.ftCloud) window.ftCloud.upload(secId, meta, null);
    n++;
  }
  if (n) { save(); if (current === secId) refreshAtt(secId); else renderNav(); }
  return n;
}
/* الحوار المشترك: يُصفَّر قبل كل استعمال حتى لا تبقى معالجات العارض على حوار التأكيد.
   حدث close يصل متأخرًا، فكل معالج له يتحقق أن الحوار مغلق فعلًا (!d.open) قبل أن يتصرف */
let dlgAbort = null;   // يُنهي الحوار السابق إن فُتح حوار جديد فوقه
function dlgReset(cls = '') {
  const d = $('#dlg');
  if (dlgAbort) { const f = dlgAbort; dlgAbort = null; f(); }
  d.onclick = d.onkeydown = d.onpointerdown = d.onpointerup = d.oncancel = d.onclose = null;
  if (d.open) d.close();
  d.className = cls;
  return d;
}
/* معرض المرفقات: الصور والمقاطع والتسجيلات تُعرض داخل الصفحة، ويُتنقَّل بينها بالأسهم أو بالسحب */
function viewer(secId, id) {
  const list = atts(secId).filter(x => PLAYABLE.includes(x.kind) && urls.has(x.id));
  let i = list.findIndex(x => x.id === id);
  if (i < 0) return;
  const d = dlgReset('viewer'), many = list.length > 1;
  const show = () => {
    const a = list[i], u = urls.get(a.id);
    const media = a.kind === 'img' ? `<img src="${u}" alt="${esc(a.name)}" draggable="false">`
      : a.kind === 'vid' ? `<video src="${u}" controls autoplay playsinline></video>`
      : `<div class="vw-audio">${icon('audio')}<audio src="${u}" controls autoplay></audio></div>`;
    d.innerHTML = `<figure class="vw-${a.kind}">${media}<figcaption dir="auto">${esc(a.name)}${many ? `<small>${i + 1} من ${list.length}</small>` : ''}</figcaption></figure>
      ${many ? `<button type="button" class="vw-nav prev" data-vw="-1" aria-label="السابق">${icon('prev')}</button><button type="button" class="vw-nav next" data-vw="1" aria-label="التالي">${icon('next')}</button>` : ''}
      <div class="row">${a.kind === 'img' ? `<span class="vw-tip">انقر الصورة للتكبير${many ? '، واسحب أو استعمل السهمين للتنقل' : ''}</span>` : ''}<a class="btn ghost" href="${u}" download="${esc(a.name)}">${icon('down')}تنزيل</a><button type="button" class="btn" data-vw="x">إغلاق</button></div>`;
  };
  const step = n => { i = (i + n + list.length) % list.length; show(); };
  let x0 = null, swipedAt = 0;
  d.onclick = e => {
    if (performance.now() - swipedAt < 350) return;   // النقرة التي تنهي السحب ليست تكبيرًا
    const b = e.target.closest('[data-vw]');
    if (b) { if (b.dataset.vw === 'x') d.close(); else step(+b.dataset.vw); return; }
    if (e.target === d) { d.close(); return; }
    if (e.target.tagName === 'IMG') e.target.closest('figure').classList.toggle('zoom');
  };
  // في الواجهة العربية «التالي» إلى اليسار
  d.onkeydown = e => { if (many && e.key === 'ArrowLeft') step(1); else if (many && e.key === 'ArrowRight') step(-1); };
  d.onpointerdown = e => { x0 = e.target.tagName === 'IMG' && !e.target.closest('.zoom') ? e.clientX : null; };
  d.onpointerup = e => {
    if (x0 === null || !many) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 60) { swipedAt = performance.now(); step(dx > 0 ? 1 : -1); }
  };
  d.onclose = () => { if (!d.open) d.innerHTML = ''; };   // يوقف الصوت والفيديو
  show();
  d.showModal();
}
const rows = k => (S.L[k] ||= []);

/* ---------- صيغة الخطاب ---------- */
function W() {
  return S.meta.fem ? {
    ft: 'المعلمة الأولى', lft: 'للمعلمة الأولى', t: 'المعلمة', a: 'معلمة', ts: 'المعلمات', star: 'مجيدة', stars: 'المعلمات المجيدات',
    visited: 'المعلمة المزارة', visitor: 'المعلمة الزائرة', doer: 'المنفِّذة', sup: 'المشرفة', follow: 'المعلمة المتابِعة', maker: 'المعلمة المنتِجة', resp: 'المسؤولة',
    commit: ['ملتزمة', 'التزام جزئي', 'غير ملتزمة'], mr: 'أ.'
  } : {
    ft: 'المعلم الأول', lft: 'للمعلم الأول', t: 'المعلم', a: 'معلم', ts: 'المعلمين', star: 'مجيد', stars: 'المعلمون المجيدون',
    visited: 'المعلم المزار', visitor: 'المعلم الزائر', doer: 'المنفِّذ', sup: 'المشرف', follow: 'المعلم المتابِع', maker: 'المعلم المنتِج', resp: 'المسؤول',
    commit: ['ملتزم', 'التزام جزئي', 'غير ملتزم'], mr: 'أ.'
  };
}

/* ---------- أدوات ---------- */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function fmtDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : (v || '');
}
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const pctClass = p => p < 50 ? 'low' : p < 75 ? 'mid' : '';
const bar = (label, p, text) => `<div class="bar-row"><span>${esc(label)}</span><div class="bar"><i class="${pctClass(p)}" style="width:${Math.max(0, Math.min(100, p))}%"></i></div><span>${text ?? Math.round(p) + '%'}</span></div>`;
const isDone = r => r.status === 'تم التنفيذ';

/* ---------- تعريف التبويبات ---------- */
const c = (k, label, type = 'text', x = {}) => ({ k, label, type, ...x });
let planFilter = { domain: '', status: '' };

function buildSections() {
  const w = W();
  const stat = (k = 'status', label = 'حالة التنفيذ') => c(k, label, 'select', { opts: STATUS, st: true, def: STATUS[0] });
  return [
    { id: 'home', g: 'الهوية والبيانات', title: 'الغلاف والواجهة', custom: 'home' },
    { id: 'tasks', g: 'الهوية والبيانات', title: `المهام الأساسية ${w.lft}`, hint: 'قائمة متابعة ذاتية لأبرز الأدوار في أربعة مجالات. تُحفظ العلامات تلقائيًّا.', custom: 'tasks' },
    {
      id: 'profile', g: 'الهوية والبيانات', title: 'البيانات الشخصية والمهنية', blocks: [
        { t: 'fields', title: 'البيانات الوظيفية', items: [
          c('name', 'الاسم', 'text', { meta: true, ph: 'الاسم الرباعي' }), c('fileNo', 'رقم الملف', 'text', { span: 3 }), c('hireDate', 'تاريخ التعيين', 'date', { span: 3 }),
          c('degree', 'المؤهل العلمي', 'text', { ph: 'مثال: بكالوريوس تربية' }), c('spec', 'التخصص', 'text', { ph: 'مثال: اللغة العربية وآدابها' }),
          c('degreeDate', 'تاريخ المؤهل', 'text', { span: 4 }), c('degreePlace', 'مكان الحصول عليه', 'text', { span: 4 }),
          c('fem', 'صيغة الخطاب في السجل', 'gender', { span: 4 })] },
        { t: 'fields', title: 'بيانات التواصل', items: [c('workPhone', 'هاتف العمل', 'tel', { span: 4 }), c('mobile', 'الهاتف النقال', 'tel', { span: 4 }), c('email', 'البريد الإلكتروني', 'email', { span: 4 })] },
        { t: 'fields', title: 'الدراسات والبحوث والمشاغل', items: [c('research', 'البحوث والدراسات والمشاغل المقدَّمة', 'area', { span: 12, ph: 'مثال: بحث إجرائي بعنوان…' })] },
        { t: 'list', key: 'holidays', title: 'الإجازات الرسمية', add: 'إضافة إجازة', empty: 'لا إجازات مسجّلة.', cols: [c('name', 'الإجازة'), c('from', 'من', 'date'), c('to', 'إلى', 'date'), c('note', 'ملاحظات')] }
      ]
    },
    {
      id: 'books', g: 'الهوية والبيانات', title: 'طبعات الكتب المعتمدة', hint: 'دليل الطبعات الورقي المعتمد من الوزارة يُرفق في ملف سجلات القسم، وهنا متابعته.', blocks: [
        { t: 'list', key: 'books', title: 'كتب اللغة العربية المعتمدة', add: 'إضافة كتاب', empty: 'لم تُسجَّل طبعات الكتب بعد.', cols: [c('cls', 'الصف'), c('book', 'الكتاب', 'text', { ph: 'مثال: لغتي الجميلة' }), c('part', 'الجزء / الفصل'), c('edition', 'الطبعة وسنتها'), c('note', 'ملاحظات')] },
        { t: 'fields', items: [c('booksNote', 'ملاحظات عامة على الكتب', 'area', { span: 12 })] }
      ]
    },
    {
      id: 'teachers', g: 'القسم', title: `بيانات الشعب و${w.ts}`, blocks: [
        { t: 'list', key: 'teachers', title: `${w.ts} والأنصبة`, add: `إضافة ${w.a}`, empty: `لم تُضف أسماء ${w.ts} بعد. تبدأ من هنا بقية التبويبات.`,
          cols: [c('name', `اسم ${w.t}`), c('classes', 'الصفوف والشعب', 'text', { ph: 'مثال: 5/1، 5/2، 6/3' }), c('load', 'النصاب', 'num'), c('grade', 'الدرجة المالية'), c('exp', 'الخبرة (سنوات)', 'num'), c('star', w.star, 'check')],
          summary: rs => {
            if (!rs.length) return '';
            const loads = rs.map(r => num(r.load)).filter(n => n !== null), exps = rs.map(r => num(r.exp)).filter(n => n !== null);
            const max = Math.max(1, ...loads);
            return `<div class="sum"><span><b>${rs.length}</b>${w.ts}</span><span><b>${loads.reduce((a, b) => a + b, 0)}</b>مجموع الحصص الأسبوعية</span><span><b>${exps.length ? avg(exps).toFixed(1) : '0'}</b>متوسط سنوات الخبرة</span></div>` +
              (loads.length ? `<div class="bars">${rs.filter(r => num(r.load) !== null).map(r => bar(r.name || 'بلا اسم', num(r.load) / max * 100, num(r.load) + ' حصة').replace('class="low"', 'class=""').replace('class="mid"', 'class=""')).join('')}</div>` : '');
          } }
      ]
    },
    {
      id: 'stars', g: 'القسم', title: w.stars, hint: `تُحدَّد ${w.star === 'مجيدة' ? 'المجيدات' : 'المجيدون'} من قائمة القسم، مع مجال الإجادة وما يُقترح من تكريم.`, blocks: [
        { t: 'list', key: 'teachers', title: 'مجالات الإجادة', noAdd: true, noDel: true, need: 'teachers',
          cols: [c('name', `اسم ${w.t}`, 'ro'), c('star', w.star, 'check'), c('starWhy', 'مجال الإجادة', 'area', { ph: 'مثال: توظيف استراتيجيات القراءة' }), c('starHonor', 'التكريم المقترح')],
          summary: rs => rs.length ? `<div class="sum"><span><b>${rs.filter(r => r.star).length}</b>من ${rs.length}</span></div>` : '' }
      ]
    },
    {
      id: 'priorities', g: 'القسم', title: `أولويات التطوير لل${w.ts.slice(2)}`, blocks: [
        { t: 'list', key: 'teachers', title: 'أولوية كل فرد في القسم', noAdd: true, noDel: true, need: 'teachers',
          cols: [c('name', `اسم ${w.t}`, 'ro'), c('priority', 'أولوية التطوير الحالية', 'area', { ph: 'مثال: تدريس النحو وظيفيًّا' }), c('program', 'البرنامج المقترح'), stat('prStatus')] }
      ]
    },
    { id: 'timetable', g: 'القسم', title: `الجدول المدرسي ${w.lft}`, hint: 'الخلايا الممتلئة تُحسب حصصًا، والفارغة فترات متاحة للزيارات والمداولات.', custom: 'timetable' },
    { id: 'plan', g: 'التخطيط والإنماء', title: 'خطة المادة', hint: 'الخطة موزّعة على خمسة مجالات. لكل هدف إجراءاته ومؤشر نجاحه وفترته وحالته.', custom: 'plan' },
    {
      id: 'pd', g: 'التخطيط والإنماء', title: 'برامج الإنماء المهني', blocks: [
        { t: 'list', key: 'pd', title: 'البرامج المنفَّذة والمخطَّطة', add: 'إضافة برنامج', empty: 'لا برامج مسجّلة بعد.',
          cols: [c('date', 'التاريخ', 'date'), c('title', 'عنوان البرنامج'), c('type', 'النوع', 'select', { opts: ['ورقة عمل', 'مشغل تدريبي', 'برنامج تدريبي', 'درس تطبيقي', 'قراءة تربوية', 'ملتقى'], def: 'ورقة عمل' }), c('by', 'المنفِّذ والمكان'), c('target', 'المستهدفون والمدة'), stat()],
          summary: rs => {
            if (!rs.length) return '';
            const by = {}; rs.forEach(r => by[r.type] = (by[r.type] || 0) + 1);
            const dated = rs.filter(r => r.date).sort((a, b) => a.date.localeCompare(b.date));
            return `<div class="sum">${Object.entries(by).map(([k, v]) => `<span><b>${v}</b>${esc(k)}</span>`).join('')}</div>` +
              (dated.length ? `<ol class="timeline">${dated.map(r => `<li><time>${fmtDate(r.date)}</time><b>${esc(r.title || 'برنامج بلا عنوان')}</b><span class="chip ${ST_CLASS[r.status] || ''}">${esc(r.type)}</span></li>`).join('')}</ol>` : '');
          } }
      ]
    },
    {
      id: 'visits', g: 'الإشراف والمتابعة', title: 'الزيارات الصفية', blocks: [
        { t: 'list', key: 'visits', title: 'خطة الزيارات الإشرافية', add: 'إضافة زيارة', empty: 'لا زيارات في الخطة بعد.',
          cols: [c('month', 'الشهر', 'select', { opts: SCHOOL_MONTHS, def: MONTHS[new Date().getMonth()] }), c('teacher', w.visited, 'teacher'), c('cls', 'الصف والشعبة'), c('lesson', 'الدرس'), c('type', 'نوع الزيارة', 'select', { opts: ['توجيهية', 'تقويمية', 'متابعة أثر'], def: 'توجيهية' }), c('date', 'تاريخ التنفيذ', 'date'), stat(), c('recs', 'أبرز التوصيات', 'area')],
          summary: rs => {
            if (!rs.length) return '';
            const done = rs.filter(isDone).length;
            return `<div class="sum"><span><b>${done}</b>منفَّذة من ${rs.length}</span>${SCHOOL_MONTHS.map(m => { const n = rs.filter(r => r.month === m).length; return n ? `<span class="chip">${m} ${n}</span>` : ''; }).join('')}</div>`;
          } }
      ]
    },
    {
      id: 'peer', g: 'الإشراف والمتابعة', title: `تبادل الزيارات بين ${w.ts}`, blocks: [
        { t: 'list', key: 'peer', title: 'جدول تبادل الزيارات', add: 'إضافة زيارة تبادلية', empty: 'لا زيارات تبادلية مسجّلة.',
          cols: [c('visitor', w.visitor, 'teacher'), c('visited', w.visited, 'teacher'), c('month', 'الشهر', 'select', { opts: SCHOOL_MONTHS, def: MONTHS[new Date().getMonth()] }), c('lesson', 'الصف والدرس'), c('goal', 'الهدف من الزيارة'), stat()] }
      ]
    },
    {
      id: 'lessons', g: 'الإشراف والمتابعة', title: 'الدروس التطبيقية', blocks: [
        { t: 'list', key: 'lessons', title: 'خطة الدروس التطبيقية', add: 'إضافة درس', empty: 'لا دروس تطبيقية في الخطة.',
          cols: [c('doer', w.doer, 'teacher'), c('topic', 'موضوع الدرس'), c('skill', 'المهارة', 'select', { opts: SKILLS, def: 'القراءة' }), c('cls', 'الصف'), c('date', 'التاريخ', 'date'), stat()] }
      ]
    },
    {
      id: 'circles', g: 'الإشراف والمتابعة', title: 'حلقات النقاش ومجتمعات التعلم', blocks: [
        { t: 'list', key: 'circles', view: 'cards', title: 'الحلقات والمجتمعات المهنية', add: 'إضافة حلقة', empty: 'لا حلقات مسجّلة.',
          cols: [c('title', 'العنوان', 'text', { span: 6 }), c('kind', 'النوع', 'select', { opts: ['حلقة نقاش', 'مجتمع تعلم مهني', 'قراءة تربوية'], def: 'حلقة نقاش', span: 3 }), c('date', 'التاريخ', 'date', { span: 3 }), c('sup', w.sup, 'teacher', { span: 4 }), c('desc', 'المحاور', 'area', { span: 8 }), c('recs', 'التوصيات', 'area', { span: 12 })] }
      ]
    },
    { id: 'directives', g: 'الإشراف والمتابعة', title: 'التوجيهات والمداولات الفردية', hint: 'كل استمارة تُطبع في صفحة A4 مستقلة مع موضع التوقيعين.', custom: 'directives' },
    {
      id: 'meetings', g: 'الكشوف والتقارير', title: 'كشف الاجتماعات', blocks: [
        { t: 'list', key: 'meetings', title: 'اجتماعات القسم الإدارية والفنية', add: 'إضافة اجتماع', empty: 'لا اجتماعات مسجّلة.',
          cols: [c('topic', 'موضوع الاجتماع'), c('date', 'التاريخ', 'date'), c('attend', 'الحضور', 'num'), c('outcomes', 'أهم المخرجات والتوصيات', 'area'), stat('follow', 'متابعة التنفيذ')] }
      ]
    },
    {
      id: 'circulars', g: 'الكشوف والتقارير', title: 'كشف النشرات والرسائل', blocks: [
        { t: 'list', key: 'circulars', title: 'النشرات والتعاميم الواردة', add: 'إضافة نشرة', empty: 'لا نشرات مسجّلة.',
          cols: [c('no', 'الرقم'), c('date', 'التاريخ', 'date'), c('from', 'الجهة'), c('topic', 'الموضوع'), c('action', 'الإجراء المتخذ', 'area')] }
      ]
    },
    {
      id: 'compliance', g: 'الكشوف والتقارير', title: 'الالتزام بالنشرات التوجيهية', blocks: [
        { t: 'list', key: 'compliance', title: 'متابعة تطبيق النشرات', add: 'إضافة بند', empty: 'لا بنود متابعة.',
          cols: [c('item', 'النشرة أو البند'), c('teacher', w.t, 'teacher'), c('level', 'مدى الالتزام', 'select', { opts: w.commit, st: true, def: w.commit[0] }), c('note', 'ملاحظات', 'area')] }
      ]
    },
    {
      id: 'academic', g: 'الكشوف والتقارير', title: 'متابعة المستوى التحصيلي', blocks: [
        { t: 'list', key: 'academic', title: 'نتائج الصفوف في اللغة العربية', add: 'إضافة صف', empty: 'لا نتائج مسجّلة.',
          cols: [c('cls', 'الصف والشعبة'), c('term', 'الفترة', 'select', { opts: ['الفصل الأول', 'الفصل الثاني', 'نهاية العام'], def: 'الفصل الأول' }), c('students', 'عدد الطلبة', 'num'), c('pass', 'نسبة النجاح %', 'pct'), c('mean', 'المتوسط %', 'pct'), c('note', 'ملاحظات وخطة المعالجة', 'area')],
          summary: rs => {
            const v = rs.filter(r => num(r.pass) !== null);
            if (!v.length) return '';
            return `<div class="sum"><span><b>${avg(v.map(r => num(r.pass))).toFixed(1)}%</b>متوسط نسب النجاح</span></div><div class="bars">${v.map(r => bar(`${r.cls || 'صف'} (${r.term})`, num(r.pass))).join('')}</div>`;
          } }
      ]
    },
    {
      id: 'aids', g: 'الكشوف والتقارير', title: 'كشف الوسائل التعليمية', blocks: [
        { t: 'list', key: 'aids', title: 'الوسائل والتقنيات المنتَجة', add: 'إضافة وسيلة', empty: 'لا وسائل مسجّلة.',
          cols: [c('name', 'الوسيلة أو التقنية'), c('kind', 'النوع', 'select', { opts: ['ورقية', 'رقمية', 'مجسّم', 'لعبة تعليمية', 'لوحة'], def: 'ورقية' }), c('lesson', 'الدرس أو المهارة'), c('maker', w.maker, 'teacher'), c('cls', 'الصف')] }
      ]
    },
    { id: 'report', g: 'الكشوف والتقارير', title: 'التقرير الفصلي', hint: 'الأرقام أعلى التقرير تُجمع تلقائيًّا من بقية التبويبات.', custom: 'report' },
    {
      id: 'skills', g: 'خاص باللغة العربية', title: 'مهارات اللغة الأربع', hint: 'نسبة إتقان كل صف في الاستماع والتحدث والقراءة والكتابة، لمعرفة أين يتجه الدعم.', blocks: [
        { t: 'list', key: 'skills', title: 'إتقان المهارات حسب الصف', add: 'إضافة صف', empty: 'لم تُسجَّل نسب المهارات بعد.',
          cols: [c('cls', 'الصف والشعبة'), c('teacher', w.t, 'teacher'), c('listen', 'الاستماع %', 'pct'), c('speak', 'التحدث %', 'pct'), c('read', 'القراءة %', 'pct'), c('write', 'الكتابة %', 'pct'), c('note', 'ملاحظات', 'area')],
          summary: rs => {
            const ks = [['listen', 'الاستماع'], ['speak', 'التحدث'], ['read', 'القراءة'], ['write', 'الكتابة']];
            const a = ks.map(([k, l]) => [l, avg(rs.map(r => num(r[k])).filter(n => n !== null))]).filter(x => x[1] !== null);
            if (!a.length) return '';
            const weak = [...a].sort((x, y) => x[1] - y[1])[0];
            return `<div class="sum"><span>المهارة الأحوج إلى الدعم في القسم: <b>${weak[0]}</b></span></div><div class="bars">${a.map(([l, p]) => bar(l, p)).join('')}</div>`;
          } }
      ]
    },
    {
      id: 'support', g: 'خاص باللغة العربية', title: 'القرائية والدعم العلاجي', hint: 'أسماء الطلبة تبقى على هذا الجهاز وحده. يُستحسن الاكتفاء بالاسم الأول عند مشاركة النسخة الاحتياطية.', blocks: [
        { t: 'list', key: 'support', title: 'طلبة الدعم في القراءة والكتابة', add: 'إضافة طالب أو طالبة', empty: 'لا طلبة في قائمة الدعم.',
          cols: [c('student', 'الطالب/ـة'), c('cls', 'الصف'), c('weak', 'جانب الضعف', 'select', { opts: ['القراءة الجهرية', 'الفهم القرائي', 'الإملاء', 'الخط', 'التعبير الكتابي', 'التحدث', 'القواعد'], def: 'القراءة الجهرية' }), c('action', 'الإجراء العلاجي', 'area'), c('follow', w.follow, 'teacher'), c('progress', 'التقدّم', 'select', { opts: ['لم يبدأ', 'تحسّن جزئي', 'تحسّن واضح', 'أتقن المهارة'], st: true, def: 'لم يبدأ' })],
          summary: rs => {
            if (!rs.length) return '';
            const by = {}; rs.forEach(r => by[r.weak] = (by[r.weak] || 0) + 1);
            const good = rs.filter(r => ST_CLASS[r.progress] === 'ok').length;
            return `<div class="sum"><span><b>${rs.length}</b>في قائمة الدعم</span><span><b>${good}</b>تحسّنوا بوضوح</span>${Object.entries(by).map(([k, v]) => `<span class="chip">${esc(k)} ${v}</span>`).join('')}</div>`;
          } }
      ]
    },
    {
      id: 'activities', g: 'خاص باللغة العربية', title: 'الأنشطة والمسابقات اللغوية', hint: 'الإذاعة المدرسية، مبادرات القراءة، مسابقات الإلقاء والخط، واليوم العالمي للغة العربية في 18 ديسمبر.', blocks: [
        { t: 'list', key: 'activities', title: 'أنشطة القسم', add: 'إضافة نشاط', empty: 'لا أنشطة مسجّلة.',
          cols: [c('name', 'النشاط'), c('kind', 'النوع', 'select', { opts: ['إذاعة مدرسية', 'مسابقة', 'مبادرة قرائية', 'فعالية', 'معرض', 'أمسية شعرية'], def: 'فعالية' }), c('date', 'التاريخ', 'date'), c('resp', w.resp, 'teacher'), c('target', 'الفئة المستهدفة'), c('impact', 'النتيجة والأثر', 'area')] }
      ]
    }
  ].map((s, i) => ({ ...s, n: i + 1 }))
    // المطّلع لا يرى أسماء طلبة الدعم العلاجي
    .filter(s => !(MODE === 'view' && s.id === 'support'));
}
let SECTIONS = buildSections();
const secById = id => SECTIONS.find(s => s.id === id) || SECTIONS[0];
let current = 'home';

function hasData(s) {
  if (s.id !== 'home' && (S.att[s.id] || []).length) return true;
  if (s.id === 'home') return !!(S.meta.school || S.meta.gov);
  if (s.id === 'tasks') return Object.values(S.tasks).some(Boolean);
  if (s.id === 'timetable') return Object.values(S.tt).some(a => (a || []).some(Boolean));
  if (s.id === 'plan') return rows('goals').length > 0;
  if (s.id === 'directives') return rows('directives').length > 0;
  if (s.id === 'report') return ['r1a', 'r1c', 'r1r', 'r2a', 'r2c', 'r2r'].some(k => S.f[k]);
  if (s.id === 'stars') return rows('teachers').some(r => r.star);
  if (s.id === 'priorities') return rows('teachers').some(r => r.priority);
  return (s.blocks || []).some(b => b.t === 'list' ? rows(b.key).length > 0 : (b.items || []).some(i => !i.meta && i.type !== 'gender' && S.f[i.k]));
}

/* ---------- عناصر الإدخال ---------- */
function ctl(attr, v, col, mode) {
  v = v ?? '';
  if (mode === 'print' || col.type === 'ro') {
    if (col.type === 'check') return v ? '✓' : '';
    return `<span class="ro">${esc(col.type === 'date' ? fmtDate(v) : v) || (col.type === 'ro' ? 'بلا اسم' : '')}</span>`;
  }
  const a = `${attr} aria-label="${esc(col.label)}"${col.ph ? ` placeholder="${esc(col.ph)}"` : ''}`;
  switch (col.type) {
    case 'select': return `<select ${a} class="${col.st ? 'st st-' + (ST_CLASS[v] || '') : ''}"${col.st ? ' data-st' : ''}>${(col.opts.includes(v) || !v ? col.opts : [v, ...col.opts]).map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    case 'area': return `<textarea ${a} rows="1">${esc(v)}</textarea>`;
    case 'check': return `<input type="checkbox" ${a}${v ? ' checked' : ''}>`;
    case 'num': return `<input type="number" inputmode="numeric" min="0" ${a} value="${esc(v)}">`;
    case 'pct': return `<input type="number" inputmode="decimal" min="0" max="100" ${a} value="${esc(v)}">`;
    case 'date': return `<input type="date" ${a} value="${esc(v)}">`;
    case 'teacher': return `<input type="text" list="dl-teachers" ${a} value="${esc(v)}">`;
    case 'tel': return `<input type="tel" inputmode="tel" dir="ltr" style="text-align:right" ${a} value="${esc(v)}">`;
    case 'email': return `<input type="email" dir="ltr" style="text-align:right" ${a} value="${esc(v)}">`;
    default: return `<input type="text" ${a} value="${esc(v)}">`;
  }
}
const rowAttr = (key, r, k) => `data-l="${key}" data-id="${r.id}" data-k="${k}"`;

function fieldsBlock(b, mode) {
  const items = b.items.map(i => {
    const span = i.span ? ` s${i.span}` : '';
    if (i.type === 'gender') {
      if (mode === 'print') return '';
      return `<div class="fld${span}"><label for="f-fem">${i.label}</label><select id="f-fem" data-gender><option value="1"${S.meta.fem ? ' selected' : ''}>معلمة أولى</option><option value="0"${S.meta.fem ? '' : ' selected'}>معلم أول</option></select></div>`;
    }
    const v = i.meta ? S.meta[i.k] : S.f[i.k];
    const attr = `${i.meta ? 'data-m' : 'data-f'}="${i.k}" id="f-${i.k}"`;
    return `<div class="fld${span}"><label for="f-${i.k}">${i.label}</label>${ctl(attr, v, i, mode)}</div>`;
  }).join('');
  return `<section class="sheet">${b.title ? `<div class="block-head"><h2>${b.title}</h2></div>` : ''}<div class="fields">${items}</div></section>`;
}

function listBlock(s, b, bi, mode) {
  const rs = rows(b.key);
  const head = `<div class="block-head"><h2>${b.title}</h2><span class="count">${rs.length ? rs.length + ' سجل' : ''}</span>${!b.noAdd && mode !== 'print' ? `<button type="button" class="btn small" data-add="${b.key}">${icon('plus')}${b.add}</button>` : ''}</div>`;
  const sum = b.summary ? `<div data-sum="${bi}">${b.summary(rs)}</div>` : '';
  let body;
  if (!rs.length && mode !== 'print') {
    body = b.need
      ? `<div class="empty">تظهر الأسماء هنا بعد إضافتها في تبويب «${secById(b.need).title}».<br><a class="btn ghost small" href="#/${b.need}">فتح التبويب</a></div>`
      : `<div class="empty">${b.empty}<br><button type="button" class="btn ghost small" data-add="${b.key}">${icon('plus')}${b.add}</button></div>`;
  } else if (b.view === 'cards' && mode !== 'print') {
    body = rs.map(r => `<div class="card-row" data-row="${r.id}">${b.cols.map(col => `<div class="fld${col.span ? ' s' + col.span : ''}"><span class="lbl">${col.label}</span>${ctl(rowAttr(b.key, r, col.k), r[col.k], col, mode)}</div>`).join('')}<div class="card-del"><button type="button" class="del" data-del="${b.key}:${r.id}" aria-label="حذف">${icon('trash')}</button></div></div>`).join('');
  } else {
    const list = rs.length ? rs : Array.from({ length: 6 }, () => ({ id: '' }));
    body = `<div class="tbl-wrap"><table class="tbl stack" style="min-width:${mode === 'print' ? 0 : Math.min(980, b.cols.length * 118)}px"><thead><tr><th>م</th>${b.cols.map(col => `<th>${col.label}</th>`).join('')}${b.noDel || mode === 'print' ? '' : '<th class="act"></th>'}</tr></thead><tbody>` +
      list.map((r, i) => `<tr data-row="${r.id}"><td class="c-idx">${i + 1}</td>${b.cols.map(col => `<td class="c-${col.type}" data-label="${esc(col.label)}">${ctl(rowAttr(b.key, r, col.k), r[col.k], col, mode)}</td>`).join('')}${b.noDel || mode === 'print' ? '' : `<td class="act"><button type="button" class="del" data-del="${b.key}:${r.id}" aria-label="حذف السجل">${icon('trash')}</button></td>`}</tr>`).join('') +
      `</tbody></table></div>`;
  }
  return `<section class="sheet">${head}${sum}${body}</section>`;
}

/* ---------- التبويبات المخصّصة ---------- */
const CUSTOM = {
  home(mode) {
    const w = W(), m = S.meta;
    const hero = `<section class="hero">
      <span class="dad" aria-hidden="true">ض</span>
      <p class="gov">سلطنة عُمان، وزارة التعليم<span id="h-gov">${m.gov ? '، ' + esc(m.gov) : ''}</span></p>
      <h1>سجل ${w.ft}</h1>
      <p class="sub"><span id="h-subject">${esc(m.subject)}</span><i class="dotsep"></i>العام الدراسي <span id="h-year">${esc(m.year)}</span></p>
      <p class="who">${w.mr} <span id="h-name">${esc(m.name)}</span><small id="h-school">${esc(m.school) || (mode === 'print' ? '' : 'اسم المدرسة لم يُكتب بعد')}</small></p>
      <p class="verse">إنَّ الذي ملأَ اللغاتِ محاسنًا<br>جعلَ الجمالَ وسرَّهُ في الضادِ<cite>أحمد شوقي</cite></p>
      <div class="hero-actions"><a class="btn" href="#/plan">فتح خطة المادة</a><a class="btn ghost" href="#/visits">الزيارات الصفية</a></div>
    </section>`;
    if (mode === 'print') return hero;

    const teachers = rows('teachers'), visits = rows('visits'), goals = rows('goals'), pd = rows('pd');
    const vDone = visits.filter(isDone).length, gDone = goals.filter(isDone).length;
    const pulse = `<section class="sheet pulse">
      <a href="#/teachers"><span class="v">${teachers.length}</span><span class="k">${w.ts} في القسم</span></a>
      <a href="#/visits"><span class="v">${vDone}<small> من ${visits.length}</small></span><span class="k">زيارات صفية منفَّذة</span></a>
      <a href="#/plan"><span class="v">${gDone}<small> من ${goals.length}</small></span><span class="k">أهداف الخطة المنجزة</span></a>
      <a href="#/pd"><span class="v">${pd.length}</span><span class="k">برامج الإنماء المهني</span></a>
    </section>`;

    const t = today();
    const ag = [];
    const push = (key, sec, label, name) => rows(key).forEach(r => { if (r.date && r.date >= t && !isDone(r)) ag.push({ d: r.date, sec, label, name: name(r) }); });
    push('visits', 'visits', 'زيارة صفية', r => r.teacher || r.lesson);
    push('lessons', 'lessons', 'درس تطبيقي', r => r.topic || r.doer);
    push('pd', 'pd', 'إنماء مهني', r => r.title);
    push('meetings', 'meetings', 'اجتماع', r => r.topic);
    push('circles', 'circles', 'حلقة نقاش', r => r.title);
    push('activities', 'activities', 'نشاط', r => r.name);
    const now = new Date(), y = now.getMonth() === 11 && now.getDate() > 18 ? now.getFullYear() + 1 : now.getFullYear();
    const ald = `${y}-12-18`, left = Math.round((new Date(ald) - new Date(t)) / 864e5);
    if (left >= 0 && left <= 60) ag.push({ d: ald, sec: 'activities', label: 'مناسبة لغوية', name: 'اليوم العالمي للغة العربية' });
    ag.sort((a, b) => a.d.localeCompare(b.d));
    // كم بقي على الموعد: اليوم، غدًا، بعد غد، ثم بالعدد
    const rel = d => { const n = Math.round((new Date(d) - new Date(t)) / 864e5); return [n === 0 ? 'اليوم' : n === 1 ? 'غدًا' : n === 2 ? 'بعد غد' : n <= 10 ? `بعد ${n} أيام` : `بعد ${n} يومًا`, n]; };
    const agenda = `<section class="sheet"><div class="block-head"><h2>القادم في القسم</h2></div>${ag.length
      ? `<ul class="agenda">${ag.slice(0, 7).map(a => { const [txt, n] = rel(a.d); return `<li><a href="#/${a.sec}"><time>${fmtDate(a.d).replace(/ \d{4}$/, '')}</time><span>${esc(a.name || 'بلا عنوان')}<small>${a.label}</small></span><em class="rel${n <= 1 ? ' soon' : n <= 7 ? ' near' : ''}">${txt}</em></a></li>`; }).join('')}</ul>`
      : '<p class="hint">لا مواعيد قادمة. تظهر هنا الزيارات والدروس والاجتماعات التي كُتب لها تاريخ.</p>'}</section>`;

    const secs = SECTIONS.filter(s => s.id !== 'home');
    const filled = secs.filter(hasData).length, p = Math.round(filled / secs.length * 100);
    const tDone = Object.values(S.tasks).filter(Boolean).length, tAll = TASKS.reduce((n, d) => n + d.items.length, 0);
    const prog = `<section class="sheet"><div class="block-head"><h2>اكتمال السجل</h2></div>
      <div class="progress-big"><div class="ring" style="--p:${p}"><span>${p}%</span></div><p style="margin:0">${filled} من ${secs.length} تبويبًا فيها بيانات.<br><span class="hint">التبويبات المكتملة عليها نقطة حمراء في الخريطة أدناه.</span></p></div>
      <div class="bars" style="margin:16px 0 0">${bar('خطة المادة', goals.length ? gDone / goals.length * 100 : 0, `${gDone}/${goals.length}`)}${bar('الزيارات', visits.length ? vDone / visits.length * 100 : 0, `${vDone}/${visits.length}`)}${bar('المهام', tDone / tAll * 100, `${tDone}/${tAll}`)}</div></section>`;

    const cover = `<section class="sheet"><div class="block-head"><h2>بيانات الغلاف</h2></div><div class="fields">
      <div class="fld"><label for="m-school">المدرسة</label><input id="m-school" type="text" data-m="school" value="${esc(m.school)}" placeholder="اسم المدرسة"></div>
      <div class="fld"><label for="m-gov">المحافظة التعليمية</label><input id="m-gov" type="text" data-m="gov" value="${esc(m.gov)}" placeholder="مثال: تعليمية محافظة الداخلية"></div>
      <div class="fld s4"><label for="m-name">اسم ${w.ft}</label><input id="m-name" type="text" data-m="name" value="${esc(m.name)}"></div>
      <div class="fld s4"><label for="m-subject">المادة</label><input id="m-subject" type="text" data-m="subject" value="${esc(m.subject)}"></div>
      <div class="fld s4"><label for="m-year">العام الدراسي</label><input id="m-year" type="text" data-m="year" value="${esc(m.year)}"></div>
    </div></section>`;

    const groups = [...new Set(SECTIONS.map(s => s.g))];
    const map = `<section class="sheet"><div class="block-head"><h2>خريطة السجل</h2></div>${groups.map(g => `<p class="map-group">${g}</p><div class="map">${SECTIONS.filter(s => s.g === g && s.id !== 'home').map(s => `<a href="#/${s.id}" class="${hasData(s) ? 'done' : ''}"><span class="n">${s.n}</span><span>${s.title}</span></a>`).join('')}</div>`).join('')}</section>`;

    return hero + keepBlock() + pulse + `<div class="two">${agenda}${prog}</div>` + cover + map;
  },

  tasks(mode) {
    const all = TASKS.reduce((n, d) => n + d.items.length, 0), done = Object.values(S.tasks).filter(Boolean).length;
    return `<div data-sum="t"><div class="sum"><span><b>${done}</b>من ${all} مهمة عليها علامة</span></div></div><div class="tasks">${TASKS.map((d, i) => {
      // تقدّم كل مجال على رأسه، ويتحدّث مع كل علامة
      const n = d.items.filter((_, j) => S.tasks[`d${i}t${j}`]).length;
      return `<section class="sheet${n === d.items.length ? ' all-done' : ''}" data-dom="${i}"><div class="block-head"><h2>${d.title}</h2><span class="count" data-domc>${n} من ${d.items.length}</span></div>${mode === 'print' ? '' : `<div class="bar dom-bar"><i data-domb style="width:${n / d.items.length * 100}%"></i></div>`}${d.items.map((it, j) => {
        const id = `d${i}t${j}`;
        return mode === 'print' ? `<div class="task"><span>${S.tasks[id] ? '☑' : '☐'}</span><span>${it}</span></div>` : `<label class="task"><input type="checkbox" data-task="${id}"${S.tasks[id] ? ' checked' : ''}><span>${it}</span></label>`;
      }).join('')}</section>`;
    }).join('')}</div>`;
  },

  timetable(mode) {
    const count = DAYS.reduce((n, d) => n + (S.tt[d] || []).filter(Boolean).length, 0);
    return `<section class="sheet"><div data-sum="tt"><div class="sum"><span><b>${count}</b>حصة في الأسبوع</span><span><b>${40 - count}</b>فترة متاحة للإشراف</span></div></div>
      <div class="tbl-wrap"><table class="tbl tt"><thead><tr><th>اليوم</th>${PERIODS.map(p => `<th>${p}</th>`).join('')}</tr></thead><tbody>${DAYS.map(d => `<tr><td>${d}</td>${PERIODS.map((p, i) => {
      const v = (S.tt[d] || [])[i] || '';
      return `<td class="${v ? 'filled' : ''}">${mode === 'print' ? esc(v) : `<input type="text" data-tt="${d}:${i}" value="${esc(v)}" aria-label="${d}، الحصة ${p}" placeholder="·">`}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  },

  plan(mode) {
    const goals = rows('goals');
    const pills = (name, opts) => `<span class="lbl">${name === 'domain' ? 'المجال' : 'الحالة'}</span><button type="button" class="pill" data-pf="${name}:" aria-pressed="${!planFilter[name]}">الكل</button>${opts.map(o => `<button type="button" class="pill" data-pf="${name}:${o}" aria-pressed="${planFilter[name] === o}">${o}</button>`).join('')}`;
    const filters = mode === 'print' ? '' : `<div class="filters">${pills('status', STATUS)}</div>`;
    const total = goals.length, done = goals.filter(isDone).length;
    const head = `<div data-sum="plan"><div class="sum"><span><b>${total}</b>هدفًا في الخطة</span><span><b>${done}</b>تم تنفيذه</span><span><b>${goals.filter(g => g.status === 'جارٍ التنفيذ').length}</b>جارٍ تنفيذه</span></div></div>`;
    const G = (g, k, label, cls, col) => `<div class="${cls}"><label>${label}</label>${ctl(rowAttr('goals', g, k), g[k], col, mode)}</div>`;
    return head + filters + DOMAINS.map((d, i) => {
      const all = goals.filter(g => g.domain === d);
      const list = all.filter(g => mode === 'print' || !planFilter.status || g.status === planFilter.status);
      const dn = all.filter(isDone).length;
      return `<section class="sheet"><div class="domain-head"><h2>${i + 1}. ${d}</h2><div class="bar"><i style="width:${all.length ? dn / all.length * 100 : 0}%"></i></div><small>${dn} من ${all.length}</small>${mode === 'print' ? '' : `<button type="button" class="btn small" style="margin-inline-start:auto" data-add="goals" data-preset='${JSON.stringify({ domain: d, status: STATUS[0] })}'>${icon('plus')}إضافة هدف</button>`}</div>
      ${list.length ? list.map(g => `<div class="goal" data-row="${g.id}">
        ${G(g, 'text', 'الهدف', 'g-text', c('text', 'الهدف', 'area'))}${G(g, 'act', 'إجراءات التنفيذ', 'g-act', c('act', 'إجراءات التنفيذ', 'area'))}
        ${G(g, 'ind', 'مؤشر النجاح', 'g-ind', c('ind', 'مؤشر النجاح'))}${G(g, 'from', 'من', 'g-from', c('from', 'من', 'date'))}${G(g, 'to', 'إلى', 'g-to', c('to', 'إلى', 'date'))}
        ${G(g, 'status', 'حالة التنفيذ', 'g-st', c('status', 'حالة التنفيذ', 'select', { opts: STATUS, st: true }))}
        ${mode === 'print' ? '' : `<div class="g-del"><button type="button" class="del" data-del="goals:${g.id}" aria-label="حذف الهدف">${icon('trash')}</button></div>`}
      </div>`).join('') : `<div class="empty">${all.length ? 'لا أهداف بهذه الحالة في هذا المجال.' : 'لا أهداف في هذا المجال بعد.'}</div>`}</section>`;
    }).join('');
  },

  directives(mode) {
    const w = W(), list = rows('directives');
    const add = mode === 'print' ? '' : `<p><button type="button" class="btn" data-add="directives" data-preset='${JSON.stringify({ subject: S.meta.subject })}'>${icon('plus')}استمارة جديدة</button></p>`;
    if (!list.length) return add + (mode === 'print' ? '' : '<div class="empty">لا استمارات بعد. كل استمارة توثّق مداولة فنية واحدة.</div>');
    const F = (r, k, label, type = 'text', span = '') => `<div class="fld ${span}"><span class="lbl">${label}</span>${ctl(rowAttr('directives', r, k), r[k], c(k, label, type), mode)}</div>`;
    return add + list.map((r, i) => `<article class="form-a4" data-row="${r.id}">
      <header><h2>استمارة توجيه ومداولة فنية (${i + 1})</h2><p>سجل ${w.ft}، ${esc(S.meta.subject)}${S.meta.school ? '، ' + esc(S.meta.school) : ''}</p>${mode === 'print' ? '' : `<button type="button" class="del" data-del="directives:${r.id}" aria-label="حذف الاستمارة">${icon('trash')}</button>`}</header>
      <div class="fields">${F(r, 'date', 'اليوم والتاريخ', 'date')}${F(r, 'teacher', `اسم ${w.t}`, 'teacher')}${F(r, 'subject', 'المادة')}${F(r, 'topic', 'موضوع المداولة')}${F(r, 'points', 'أهم ما نوقش', 'area', 's12')}${F(r, 'recs', 'التوصيات والتوجيهات', 'area', 's12')}</div>
      <div class="sig"><div>توقيع ${w.ft}</div><div>توقيع ${w.t}</div></div></article>`).join('');
  },

  report(mode) {
    const w = W(), L = k => rows(k);
    const pass = L('academic').map(r => num(r.pass)).filter(n => n !== null);
    const auto = `<section class="sheet"><div class="block-head"><h2>ملخص آلي من السجل</h2></div><div class="sum" style="margin:0">
      <span><b>${L('visits').filter(isDone).length}</b>زيارة صفية منفَّذة</span><span><b>${L('lessons').filter(isDone).length}</b>درسًا تطبيقيًّا</span><span><b>${L('pd').length}</b>برنامج إنماء</span>
      <span><b>${L('meetings').length}</b>اجتماعًا</span><span><b>${L('directives').length}</b>مداولة فردية</span><span><b>${L('activities').length}</b>نشاطًا لغويًّا</span>
      <span><b>${pass.length ? avg(pass).toFixed(1) + '%' : 'لا بيانات'}</b>متوسط نسب النجاح</span></div></section>`;
    const term = (n, p) => fieldsBlock({ title: `الفصل الدراسي ${n}`, items: [c(p + 'a', 'أبرز الإنجازات', 'area', { span: 12 }), c(p + 'c', 'التحديات', 'area', { span: 6 }), c(p + 'r', 'التوصيات والمقترحات', 'area', { span: 6 })] }, mode);
    return auto + term('الأول', 'r1') + term('الثاني', 'r2');
  }
};

/* ---------- العرض ---------- */
const GROUP_BG = { 'الهوية والبيانات': 'identity', 'القسم': 'dept', 'التخطيط والإنماء': 'plan', 'الإشراف والمتابعة': 'super', 'الكشوف والتقارير': 'reports', 'خاص باللغة العربية': 'arabic' };
function sectionHTML(s, mode) {
  const head = s.id === 'home' ? '' : `<header class="sec-head" data-bg="${GROUP_BG[s.g] || 'identity'}" style="--img:url(assets/t-${s.id}.webp)"><h1><span class="num">${s.n}</span>${s.title}</h1><div class="rule"></div>${s.hint && mode !== 'print' ? `<p>${s.hint}</p>` : ''}</header>`;
  const body = s.custom ? CUSTOM[s.custom](mode) : s.blocks.map((b, i) => b.t === 'list' ? listBlock(s, b, i, mode) : fieldsBlock(b, mode)).join('');
  return head + body + (s.id === 'home' ? '' : attBlock(s, mode));
}
function render(focusRow) {
  const s = secById(current), i = SECTIONS.indexOf(s);
  const prev = SECTIONS[i - 1], next = SECTIONS[i + 1];
  $('#main').innerHTML = `<div class="wrap">${sectionHTML(s)}<nav class="pager" aria-label="التنقل بين التبويبات">${prev ? `<a href="#/${prev.id}">${icon('prev')}<span>${prev.title}</span></a>` : '<span></span>'}${next ? `<a href="#/${next.id}"><span>${next.title}</span>${icon('next')}</a>` : ''}</nav></div>`;
  $$('#main textarea').forEach(grow);
  if (MODE === 'view') $$('#main input, #main select, #main textarea').forEach(el => { el.disabled = true; });
  document.title = `${s.id === 'home' ? 'سجل ' + W().ft : s.title} | ${S.meta.subject} | ${W().mr} ${S.meta.name}`;
  renderNav();
  hydrate();
  if (focusRow) { const el = $(`[data-row="${focusRow}"] input:not([type=checkbox]), [data-row="${focusRow}"] textarea`); el && el.focus(); }
  // لملف التفاعل live.js: رُسم التبويب، وهذا الصف جديد
  document.dispatchEvent(new CustomEvent('ft:render', { detail: { sec: current, row: focusRow || null } }));
}
function renderNav() {
  const w = W();
  $('#brand-title').textContent = 'سجل ' + w.ft;
  $('#brand-sub').textContent = `${S.meta.subject}، ${w.mr} ${S.meta.name}`;
  let g = '';
  $('#nav').innerHTML = SECTIONS.map(s => `${s.g !== g ? `<div class="nav-group">${g = s.g}</div>` : ''}<a href="#/${s.id}"${s.id === current ? ' aria-current="page"' : ''}><span class="n">${s.n}</span><span>${s.title}</span>${hasData(s) ? '<i class="has" title="فيه بيانات"></i>' : ''}</a>`).join('');
  $('#dl-teachers').innerHTML = rows('teachers').filter(r => r.name).map(r => `<option value="${esc(r.name)}">`).join('');
}
function refreshSums() {
  const s = secById(current);
  if (s.custom) {
    const el = $('#main [data-sum]');
    if (!el) return;
    const tmp = document.createElement('div'); tmp.innerHTML = CUSTOM[s.custom]();
    const fresh = $('[data-sum]', tmp); if (fresh) el.innerHTML = fresh.innerHTML;
    if (s.custom === 'plan') $$('#main .domain-head').forEach((h, i) => { const f = $$('.domain-head', tmp)[i]; $('.bar', h).innerHTML = $('.bar', f).innerHTML; $('small', h).textContent = $('small', f).textContent; });
    if (s.custom === 'tasks') $$('#main [data-dom]').forEach((h, i) => {
      const f = $$('[data-dom]', tmp)[i]; if (!f) return;
      h.classList.toggle('all-done', f.classList.contains('all-done'));
      $('[data-domc]', h).textContent = $('[data-domc]', f).textContent;
      $('[data-domb]', h).style.width = $('[data-domb]', f).style.width;
    });
    return;
  }
  s.blocks.forEach((b, i) => { if (b.summary) { const el = $(`#main [data-sum="${i}"]`); if (el) el.innerHTML = b.summary(rows(b.key)); } });
}
function grow(t) { t.style.height = 'auto'; t.style.height = Math.max(36, t.scrollHeight + 2) + 'px'; }
function go(id) { location.hash = '#/' + id; }
let jump = null;   // ما يُبرَز بعد الانتقال من نتيجة بحث: صف أو مرفق
function route() {
  const id = location.hash.replace(/^#\/?/, '') || 'home';
  current = secById(id).id;
  dropUrls();
  render();
  document.body.classList.remove('menu-open'); $('#scrim').hidden = true;
  window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('ft:route', { detail: { sec: current, row: jump && jump.row, att: jump && jump.att } }));
  jump = null;
}

/* ---------- الأحداث ---------- */
document.addEventListener('input', e => {
  if (MODE === 'view') return;
  const el = e.target, d = el.dataset;
  const val = el.type === 'checkbox' ? el.checked : el.value;
  if (d.m) {
    S.meta[d.m] = val;
    const h = $('#h-' + d.m);
    if (h) h.textContent = d.m === 'gov' ? (val ? '، ' + val : '') : d.m === 'school' ? (val || 'اسم المدرسة لم يُكتب بعد') : val;
    if (d.m === 'name' || d.m === 'subject') { $('#brand-sub').textContent = `${S.meta.subject}، ${W().mr} ${S.meta.name}`; }
  } else if (d.f) S.f[d.f] = val;
  else if (d.l) { const r = rows(d.l).find(x => x.id === d.id); if (r) r[d.k] = val; }
  else if (d.tt) { const [day, i] = d.tt.split(':'); (S.tt[day] ||= Array(8).fill(''))[+i] = val; el.parentElement.classList.toggle('filled', !!val); }
  else if (d.task) S.tasks[d.task] = val;
  else return;
  if (el.tagName === 'TEXTAREA') grow(el);
  save();
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'q' || el.id === 'file' || el.id === 'attfile') return;
  if (el.hasAttribute('data-gender')) { S.meta.fem = el.value === '1'; SECTIONS = buildSections(); save(); render(); return; }
  if (el.hasAttribute('data-st')) el.className = 'st st-' + (ST_CLASS[el.value] || '');
  if (el.closest('#main')) { refreshSums(); renderNav(); }
});

let undo = null;
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-add],[data-del],[data-act],[data-pf],[data-jump],#scrim,[data-undo],[data-attadd],[data-attdel],[data-attview],[data-copylink],[data-upretry],[data-orph],[data-aside]');
  if (!$('.search').contains(e.target)) $('#results').hidden = true;
  if (!t) return;
  if (t.id === 'scrim') { document.body.classList.remove('menu-open'); t.hidden = true; return; }
  if (MODE === 'view' && (t.dataset.add || t.dataset.del || t.dataset.attadd || t.dataset.attdel || t.hasAttribute('data-undo'))) return;
  if (t.dataset.attadd) { attTarget = t.dataset.attadd; $('#attfile').click(); return; }
  if (t.dataset.attview) { e.preventDefault(); viewer(...t.dataset.attview.split(':')); return; }
  if (t.dataset.upretry) { if (window.ftCloud && window.ftCloud.retry) window.ftCloud.retry(t.dataset.upretry); return; }
  if (t.dataset.orph) { if (window.ftCloud && window.ftCloud.orphans) window.ftCloud.orphans(t.dataset.orph); return; }
  if (t.dataset.aside) { if (window.ftCloud && window.ftCloud.aside) window.ftCloud.aside(t.dataset.aside); return; }
  if (t.dataset.attdel) {
    const [sec, id] = t.dataset.attdel.split(':'), list = atts(sec), a = list.find(x => x.id === id);
    if (!a || !await ask('حذف المرفق؟', `يُحذف «${a.name}» ${CLOUD() ? 'من السجل على كل الأجهزة' : 'من هذا الجهاز'}، ولا يمكن التراجع إلا من نسخة احتياطية سابقة.`, 'حذف المرفق', true)) return;
    // قد يتحدّث السجل من جهاز آخر والحوار مفتوح: يُحذف من القائمة الحالية لا من نسخة قديمة
    const now = atts(sec), at = now.findIndex(x => x.id === id), cur = at >= 0 ? now.splice(at, 1)[0] : a;
    save();
    await fileDel(id).catch(() => {});
    if (window.ftCloud) window.ftCloud.remove(cur);
    const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); }
    refreshAtt(sec); toast('حُذف المرفق'); return;
  }
  if (t.hasAttribute('data-copylink')) {
    const link = location.href.split('#')[0];
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast('نُسخ الرابط. الصقه في Safari أو Chrome'), () => toast(esc(link)));
    return;
  }
  if (t.dataset.add) {
    const key = t.dataset.add, s = secById(current);
    const block = (s.blocks || []).find(b => b.key === key);
    const row = { id: uid() };
    (block ? block.cols : []).forEach(col => { if (col.def) row[col.k] = col.def; });
    if (t.dataset.preset) Object.assign(row, JSON.parse(t.dataset.preset));
    rows(key).push(row); save(); render(row.id);
  } else if (t.dataset.del) {
    const [key, id] = t.dataset.del.split(':'), el = t.closest('[data-row]');
    if (el && window.ftLive) await window.ftLive.out(el);   // ينطوي الصف قبل أن يُحذف
    // قد يتحدّث السجل والصف ينطوي: يُبحث عنه في القائمة الحالية
    const list = rows(key), i = list.findIndex(r => r.id === id);
    if (i < 0) return;
    undo = { key, i, row: list.splice(i, 1)[0] }; save(); render();
    toast('حُذف السجل', true);
  } else if (t.hasAttribute('data-undo')) {
    if (undo) { rows(undo.key).splice(undo.i, 0, undo.row); undo = null; save(); render(); toastHold = 0; toast('أُعيد السجل'); }
  } else if (t.dataset.pf !== undefined) {
    const [k, v] = t.dataset.pf.split(':'); planFilter[k] = v; render();
  } else if (t.dataset.jump) {
    $('#results').hidden = true; $('#q').value = '';
    // النتيجة تفتح تبويبها ثم يُبرَز الصف أو المرفق الذي وُجدت فيه
    jump = { row: t.dataset.jrow || null, att: t.dataset.jatt || null };
    if (jump.row) planFilter.status = '';
    if (secById(t.dataset.jump).id === current) route(); else go(t.dataset.jump);
  } else if (t.dataset.act) act(t.dataset.act);
});

async function act(a) {
  if (MODE === 'view' && ['import', 'reset', 'export'].includes(a)) return;
  if (a === 'menu') { document.body.classList.add('menu-open'); $('#scrim').hidden = false; }
  else if (a === 'theme') { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); }
  else if (a === 'help') { if (window.ftLive) window.ftLive.help(); }
  else if (a === 'print') printSecs([secById(current)]);
  else if (a === 'print-all') printSecs(SECTIONS);
  else if (a === 'export') exportData();
  else if (a === 'import') $('#file').click();
  else if (a === 'reset') {
    const where = CLOUD() ? 'من السحابة ومن كل الأجهزة' : 'من هذا الجهاز';
    if (await ask('حذف كل البيانات؟', `يُمسح كل ما كُتب في السجل ومرفقاته ${where}، ولا يمكن التراجع. يُستحسن حفظ نسخة احتياطية أولًا.`, 'حذف كل البيانات', true)) {
      if (window.ftCloud) allAtts().forEach(({ a }) => window.ftCloud.remove(a));
      const theme = S.theme; S = DEF(); S.theme = theme; SECTIONS = buildSections(); save(); await fileClear().catch(() => {}); dropUrls(); go('home'); render(); toast('حُذفت كل البيانات');
    }
  }
}
function applyTheme() { document.documentElement.dataset.theme = S.theme === 'dark' ? 'dark' : 'light'; }

/* ---------- الطباعة ---------- */
function printSecs(list) {
  const root = $('#print-root'), w = W();
  root.innerHTML = list.map(s => `<div class="p-sec wrap">${sectionHTML(s, 'print')}</div>`).join('') +
    `<p class="p-foot">سجل ${w.ft}، ${esc(S.meta.subject)}، ${w.mr} ${esc(S.meta.name)}${S.meta.school ? '، ' + esc(S.meta.school) : ''}، العام الدراسي ${esc(S.meta.year)}</p>`;
  document.body.classList.add('printing-all');
  const done = () => { document.body.classList.remove('printing-all'); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/* ---------- النسخ الاحتياطي ---------- */
const toDataURL = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
/* النسخة الاحتياطية ملف JSON واحد فيه النصوص والمرفقات معًا، فتنقل السجل كاملًا إلى جهاز آخر */
async function exportData() {
  const list = allAtts(), files = {};
  if (list.length) toast('جارٍ تجهيز النسخة مع المرفقات…');
  let lost = 0;
  for (const { a } of list) {
    let rec = await fileGet(a.id).catch(() => null);
    // مرفق في السحابة لم يُفتح تبويبه على هذا الجهاز بعد: يُنزَّل حتى لا تنقص النسخة
    if (!rec && CLOUD()) rec = await window.ftCloud.fetch(a.id).catch(() => null);
    if (rec) files[a.id] = { type: rec.type, data: await toDataURL(new Blob([rec.data], { type: rec.type })) };
    else lost++;
  }
  S.lastBackup = new Date().toISOString(); flush();
  const blob = new Blob([JSON.stringify(list.length ? { ...S, files } : S, null, list.length ? 0 : 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `سجل-${W().ft.replace(/\s/g, '-')}-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  const k = $('#main .keep'); if (k) k.outerHTML = keepBlock();
  const got = list.length - lost;
  toast(`نُزّلت النسخة الاحتياطية${list.length ? ` (${fmtSize(blob.size)}، ${got ? `فيها ${cnt(got, 'مرفق واحد', 'مرفقان', 'مرفقات', 'مرفقًا')}` : 'بلا مرفقات'}${lost ? `، وتعذّر جلب ${cnt(lost, 'مرفق واحد', 'مرفقين', 'مرفقات', 'مرفقًا')}` : ''})` : ''}. احفظها في مكان آمن خارج هذا المتصفح`, false, lost > 0);
}
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  let raw;
  try {
    raw = JSON.parse(await f.text());
    if (!raw || typeof raw !== 'object' || !raw.meta || !raw.L) throw 0;
  } catch (err) { toast('الملف ليس نسخة احتياطية من هذا السجل', false, true); return; }
  const n = Object.keys(raw.files || {}).length;
  if (!await ask('استرجاع هذه النسخة؟', `تحلّ بيانات الملف «${f.name}»${n ? ` ومرفقاته (${n})` : ''} محلّ البيانات والمرفقات الحالية ${CLOUD() ? 'في السجل على كل الأجهزة' : 'على هذا الجهاز'}.`, 'استرجاع النسخة')) return;
  const files = raw.files || {}; delete raw.files;
  let partial = false;
  try {
    if (n) toast('جارٍ استرجاع المرفقات…');
    await fileClear(); dropUrls();
    for (const [id, v] of Object.entries(files)) {
      const b = await (await fetch(v.data)).blob();
      await filePut(id, { type: v.type, data: await b.arrayBuffer() });
    }
  } catch (err) { partial = true; }
  // مرفقات السجل الحالي التي ليست في النسخة تُزال أجزاؤها من السحابة، فلا تبقى فيها بلا صاحب
  if (window.ftCloud) allAtts().forEach(({ a }) => { if (!files[a.id]) window.ftCloud.remove(a); });
  S = merge(DEF(), raw);
  // لا تبقى بطاقة لمرفق لم يأتِ ملفه، والمرفقات المسترجعة تُرفع إلى السحابة من جديد
  Object.keys(S.att).forEach(k => { S.att[k] = S.att[k].filter(a => files[a.id]).map(({ up, ...a }) => a); });
  SECTIONS = buildSections(); applyTheme(); flush(); render();
  toast(partial ? 'استُرجعت النصوص، وتعذّر حفظ بعض المرفقات (مساحة الجهاز؟)' : 'استُرجعت النسخة', false, partial);
  if (window.ftCloud) window.ftCloud.resume();
});

/* اختيار المرفقات، وسحبها وإفلاتها في أي مكان من الصفحة، ولصق الصور المنسوخة */
let attTarget = null;
$('#attfile').addEventListener('change', e => { const fl = [...e.target.files]; e.target.value = ''; if (attTarget) addFiles(attTarget, fl); });
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
const attZone = () => (MODE !== 'view' && $('#main [data-att]')) || null;   // منطقة مرفقات التبويب المفتوح
let dragT = 0;
function dragMark(on) {
  clearTimeout(dragT);
  const z = attZone(), was = document.body.classList.contains('dragging');
  if (on) dragT = setTimeout(() => dragMark(false), 1200);   // dragleave لا يصل دائمًا (خروج المؤشر من النافذة)
  if (on === was) return;
  document.body.classList.toggle('dragging', on);
  if (z) z.classList.toggle('over', on);
  let tip = $('#droptip');
  if (!on) { if (tip) tip.remove(); return; }
  if (!tip) { tip = document.createElement('div'); tip.id = 'droptip'; tip.setAttribute('aria-hidden', 'true'); document.body.appendChild(tip); }
  tip.className = z ? '' : 'no';
  tip.innerHTML = z ? `${icon('clip')}أفلت الملفات لإرفاقها بتبويب «${esc(secById(current).title)}»` : `${icon('warn')}افتح تبويبًا من القائمة، ثم أفلت الملفات فيه`;
}
document.addEventListener('dragover', e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); // لا يفتح المتصفح الملف بدل الصفحة
  e.dataTransfer.dropEffect = attZone() ? 'copy' : 'none';
  if (MODE !== 'view') dragMark(true);
});
document.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  const z = attZone();
  dragMark(false);
  if (!z) return;
  addFiles(z.dataset.att, e.dataTransfer.files);
  z.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.addEventListener('paste', e => {
  const cd = e.clipboardData, z = attZone();
  // النص المنسوخ من Word يحمل معه صورة له: اللصق النصي لا يُعترض
  if (!cd || !z || !cd.files.length || [...cd.types].includes('text/plain')) return;
  e.preventDefault();
  const stamp = `${today()}-${hhmm(new Date()).replace(':', '')}`;
  addFiles(z.dataset.att, [...cd.files].map((f, i) => (f.name && !/^image\.\w+$/i.test(f.name) ? f
    : new File([f], `صورة-ملصقة-${stamp}${i ? '-' + (i + 1) : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))));
  z.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

/* ---------- أين تُحفظ البيانات؟ ---------- */
function keepBlock() {
  if (MODE === 'view') return `<section class="sheet keep"><div class="block-head"><h2>${icon('shield')}اطلاع فقط</h2></div><p>تتصفح السجل للاطلاع، ويتحدّث تلقائيًّا كلما عُدّل. التعديل يحتاج كلمة مرور التحرير.</p></section>`;
  const lb = S.lastBackup ? new Date(S.lastBackup) : null;
  const days = lb ? Math.floor((Date.now() - lb) / 864e5) : null;
  const filled = SECTIONS.some(s => s.id !== 'home' && hasData(s));
  const due = filled && (days === null || days >= 7);
  const when = lb ? (days === 0 ? `اليوم ${hhmm(lb)}` : days === 1 ? 'أمس' : `قبل ${cnt(days, 'يوم', 'يومين', 'أيام', 'يومًا')} (${fmtDate(S.lastBackup.slice(0, 10))})`) : 'لم تُحفظ نسخة بعد';
  // ما في السحابة فعلًا: المرفقات التي اكتمل رفعها، وحجمها من حصة المشروع المجانية (1 ج.ب)
  const all = allAtts(), up = all.filter(x => x.a.up), used = up.reduce((n, x) => n + (x.a.size || 0), 0), wait = all.length - up.length;
  const use = MODE === 'edit' ? `<div class="cloud-use"><span>${icon('cloud')}${up.length ? `في السحابة <b>${cnt(up.length, 'مرفق واحد', 'مرفقان', 'مرفقات', 'مرفقًا')}</b>، ${up.length === 1 ? 'حجمه' : up.length === 2 ? 'حجمهما' : 'حجمها'} <b>${fmtSize(used)}</b> من 1 ج.ب` : 'لا مرفقات في السحابة بعد'}${wait ? `، و${cnt(wait, 'مرفق واحد لم يكتمل رفعه', 'مرفقان لم يكتمل رفعهما', 'مرفقات لم يكتمل رفعها', 'مرفقًا لم يكتمل رفعها')}` : ''}</span><div class="bar"><i style="width:${Math.min(100, used / 1073741824 * 100).toFixed(1)}%"></i></div></div>` : '';
  // نصوص السجل وثيقة واحدة في السحابة، وحدّها 1 م.ب: تنبيه قبل بلوغه
  const txt = MODE === 'edit' ? new Blob([JSON.stringify(S)]).size : 0;
  const big = txt > 700e3 ? `<div class="keep-warn">${icon('warn')}<span>نصوص السجل بلغت ${fmtSize(txt)} من حدّ السحابة (1 م.ب). اختصر النصوص الطويلة أو انقل القديم منها إلى ملف مرفق قبل أن يتوقف الرفع.</span></div>` : '';
  const as = MODE === 'edit' && window.ftCloud && window.ftCloud.asideInfo ? window.ftCloud.asideInfo() : null;
  const aside = as ? `<div class="keep-aside">${icon('warn')}<span>على هذا الجهاز نسخة مما كُتب فيه قبل المزامنة (فيها ${as.rows} من سجلات الجداول و${as.atts} من المرفقات) لم تُدمج في السجل بعد.</span><button type="button" class="btn small" data-aside="merge">دمجها مع السجل</button><button type="button" class="btn ghost small" data-aside="drop">حذفها</button></div>` : '';
  return `<section class="sheet keep${due ? ' due' : ''}">
    <div class="block-head"><h2>${icon('shield')}أين تُحفظ بياناتك؟</h2></div>
    <p>${MODE === 'edit'
      ? 'يُحفظ السجل ومرفقاته <b>في السحابة</b>، ويظهر على أي جهاز تدخل منه بكلمة مرور التحرير، مع نسخة على هذا الجهاز للعمل دون اتصال. ما يُكتب دون اتصال يُرفع حين يعود الاتصال. النسخة الاحتياطية الدورية تبقى احتياطًا إضافيًّا.'
      : 'يُحفظ السجل ومرفقاته في <b>هذا المتصفح على هذا الجهاز فقط</b>، ولا يُرسل إلى أي خادم. لذلك لا تظهر البيانات إذا فُتح الرابط من جهاز آخر، أو من متصفح آخر، أو من داخل واتساب أو إنستغرام، أو في التصفح الخاص. اكتب دائمًا من المتصفح نفسه، واحفظ نسخة احتياطية كل أسبوع.'}</p>
    ${aside}${big}${use}
    <div class="keep-row"><span>آخر نسخة احتياطية: <b>${when}</b></span><button type="button" class="btn small" data-act="export">${icon('down')}حفظ نسخة احتياطية</button><button type="button" class="btn ghost small" data-act="import">${icon('up')}استرجاع نسخة</button></div>
  </section>`;
}
function showNotices() {
  const out = [];
  if (!STORAGE_OK && !CLOUD()) out.push(`<div class="notice bad">${icon('warn')}<div><b>هذا المتصفح لا يحفظ ما تكتبه.</b> التخزين معطّل أو الصفحة مفتوحة في التصفح الخاص، فيضيع كل شيء عند إغلاقها. افتح الرابط في Safari أو Chrome في نافذة عادية.</div></div>`);
  if (IN_APP && !CLOUD()) out.push(`<div class="notice warn">${icon('warn')}<div><b>السجل مفتوح من داخل تطبيق.</b> ما تكتبه هنا يبقى داخل هذا التطبيق، ولن تجده إذا فتحت الرابط من Safari أو Chrome. افتح الرابط في المتصفح واكتب فيه دائمًا.</div><button type="button" class="btn small" data-copylink>نسخ الرابط</button></div>`);
  $('#notice').innerHTML = out.join('');
  if (!STORAGE_OK && !CLOUD()) setSaved(false, 'لا يُحفظ شيء في هذا المتصفح');
}

/* ---------- إشعار وحوار ---------- */
/* مدة الإشعار بطول نصّه. hold: إشعار مهم (ملف رُفض، دمج تمّ) أو معه زر «تراجع»، فلا يطرده إشعار عابر قبل أن يُقرأ:
   العابر ينتظر دوره، وإن تتابع أكثر من عابر بقي آخرها */
let toastT, toastNext, toastHold = 0;
function toast(msg, withUndo, hold) {
  const el = $('#toast'), now = Date.now();
  clearTimeout(toastNext);
  if (!withUndo && !hold && now < toastHold) { toastNext = setTimeout(() => toast(msg), toastHold - now + 40); return; }
  el.innerHTML = `<span>${msg}</span>${withUndo ? '<button type="button" data-undo>تراجع</button>' : ''}`;
  el.hidden = false; clearTimeout(toastT);
  const ms = withUndo ? 7000 : Math.min(9000, Math.max(3000, 1200 + el.textContent.length * 60));
  toastHold = withUndo ? now + ms : hold ? now + Math.min(ms, 5000) : 0;
  toastT = setTimeout(() => { el.hidden = true; }, ms);
}
/* o.no: نص الزر الثاني بدل «إلغاء». o.sticky: لا يُغلق الحوار إلا باختيار صريح من الزرّين */
function ask(title, text, ok, danger, o = {}) {
  return new Promise(res => {
    const d = dlgReset();
    let done = false;
    d.innerHTML = `<h2>${title}</h2><p>${esc(text)}</p><div class="row"><button type="button" class="btn ghost" value="0">${o.no || 'إلغاء'}</button><button type="button" class="btn${danger ? ' red' : ''}" value="1">${ok}</button></div>`;
    const fin = v => { if (done) return; done = true; dlgAbort = null; d.close(); res(v); };
    $$('button', d).forEach(b => b.onclick = () => fin(b.value === '1'));
    d.oncancel = e => { if (o.sticky) e.preventDefault(); };
    d.onclose = () => { if (d.open || done) return; if (o.sticky) d.showModal(); else { done = true; dlgAbort = null; res(false); } };
    dlgAbort = () => { if (!done) { done = true; res(false); } };
    d.showModal();
  });
}
/* حوار معلومات بزر واحد (نافذة المساعدة): html يكتبه الكود لا المستخدم */
function info(title, html, ok = 'حسنًا') {
  const d = dlgReset('info');
  d.innerHTML = `<h2>${title}</h2><div class="info-body">${html}</div><div class="row"><button type="button" class="btn">${ok}</button></div>`;
  d.onclick = e => { if (e.target === d || e.target.closest('.row .btn')) d.close(); };
  d.showModal();
}
/* حوار اختيار من قائمة: يعيد القيمة المختارة، أو null عند الإلغاء */
function pick(title, text, opts, ok, sel) {
  return new Promise(res => {
    const d = dlgReset();
    let done = false;
    d.innerHTML = `<h2>${title}</h2><p>${esc(text)}</p><select class="dlg-sel" aria-label="${esc(title)}">${opts.map(o => `<option value="${esc(o.v)}"${o.v === sel ? ' selected' : ''}>${esc(o.t)}</option>`).join('')}</select><div class="row"><button type="button" class="btn ghost" value="0">إلغاء</button><button type="button" class="btn" value="1">${ok}</button></div>`;
    const fin = v => { if (done) return; done = true; dlgAbort = null; d.close(); res(v); };
    $$('button', d).forEach(b => b.onclick = () => fin(b.value === '1' ? $('select', d).value : null));
    d.onclose = () => { if (d.open || done) return; done = true; dlgAbort = null; res(null); };
    dlgAbort = () => { if (!done) { done = true; res(null); } };
    d.showModal();
  });
}

/* ---------- البحث ---------- */
function search(q) {
  q = q.trim().toLowerCase();
  const out = [];
  if (q.length < 2) return out;
  const listSec = {};
  SECTIONS.forEach(s => (s.blocks || []).forEach(b => { if (b.t === 'list' && !listSec[b.key]) listSec[b.key] = s; }));
  listSec.goals = secById('plan'); listSec.directives = secById('directives');
  SECTIONS.forEach(s => { if (s.title.toLowerCase().includes(q)) out.push({ id: s.id, a: s.title, b: 'تبويب ' + s.n }); });
  Object.entries(S.L).forEach(([key, list]) => {
    const s = listSec[key]; if (!s) return;
    list.forEach(r => {
      const hit = Object.entries(r).find(([k, v]) => k !== 'id' && typeof v === 'string' && v.toLowerCase().includes(q));
      if (hit) out.push({ id: s.id, a: hit[1].slice(0, 80), b: s.title, row: r.id });
    });
  });
  allAtts().forEach(({ sec, a }) => { if (a.name.toLowerCase().includes(q) && SECTIONS.some(s => s.id === sec)) out.push({ id: sec, a: a.name, b: 'مرفق في ' + secById(sec).title, att: a.id }); });
  return out.slice(0, 12);
}
$('#q').addEventListener('input', e => {
  const box = $('#results'), q = e.target.value, r = search(q);
  if (q.trim().length < 2) { box.hidden = true; return; }
  box.innerHTML = r.length ? r.map(x => `<button type="button" data-jump="${x.id}"${x.row ? ` data-jrow="${esc(x.row)}"` : ''}${x.att ? ` data-jatt="${esc(x.att)}"` : ''}>${esc(x.a)}<small>${esc(x.b)}</small></button>`).join('') : '<div class="none">لا نتائج. يبحث الحقل في عناوين التبويبات وكل ما كُتب في الجداول وأسماء المرفقات.</div>';
  box.hidden = false;
});
$('#q').addEventListener('keydown', e => { if (e.key === 'Escape') { $('#results').hidden = true; e.target.blur(); } });

/* ---------- واجهة لملف المزامنة السحابية cloud.js ---------- */
window.ftApp = {
  get S() { return S; }, set S(v) { S = v; },
  get MODE() { return MODE; },
  setMode(m) { MODE = m; document.body.classList.toggle('viewing', m === 'view'); SECTIONS = buildSections(); },
  rebuild() { SECTIONS = buildSections(); },
  hasAny: () => SECTIONS.some(s => hasData(s)),
  DEF, merge, KEY, render, route, go, applyTheme, showNotices, setSaved, toast, ask, pick, info, flush, hhmm, today, esc, icon, cnt,
  fileGet, filePut, fileDel, fileKeys, allAtts, kindOf, fmtSize, adopt, refreshAtt,
  secs: () => SECTIONS, get current() { return current; }
};

/* ---------- البدء ---------- */
applyTheme();
showNotices();
window.addEventListener('hashchange', route);
route();
