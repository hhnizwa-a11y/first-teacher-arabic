/* المزامنة السحابية لسجل المعلمة الأولى (Firebase: Auth + Firestore، الخطة المجانية).
   - حساب تحرير واحد وحساب اطلاع واحد، بكلمتي مرور يضعهما صاحب السجل في شاشة الإعداد الأول.
   - النص في rec/main، وتبويب الدعم العلاجي (أسماء الطلبة) في priv/main للمحرّر وحده.
   - المرفقات أجزاء من 700 ك.ب في blobs/{id}_{i}، ولا يُعدّ المرفق محفوظًا (a.up) إلا بعد وصول أجزائه كلها.
   - تبقى نسخة على الجهاز (localStorage وIndexedDB) للعمل دون اتصال، وتُدمج التعديلات دمجًا ثلاثيًّا
     (الأصل المشترك، وما على الجهاز، وما في السحابة) فلا يمحو جهازٌ ما كتبه جهاز آخر.
   - لا يُمحى شيء كُتب على جهاز قبل المزامنة: يُدمج، أو يُحفظ جانبًا إلى أن يقرر صاحبه. */

// يُملأ بعد إنشاء مشروع Firebase. ما دام null يعمل السجل على الجهاز وحده كما كان.
const FB_CONFIG = {
  apiKey: 'AIzaSyBP9-GEpAUS3P_75s4hCBNZAgfJeIE5_1Y',
  authDomain: 'huda-first-teacher.firebaseapp.com',
  projectId: 'huda-first-teacher',
  storageBucket: 'huda-first-teacher.firebasestorage.app',
  messagingSenderId: '109453155019',
  appId: '1:109453155019:web:907d4a7df8af6c81d0194e'
};

const Q = new URLSearchParams(location.search);
const EMU = ['localhost', '127.0.0.1'].includes(location.hostname) && Q.has('emu');
const CONFIG = EMU ? { apiKey: 'demo-key', authDomain: 'demo-huda-ft.firebaseapp.com', projectId: 'demo-huda-ft', appId: 'demo-app' } : FB_CONFIG;
// للاختبار على المحاكي فقط: ?slow=مللي ثانية يؤخّر كل جزء، و?fail=رقم يُفشل ذلك الجزء مرة واحدة
const SLOW = EMU ? +Q.get('slow') || 0 : 0, FAIL = EMU && Q.has('fail') ? +Q.get('fail') : -1;
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const DOMAIN = 'huda-ft.app';                         // بريد شكلي: لا يُرسل إليه شيء
const EMAIL = { edit: 'editor@' + DOMAIN, view: 'viewer@' + DOMAIN };
const CHUNK = 700 * 1024;
const PAR = 3;                                        // أجزاء تُرفع معًا من الملف الواحد
const DOC_MAX = 1000000;                              // حدّ وثيقة Firestore 1 م.ب، مع هامش
const WAIT = 20000;                                   // مهلة تحميل مكتبة Firebase والاتصال الأول
const STALL = 45000;                                  // جزء لم يصل في هذه المدة: الاتصال ضعيف
const A = window.ftApp;

let fb, auth, db, mode = null, settingUp = false;
const ck = k => `${A.KEY}_${k}_${CONFIG && CONFIG.projectId}`;
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(ck(k)) || 'null') ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(ck(k)); else localStorage.setItem(ck(k), JSON.stringify(v)); return true; } catch (e) { return false; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bytes = s => new Blob([s]).size;
/* العدد والمعدود: واحد، اثنان، 3–10 جمع، 11 فأكثر مفرد منصوب */
const cnt = (...a) => A.cnt(...a);   // العدد والمعدود، من app.js

window.ftCloud = {
  on: !!(CONFIG && A), changed() {}, upload() {}, fetch: async () => null, remove() {}, resume() {},
  upState: () => null, retry() {}, orphans() {}, aside() {}, asideInfo: () => null
};
if (CONFIG && A) start().catch(e => offline(e));

/* ---------- أدوات الدمج ---------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const idArr = v => Array.isArray(v) && v.length > 0 && v.every(x => isObj(x) && typeof x.id === 'string');
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/* دمج ثلاثي: ما تغيّر في جهة واحدة يؤخذ منها؛ وإن تغيّر في الجهتين يُقدَّم ما على هذا الجهاز */
function merge3(b, l, r) {
  if (same(l, r)) return clone(l);
  if (same(l, b)) return clone(r);
  if (same(r, b)) return clone(l);
  if (idArr(l) || idArr(r)) return mergeRows(Array.isArray(b) ? b : [], Array.isArray(l) ? l : [], Array.isArray(r) ? r : []);
  if (Array.isArray(l) && Array.isArray(r)) {
    return Array.from({ length: Math.max(l.length, r.length) }, (_, i) => merge3(b && b[i], l[i], r[i]) ?? '');
  }
  if (isObj(l) && isObj(r)) {
    const out = {};
    new Set([...Object.keys(r), ...Object.keys(l)]).forEach(k => {
      const v = merge3(isObj(b) ? b[k] : undefined, l[k], r[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  // حقل فارغ هنا لم يكن له أصل لا يمحو ما كُتب في الجهة الأخرى
  if (blank(l) && blank(b) && !blank(r)) return clone(r);
  return clone(l);
}
const blank = v => v === '' || v === undefined || v === null || v === false;
/* صفوف الجداول تُدمج بمعرّفها: الإضافة من الجهتين تبقى، والمحذوف في جهة يُحذف */
function mergeRows(b, l, r) {
  const B = new Map(b.map(x => [x.id, x])), L = new Map(l.map(x => [x.id, x])), Rm = new Map(r.map(x => [x.id, x]));
  const out = [];
  for (const x of r) {
    if (L.has(x.id)) out.push(merge3(B.get(x.id), L.get(x.id), x));
    else if (!B.has(x.id)) out.push(clone(x));            // أُضيف في جهاز آخر
  }                                                         // وإلا: حُذف هنا
  for (const x of l) if (!Rm.has(x.id) && !B.has(x.id)) out.push(clone(x)); // أُضيف هنا
  return out;
}
/* يُسقط الفارغ (نص خالٍ، false، قوائم وكائنات بلا محتوى): لمعرفة هل في السجل شيء كُتب فعلًا */
function bare(v) {
  if (Array.isArray(v)) { const a = v.map(bare); return a.some(x => x !== undefined) ? a : undefined; }
  if (isObj(v)) {
    const o = {};
    Object.keys(v).sort().forEach(k => { const x = bare(v[k]); if (x !== undefined) o[k] = x; });
    return Object.keys(o).length ? o : undefined;
  }
  return v === '' || v === false || v === null ? undefined : v;
}

/* ما يُزامَن: كل السجل عدا الوضع الليلي وتاريخ آخر نسخة احتياطية (خاصان بالجهاز) */
function cloudView(S) {
  const c = clone(S);
  delete c.theme; delete c.lastBackup;
  return c;
}
const pubPart = d => { const c = clone(d); if (c.L) delete c.L.support; if (c.att) delete c.att.support; return c; };
const privPart = d => ({ support: (d.L && d.L.support) || [], att: (d.att && d.att.support) || [] });
function join(pub, priv) {
  if (!pub) return null;
  const d = clone(pub);
  d.L ||= {}; d.att ||= {};
  if (priv) { d.L.support = priv.support || []; d.att.support = priv.att || []; }
  return d;
}
const withLocal = d => ({ ...A.merge(A.DEF(), d), theme: A.S.theme, lastBackup: A.S.lastBackup });
const attIds = d => Object.values((d && d.att) || {}).flatMap(l => (l || []).map(x => x.id));
const tally = d => ({
  rows: Object.values((d && d.L) || {}).reduce((n, l) => n + (l || []).length, 0),
  atts: attIds(d).length
});
/* مرفقات سجل لم يدخل هذا المشروع السحابي بعد: تُرفع ملفاتها من جديد */
const stripUp = d => Object.values((d && d.att) || {}).forEach(l => (l || []).forEach(x => { delete x.up; }));

/* ---------- الاتصال ---------- */
async function start() {
  lock(true);
  gate('<p class="gate-wait">جارٍ الاتصال بالسجل…</p>');
  // مكتبة لا تُحمَّل (شبكة تحجب gstatic مثلًا) لا تُبقي الصفحة مقفلة: يظهر خيار العمل على الجهاز
  const late = new Promise((_, rej) => setTimeout(() => rej(new Error('ft-timeout')), WAIT));
  const [appM, authM, fsM] = await Promise.race([
    Promise.all(['firebase-app', 'firebase-auth', 'firebase-firestore'].map(n => import(SDK + n + '.js'))), late]);
  fb = { ...appM, ...authM, ...fsM };
  const app = fb.initializeApp(CONFIG);
  auth = fb.getAuth(app);
  try {
    db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  } catch (e) { db = fb.getFirestore(app); }
  if (EMU) {
    fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fb.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  Object.assign(window.ftCloud, { changed, upload, fetch: fetchFile, remove, resume, upState, retry, orphans, aside, asideInfo });
  let heard = false;
  const dog = setTimeout(() => { if (!heard) offline(new Error('ft-timeout')); }, WAIT);
  fb.onAuthStateChanged(auth, user => {
    heard = true; clearTimeout(dog);
    if (!settingUp) onUser(user).catch(e => offline(e));
  });
}

async function onUser(user) {
  if (!user) { await askPassword(); return; }
  const role = await roleOf(user);
  if (!role) { await fb.signOut(auth); return; }
  if (role === 'edit') await enterEdit(); else await enterView();
}

async function roleOf(user) {
  try {
    const snap = await fb.getDoc(fb.doc(db, 'config', 'roles'));
    const r = snap.exists() ? snap.data() : {};
    const role = r.editor === user.uid ? 'edit' : r.viewer === user.uid ? 'view' : null;
    lsSet('role', { uid: user.uid, role });
    return role;
  } catch (e) {
    // دون اتصال: آخر دور عُرف لهذا الحساب على هذا الجهاز
    const c = lsGet('role', null);
    if (c && c.uid === user.uid) return c.role;
    throw e;
  }
}

/* ---------- شاشة الدخول والإعداد ---------- */
function lock(on) { document.body.classList.toggle('locked', on); }
function gate(html) {
  let g = document.getElementById('gate');
  if (!g) {
    g = document.createElement('div');
    g.id = 'gate';
    g.setAttribute('role', 'dialog'); g.setAttribute('aria-modal', 'true'); g.setAttribute('aria-labelledby', 'gate-title');
    document.body.appendChild(g);
  }
  const fem = A.S.meta.fem !== false;
  g.innerHTML = `<div class="gate-card"><span class="brand-mark" aria-hidden="true">ض</span>
    <h1 id="gate-title">سجل ${fem ? 'المعلمة الأولى' : 'المعلم الأول'}</h1>
    <p class="gate-sub">${A.esc(A.S.meta.subject)}، أ. ${A.esc(A.S.meta.name)}</p>${html}</div>`;
  g.hidden = false;
  return g;
}
function closeGate() { const g = document.getElementById('gate'); if (g) g.hidden = true; lock(false); }

async function askPassword(msg) {
  let exists;
  try { exists = (await fb.getDoc(fb.doc(db, 'config', 'roles'))).exists(); } catch (e) { offline(e); return; }
  if (!exists) { setupForm(); return; }
  const g = gate(`<form class="gate-form" novalidate>
      <label for="g-pw">كلمة المرور</label>
      <input id="g-pw" type="password" autocomplete="current-password" required>
      <p class="gate-err" role="alert">${msg || ''}</p>
      <button class="btn" type="submit">دخول</button>
      <p class="gate-hint">كلمة مرور التحرير تتيح الكتابة في السجل من أي جهاز، وكلمة مرور الاطلاع تتيح التصفح فقط.</p>
    </form>`);
  const f = g.querySelector('form'), pw = f.querySelector('#g-pw'), err = f.querySelector('.gate-err'), btn = f.querySelector('button');
  pw.focus();
  f.onsubmit = async e => {
    e.preventDefault();
    if (!pw.value) { err.textContent = 'اكتب كلمة المرور.'; return; }
    btn.disabled = true; err.textContent = '';
    try {
      await signInAny(pw.value);
    } catch (x) {
      err.textContent = authMsg(x); btn.disabled = false; pw.select();
    }
  };
}
async function signInAny(pw) {
  try { return await fb.signInWithEmailAndPassword(auth, EMAIL.edit, pw); } catch (x) {
    if (!wrongPw(x)) throw x;
  }
  return fb.signInWithEmailAndPassword(auth, EMAIL.view, pw);
}
const wrongPw = x => ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(x && x.code);
function authMsg(x) {
  const c = x && x.code;
  if (wrongPw(x)) return 'كلمة المرور غير صحيحة.';
  if (c === 'auth/too-many-requests') return 'محاولات كثيرة. انتظر دقائق ثم أعد المحاولة.';
  if (c === 'auth/network-request-failed') return 'لا اتصال بالإنترنت.';
  return 'تعذّر الدخول. أعد المحاولة.';
}

function setupForm() {
  const g = gate(`<form class="gate-form" novalidate>
      <p class="gate-lead"><b>الإعداد الأول للسجل السحابي.</b> اختر كلمتي مرور. لا تظهر هذه الشاشة مرة أخرى بعد إتمامها.</p>
      <label for="g-e1">كلمة مرور التحرير <small>للكتابة في السجل</small></label>
      <input id="g-e1" type="password" autocomplete="new-password" minlength="8">
      <label for="g-e2">أعد كتابة كلمة مرور التحرير</label>
      <input id="g-e2" type="password" autocomplete="new-password" minlength="8">
      <label for="g-v1">كلمة مرور الاطلاع <small>للتصفح فقط</small></label>
      <input id="g-v1" type="password" autocomplete="new-password" minlength="8">
      <p class="gate-err" role="alert"></p>
      <button class="btn" type="submit">حفظ وبدء المزامنة</button>
      <p class="gate-hint">8 أحرف على الأقل لكل منهما، وتختلف إحداهما عن الأخرى. احفظهما في مكان آمن: لا توجد طريقة لاسترجاعهما من الصفحة.</p>
    </form>`);
  const f = g.querySelector('form'), err = f.querySelector('.gate-err'), btn = f.querySelector('button');
  const v = id => f.querySelector(id).value;
  f.querySelector('#g-e1').focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const ed = v('#g-e1'), vw = v('#g-v1');
    if (ed.length < 8 || vw.length < 8) { err.textContent = 'كل كلمة مرور 8 أحرف على الأقل.'; return; }
    if (ed !== v('#g-e2')) { err.textContent = 'كلمتا مرور التحرير غير متطابقتين.'; return; }
    if (ed === vw) { err.textContent = 'اجعل كلمة مرور الاطلاع مختلفة عن كلمة مرور التحرير.'; return; }
    btn.disabled = true; err.textContent = 'جارٍ الإعداد…';
    try { await setup(ed, vw); } catch (x) {
      settingUp = false; btn.disabled = false;
      err.textContent = x && x.message && x.message.startsWith('ft:') ? x.message.slice(3) : authMsg(x);
    }
  };
}
async function setup(edPw, vwPw) {
  settingUp = true;
  let ed;
  try { ed = await fb.createUserWithEmailAndPassword(auth, EMAIL.edit, edPw); } catch (x) {
    if (x.code !== 'auth/email-already-in-use') throw x;
    try { ed = await fb.signInWithEmailAndPassword(auth, EMAIL.edit, edPw); } catch (y) { throw new Error('ft:بدأ الإعداد من قبل بكلمة مرور تحرير أخرى. اكتبها نفسها.'); }
  }
  // حساب الاطلاع يُنشأ من نسخة ثانية حتى لا يخرج المحرّر
  const second = fb.initializeApp(CONFIG, 'setup-' + Date.now());
  const auth2 = fb.getAuth(second);
  if (EMU) fb.connectAuthEmulator(auth2, 'http://127.0.0.1:9099', { disableWarnings: true });
  let vw;
  try { vw = await fb.createUserWithEmailAndPassword(auth2, EMAIL.view, vwPw); } catch (x) {
    if (x.code !== 'auth/email-already-in-use') throw x;
    try { vw = await fb.signInWithEmailAndPassword(auth2, EMAIL.view, vwPw); } catch (y) { throw new Error('ft:حساب الاطلاع موجود بكلمة مرور أخرى. اكتبها نفسها.'); }
  }
  await fb.setDoc(fb.doc(db, 'config', 'roles'), { editor: ed.user.uid, viewer: vw.user.uid });
  await fb.signOut(auth2).catch(() => {});
  settingUp = false;
  await onUser(ed.user);
}

/* لا اتصال أو تعذّر تحميل Firebase: يبقى العمل على الجهاز متاحًا */
function offline(e) {
  console.warn('ftCloud', e);
  const cur = document.getElementById('gate');
  if (mode && cur && cur.hidden) return;              // دخل المستخدم فعلًا والصفحة مفتوحة: لا تُقفل فوقه
  const g = gate(`<p class="gate-err" role="alert">تعذّر الاتصال بالسجل السحابي${navigator.onLine ? '' : ': لا اتصال بالإنترنت'}.</p>
    <div class="gate-row"><button class="btn" type="button" data-g="retry">إعادة المحاولة</button><button class="btn ghost" type="button" data-g="local">العمل على هذا الجهاز دون مزامنة</button></div>
    <p class="gate-hint">العمل دون مزامنة يحفظ ما تكتبه على هذا الجهاز فقط، ولا يراه أحد غيرك. يُرفع إلى السجل حين تدخل بكلمة مرور التحرير من هذا الجهاز.</p>`);
  lock(true);
  g.querySelector('[data-g=retry]').onclick = () => location.reload();
  g.querySelector('[data-g=local]').onclick = () => {
    window.ftCloud.on = false; mode = null;
    A.setMode('local'); closeGate(); A.showNotices(); A.route(); A.flush();
    // يبقى في الشريط الجانبي ما يذكّر بأن السجل غير متصل، وزر للعودة إلى الاتصال
    const box = document.getElementById('cloud');
    if (!box) return;
    box.hidden = false;
    box.innerHTML = `<span class="cb-role off">${A.icon('warn')}دون مزامنة: على هذا الجهاز فقط</span><button type="button" class="cb-out">اتصال</button>`;
    box.querySelector('.cb-out').onclick = () => location.reload();
  };
}

/* ---------- لوحة الحالة في الشريط الجانبي ---------- */
function cloudBox() {
  const box = document.getElementById('cloud');
  if (!box) return;
  box.hidden = false;
  box.innerHTML = `<span class="cb-role ${mode}">${A.icon(mode === 'edit' ? 'cloud' : 'eye')}${mode === 'edit' ? 'تحرير، متزامن عبر الأجهزة' : 'اطلاع فقط'}</span>
    <button type="button" class="cb-out">خروج</button>`;
  box.querySelector('.cb-out').onclick = async () => {
    const busy = ups.size ? ` ما زال رفع ${cnt(ups.size, 'مرفق واحد', 'مرفقين', 'مرفقات', 'مرفقًا')} جاريًا: الخروج الآن يوقفه، ويُستكمل عند الدخول من هذا الجهاز.` : '';
    if (!await A.ask('الخروج من السجل؟', (mode === 'edit' ? 'تبقى نسخة على هذا الجهاز، ولا تُفتح إلا بكلمة المرور.' : 'يعود السجل إلى شاشة كلمة المرور.') + busy, 'خروج')) return;
    leaving = true;
    await fb.signOut(auth).catch(() => {});
    location.reload();
  };
}

/* ---------- سطر الحالة أعلى الصفحة، وشريط الرفع ---------- */
let recState = 'ok', recAt = null, leaving = false;    // حالة نص السجل: ok | sync | err | big
let batch = 0;   // أجزاء ما اكتمل رفعه منذ بدأت الدفعة: تبقى النسبة صاعدة ولا تعود إلى الصفر مع كل ملف يكتمل
function status(kind, text, p) {
  A.setSaved(kind !== 'err', text);
  const el = document.getElementById('saved');
  if (!el) return;
  el.dataset.cloud = kind;
  if (p == null) delete el.dataset.p; else el.dataset.p = p;
}
function upBar(p) {
  let b = document.getElementById('upbar');
  if (p == null) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('div');
    b.id = 'upbar'; b.setAttribute('aria-hidden', 'true'); b.innerHTML = '<i></i>';
    document.body.appendChild(b);
  }
  b.firstChild.style.width = Math.max(3, p) + '%';
}
/* لا يقول السطر «محفوظ في السحابة» وما زال شيء لم يصل: نص السجل أو جزء من مرفق */
function paint() {
  if (mode !== 'edit') return;
  const list = [...ups.values()], n = list.length;
  if (!n) {
    upBar(null); batch = 0;
    if (recState === 'big') return status('err', 'نصوص السجل تجاوزت حدّ السحابة (1 م.ب): آخر تعديل محفوظ على هذا الجهاز فقط');
    if (recState === 'err') return status('err', navigator.onLine ? 'لم يُرفع بعد: محفوظ على هذا الجهاز، وتُعاد المحاولة' : 'دون اتصال: محفوظ على هذا الجهاز، ويُرفع عند الاتصال');
    if (recState === 'sync') return status('sync', 'جارٍ الحفظ في السحابة…');
    return status('ok', `محفوظ في السحابة ${A.hhmm(recAt || new Date())}`);
  }
  const tot = batch + list.reduce((s, u) => s + u.n, 0), sent = batch + list.reduce((s, u) => s + u.sent, 0);
  const p = Math.min(99, Math.round(sent / Math.max(1, tot) * 100)), p5 = Math.round(p / 5) * 5;
  const what = cnt(n, 'مرفق واحد', 'مرفقين', 'مرفقات', 'مرفقًا');
  upBar(p);
  if (!navigator.onLine) return status('wait', `دون اتصال: يُستكمل رفع ${what} عند عودة الاتصال`, p5);
  if (list.every(u => u.st === 'err')) return status('err', `تعذّر رفع ${what}، وتُعاد المحاولة تلقائيًّا`, p5);
  const cur = list.find(u => u.st === 'up');
  if (cur && Date.now() - cur.t > STALL) return status('wait', `الاتصال ضعيف: ما زال رفع ${what} جاريًا (${p5}%)`, p5);
  status('sync', `جارٍ رفع ${what} إلى السحابة… ${p5}%`, p5);
}
setInterval(() => { if (ups.size) paint(); }, 5000);  // يلتقط ضعف الاتصال وانقطاعه أثناء الرفع

/* ---------- المحرّر ---------- */
let base = null, pushT = 0, pushing = false, again = false, retryT = 0, unsub = null;
let merging = false;   // أول دخول اختير فيه الدمج: يُعلَن الدمج حين يتمّ، لا «تعديل من جهاز آخر»
const recRef = () => fb.doc(db, 'rec', 'main');
const privRef = () => fb.doc(db, 'priv', 'main');
const saveBase = () => { lsSet('base', base); markSeen(attIds(base.data)); };

async function enterEdit() {
  mode = 'edit';
  A.setMode('edit');
  base = lsGet('base', null);
  if (!base) await firstTime();
  await resume();                 // ما لم يكتمل رفعه من هذا الجهاز يظهر على بطاقته «بانتظار الرفع» من أول رسم
  closeGate(); cloudBox(); A.showNotices(); A.route();
  if (base) { await pushNow(); listen(); tidy(); }
}

/* أول دخول للمحرّر على هذا الجهاز: لا أصل مشترك بعد.
   ما كُتب على الجهاز قبل المزامنة لا يُمحى أبدًا: يُدمج، أو يُحفظ جانبًا ليُدمج لاحقًا */
async function firstTime() {
  gate('<p class="gate-wait">جارٍ تحميل السجل…</p>');
  const [a, p] = await Promise.all([fb.getDocFromServer(recRef()), fb.getDocFromServer(privRef())]);
  const remote = a.exists() ? join(JSON.parse(a.data().s), p.exists() ? JSON.parse(p.data().s) : null) : null;
  const def = cloudView(A.DEF()), local = cloudView(A.S);
  const localHas = !same(bare(local), bare(def));
  const take = () => { applyRemote(remote); base = { v: a.data().v, data: remote }; };
  if (!remote) {
    stripUp(A.S);
    base = { v: 0, data: def };                     // السحابة فارغة: يُرفع ما على هذا الجهاز
    if (localHas) setTimeout(() => A.toast('رُفع ما على هذا الجهاز إلى السجل السحابي', false, true), 1500);
  } else if (!localHas || same(bare(local), bare(remote))) take();
  else {
    closeGate();
    const t = tally(local);
    const merge = await A.ask('على هذا الجهاز سجل لم يُرفع بعد',
      `وُجد في هذا المتصفح سجل كُتب قبل المزامنة، فيه ${t.rows} من سجلات الجداول و${t.atts} من المرفقات. «دمجه» يضيف صفوفه وحقوله ومرفقاته إلى السجل السحابي، وإذا اختلف حقل واحد في الجهتين بقي ما على هذا الجهاز. «تركه جانبًا» يفتح السجل السحابي كما هو، ويحتفظ بنسخة هذا الجهاز لتدمجها متى شئت من لوحة «أين تُحفظ بياناتك؟» في الواجهة. لا يُحذف شيء في الحالتين.`,
      'دمجه مع السجل السحابي', false, { no: 'تركه جانبًا', sticky: true });
    // إن تعذّر حفظ النسخة جانبًا (تخزين ممتلئ) فالدمج أسلم من ضياعها
    if (merge || !lsSet('aside', { at: new Date().toISOString(), data: local })) {
      stripUp(A.S);
      base = { v: -1, data: def };                  // -1: يُجبر الدمج مع ما في السحابة
      merging = true;
    } else {
      take();
      setTimeout(() => A.toast('فُتح السجل السحابي، ونسخة هذا الجهاز محفوظة جانبًا في لوحة «أين تُحفظ بياناتك؟»', false, true), 1200);
    }
  }
  saveBase();
}

function applyRemote(data) {
  A.S = withLocal(data);
  try { localStorage.setItem(A.KEY, JSON.stringify(A.S)); } catch (e) { /* مساحة */ }
  A.rebuild();
}

function changed() {
  if (mode !== 'edit') return;
  recState = 'sync'; paint();
  clearTimeout(pushT); pushT = setTimeout(pushNow, 1200);
}

async function pushNow() {
  if (mode !== 'edit' || !base) return;
  if (pushing) { again = true; return; }
  pushing = true; clearTimeout(pushT); pushT = 0; clearTimeout(retryT);
  const startLocal = cloudView(A.S);
  let result = null;
  try {
    await fb.runTransaction(db, async tx => {
      const [a, p] = [await tx.get(recRef()), await tx.get(privRef())];
      const rv = a.exists() ? a.data().v : 0;
      const remote = a.exists() ? join(JSON.parse(a.data().s), p.exists() ? JSON.parse(p.data().s) : null) : cloudView(A.DEF());
      const merged = rv === base.v ? startLocal : merge3(base.data, startLocal, remote);
      if (a.exists() && same(merged, remote)) { result = { v: rv, data: merged }; return; }
      const s = JSON.stringify(pubPart(merged)), ps = JSON.stringify(privPart(merged));
      if (bytes(s) > DOC_MAX || bytes(ps) > DOC_MAX) throw Object.assign(new Error('ft-big'), { big: true });
      const v = rv + 1;
      tx.set(recRef(), { s, v, at: fb.serverTimestamp() });
      tx.set(privRef(), { s: ps, v });
      result = { v, data: merged };
    });
    base = result; saveBase();
    // ما كُتب أثناء الرفع يبقى فوق النتيجة
    const now = cloudView(A.S);
    const fin = same(now, startLocal) ? result.data : merge3(startLocal, now, result.data);
    const news = !same(fin, now);                    // وصل تعديل من جهاز آخر
    if (news) { applyRemote(fin); rerender(!merging); }
    if (!same(fin, result.data)) again = true;
    recState = again ? 'sync' : 'ok'; recAt = new Date();
    if (news) tidy();
    if (merging) { merging = false; A.toast('دُمج ما على هذا الجهاز مع السجل السحابي', false, true); }
    if (upDone && !ups.size && !again) {
      A.toast(cnt(upDone, 'حُفظ المرفق في السحابة', 'حُفظ المرفقان في السحابة', 'مرفقات حُفظت في السحابة', 'مرفقًا حُفظ في السحابة'));
      upDone = 0;
    }
  } catch (e) {
    console.warn('ftCloud push', e);
    if (e && e.big) recState = 'big';
    else { recState = 'err'; retryT = setTimeout(pushNow, 20000); }
  } finally {
    pushing = false;
    paint();
    if (again) { again = false; pushNow(); }
  }
}
addEventListener('online', () => { if (mode === 'edit') { pushNow(); resume(); retryAll(); paint(); } });
addEventListener('offline', () => paint());
document.addEventListener('visibilitychange', () => {
  if (mode !== 'edit') return;
  if (document.hidden) { if (pushT) pushNow(); }      // لا تنتظر مهلة الحفظ والصفحة تُغادَر
  else { retryAll(); if (recState === 'err') pushNow(); }
});
/* إغلاق الصفحة وشيء لم يصل السحابة بعد: المتصفح يسأل قبل المغادرة */
addEventListener('beforeunload', e => {
  if (mode !== 'edit' || leaving || !(ups.size || pushT || pushing)) return;
  e.preventDefault(); e.returnValue = '';
});

/* تحديثات الأجهزة الأخرى */
function listen() {
  if (unsub) return;
  unsub = fb.onSnapshot(recRef(), snap => {
    if (snap.metadata.hasPendingWrites || !snap.exists()) return;
    const d = snap.data();
    if (mode === 'edit' && base && d.v > base.v) pushNow();
    if (mode === 'view') { applyView(d); }
  }, e => console.warn('ftCloud listen', e));
}

/* لا يُعاد رسم الصفحة والمستخدم يكتب في حقل: يُؤجَّل حتى يغادره.
   cue: التعديل جاء من جهاز آخر، فيُبرَز ما تغيّر في التبويب المفتوح */
let pendingRender = false, pendingCue = false, cueAt = 0;
const typing = () => { const el = document.activeElement; return el && el.closest && el.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName); };
function rerender(cue) {
  if (typing()) { pendingRender = true; pendingCue = pendingCue || !!cue; return; }
  cue = cue || pendingCue; pendingRender = pendingCue = false;
  const L = window.ftLive, before = cue && L && L.snap ? L.snap() : null;
  const y = scrollY;
  A.render(); scrollTo(0, y);
  if (before && L.flash(before) && Date.now() - cueAt > 20000) {
    cueAt = Date.now();
    A.toast(mode === 'view' ? 'حُدّث السجل الآن' : 'وصل تعديل من جهاز آخر');
  }
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !typing()) rerender(); }, 50));

/* ---------- المطّلع ---------- */
let viewed = false;
async function enterView() {
  mode = 'view';
  A.S = withLocal(cloudView(A.DEF()));     // لا يظهر للمطّلع شيء مخزَّن على هذا الجهاز
  A.setMode('view');
  closeGate(); cloudBox(); A.showNotices(); A.route();
  status('sync', 'جارٍ تحميل السجل…');
  listen();
}
function applyView(d) {
  A.S = withLocal(JSON.parse(d.s));
  A.rebuild();
  rerender(viewed); viewed = true;         // أول تحميل لا يُبرَز فيه شيء
  status('ok', `اطلاع فقط، حُدّث ${A.hhmm(new Date())}`);
}

/* ---------- المرفقات ----------
   لكل مرفق لم يكتمل رفعه حالة يراها المستخدم على بطاقته وفي سطر الحالة:
   wait ينتظر دوره، up يُرفع الآن (sent من n جزءًا)، err تعذّر وتُعاد المحاولة.
   يُرفع ملف واحد في المرة، بثلاثة أجزاء معًا، ويُستكمل من حيث توقف بعد إغلاق الصفحة أو انقطاع الاتصال */
const ups = new Map();               // id → { st, sent, n, tries, buf, t, timer }
const failed = new Set();            // للاختبار: ملفات أُفشل جزء منها مرة
let upBusy = false, upDone = 0;      // upDone: مرفقات اكتمل رفعها وتنتظر حفظ السجل لتُعلَن
const findAtt = id => A.allAtts().find(x => x.a.id === id);
const chunksOf = size => Math.max(1, Math.ceil((size || 0) / CHUNK));
const emit = id => document.dispatchEvent(new CustomEvent('ft:up', { detail: { id } }));
const blobRef = (id, i) => fb.doc(db, 'blobs', `${id}_${i}`);

function upState(id) {
  const u = ups.get(id);
  return u ? { st: u.st, p: u.n ? Math.min(99, Math.round(u.sent / u.n * 100)) : 0 } : null;
}
/* buf: محتوى ملف لم يتسع له الجهاز، فيُرفع من الذاكرة */
function upload(sec, meta, buf) {
  if (mode !== 'edit' || !meta || meta.up || ups.has(meta.id)) return;
  ups.set(meta.id, { st: 'wait', sent: 0, n: chunksOf(meta.size), tries: 0, buf: buf || null, t: Date.now(), timer: 0 });
  emit(meta.id); paint(); pump();
}
function dropUp(id) {
  const u = ups.get(id);
  if (u) clearTimeout(u.timer);
  ups.delete(id);
  const q = lsGet('upq', {});
  if (id in q) { delete q[id]; lsSet('upq', q); }
}
async function pump() {
  if (upBusy || mode !== 'edit') return;
  upBusy = true;
  try {
    for (;;) {
      const id = [...ups.keys()].find(k => ups.get(k).st === 'wait');
      if (!id) break;
      await sendOne(id);
    }
  } finally { upBusy = false; paint(); }
}
async function sendOne(id) {
  const u = ups.get(id), hit = findAtt(id);
  if (!u) return;
  if (!hit || hit.a.up) { dropUp(id); emit(id); return; }
  u.st = 'up'; u.t = Date.now(); emit(id); paint();
  try {
    let data = u.buf;
    if (!data) { const rec = await A.fileGet(id).catch(() => null); data = rec && rec.data; }
    if (!data) { dropUp(id); emit(id); return; }     // الملف ليس على هذا الجهاز: يكمله الجهاز الذي أُرفق منه
    const u8 = new Uint8Array(data), sec = hit.sec, n = u.n = chunksOf(u8.length);
    // ما وصل من أجزائه في جلسة سابقة لا يُعاد
    let next = Math.min(lsGet('upq', {})[id] || 0, n), i = next, bad = null;
    const got = new Set();
    u.sent = next; emit(id); paint();
    const worker = async () => {
      while (i < n && !bad && ups.get(id) === u) {
        const k = i++;
        try {
          if (SLOW) await sleep(SLOW);
          if (FAIL === k && !failed.has(id)) { failed.add(id); throw new Error('test-fail'); }
          if (ups.get(id) !== u) return;             // حُذف المرفق أثناء الانتظار
          await fb.setDoc(blobRef(id, k), { sec, i: k, n, d: fb.Bytes.fromUint8Array(u8.subarray(k * CHUNK, (k + 1) * CHUNK)) });
        } catch (e) { bad = bad || e; return; }
        if (ups.get(id) !== u) return;
        got.add(k); u.sent++; u.t = Date.now();
        while (got.has(next)) next++;
        const q = lsGet('upq', {}); q[id] = next; lsSet('upq', q);
        emit(id); paint();
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(PAR, n - next)) }, worker));
    if (ups.get(id) !== u) { wipe(id, n); return; }  // حُذف المرفق والرفع جارٍ: لا تبقى أجزاؤه
    if (bad) throw bad;
    const now = findAtt(id);                          // قد يتغيّر السجل أثناء الرفع
    dropUp(id);
    if (!now) { wipe(id, n); return; }
    now.a.up = n; markSeen([id]); upDone++; batch += n;
    emit(id);
    A.flush(); pushNow();                             // «اكتمل» يصل الأجهزة الأخرى دون انتظار مهلة الحفظ
  } catch (e) {
    console.warn('ftCloud upload', e);
    if (ups.get(id) !== u) return;
    u.st = 'err'; u.tries++; emit(id); paint();
    clearTimeout(u.timer);
    u.timer = setTimeout(() => retry(id), Math.min(60000, 4000 * 2 ** (u.tries - 1)));
  }
}
function retry(id) {
  const u = ups.get(id);
  if (!u) { const hit = findAtt(id); if (hit && !hit.a.up) resume(); return; }
  if (u.st !== 'err') return;
  clearTimeout(u.timer); u.st = 'wait'; u.t = Date.now(); emit(id); paint(); pump();
}
function retryAll() { [...ups.keys()].forEach(id => { if (ups.get(id).st === 'err') retry(id); }); }

/* يُكمل رفع ما لم يكتمل من مرفقات هذا الجهاز (انقطع الاتصال، أو أُغلقت الصفحة، أو استُرجعت نسخة).
   ما ليس ملفه على هذا الجهاز لا يُنتظر هنا: يكمله الجهاز الذي أُرفق منه */
async function resume() {
  if (mode !== 'edit') return;
  const todo = A.allAtts().filter(x => !x.a.up && !ups.has(x.a.id));
  if (!todo.length) return;
  let keys;
  try { keys = new Set(await A.fileKeys()); } catch (e) { return; }
  todo.forEach(x => { if (keys.has(x.a.id)) upload(x.sec, x.a); });
}

const fetching = new Map();          // تنزيل واحد للملف وإن طُلب مرتين
function fetchFile(id) {
  if (!fetching.has(id)) fetching.set(id, doFetch(id).finally(() => fetching.delete(id)));
  return fetching.get(id);
}
async function doFetch(id) {
  const hit = findAtt(id);
  if (!hit || !hit.a.up) return null;
  const parts = await Promise.all(Array.from({ length: hit.a.up }, (_, i) => fb.getDoc(blobRef(id, i))));
  if (parts.some(p => !p.exists())) return null;
  const bufs = parts.map(p => p.data().d.toUint8Array());
  const out = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0));
  let o = 0; bufs.forEach(b => { out.set(b, o); o += b.length; });
  const rec = { name: hit.a.name, type: hit.a.type, data: out.buffer };
  markSeen([id]);
  A.filePut(id, rec).catch(() => {});      // نسخة على الجهاز تغني عن التنزيل مرة أخرى
  return rec;
}
function wipe(id, n) { for (let i = 0; i < n; i++) fb.deleteDoc(blobRef(id, i)).catch(() => {}); }
/* حذف مرفق: تُزال أجزاؤه من السحابة وإن لم يكتمل رفعه، ويتوقف رفعه إن كان جاريًا */
function remove(a) {
  if (mode !== 'edit' || !a || !a.id) return;
  dropUp(a.id); paint();
  wipe(a.id, Math.max(a.up || 0, chunksOf(a.size)));
}

/* ---------- ملفات الجهاز التي لا يشير إليها السجل ----------
   ما سبق أن كان في السجل السحابي ثم حُذف من جهاز آخر يُمسح ملفه هنا.
   وما لم يصل السحابة قط (بقي من سجل كُتب قبل المزامنة) لا يُمسح: يُعرض على صاحبه ليضيفه إلى السجل */
const seenSet = () => new Set(lsGet('seen', []));
function markSeen(ids) {
  const s = seenSet(), n = s.size;
  ids.forEach(i => s.add(i));
  if (s.size !== n) lsSet('seen', [...s].slice(-5000));
}
let orph = [];
async function tidy() {
  if (mode !== 'edit') return;
  let keys;
  try { keys = await A.fileKeys(); } catch (e) { return; }
  const ref = new Set([...attIds(A.S), ...attIds((lsGet('aside', null) || {}).data)]), seen = seenSet();
  orph = [];
  for (const k of keys) {
    if (ref.has(k) || ups.has(k)) continue;
    if (seen.has(k)) A.fileDel(k).catch(() => {}); else orph.push(k);
  }
  orphNotice();
}
function orphNotice() {
  const box = document.getElementById('notice');
  if (!box) return;
  const old = box.querySelector('.orph');
  if (old) old.remove();
  if (!orph.length || mode !== 'edit') return;
  const el = document.createElement('div');
  el.className = 'notice warn orph';
  el.innerHTML = `${A.icon('warn')}<div><b>على هذا الجهاز ${cnt(orph.length, 'ملف واحد', 'ملفان', 'ملفات', 'ملفًا')} خارج السجل.</b> هذا ما بقي من سجل كُتب على هذا الجهاز قبل المزامنة ولم يصل إلى السحابة. يمكن إضافته إلى تبويب تختاره، فيُرفع ويظهر على كل الأجهزة.</div>
    <button type="button" class="btn small" data-orph="adopt">إضافته إلى السجل</button><button type="button" class="btn ghost small" data-orph="drop">حذفه</button>`;
  box.appendChild(el);
}
async function orphans(action) {
  if (mode !== 'edit' || !orph.length) return;
  const what = cnt(orph.length, 'ملف واحد', 'ملفان', 'ملفات', 'ملفًا');
  if (action === 'adopt') {
    const secs = A.secs().filter(s => s.id !== 'home');
    const sec = await A.pick('إلى أي تبويب يُضاف؟', `يُضاف ما بقي خارج السجل (${what}) إلى مرفقات التبويب المختار، ثم يُرفع إلى السحابة. يمكن بعدها حذف ما لا يلزم.`,
      secs.map(s => ({ v: s.id, t: `${s.n}. ${s.title}` })), 'إضافته', A.current);
    if (!sec) return;
    const n = await A.adopt(sec, orph);
    orph = []; await tidy();
    A.toast(n ? `أُضيف ${cnt(n, 'ملف واحد', 'ملفان', 'ملفات', 'ملفًا')} إلى المرفقات، وجارٍ الرفع إلى السحابة` : 'لم يُعثر على الملفات على هذا الجهاز');
    if (n) A.go(sec);
  } else if (action === 'drop') {
    if (!await A.ask('حذف ما هو خارج السجل؟', `يُحذف نهائيًّا من هذا الجهاز ما بقي خارج السجل (${what})، ولا يمكن استرجاعه بعد الحذف.`, 'حذف نهائي', true)) return;
    await Promise.all(orph.map(k => A.fileDel(k).catch(() => {})));
    orph = []; orphNotice(); A.toast('حُذف ما كان خارج السجل');
  }
}

/* ---------- نسخة الجهاز المحفوظة جانبًا عند أول دخول ---------- */
function asideInfo() {
  const a = lsGet('aside', null);
  return a && a.data ? { at: a.at, ...tally(a.data) } : null;
}
async function aside(action) {
  const a = lsGet('aside', null);
  if (mode !== 'edit' || !a || !a.data) return;
  if (action === 'merge') {
    if (!await A.ask('دمج نسخة هذا الجهاز مع السجل؟', 'تُضاف صفوفها وحقولها ومرفقاتها إلى السجل الحالي على كل الأجهزة. إذا اختلف حقل واحد في الجهتين بقي ما في السجل الحالي.', 'دمجها مع السجل')) return;
    const snap = clone(a.data);
    stripUp(snap);
    // مرفق لم يبقَ ملفه على هذا الجهاز لا يدخل السجل بطاقةً بلا ملف
    let keys = null;
    try { keys = new Set(await A.fileKeys()); } catch (e) { /* يُدمج كما هو */ }
    if (keys) Object.keys(snap.att || {}).forEach(k => { snap.att[k] = snap.att[k].filter(x => keys.has(x.id)); });
    applyRemote(merge3(cloudView(A.DEF()), cloudView(A.S), snap));   // السجل الحالي يُقدَّم عند الاختلاف
    lsSet('aside', null);
    A.render(); A.flush();
    await resume();
    A.toast('دُمجت نسخة هذا الجهاز مع السجل', false, true);
  } else if (action === 'drop') {
    const t = tally(a.data);
    if (!await A.ask('حذف نسخة هذا الجهاز؟', `تُحذف نهائيًّا النسخة التي كُتبت على هذا الجهاز قبل المزامنة (فيها ${t.rows} من سجلات الجداول و${t.atts} من المرفقات) مع ملفات مرفقاتها. لا يتأثر السجل الحالي.`, 'حذف نهائي', true)) return;
    const keep = new Set(attIds(A.S));
    await Promise.all(attIds(a.data).filter(id => !keep.has(id)).map(id => A.fileDel(id).catch(() => {})));
    lsSet('aside', null);
    A.render(); A.toast('حُذفت نسخة هذا الجهاز');
  }
}
