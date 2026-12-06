/* المزامنة السحابية لسجل المعلمة الأولى (Firebase: Auth + Firestore، الخطة المجانية).
   - حساب تحرير واحد وحساب اطلاع واحد، بكلمتي مرور يضعهما صاحب السجل في شاشة الإعداد الأول.
   - النص في rec/main، وتبويب الدعم العلاجي (أسماء الطلبة) في priv/main للمحرّر وحده.
   - المرفقات أجزاء من 700 ك.ب في blobs/{id}_{i}.
   - تبقى نسخة على الجهاز (localStorage وIndexedDB) للعمل دون اتصال، وتُدمج التعديلات دمجًا ثلاثيًّا
     (الأصل المشترك، وما على الجهاز، وما في السحابة) فلا يمحو جهازٌ ما كتبه جهاز آخر. */

// يُملأ بعد إنشاء مشروع Firebase. ما دام null يعمل السجل على الجهاز وحده كما كان.
const FB_CONFIG = {
  apiKey: 'AIzaSyBP9-GEpAUS3P_75s4hCBNZAgfJeIE5_1Y',
  authDomain: 'huda-first-teacher.firebaseapp.com',
  projectId: 'huda-first-teacher',
  storageBucket: 'huda-first-teacher.firebasestorage.app',
  messagingSenderId: '109453155019',
  appId: '1:109453155019:web:907d4a7df8af6c81d0194e'
};

const EMU = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emu');
const CONFIG = EMU ? { apiKey: 'demo-key', authDomain: 'demo-huda-ft.firebaseapp.com', projectId: 'demo-huda-ft', appId: 'demo-app' } : FB_CONFIG;
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const DOMAIN = 'huda-ft.app';                         // بريد شكلي: لا يُرسل إليه شيء
const EMAIL = { edit: 'editor@' + DOMAIN, view: 'viewer@' + DOMAIN };
const CHUNK = 700 * 1024;
const A = window.ftApp;

let fb, auth, db, mode = null, settingUp = false;
const ck = k => `${A.KEY}_${k}_${CONFIG && CONFIG.projectId}`;

window.ftCloud = { on: !!(CONFIG && A), changed() {}, upload() {}, fetch: async () => null, remove() {}, resume() {} };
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
  return clone(l);
}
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

/* ---------- الاتصال ---------- */
async function start() {
  lock(true);
  gate('<p class="gate-wait">جارٍ الاتصال بالسجل…</p>');
  const [appM, authM, fsM] = await Promise.all(['firebase-app', 'firebase-auth', 'firebase-firestore'].map(n => import(SDK + n + '.js')));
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
  Object.assign(window.ftCloud, { changed, upload, fetch: fetchFile, remove, resume });
  fb.onAuthStateChanged(auth, user => { if (!settingUp) onUser(user).catch(e => offline(e)); });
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
    localStorage.setItem(ck('role'), JSON.stringify({ uid: user.uid, role }));
    return role;
  } catch (e) {
    // دون اتصال: آخر دور عُرف لهذا الحساب على هذا الجهاز
    const c = JSON.parse(localStorage.getItem(ck('role')) || 'null');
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
  const g = gate(`<p class="gate-err" role="alert">تعذّر الاتصال بالسجل السحابي${navigator.onLine ? '' : ': لا اتصال بالإنترنت'}.</p>
    <div class="gate-row"><button class="btn" type="button" data-g="retry">إعادة المحاولة</button><button class="btn ghost" type="button" data-g="local">العمل على هذا الجهاز دون مزامنة</button></div>
    <p class="gate-hint">العمل دون مزامنة يحفظ ما تكتبه على هذا الجهاز فقط، ولا يراه أحد غيرك.</p>`);
  g.querySelector('[data-g=retry]').onclick = () => location.reload();
  g.querySelector('[data-g=local]').onclick = () => {
    window.ftCloud.on = false; mode = null;
    A.setMode('local'); closeGate(); A.showNotices(); A.route(); A.flush();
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
    if (!await A.ask('الخروج من السجل؟', mode === 'edit' ? 'تبقى نسخة على هذا الجهاز، ولا تُفتح إلا بكلمة المرور.' : 'يعود السجل إلى شاشة كلمة المرور.', 'خروج')) return;
    await fb.signOut(auth).catch(() => {});
    location.reload();
  };
}
function status(kind, text) {
  A.setSaved(kind !== 'err', text);
  const el = document.getElementById('saved');
  if (el) el.dataset.cloud = kind;
}

/* ---------- المحرّر ---------- */
let base = null, pushT = 0, pushing = false, again = false, retryT = 0, unsub = null, pendingRender = false;
const recRef = () => fb.doc(db, 'rec', 'main');
const privRef = () => fb.doc(db, 'priv', 'main');
const saveBase = () => { try { localStorage.setItem(ck('base'), JSON.stringify(base)); } catch (e) { /* مساحة */ } };

async function enterEdit() {
  mode = 'edit';
  A.setMode('edit');
  base = JSON.parse(localStorage.getItem(ck('base')) || 'null');
  if (!base) await firstTime();
  closeGate(); cloudBox(); A.showNotices(); A.route();
  if (base) { await pushNow(); listen(); resume(); }
}

/* أول دخول للمحرّر على هذا الجهاز: لا أصل مشترك بعد */
async function firstTime() {
  gate('<p class="gate-wait">جارٍ تحميل السجل…</p>');
  const [a, p] = await Promise.all([fb.getDocFromServer(recRef()), fb.getDocFromServer(privRef())]);
  const remote = a.exists() ? join(JSON.parse(a.data().s), p.exists() ? JSON.parse(p.data().s) : null) : null;
  const def = cloudView(A.DEF());
  const localHas = A.hasAny();
  if (!remote) {
    base = { v: 0, data: def };                     // السحابة فارغة: يُرفع ما على هذا الجهاز
    if (localHas) setTimeout(() => A.toast('رُفع ما على هذا الجهاز إلى السجل السحابي'), 1500);
  } else if (!localHas) {
    applyRemote(remote); base = { v: a.data().v, data: remote };
  } else {
    closeGate();
    const keep = await A.ask('على هذا الجهاز بيانات لم تُرفع بعد',
      'وُجد في هذا المتصفح سجل كُتب قبل تفعيل المزامنة. دمجه يضيف صفوفه وحقوله إلى السجل السحابي، وإذا اختلف حقل واحد في الجهتين بقي ما على هذا الجهاز.',
      'دمجه مع السجل السحابي');
    if (keep) base = { v: -1, data: def };          // -1: يُجبر الدمج مع ما في السحابة
    else { applyRemote(remote); base = { v: a.data().v, data: remote }; }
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
  status('sync', 'جارٍ الحفظ في السحابة…');
  clearTimeout(pushT); pushT = setTimeout(pushNow, 1200);
}

async function pushNow() {
  if (mode !== 'edit' || !base) return;
  if (pushing) { again = true; return; }
  pushing = true; clearTimeout(pushT); clearTimeout(retryT);
  const startLocal = cloudView(A.S);
  let result = null;
  try {
    await fb.runTransaction(db, async tx => {
      const [a, p] = [await tx.get(recRef()), await tx.get(privRef())];
      const rv = a.exists() ? a.data().v : 0;
      const remote = a.exists() ? join(JSON.parse(a.data().s), p.exists() ? JSON.parse(p.data().s) : null) : cloudView(A.DEF());
      const merged = rv === base.v ? startLocal : merge3(base.data, startLocal, remote);
      if (a.exists() && same(merged, remote)) { result = { v: rv, data: merged }; return; }
      const v = rv + 1;
      tx.set(recRef(), { s: JSON.stringify(pubPart(merged)), v, at: fb.serverTimestamp() });
      tx.set(privRef(), { s: JSON.stringify(privPart(merged)), v });
      result = { v, data: merged };
    });
    base = result; saveBase();
    // ما كُتب أثناء الرفع يبقى فوق النتيجة
    const now = cloudView(A.S);
    const fin = same(now, startLocal) ? result.data : merge3(startLocal, now, result.data);
    if (!same(fin, now)) { applyRemote(fin); rerender(); }
    if (!same(fin, result.data)) again = true;
    status('ok', `محفوظ في السحابة ${A.hhmm(new Date())}`);
  } catch (e) {
    console.warn('ftCloud push', e);
    status('err', navigator.onLine ? 'لم يُرفع بعد: محفوظ على هذا الجهاز، وتُعاد المحاولة' : 'دون اتصال: محفوظ على هذا الجهاز، ويُرفع عند الاتصال');
    retryT = setTimeout(pushNow, 20000);
  } finally {
    pushing = false;
    if (again) { again = false; pushNow(); }
  }
}
addEventListener('online', () => { if (mode === 'edit') { pushNow(); resume(); } });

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

/* لا يُعاد رسم الصفحة والمستخدم يكتب في حقل: يُؤجَّل حتى يغادره */
const typing = () => { const el = document.activeElement; return el && el.closest && el.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName); };
function rerender() {
  if (typing()) { pendingRender = true; return; }
  pendingRender = false;
  const y = scrollY;
  A.render(); scrollTo(0, y);
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !typing()) rerender(); }, 50));

/* ---------- المطّلع ---------- */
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
  rerender();
  status('ok', `اطلاع فقط، حُدّث ${A.hhmm(new Date())}`);
}

/* ---------- المرفقات ---------- */
let upQ = Promise.resolve();
const findAtt = id => A.allAtts().find(x => x.a.id === id);
function upload(sec, meta) {
  if (mode !== 'edit') return;
  upQ = upQ.then(() => doUpload(sec, meta.id)).catch(e => console.warn('ftCloud upload', e));
}
async function doUpload(sec, id) {
  const hit = findAtt(id);
  if (!hit || hit.a.up) return;
  const rec = await A.fileGet(id);
  if (!rec) return;
  const u8 = new Uint8Array(rec.data), n = Math.max(1, Math.ceil(u8.length / CHUNK));
  for (let i = 0; i < n; i++) {
    await fb.setDoc(fb.doc(db, 'blobs', `${id}_${i}`), { sec: hit.sec, i, n, d: fb.Bytes.fromUint8Array(u8.subarray(i * CHUNK, (i + 1) * CHUNK)) });
  }
  const now = findAtt(id);                 // قد يتغيّر S أثناء الرفع
  if (!now) { remove({ id, up: n }); return; }
  now.a.up = n;
  A.flush();
}
/* يُكمل رفع ما لم يكتمل (انقطع الاتصال، أو أُغلقت الصفحة، أو استُرجعت نسخة) */
function resume() {
  if (mode !== 'edit') return;
  A.allAtts().filter(x => !x.a.up).forEach(x => upload(x.sec, x.a));
}
async function fetchFile(id) {
  const hit = findAtt(id);
  if (!hit || !hit.a.up) return null;
  const parts = await Promise.all(Array.from({ length: hit.a.up }, (_, i) => fb.getDoc(fb.doc(db, 'blobs', `${id}_${i}`))));
  if (parts.some(p => !p.exists())) return null;
  const bufs = parts.map(p => p.data().d.toUint8Array());
  const out = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0));
  let o = 0; bufs.forEach(b => { out.set(b, o); o += b.length; });
  const rec = { name: hit.a.name, type: hit.a.type, data: out.buffer };
  A.filePut(id, rec).catch(() => {});      // نسخة على الجهاز تغني عن التنزيل مرة أخرى
  return rec;
}
function remove(a) {
  if (mode !== 'edit' || !a || !a.up) return;
  for (let i = 0; i < a.up; i++) fb.deleteDoc(fb.doc(db, 'blobs', `${a.id}_${i}`)).catch(() => {});
}
