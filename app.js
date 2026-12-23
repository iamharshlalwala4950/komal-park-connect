const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rs = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const pad = n => String(n).padStart(2, '0');
const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const dmy = iso => iso.split('-').reverse().join('-');
const mName = m => new Date(m + '-01T00:00').toLocaleString('en-IN', {month:'short', year:'numeric'});
const months = () => Array.from({length:49}, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth()+i-24); const v = `${d.getFullYear()}-${pad(d.getMonth()+1)}`; return [v, mName(v)]; });

let S = {flats:[], entries:[], set:{}}, tab = 'home', channel;
const modal = () => bootstrap.Modal.getOrCreateInstance($('#modal'));

/* ---------- data ---------- */
async function all(table) {
  let out = [];
  for (let i = 0; ; i += 1000) {
    const {data, error} = await db.from(table).select('*').order(table === 'settings' ? 'book' : 'id').range(i, i+999);
    if (error) throw error;
    out = out.concat(data);
    if (data.length < 1000) return out;
  }
}
async function load() {
  try {
    const [flats, entries, set] = await Promise.all(['flats','entries','settings'].map(all));
    const {data: book} = await db.rpc('my_book');
    if (!book) return alert('This login is not linked to the building yet. Run step 3 of the README.');
    S = {flats: flats.sort((a,b) => a.flat_no.localeCompare(b.flat_no, undefined, {numeric:true})),
         entries: entries.sort((a,b) => b.paid_on.localeCompare(a.paid_on)), set: set.find(s => s.book === book)};
    $('#mode').textContent = book === 'test' ? 'Test account' : '';
    render();
  } catch (e) { alert(e.message); }
}
const run = async q => { const {error} = await q; if (error) throw Error(error.code === '23505' ? 'Already added (same flat number, or a month already paid).' : error.message); await load(); };

/* ---------- date picker + form popup ---------- */
const icon = n => `<i class="bi bi-${n}"></i>`;
const picker = (el, o = {}) => flatpickr(el, {dateFormat:'Y-m-d', altInput:true, altFormat:'d-m-Y', static:true, disableMobile:true, ...o});
const ICONS = {flat:'building', from:'calendar-event', to:'calendar-check', month:'calendar-month', amount:'currency-rupee', date:'calendar-date', name:'person', phone:'whatsapp', note:'receipt', flat_no:'door-closed', secretary_id:'person-badge', monthly:'cash-coin', transfer_fee:'arrow-left-right', opening:'piggy-bank', a:'key', b:'key-fill'};
function ask(title, fields, save) {
  $('#mform').innerHTML = `<div class="modal-header"><h2 class="h5 m-0">${title}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>
  <div class="modal-body">${fields.map(([n, label, val = '', opts, type = 'text']) => `<div class="mb-3"><label class="form-label fw-semibold" for="f-${n}">${icon(ICONS[n])} ${label}</label>${opts
    ? `<select id="f-${n}" name="${n}" class="form-select">${opts.map(([v,t]) => `<option value="${v}" ${v == val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
    : `<input id="f-${n}" name="${n}" class="form-control ${type === 'date' ? 'date' : ''}" type="${type === 'date' ? 'text' : type}" value="${esc(val)}" ${type === 'number' ? 'min="0" step="0.01"' : ''} ${type === 'date' ? 'placeholder="Choose a date"' : 'required'}>`}</div>`).join('')}
  <div class="text-danger" id="err" role="alert"></div></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancel</button><button class="btn btn-primary">${icon('check-circle')} Save</button></div>`;
  $('#mform').querySelectorAll('.date').forEach(el => picker(el, {maxDate:'today'}));
  $('#mform').onsubmit = async e => {
    e.preventDefault(); const btn = e.submitter; btn.disabled = true;
    try {
      const v = Object.fromEntries(new FormData(e.target));
      if ('date' in v && !v.date) throw Error('Choose a date.');
      const next = await save(v); if (next) next(); else modal().hide();
    } catch (x) { $('#err').textContent = x.message; btn.disabled = false; }
  };
  modal().show();
}

/* ---------- WhatsApp ---------- */
const wa = (phone, text) => `https://wa.me/${phone ? '91' + phone : ''}?text=${encodeURIComponent(text)}`;
const sign = () => { const f = S.flats.find(f => f.id === S.set.secretary_id); return `\n\n${f ? f.name + ', ' : ''}Secretary, Komal Park Apartment`; };
const receipt = (flat, rows) => wa(flat.phone, `Namaste ${flat.name},\nYour maintenance is received.\nFlat: ${flat.flat_no}\nMonths: ${rows.map(r => mName(r.month)).join(', ')}\nAmount: ${rs(rows.reduce((t,r) => t + Number(r.amount), 0))}\nDate: ${dmy(rows[0].paid_on)}\nThank you.` + sign());
function sendNow(url) {
  $('#mform').onsubmit = e => e.preventDefault();
  $('#mform').innerHTML = `<div class="modal-body text-center"><p class="h5">Saved</p><a class="btn btn-success w-100 mb-2" target="_blank" href="${url}">Send receipt on WhatsApp</a><button type="button" class="btn btn-link" data-bs-dismiss="modal">Not now</button></div>`;
}

/* ---------- add / edit ---------- */
const flatOpts = () => S.flats.map(f => [f.id, `${f.flat_no} – ${f.name}`]);
const party = f => `${f.flat_no} – ${f.name}`;
const needFlats = () => S.flats.length || (alert('First add flat owners in the Flats tab.'), 0);

function addMaint(flatId) {
  if (!needFlats()) return;
  const m = now().slice(0,7);
  ask('Add maintenance', [['flat','Flat', flatId, flatOpts()], ['from','From month', m, months()], ['to','To month', m, months()],
    ['amount','Amount per month (₹)', S.set.monthly, null, 'number'], ['date','Received date', now(), null, 'date']], async v => {
    const f = S.flats.find(f => f.id === v.flat), paid_on = v.date;
    const rows = months().map(x => x[0]).filter(x => x >= v.from && x <= v.to).map(month => ({kind:'maint', flat_id:f.id, party:party(f), month, amount:v.amount, paid_on}));
    if (!rows.length) throw Error('"To month" must be the same as or after "From month".');
    await run(db.from('entries').insert(rows));
    return () => sendNow(receipt(f, rows));
  });
  const from = $('#f-from'), to = $('#f-to');
  from.onchange = () => { [...to.options].forEach(o => o.disabled = o.value < from.value); if (to.value < from.value) to.value = from.value; };
  from.onchange();
}
function addTransfer() {
  if (!needFlats()) return;
  ask('Ownership transfer', [['flat','Flat','', flatOpts()], ['name','New owner name'], ['phone','New owner WhatsApp (10 digits)','',null,'tel'],
    ['amount','Transfer fee (₹)', S.set.transfer_fee, null, 'number'], ['date','Received date', now(), null, 'date']], async v => {
    const f = S.flats.find(f => f.id === v.flat), paid_on = v.date, phone = tel(v.phone);
    await run(db.rpc('transfer_flat', {p_flat:f.id, p_name:v.name.trim(), p_phone:phone, p_amount:v.amount, p_date:paid_on}));
  });
}
function editEntry(e = {kind:'expense', paid_on: now()}) {
  ask(e.id ? 'Edit entry' : 'Add expense', [
    ...(e.kind === 'expense' ? [['note','Spent on (Electricity, Water bill, Property tax, Lift…)', e.note]] : []),
    ...(e.kind === 'maint' ? [['month','Month', e.month, months()]] : []),
    ['amount','Amount (₹)', e.amount, null, 'number'], ['date','Date', e.paid_on, null, 'date']], async v => {
    const row = {kind:e.kind, amount:v.amount, paid_on:v.date, ...(v.note && {note:v.note}), ...(v.month && {month:v.month})};
    await run(e.id ? db.from('entries').update(row).eq('id', e.id) : db.from('entries').insert(row));
  });
}
const tel = s => { const p = s.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,''); if (p.length !== 10) throw Error('Enter a 10-digit WhatsApp number.'); return p; };
function editFlat(f = {}) {
  ask(f.id ? 'Edit flat' : 'Add flat owner', [['flat_no','Flat number', f.flat_no], ['name','Owner name', f.name], ['phone','WhatsApp number', f.phone, null, 'tel']], async v => {
    const row = {...v, phone: tel(v.phone)};
    await run(f.id ? db.from('flats').update(row).eq('id', f.id) : db.from('flats').insert(row));
  });
}

/* ---------- totals, export, share ---------- */
const sum = list => list.reduce((t,e) => t + Number(e.amount), 0);
function totals() {
  const m = now().slice(0,7), E = S.entries, out = E.filter(e => e.kind === 'expense'), inc = E.filter(e => e.kind !== 'expense');
  const paid = new Set(E.filter(e => e.kind === 'maint' && e.month === m).map(e => e.flat_id));
  return {m, paid, balance: Number(S.set.opening) + sum(inc) - sum(out), got: sum(inc.filter(e => e.paid_on.startsWith(m))), spent: sum(out.filter(e => e.paid_on.startsWith(m)))};
}
function exportXlsx() {
  const wb = XLSX.utils.book_new(), t = totals();
  const sheet = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
  const rows = S.entries.filter(inRange), pick = k => rows.filter(e => e.kind === k);
  sheet('Summary', [{'Report date':dmy(now()), Period:period(), 'Opening balance':Number(S.set.opening), 'Total received':sum(rows.filter(e => e.kind !== 'expense')), 'Total spent':sum(pick('expense')), 'Current balance':t.balance}]);
  sheet('Maintenance', pick('maint').map(e => ({Date:dmy(e.paid_on), Flat:e.party, Month:mName(e.month), Amount:Number(e.amount)})));
  sheet('Expenses', pick('expense').map(e => ({Date:dmy(e.paid_on), 'Spent on':e.note, Amount:Number(e.amount)})));
  sheet('Transfer fees', pick('transfer').map(e => ({Date:dmy(e.paid_on), Flat:e.party, Amount:Number(e.amount)})));
  sheet('Flats', S.flats.map(f => ({Flat:f.flat_no, Owner:f.name, WhatsApp:f.phone})));
  XLSX.writeFile(wb, `Komal-Park-${dmy(now())}.xlsx`);
}
function share() {
  const t = totals(), list = S.entries.filter(e => e.kind === 'expense' && e.paid_on.startsWith(t.m));
  window.open(wa('', `*Komal Park Apartment – ${mName(t.m)}*\nAs on ${dmy(now())}\nReceived: ${rs(t.got)}\nSpent: ${rs(t.spent)}\n${list.map(e => `• ${dmy(e.paid_on)} ${e.note}: ${rs(e.amount)}`).join('\n')}\n*Balance: ${rs(t.balance)}*\nPaid this month: ${S.flats.filter(f => t.paid.has(f.id)).map(f => f.flat_no).join(', ') || '-'}\nPending: ${S.flats.filter(f => !t.paid.has(f.id)).map(f => f.flat_no).join(', ') || '-'}` + sign()), '_blank');
}

/* ---------- screens ---------- */
let range = {from:'', to:''};
const inRange = e => (!range.from || e.paid_on >= range.from) && (!range.to || e.paid_on <= range.to);
const period = () => range.from || range.to ? `${range.from ? dmy(range.from) : 'Start'} to ${range.to ? dmy(range.to) : 'Today'}` : 'All dates';
const act = (a, label, ic, id = '', cls = 'btn-light btn-sm') => `<button class="btn ${cls}" data-act="${a}" data-id="${id}">${icon(ic)} ${label}</button>`;
const head = (title, sub, buttons = '') => `<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3"><div><h1 class="h3 fw-bold m-0">${title}</h1><div class="text-secondary">${sub}</div></div><div class="d-flex flex-wrap gap-2">${buttons}</div></div>`;
const filterBar = () => `<div class="card-x mb-3"><div class="row g-2 align-items-end">${[['from','From date'],['to','To date']].map(([k,l]) => `<div class="col-6 col-md-4"><label class="form-label small fw-semibold">${icon('calendar-range')} ${l}</label><input class="form-control" id="r-${k}" value="${range[k]}" placeholder="Choose date"></div>`).join('')}<div class="col-md-4">${act('clear','Clear dates','x-circle','','btn-outline-secondary w-100')}</div></div></div>`;
const stat = (label, value, ic, color) => `<div class="col-sm-6 col-xl-3"><div class="card-x stat h-100"><span class="chip text-bg-${color}">${icon(ic)}</span><div><div class="text-secondary small">${label}</div><div class="h4 fw-bold m-0">${value}</div></div></div></div>`;
const empty = text => `<div class="text-center text-secondary py-4"><i class="bi bi-inbox fs-1"></i><p>${text}</p></div>`;
const table = (cols, rows, text) => `<div class="card-x">${rows.length ? `<table class="table align-middle table-hover stack"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c,i) => `<td data-label="${cols[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : empty(text)}</div>`;
const actionsFor = e => `<div class="d-flex flex-wrap gap-1">${e.kind === 'maint' && S.flats.some(f => f.id === e.flat_id) ? act('send','Receipt','whatsapp', e.id, 'btn-success btn-sm') : ''}${act('edit','Edit','pencil', e.id)}${act('del','Delete','trash', e.id, 'btn-outline-danger btn-sm')}</div>`;
function chart() {
  const last = months().slice(19, 25).map(([m]) => [m, ...[false, true].map(out => sum(S.entries.filter(e => (e.kind === 'expense') === out && e.paid_on.startsWith(m))))]);
  const max = Math.max(1, ...last.flatMap(r => r.slice(1)));
  return `<div class="bars">${last.map(([m,a,b]) => `<div><div class="pair"><span style="height:${a/max*100}%" title="Collected ${rs(a)}" data-bs-toggle="tooltip"></span><span class="out" style="height:${b/max*100}%" title="Spent ${rs(b)}" data-bs-toggle="tooltip"></span></div><small>${mName(m)}</small></div>`).join('')}</div><div class="small mt-2"><span class="text-success">${icon('square-fill')} Collected</span> <span class="text-warning ms-3">${icon('square-fill')} Spent</span></div>`;
}
const screens = {
  home() {
    const t = totals(), m = now().slice(0,7), custom = range.from || range.to;
    const rows = S.entries.filter(e => custom ? inRange(e) : e.paid_on.startsWith(m));
    const n = S.flats.filter(f => t.paid.has(f.id)).length, pct = S.flats.length ? Math.round(n / S.flats.length * 100) : 0;
    return head('Dashboard', `Today is ${dmy(now())}. Showing ${custom ? period() : 'this month'}.`, act('maint','Add maintenance','plus-circle','','btn-primary') + act('expense','Add expense','dash-circle','','btn-outline-primary')) + filterBar() +
    `<div class="row g-3 mb-3">${stat('Current building balance', rs(t.balance), 'wallet2', 'primary')}${stat('Money collected', rs(sum(rows.filter(e => e.kind !== 'expense'))), 'arrow-down-circle', 'success')}${stat('Money spent', rs(sum(rows.filter(e => e.kind === 'expense'))), 'arrow-up-circle', 'warning')}${stat('Flats paid this month', `${n} of ${S.flats.length}`, 'people', 'info')}</div>
    <div class="row g-3"><div class="col-lg-7"><div class="card-x h-100"><h2 class="h5">${icon('bar-chart')} Last 6 months</h2>${chart()}</div></div>
    <div class="col-lg-5"><div class="card-x h-100"><h2 class="h5">${icon('building')} ${mName(m)} payment status</h2><div class="progress mb-2" role="progressbar" aria-label="Flats paid" aria-valuenow="${pct}"><div class="progress-bar bg-success" style="width:${pct}%">${pct}%</div></div><p class="small">Green flats have paid. Click a pending flat to add its payment.</p>
    <div class="windows">${S.flats.map(f => { const p = t.paid.has(f.id); return `<button class="win ${p ? 'paid' : ''}" ${p ? 'disabled' : ''} data-act="maint" data-id="${f.id}">${icon(p ? 'check-circle-fill' : 'hourglass-split')} ${esc(f.flat_no)}</button>`; }).join('') || empty('Add flat owners to begin.')}</div></div></div></div>
    <div class="d-flex flex-wrap gap-2 mt-3">${act('export','Download Excel report','file-earmark-excel','','btn-outline-success')}${act('share','Share monthly report on WhatsApp','whatsapp','','btn-success')}</div>`;
  },
  maint() {
    const rows = S.entries.filter(e => e.kind !== 'expense' && inRange(e));
    return head('Maintenance Received', `${period()}. Total ${rs(sum(rows))}`, act('maint','Add maintenance','plus-circle','','btn-primary') + act('export','Download Excel','file-earmark-excel','','btn-outline-success')) + filterBar() +
      table(['Received date','Flat and owner','Payment for','Amount','Actions'], rows.map(e => [dmy(e.paid_on), esc(e.party), e.month ? mName(e.month) : 'Ownership transfer fee', `<b>${rs(e.amount)}</b>`, actionsFor(e)]), 'No payments for these dates.');
  },
  expense() {
    const rows = S.entries.filter(e => e.kind === 'expense' && inRange(e));
    return head('Building Expenses', `${period()}. Total ${rs(sum(rows))}`, act('expense','Add expense','plus-circle','','btn-primary') + act('export','Download Excel','file-earmark-excel','','btn-outline-success')) + filterBar() +
      table(['Payment date','Spent on','Amount','Actions'], rows.map(e => [dmy(e.paid_on), esc(e.note), `<b>${rs(e.amount)}</b>`, actionsFor(e)]), 'No expenses for these dates.');
  },
  flats() {
    const t = totals();
    return head('Flat Owners', `${S.flats.length} flats`, act('flat','Add flat owner','person-plus','','btn-primary') + act('transfer','Ownership transfer','arrow-left-right','','btn-outline-primary')) +
      table(['Flat number','Owner name','WhatsApp number','This month','Actions'], S.flats.map(f => [esc(f.flat_no), esc(f.name), esc(f.phone), t.paid.has(f.id) ? '<span class="badge text-bg-success">Paid</span>' : '<span class="badge text-bg-warning">Pending</span>',
        `<div class="d-flex flex-wrap gap-1">${t.paid.has(f.id) ? '' : `<a class="btn btn-success btn-sm" target="_blank" href="${wa(f.phone, `Namaste ${f.name}, maintenance of ${rs(S.set.monthly)} for ${mName(t.m)} is pending.` + sign())}">${icon('bell')} Remind</a>`}${act('eflat','Edit','pencil', f.id)}${act('dflat','Delete','trash', f.id, 'btn-outline-danger btn-sm')}</div>`]), 'No flat owners yet.');
  },
  settings() {
    const s = S.flats.find(f => f.id === S.set.secretary_id);
    return head('Building Settings', 'Secretary, charges and account', act('building','Edit building settings','pencil-square','','btn-primary')) +
      `<div class="row g-3 mb-3">${stat('Assigned secretary', s ? esc(party(s)) : 'Not assigned', 'person-badge', 'primary')}${stat('Monthly maintenance', rs(S.set.monthly), 'cash-coin', 'success')}${stat('Ownership transfer fee', rs(S.set.transfer_fee), 'arrow-left-right', 'info')}${stat('Opening balance', rs(S.set.opening), 'piggy-bank', 'warning')}</div>${act('password','Change password','key','','btn-outline-primary')}`;
  }
};
function render() {
  $('#view').innerHTML = screens[tab]();
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(el => new bootstrap.Tooltip(el, {trigger:'hover'}));
  if ($('#r-from')) for (const [k, other, limit] of [['from','to','maxDate'], ['to','from','minDate']])
    picker($('#r-' + k), {[limit]: range[other] || null, onChange: (_, v) => { range[k] = v; setTimeout(render); }});
}

const actions = {
  clear: () => { range = {from:'', to:''}; render(); },
  maint: id => addMaint(id), expense: () => editEntry(), flat: () => editFlat(), transfer: addTransfer, export: exportXlsx, share,
  edit: id => editEntry(S.entries.find(e => e.id === id)),
  send: id => { const e = S.entries.find(e => e.id === id); window.open(receipt(S.flats.find(f => f.id === e.flat_id), [e]), '_blank'); },
  del: id => confirm('Delete this entry?') && run(db.from('entries').delete().eq('id', id)).catch(e => alert(e.message)),
  eflat: id => editFlat(S.flats.find(f => f.id === id)),
  dflat: id => confirm('Delete this flat? Its payment history stays.') && run(db.from('flats').delete().eq('id', id)).catch(e => alert(e.message)),
  building: () => ask('Building settings', [['secretary_id','Assigned secretary', S.set.secretary_id || '', [['','Not assigned'], ...flatOpts()]],
    ...[['monthly','Monthly maintenance (₹)'], ['transfer_fee','Ownership transfer fee (₹)'], ['opening','Opening balance (₹)']].map(([k,l]) => [k, l, S.set[k], null, 'number'])],
    async v => { await run(db.from('settings').update({...v, secretary_id: v.secretary_id || null}).eq('book', S.set.book)); }),
  password: () => ask('Change password', [['a','New password (6+ characters)','',null,'password'], ['b','Type it again','',null,'password']], async v => {
    if (v.a !== v.b) throw Error('Passwords do not match.');
    const {error} = await db.auth.updateUser({password: v.a}); if (error) throw error;
  }),
  logout: async () => { await db.auth.signOut(); location.reload(); }
};

/* ---------- start ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act],[data-tab]'); if (!b) return;
  document.querySelectorAll('.tooltip').forEach(t => t.remove());
  if (b.dataset.tab) { tab = b.dataset.tab; range = {from:'', to:''}; bootstrap.Offcanvas.getInstance($('#side'))?.hide(); render(); } else actions[b.dataset.act](b.dataset.id);
});
function start(session) {
  $('#login').classList.toggle('d-none', !!session);
  $('#app').classList.toggle('d-none', !session);
  if (!session || channel) return;
  load();
  channel = db.channel('live').on('postgres_changes', {event:'*', schema:'public'}, load).subscribe();
}
$('#login').onsubmit = async e => {
  e.preventDefault();
  const {data, error} = await db.auth.signInWithPassword({email: $('#phone').value.replace(/\D/g,'').slice(-10) + '@komalpark.app', password: $('#pass').value});
  if (error) alert('Phone number or password is wrong.'); else start(data.session);
};
db.auth.getSession().then(({data}) => start(data.session));