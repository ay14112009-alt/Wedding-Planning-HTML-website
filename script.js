/* Eternal Vows – simple wedding planner (HTML + CSS + JavaScript, data kept in localStorage) */

/* ---------- 1. Small helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');   // stops HTML injection
const rupee = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const sum = (rows, key) => rows.reduce((t, r) => t + (+r[key] || 0), 0);
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };   // YYYY-MM-DD
const hash = s => btoa(encodeURIComponent('wp:' + s));   // simple hash – a real site must hash on a server

/* ---------- 2. Data: users, wedding records, activity log ---------- */
const ST = {   // allowed statuses for each record type (every record has a "status")
  guests: ['Not Sent', 'Sent', 'Accepted', 'Declined'],
  events: ['Planned', 'Confirmed', 'Done'],
  venues: ['Shortlisted', 'Booked', 'Cancelled'],
  vendors: ['Enquiry', 'Booked', 'Cancelled'],
  budget: ['Unpaid', 'Paid'],
  tasks: ['Pending', 'Ongoing', 'Completed']
};

/* Field format: [key, label, type, required, selectOptions]. A label containing ₹ is shown as money. */
const ENT = {
  guests: { one: 'Guest', fields: [['name', 'Name', 'text', 1], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['status', 'Invitation', 'select', 1, ST.guests]] },
  events: { one: 'Event', fields: [['name', 'Event', 'text', 1], ['date', 'Date', 'date', 1], ['venue', 'Venue', 'text'], ['status', 'Status', 'select', 1, ST.events]] },
  venues: { one: 'Venue', fields: [['name', 'Venue', 'text', 1], ['city', 'City', 'text', 1], ['capacity', 'Capacity', 'number', 1], ['cost', 'Cost ₹', 'number', 1], ['status', 'Status', 'select', 1, ST.venues]] },
  vendors: { one: 'Vendor', fields: [['name', 'Vendor', 'text', 1], ['category', 'Category', 'select', 1, ['Photographer', 'Caterer', 'Decorator', 'Music', 'Makeup', 'Other']], ['phone', 'Phone', 'tel', 1], ['cost', 'Quote ₹', 'number', 1], ['status', 'Booking', 'select', 1, ST.vendors]] },
  budget: {
    one: 'Expense',
    fields: [['item', 'Item', 'text', 1], ['estimated', 'Estimated ₹', 'number', 1], ['actual', 'Actual ₹', 'number'], ['status', 'Payment', 'select', 1, ST.budget]],
    check: v => (v.status === 'Paid' && !(+v.actual > 0) ? { actual: 'Enter the amount for a paid item' } : {})
  },
  tasks: { one: 'Task', fields: [['title', 'Task', 'text', 1], ['due', 'Due date', 'date', 1], ['status', 'Status', 'select', 1, ST.tasks]] }
};

/* The only built-in account is the administrator. Everyone else registers on the site. */
function seed() {
  return {
    users: [{ id: 'a1', name: 'Admin', email: 'admin@wedding.com', phone: '', role: 'admin', active: true, pw: hash('Admin@123'), date: '' }],
    data: { guests: [], events: [], venues: [], vendors: [], budget: [], tasks: [] },
    logs: []
  };
}

let { users, data, logs } = JSON.parse(localStorage.getItem('wp2') || 'null') || seed();
let me = users.find(u => u.id === localStorage.getItem('wp2_me') && u.active);   // signed-in user
const save = () => localStorage.setItem('wp2', JSON.stringify({ users, data, logs }));
const mine = k => (me.role === 'admin' ? data[k] : data[k].filter(r => r.owner === me.id));   // admin sees everything
const ownerName = id => (users.find(u => u.id === id) || {}).name || '?';
save();

function log(action) {
  logs.unshift({ t: Date.now(), who: me ? me.name : '—', action });
  logs.length = Math.min(logs.length, 100);
  save();
}
function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3000);
}
const tone = s => (['Accepted', 'Confirmed', 'Booked', 'Paid', 'Completed', 'Done'].includes(s) ? 'ok' : ['Declined', 'Cancelled'].includes(s) ? 'bad' : ['Sent', 'Ongoing', 'Shortlisted', 'Quoted'].includes(s) ? 'mid' : '');

/* ---------- 3. Forms + validation (used by every form on the site) ---------- */
function validate(fields, v) {
  const e = {};
  for (const [k, label, type, required] of fields) {
    const x = v[k];
    if (!x) { if (required) e[k] = label + ' is required'; continue; }
    if (type === 'text' && x.length < 2) e[k] = label + ' is too short';
    if (type === 'email' && !/^\S+@\S+\.\S{2,}$/.test(x)) e[k] = 'Enter a valid email address';
    if (type === 'tel' && !/^\+?[\d\s-]{7,15}$/.test(x)) e[k] = 'Enter a valid phone number';
    if (type === 'number' && !(Number(x) >= 0)) e[k] = label + ' must be a positive number';
    if (type === 'date' && isNaN(Date.parse(x))) e[k] = 'Enter a valid date';
    if (type === 'newpassword' && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(x)) e[k] = 'Use 8+ characters with upper case, lower case and a number';
  }
  return e;
}

const fieldHtml = ([k, label, type, required, options], v = '') => `<label>${label}${required ? ' *' : ''}${
  type === 'select'
    ? `<select name="${k}">${options.map(o => `<option ${o == v ? 'selected' : ''}>${o}</option>`).join('')}</select>`
    : `<input name="${k}" type="${type === 'newpassword' ? 'password' : type}" value="${esc(v)}" autocomplete="off">`
}<small data-e="${k}"></small></label>`;

/* Reads a form, validates it, shows errors under the fields, and calls ok(values) if everything is valid */
function submit(e, fields, check, ok) {
  e.preventDefault();
  const form = e.target;
  const v = Object.fromEntries(fields.map(f => [f[0], form.elements[f[0]].value.trim()]));
  const errs = { ...validate(fields, v), ...(check ? check(v) : {}) };
  form.querySelectorAll('[data-e]').forEach(s => { s.textContent = errs[s.dataset.e] || ''; });
  if (Object.keys(errs).length) return toast('Please fix the highlighted fields', true);
  fields.forEach(f => { if (f[2] === 'number') v[f[0]] = Number(v[f[0]] || 0); });
  ok(v);
}

function openForm(title, fields, values, onSave, check) {
  const m = $('#modal');
  m.innerHTML = `<form class="box" novalidate><h3>${title}</h3>${fields.map(f => fieldHtml(f, values[f[0]])).join('')}
    <div class="row"><button type="button" class="btn light" id="cancel">Cancel</button><button class="btn">Save</button></div></form>`;
  m.hidden = false;
  $('#cancel').onclick = () => { m.hidden = true; };
  m.firstChild.onsubmit = e => submit(e, fields, check, v => { m.hidden = true; onSave(v); });
}

/* ---------- 4. Login, register, logout ---------- */
function auth(mode = 'login') {
  const reg = mode === 'register';
  const fields = reg
    ? [['name', 'Your name', 'text', 1], ['email', 'Email', 'email', 1], ['phone', 'Phone', 'tel'], ['pw', 'Password', 'newpassword', 1], ['pw2', 'Confirm password', 'password', 1]]
    : [['email', 'Email', 'email', 1], ['pw', 'Password', 'password', 1]];
  $('#auth').hidden = false; $('#app').hidden = true;
  $('#authBox').innerHTML = `
    <div class="tabs">${[['login', 'Sign in'], ['register', 'Register'], ['admin', 'Admin']].map(([m, l]) => `<button data-m="${m}" class="${m === mode ? 'on' : ''}">${l}</button>`).join('')}</div>
    <form novalidate>${fields.map(f => fieldHtml(f)).join('')}<button class="btn wide">${reg ? 'Create account' : 'Sign in'}</button></form>`;
  document.querySelectorAll('.tabs button').forEach(b => { b.onclick = () => auth(b.dataset.m); });
  const check = reg ? v => ({
    ...(users.some(u => u.email === v.email.toLowerCase()) ? { email: 'This email is already registered' } : {}),
    ...(v.pw2 && v.pw !== v.pw2 ? { pw2: 'Passwords do not match' } : {})
  }) : null;
  $('#authBox form').onsubmit = e => submit(e, fields, check, v => (reg ? register(v) : login(v, mode)));
}

function login(v, mode) {
  const u = users.find(x => x.email === v.email.toLowerCase() && x.pw === hash(v.pw));
  if (!u) return toast('Invalid email or password', true);
  if (!u.active) return toast('This account is suspended – contact the admin', true);
  if (mode === 'admin' && u.role !== 'admin') return toast('This is not an admin account', true);
  if (mode !== 'admin' && u.role === 'admin') return toast('Admins must use the Admin tab', true);
  start(u, 'Signed in');
}
function register(v) {
  const u = { id: uid(), name: v.name, email: v.email.toLowerCase(), phone: v.phone, role: 'user', active: true, pw: hash(v.pw), date: '' };
  users.push(u);
  start(u, 'Registered');
  toast('Welcome to Eternal Vows!');
}
function start(u, action) {
  me = u;
  localStorage.setItem('wp2_me', u.id);
  log(action);
  app();
}
function logout() {
  log('Signed out');
  localStorage.removeItem('wp2_me');
  me = null;
  location.hash = '';
  auth();
}

/* ---------- 5. App shell + routing ---------- */
const PAGES = { dashboard: '🏠 Dashboard', guests: '👥 Guests', events: '🎉 Events', venues: '📍 Venues', vendors: '💼 Vendors', budget: '💰 Budget', tasks: '✅ Tasks', profile: '👤 Profile' };
const ADMIN_PAGES = { users: '🛡️ Users', logs: '📜 Activity log' };
const VIEWS = { dashboard: dashboardPage, profile: profilePage, users: usersPage, logs: logsPage };

function app() {
  $('#auth').hidden = true; $('#app').hidden = false;
  const pages = me.role === 'admin' ? { ...PAGES, ...ADMIN_PAGES } : PAGES;
  $('#nav').innerHTML = Object.entries(pages).map(([k, l]) => `<a href="#${k}" data-k="${k}">${l}</a>`).join('');
  setWho();
  route();
}
const setWho = () => { $('#who').textContent = me.name + (me.role === 'admin' ? ' (admin)' : ''); };

function route() {
  if (!me) return;
  let k = location.hash.slice(1) || 'dashboard';
  if (!PAGES[k] && !(me.role === 'admin' && ADMIN_PAGES[k])) k = 'dashboard';
  $('#title').textContent = (PAGES[k] || ADMIN_PAGES[k]).slice(3);
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.k === k));
  document.body.classList.remove('open');
  (VIEWS[k] || (() => page(k)))();
}

/* ---------- 6. Records page: list + search + filter + sort + add/edit/delete ---------- */
const ui = {};   // remembers search / filter / sort for each page

function page(k) {
  const E = ENT[k];
  const s = (ui[k] ??= { q: '', f: '', by: '', dir: 1 });
  const admin = me.role === 'admin';

  $('#main').innerHTML = `
    <div class="head"><h2>${PAGES[k]}</h2><button class="btn" id="add">+ Add ${E.one}</button></div>
    <div class="bar">
      <input id="q" placeholder="Search by name or keyword…" value="${esc(s.q)}">
      <select id="f"><option value="">All statuses</option>${ST[k].map(o => `<option ${o === s.f ? 'selected' : ''}>${o}</option>`).join('')}</select>
    </div>
    <div class="card scroll" id="tbl"></div>`;

  const cell = (f, r) => {
    if (f[0] === 'status') return `<select class="pill ${tone(r.status)}" data-st="${r.id}">${ST[k].map(o => `<option ${o === r.status ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    return f[1].includes('₹') ? rupee(r[f[0]]) : esc(r[f[0]] || '—');
  };

  const draw = () => {
    const q = s.q.toLowerCase();
    const rows = mine(k).filter(r => (!s.f || r.status === s.f) && E.fields.some(f => String(r[f[0]] ?? '').toLowerCase().includes(q)));
    if (s.by) rows.sort((a, b) => String(a[s.by] ?? '').localeCompare(String(b[s.by] ?? ''), undefined, { numeric: true }) * s.dir);
    $('#tbl').innerHTML = rows.length
      ? `<table><tr>${E.fields.map(f => `<th data-by="${f[0]}">${f[1]}${s.by === f[0] ? (s.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}${admin ? '<th>Owner</th>' : ''}<th></th></tr>
         ${rows.map(r => `<tr>${E.fields.map(f => `<td>${cell(f, r)}</td>`).join('')}${admin ? `<td>${esc(ownerName(r.owner))}</td>` : ''}
           <td class="act"><button data-edit="${r.id}" title="Edit">✏️</button><button data-del="${r.id}" title="Delete">🗑️</button></td></tr>`).join('')}</table>`
      : '<p class="empty">No records found.</p>';
  };

  $('#q').oninput = e => { s.q = e.target.value; draw(); };
  $('#f').onchange = e => { s.f = e.target.value; draw(); };

  // CREATE
  $('#add').onclick = () => openForm('Add ' + E.one, E.fields, {}, v => {
    data[k].push({ id: uid(), owner: me.id, ...v });
    log(`Added ${E.one}: ${v[E.fields[0][0]]}`); save(); toast(E.one + ' added'); page(k);
  }, E.check);

  $('#tbl').onclick = e => {
    const th = e.target.closest('th[data-by]');                       // click a column title to sort
    if (th) { s.dir = s.by === th.dataset.by ? -s.dir : 1; s.by = th.dataset.by; return draw(); }
    const b = e.target.closest('button');
    if (!b) return;
    const r = data[k].find(x => x.id === (b.dataset.edit || b.dataset.del));
    if (b.dataset.edit) {                                              // UPDATE
      openForm('Edit ' + E.one, E.fields, r, v => {
        Object.assign(r, v); log(`Updated ${E.one}: ${v[E.fields[0][0]]}`); save(); toast(E.one + ' updated'); page(k);
      }, E.check);
    } else if (confirm(`Delete this ${E.one.toLowerCase()}?`)) {       // DELETE
      data[k] = data[k].filter(x => x !== r);
      log(`Deleted ${E.one}: ${r[E.fields[0][0]]}`); save(); toast(E.one + ' deleted'); page(k);
    }
  };

  $('#tbl').onchange = e => {                                          // workflow: change status right in the table
    if (!e.target.dataset.st) return;
    const r = data[k].find(x => x.id === e.target.dataset.st);
    log(`${E.one} status: ${r.status} → ${e.target.value}`);
    r.status = e.target.value; save(); toast('Status updated'); draw();
  };
  draw();
}

/* ---------- 7. Dashboard: numbers, progress and charts ---------- */
const bars = (title, items, fmt = x => x) => {
  const max = Math.max(1, ...items.map(i => i[1]));
  return `<div class="card"><h3>${title}</h3>${items.map(([l, n]) => `<div class="bar-row"><span>${l}</span><div><i style="width:${n / max * 100}%"></i></div><b>${fmt(n)}</b></div>`).join('')}</div>`;
};

function dashboardPage() {
  const [g, e, v, b, t] = ['guests', 'events', 'vendors', 'budget', 'tasks'].map(mine);
  const count = (rows, list) => list.map(s => [s, rows.filter(r => r.status === s).length]);
  const done = t.filter(x => x.status === 'Completed').length;
  const pct = t.length ? Math.round(done / t.length * 100) : 0;
  const next = e.filter(x => x.date >= day(0) && x.status !== 'Done').sort((x, y) => x.date.localeCompare(y.date)).slice(0, 5);
  const left = me.date ? Math.ceil((new Date(me.date) - new Date(day(0))) / 864e5) : null;
  const stat = (icon, label, n) => `<div class="stat"><span>${icon}</span><div><small>${label}</small><b>${n}</b></div></div>`;

  $('#main').innerHTML = `
    <div class="head"><h2>Welcome, ${esc(me.name.split(' ')[0])} 💗</h2><small>${left > 0 ? left + ' days to your wedding' : ''}</small></div>
    <div class="stats">${stat('👤', 'Total users', users.length)}${stat('👥', 'Guests', g.length)}${stat('🎉', 'Events', e.length)}${stat('💼', 'Vendors', v.length)}${stat('💰', 'Expenses', rupee(sum(b, 'actual')))}</div>
    <div class="card"><h3>Planning progress: ${pct}% of tasks completed (${done}/${t.length})</h3><div class="prog"><i style="width:${pct}%"></i></div></div>
    <div class="grid">
      <div class="card"><h3>Upcoming events</h3>${next.length ? next.map(x => `<p>🎉 <b>${esc(x.name)}</b> – ${x.date}<br><small>${esc(x.venue || '')}</small></p>`).join('') : '<p class="empty">No upcoming events</p>'}</div>
      ${bars('Tasks', count(t, ST.tasks))}
      ${bars('Invitations', count(g, ST.guests))}
      ${bars('Vendor bookings', count(v, ST.vendors))}
      ${bars('Budget', [['Estimated', sum(b, 'estimated')], ['Spent', sum(b, 'actual')]], rupee)}
    </div>`;
}

/* ---------- 8. Profile ---------- */
const PROFILE = [['name', 'Name', 'text', 1], ['email', 'Email', 'email', 1], ['phone', 'Phone', 'tel'], ['date', 'Wedding date', 'date']];
const emailTaken = who => v => (users.some(u => u !== who && u.email === v.email.toLowerCase()) ? { email: 'This email is already in use' } : {});

function profilePage() {
  $('#main').innerHTML = `<div class="card"><h3>${esc(me.name)}</h3><p>📧 ${esc(me.email)}<br>📞 ${esc(me.phone || '—')}<br>💍 Wedding date: ${me.date || '—'}</p>
    <div class="row left"><button class="btn" id="ep">Edit profile</button><button class="btn light" id="cp">Change password</button></div></div>`;
  $('#ep').onclick = () => openForm('Edit profile', PROFILE, me, v => {
    Object.assign(me, v, { email: v.email.toLowerCase() }); log('Updated profile'); save(); setWho(); toast('Profile updated'); profilePage();
  }, emailTaken(me));
  $('#cp').onclick = () => openForm('Change password', [['old', 'Current password', 'password', 1], ['new', 'New password', 'newpassword', 1]], {}, v => {
    me.pw = hash(v.new); log('Changed password'); save(); toast('Password changed');
  }, v => (hash(v.old) !== me.pw ? { old: 'Current password is wrong' } : {}));
}

/* ---------- 9. Admin: manage users + activity log ---------- */
function usersPage() {
  $('#main').innerHTML = `<div class="bar"><input id="q" placeholder="Search users…"></div><div class="card scroll" id="tbl"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    $('#tbl').innerHTML = `<table><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Records</th><th></th></tr>
      ${users.filter(u => (u.name + u.email).toLowerCase().includes(q)).map(u => `<tr>
        <td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.role}</td>
        <td><span class="pill ${u.active ? 'ok' : 'bad'}">${u.active ? 'Active' : 'Suspended'}</span></td>
        <td>${Object.values(data).flat().filter(r => r.owner === u.id).length}</td>
        <td class="act">${u === me ? '<small>you</small>' : `<button data-a="edit" data-id="${u.id}" title="Edit">✏️</button><button data-a="toggle" data-id="${u.id}" title="Suspend / activate">⏯️</button><button data-a="role" data-id="${u.id}" title="Make admin / user">⭐</button><button data-a="del" data-id="${u.id}" title="Delete">🗑️</button>`}</td></tr>`).join('')}</table>`;
  };
  $('#q').oninput = draw;
  $('#tbl').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const u = users.find(x => x.id === b.dataset.id);
    if (b.dataset.a === 'edit') return openForm('Edit user', PROFILE, u, v => { Object.assign(u, v, { email: v.email.toLowerCase() }); log('Edited user ' + u.name); save(); toast('User updated'); draw(); }, emailTaken(u));
    if (b.dataset.a === 'toggle') { u.active = !u.active; log((u.active ? 'Activated ' : 'Suspended ') + u.name); }
    if (b.dataset.a === 'role') { u.role = u.role === 'admin' ? 'user' : 'admin'; log(`Made ${u.name} ${u.role}`); }
    if (b.dataset.a === 'del') {
      if (!confirm(`Delete ${u.name} and all of their wedding records?`)) return;
      Object.keys(data).forEach(k => { data[k] = data[k].filter(r => r.owner !== u.id); });
      users = users.filter(x => x !== u); log('Deleted user ' + u.name);
    }
    save(); toast('Done'); draw();
  };
  draw();
}

function logsPage() {
  $('#main').innerHTML = `<div class="bar"><input id="q" placeholder="Search activity…"></div><div class="card scroll" id="tbl"></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    const rows = logs.filter(l => (l.who + l.action).toLowerCase().includes(q));
    $('#tbl').innerHTML = rows.length
      ? `<table><tr><th>When</th><th>User</th><th>Action</th></tr>${rows.map(l => `<tr><td>${new Date(l.t).toLocaleString('en-IN')}</td><td>${esc(l.who)}</td><td>${esc(l.action)}</td></tr>`).join('')}</table>`
      : '<p class="empty">No activity yet.</p>';
  };
  $('#q').oninput = draw;
  draw();
}

/* ---------- 10. Start ---------- */
$('#modal').onclick = e => { if (e.target.id === 'modal') e.target.hidden = true; };   // click outside to close
$('#menu').onclick = () => document.body.classList.toggle('open');
$('#logout').onclick = logout;
window.onhashchange = route;
me ? app() : auth();
