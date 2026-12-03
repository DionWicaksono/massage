/* Blissful Senja — cash flow admin page */
(function () {
  'use strict';

  const S = window.CF_SETTINGS;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const digits = s => Number(String(s || '').replace(/\D/g, '')) || 0;
  const rp = n => n ? 'Rp' + Math.round(n).toLocaleString('en-US') : '';        // like the sheet
  const idr = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('en-US');
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const mdy = ymd => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || ''); return m ? m[2] + '/' + m[3] + '/' + m[1] : (ymd || ''); };

  /* Accounting month: with periodEndDay 25, "December" runs 26 Nov – 25 Dec. */
  const endDay = () => (state.data && state.data.periodEndDay != null ? state.data.periodEndDay : 25);
  function periodOf(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
    if (!m) return '';
    let y = +m[1], mo = +m[2];
    if (endDay() && +m[3] > endDay()) { mo++; if (mo > 12) { mo = 1; y++; } }
    return y + '-' + String(mo).padStart(2, '0');
  }
  function periodRange(ym) {
    if (!endDay()) return '';
    const y = +ym.slice(0, 4), m = +ym.slice(5), prev = m === 1 ? 12 : m - 1;
    return (endDay() + 1) + ' ' + MONTHS[prev - 1].slice(0, 3) + ' – ' + endDay() + ' ' + MONTHS[m - 1].slice(0, 3);
  }

  const state = { data: null, tab: '', month: '', q: '', busy: false };
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };

  /* ======================= API ======================= */
  async function api(action, data) {
    const res = await fetch('api.php', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-BS-Admin': '1' },
      body: JSON.stringify(Object.assign({ action }, data || {})),
    });
    let out;
    try { out = await res.json(); } catch (e) { throw new Error('Server error (' + res.status + ').'); }
    if (out.signedOut) { location.reload(); throw new Error(out.error); }
    if (!out.ok) throw new Error(out.error || 'Something went wrong.');
    return out;
  }

  let toastTimer;
  function toast(msg, isError) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false; t.classList.toggle('is-error', !!isError);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, isError ? 7000 : 3500);
  }

  async function load(tab) {
    try {
      const out = await api('load', { tab: tab || '' });
      apply(out);
    } catch (e) {
      if (tab && /not found/i.test(e.message)) return load('');   // remembered tab was renamed/removed
      $('#sheet-name').textContent = 'Could not load the sheet';
      $('#entries').innerHTML = '<p class="empty">Could not load the sheet.<br><small>' + esc(e.message) + '</small></p>';
      toast(e.message, true);
    }
  }

  function apply(out) {
    state.data = out;
    state.tab = out.tab;
    store.set('cf_tab', out.tab);
    $('#sheet-name').textContent = out.spreadsheet || '';
    const sel = $('#tab-select');
    sel.innerHTML = out.tabs.map(t => '<option' + (t === out.tab ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
    sel.disabled = out.tabs.length < 2;
    $('#order-no').placeholder = 'Auto: #' + out.nextOrder;
    const months = monthsOf(out.entries);
    if (state.month !== 'all' && !months.includes(state.month)) state.month = months[0] || '';
    renderPreview(); renderOverview();
  }

  $('#tab-select').addEventListener('change', e => load(e.target.value));

  /* ======================= Tabs ======================= */
  function showTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.tab === name));
    $('#view-add').hidden = name !== 'add';
    $('#view-overview').hidden = name !== 'overview';
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));

  /* ======================= Form ======================= */
  const form = $('#entry-form');
  const F = n => form.elements[n];
  const type = () => form.elements.type.value;
  let feeTouched = false;

  $('#method-seg').innerHTML = S.paymentMethods.map((m, i) =>
    '<label><input type="radio" name="method" value="' + esc(m) + '"' + (i === 0 ? ' checked' : '') + '><span>' + esc(m) + '</span></label>').join('');
  $('#fee-rate').textContent = idr(S.adminFeePerGuest);

  function todayYmd() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  function syncType() {
    const t = type();
    form.dataset.type = t;
    const cats = t === 'expense' ? S.expenseCategories : S.incomeCategories;
    const keep = F('category').value;
    F('category').innerHTML = cats.map(c => '<option>' + esc(c) + '</option>').join('');
    if (cats.includes(keep)) F('category').value = keep;
    $('#amount-label').textContent = t === 'expense' ? 'Amount paid out (Credit) *' : t === 'income' ? 'Amount received (Debet) *' : 'Amount to BS (Debet) *';
    $('#desc').placeholder = t === 'order' ? 'e.g. BM 90m + bed' : t === 'expense' ? 'e.g. Ads marketing' : 'e.g. Petty cash';
    renderPreview();
  }
  form.addEventListener('change', e => { if (e.target.name === 'type') syncType(); });

  // Quick description chips
  $('#quick').addEventListener('click', e => {
    const c = e.target.closest('[data-q]'); if (!c) return;
    const q = c.dataset.q, d = F('desc');
    d.value = q.startsWith('+') ? (d.value.trim() + ' ' + q).trim() : (d.value.trim() ? d.value.trim() + ' & ' + q : q);
    renderPreview();
  });

  // Steppers
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-step]'); if (!b) return;
    const inp = $('input', b.parentNode);
    const min = inp.name === 'guests' ? 1 : 0;
    inp.value = Math.min(100, Math.max(min, (digits(inp.value) || 0) + Number(b.dataset.step)));
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });

  form.addEventListener('input', e => {
    const t = e.target;
    if (t.classList.contains('money')) { const n = digits(t.value); t.value = n ? n.toLocaleString('id-ID') : ''; }
    if (t.name === 'feeCount') feeTouched = true;
    if (t.name === 'guests' && !feeTouched) F('feeCount').value = Math.max(1, digits(t.value));
    if (t.id === 'calc-paid' || t.id === 'calc-fee') {
      const paid = digits($('#calc-paid').value), fee = digits($('#calc-fee').value);
      if (paid) F('amount').value = Math.max(0, paid - fee).toLocaleString('id-ID');
      $('#calc-hint').textContent = paid ? 'Debet = ' + idr(paid) + ' − ' + idr(fee) + ' = ' + idr(Math.max(0, paid - fee)) : 'Debet = client paid − therapist fee.';
    }
    renderPreview();
  });
  F('withFee').addEventListener('change', () => { $('#fee-line').hidden = !F('withFee').checked; renderPreview(); });

  function collect() {
    const t = type();
    return {
      type: t,
      date: F('date').value,
      order: F('order').value.replace(/^#/, '').trim(),
      desc: F('desc').value.trim(),
      client: F('client').value.trim(),
      guests: t === 'order' ? Math.max(1, digits(F('guests').value)) : digits(F('guestsOther').value),
      category: t === 'order' ? 'Revenue' : F('category').value,
      method: form.elements.method.value,
      amount: digits(F('amount').value),
      withFee: F('withFee').checked,
      feeCount: digits(F('feeCount').value),
      feeRate: S.adminFeePerGuest,
      remarks: F('remarks').value.trim(),
    };
  }

  /** Which tab an entry goes to — same rules as monthTabFor() in Code.gs. */
  function targetTab(date) {
    const d = state.data; if (!d) return { name: '' };
    const months = d.tabMonths || {}, ym = periodOf(date);
    const mt = d.tabs.filter(t => months[t]).sort((a, b) => months[a].localeCompare(months[b]));
    if (!/^\d{4}-\d{2}$/.test(ym) || !mt.length) return { name: state.tab };
    const exact = mt.find(t => months[t] === ym);
    if (exact) return { name: exact };
    const latest = mt[mt.length - 1];
    if (ym > months[latest]) return { name: MONTHS[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4), create: true, from: latest };
    return { name: mt.find(t => months[t] > ym) };
  }

  /** Same rules as api.php build_rows(), for the preview. */
  function rowsOf(e) {
    const base = { date: e.date, order: '', desc: '', guests: '', category: '', method: '', debet: '', credit: '', remarks: '' };
    if (e.type === 'order') {
      const order = e.order ? (/^\d+$/.test(e.order) ? 'Order #' + e.order : e.order) : 'Order #' + (state.data ? state.data.nextOrder : '…');
      const rows = [Object.assign({}, base, { order, desc: e.desc + (e.client ? ' - ' + e.client : ''), category: 'Revenue', method: e.method, debet: e.amount, remarks: e.remarks })];
      if (e.withFee) rows.push(Object.assign({}, base, {
        desc: 'HR admin fee ' + e.guests + ' guest' + (e.feeCount !== e.guests ? ' - ' + e.feeCount + ' treatment' : ''),
        guests: e.guests, category: 'HR Admin', credit: e.feeCount * e.feeRate,
      }));
      return rows;
    }
    return [Object.assign({}, base, { desc: e.desc, guests: e.guests || '', category: e.category, method: e.method,
      [e.type === 'expense' ? 'credit' : 'debet']: e.amount, remarks: e.remarks })];
  }

  function rowHtml(r, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + esc(mdy(r.date)) + '</td><td>' + esc(r.order) + '</td><td>' + esc(r.desc) + '</td><td class="num">' + esc(r.guests || '') +
      '</td><td>' + esc(r.category) + '</td><td>' + esc(r.method) + '</td><td class="num">' + rp(r.debet) + '</td><td class="num">' + rp(r.credit) + '</td><td>' + esc(r.remarks) + '</td></tr>';
  }

  function renderPreview() {
    const e = collect();
    $('#preview tbody').innerHTML = rowsOf(e).map(r => rowHtml(r, 'is-new')).join('');
    const t = targetTab(e.date);
    $('#preview-tab').textContent = t.name || '—';
    $('#preview-new').hidden = !t.create;
    if (t.create) $('#preview-new').textContent = 'New month: this creates the tab “' + t.name + '”, copied from “' + t.from + '”, starting with the balance brought forward.';
  }

  function resetForm(keepDate) {
    const date = F('date').value;
    form.reset();
    F('date').value = keepDate && date ? date : todayYmd();
    $('#calc').open = false; $('#calc-hint').textContent = 'Debet = client paid − therapist fee.';
    $('#fee-line').hidden = false; feeTouched = false;
    $('#form-error').hidden = true; $('#from-invoice').hidden = true;
    syncType();
  }
  $('#form-clear').addEventListener('click', () => resetForm(false));

  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const e = collect(), err = $('#form-error');
    err.hidden = true;
    const problem = !state.tab ? 'The sheet is not loaded yet.'
      : !e.date ? 'Choose a date.'
      : !e.desc ? 'Enter a description.'
      : (e.type !== 'order' && !e.amount) ? 'Enter the amount.'
      : (e.order && !/^\d+$/.test(e.order) && !/#\s*\d+/.test(e.order)) ? 'Order No should be a number, e.g. 326.'
      : '';
    if (problem) { err.textContent = problem; err.hidden = false; return; }
    const btn = $('#form-save'); btn.disabled = true; btn.textContent = 'Adding…';
    try {
      const out = await api('add', { tab: state.tab, entry: e });
      apply(out);
      const first = (out.added || [])[0];
      toast((out.created ? 'New tab “' + out.created + '” created. ' : '') + 'Added' + (first && first.order ? ' ' + first.order : '') + (first && first.row ? ' · row ' + first.row : '') + ' in ' + out.tab);
      resetForm(true);
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false;
    } finally { btn.disabled = false; btn.textContent = 'Add to sheet'; }
  });

  /* ======================= Overview ======================= */
  const monthKey = d => periodOf(d);
  function monthsOf(entries) {
    return [...new Set(entries.map(e => monthKey(e.date)).filter(Boolean))].sort().reverse();
  }
  const isOrder = e => /#\s*\d+/.test(e.order) || /^revenue$/i.test(e.category.trim());
  const isHrFee = e => /^hr admin/i.test(e.desc) || /^hr admin/i.test(e.category.trim());

  function renderOverview() {
    const d = state.data; if (!d) return;
    // Totals warning
    const w = $('#totals-warn'), T = d.totals;
    if (T && T.found && !T.ok) {
      const c = T.columns;
      const parts = ['debet', 'credit'].filter(k => !c[k].ok).map(k =>
        '<li><b>' + (k === 'debet' ? 'Debet' : 'Credit') + '</b>: TOTAL shows ' + idr(c[k].shown) + ', entries add up to ' + idr(c[k].real) +
        (c[k].endsAt ? ' (formula stops at row ' + c[k].endsAt + ')' : '') + '</li>').join('');
      const canFix = ['debet', 'credit'].some(k => !c[k].ok && c[k].endsAt);
      w.innerHTML = '<p><b>The TOTAL row in “' + esc(d.tab) + '” leaves out some entries.</b></p><ul>' + parts + '</ul>' +
        (canFix ? '<button class="btn btn-sm btn-primary" id="fix-totals">Fix totals</button><p class="hint">Extends the SUM formulas on row ' + T.row + ' to cover every entry. Nothing else changes.</p>'
                : '<p class="hint">The TOTAL formula isn’t a simple SUM, so please check it in the sheet.</p>');
      w.hidden = false;
    } else { w.hidden = true; }

    // Month chips
    const months = monthsOf(d.entries);
    $('#months').innerHTML = months.map(m => '<button class="chip' + (m === state.month ? ' is-active' : '') + '" data-m="' + m + '">' +
      MONTHS[+m.slice(5) - 1] + ' ' + m.slice(0, 4) + '<small>' + periodRange(m) + '</small></button>').join('') +
      '<button class="chip' + (state.month === 'all' ? ' is-active' : '') + '" data-m="all">Whole tab</button>';

    const rows = d.entries.filter(e => state.month === 'all' || monthKey(e.date) === state.month);
    const sum = (list, k) => list.reduce((s, e) => s + (e[k] || 0), 0);
    const orderRows = rows.filter(isOrder), hrRows = rows.filter(isHrFee);
    const revenue = sum(orderRows, 'debet');
    const otherIn = sum(rows, 'debet') - revenue;
    const hr = sum(hrRows, 'credit');
    const otherOut = sum(rows, 'credit') - hr;
    const net = sum(rows, 'debet') - sum(rows, 'credit');
    const balance = sum(d.entries, 'debet') - sum(d.entries, 'credit');
    const guests = sum(rows, 'guests');
    const orders = new Set(orderRows.map(e => e.order).filter(Boolean)).size;
    const period = state.month === 'all' ? 'whole tab' : MONTHS[+state.month.slice(5) - 1];
    const stat = (label, value, sub, cls) => '<div class="stat ' + (cls || '') + '"><span>' + label + '</span><strong>' + value + '</strong>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
    $('#stats').innerHTML =
      stat('Order revenue', idr(revenue), orders + ' orders · ' + guests + ' guests', 'is-in') +
      stat('HR admin fees', idr(hr), hrRows.length + ' rows', 'is-out') +
      stat('Other expenses', idr(otherOut), 'ads, fees, meetings…', 'is-out') +
      stat('Other income', idr(otherIn), 'capital, petty cash…', 'is-in') +
      stat('Net · ' + esc(period), idr(net), 'all in − all out', net >= 0 ? 'is-net' : 'is-neg') +
      stat('Balance', idr(balance), 'all entries in this tab', 'is-balance');

    // Entries list (newest first)
    const q = state.q.trim().toLowerCase();
    const list = rows.filter(e => !q || [e.order, e.desc, e.category, e.method, e.remarks].join(' ').toLowerCase().includes(q)).slice().reverse();
    $('#entries').innerHTML = list.length ? list.slice(0, 200).map(entry).join('') +
      (list.length > 200 ? '<p class="empty">Showing the latest 200 — use search to find older entries.</p>' : '')
      : '<p class="empty">No entries' + (q ? ' match your search' : ' for this month') + '.</p>';
  }

  function entry(e) {
    const inAmt = e.debet ? '<strong class="amt in">+ ' + idr(e.debet) + '</strong>' : '';
    const outAmt = e.credit ? '<strong class="amt out">− ' + idr(e.credit) + '</strong>' : '';
    const meta = [mdy(e.date), e.category, e.method, e.guests ? e.guests + ' guest' + (e.guests > 1 ? 's' : '') : '', 'row ' + e.row].filter(Boolean).map(esc).join(' · ');
    return '<button type="button" class="entry' + (isHrFee(e) ? ' is-fee' : '') + (/^VOID\b/i.test(e.desc) ? ' is-void' : '') + '" data-row="' + e.row + '">' +
      '<div class="entry-main">' + (e.order ? '<span class="inv-no">' + esc(e.order) + '</span>' : '') +
      '<p class="entry-desc">' + esc(e.desc) + '</p><p class="entry-meta">' + meta + '</p>' +
      (e.remarks ? '<p class="entry-meta">' + esc(e.remarks) + '</p>' : '') + '</div>' +
      '<div class="entry-amt">' + inAmt + outAmt + '<span class="entry-edit">Edit ›</span></div></button>';
  }

  $('#months').addEventListener('click', e => { const c = e.target.closest('[data-m]'); if (!c) return; state.month = c.dataset.m; renderOverview(); });
  $('#search').addEventListener('input', e => { state.q = e.target.value; renderOverview(); });
  $('#totals-warn').addEventListener('click', async e => {
    if (!e.target.closest('#fix-totals')) return;
    if (!confirm('Extend the TOTAL formulas in “' + state.tab + '” to include every entry?')) return;
    e.target.disabled = true; e.target.textContent = 'Fixing…';
    try {
      const out = await api('fixTotals', { tab: state.tab });
      apply(out);
      toast(out.fixed ? 'Totals fixed (' + out.fixed + ' formula' + (out.fixed > 1 ? 's' : '') + ')' : 'Nothing to fix');
    } catch (ex) { toast(ex.message, true); e.target.disabled = false; e.target.textContent = 'Fix totals'; }
  });

  /* ======================= Edit / void / delete ======================= */
  const eDlg = $('#entry-dialog'), eForm = $('#edit-form');
  let editing = null, feeRow = null;
  const E = n => eForm.elements[n];
  const expectOf = e => ({ date: e.date, order: e.order, desc: e.desc, debet: e.debet, credit: e.credit });

  $('#cat-list').innerHTML = [...new Set(S.expenseCategories.concat(S.incomeCategories, ['Revenue', 'HR Admin']))].map(c => '<option value="' + esc(c) + '">').join('');
  $('#method-list').innerHTML = S.paymentMethods.map(m => '<option value="' + esc(m) + '">').join('');

  $('#entries').addEventListener('click', ev => {
    const btn = ev.target.closest('.entry[data-row]'); if (!btn) return;
    const e = state.data.entries.find(x => x.row === Number(btn.dataset.row)); if (e) openEntry(e);
  });

  function openEntry(e) {
    editing = e;
    const next = state.data.entries.find(x => x.row === e.row + 1);
    feeRow = e.order && !isHrFee(e) && next && isHrFee(next) && (!next.order || next.order === e.order) ? next : null;
    $('#edit-title').textContent = e.order || (isHrFee(e) ? 'HR admin fee' : 'Entry');
    $('#edit-sub').textContent = state.tab + ' · row ' + e.row;
    E('date').value = /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : '';
    E('order').value = e.order; E('desc').value = e.desc; E('guests').value = e.guests || '';
    E('category').value = e.category; E('method').value = e.method; E('remarks').value = e.remarks;
    E('debet').value = e.debet ? e.debet.toLocaleString('id-ID') : '';
    E('credit').value = e.credit ? e.credit.toLocaleString('id-ID') : '';
    $('#with-fee-row').hidden = !feeRow;
    if (feeRow) $('#fee-too-label').textContent = 'Also row ' + feeRow.row + ': ' + feeRow.desc + ' (' + idr(feeRow.credit) + ')';
    $('#fee-too').checked = true; $('#void-reason').value = '';
    $('#edit-error').hidden = true;
    eDlg.showModal();
  }
  $('#edit-close').addEventListener('click', () => eDlg.close());
  eDlg.addEventListener('click', ev => { if (ev.target === eDlg) eDlg.close(); });
  eForm.addEventListener('input', ev => {
    if (ev.target.classList.contains('money')) { const n = digits(ev.target.value); ev.target.value = n ? n.toLocaleString('id-ID') : ''; }
  });

  async function entryAction(btn, action, data, okMsg) {
    const err = $('#edit-error'); err.hidden = true;
    $$('#edit-form button').forEach(b => (b.disabled = true));
    const label = btn.textContent; btn.textContent = 'Saving…';
    try {
      const out = await api(action, Object.assign({ tab: state.tab }, data));
      apply(out); eDlg.close(); toast(okMsg);
    } catch (e) {
      err.textContent = e.message; err.hidden = false;
    } finally { $$('#edit-form button').forEach(b => (b.disabled = false)); btn.textContent = label; }
  }

  eForm.addEventListener('submit', ev => {
    ev.preventDefault();
    if (!E('date').value) { $('#edit-error').textContent = 'Choose a date.'; $('#edit-error').hidden = false; return; }
    if (!E('desc').value.trim()) { $('#edit-error').textContent = 'Enter a description.'; $('#edit-error').hidden = false; return; }
    entryAction($('#edit-save'), 'update', {
      row: editing.row, expect: expectOf(editing),
      values: { date: E('date').value, order: E('order').value.trim(), desc: E('desc').value.trim(), guests: digits(E('guests').value),
        category: E('category').value.trim(), method: E('method').value.trim(), debet: digits(E('debet').value),
        credit: digits(E('credit').value), remarks: E('remarks').value.trim() },
    }, 'Row ' + editing.row + ' updated');
  });

  const targets = () => [editing].concat(feeRow && $('#fee-too').checked ? [feeRow] : []).map(e => ({ row: e.row, expect: expectOf(e) }));
  $('#void-btn').addEventListener('click', () => {
    const t = targets();
    if (!confirm('Void ' + (t.length > 1 ? 'rows ' + t.map(x => x.row).join(' and ') : 'row ' + t[0].row) + '? The row stays, marked VOID, with amounts set to 0.')) return;
    entryAction($('#void-btn'), 'void', { rows: t, reason: $('#void-reason').value.trim() }, 'Voided ' + t.map(x => 'row ' + x.row).join(' + '));
  });
  $('#delete-btn').addEventListener('click', () => {
    const t = targets();
    if (!confirm('Delete ' + (t.length > 1 ? 'rows ' + t.map(x => x.row).join(' and ') : 'row ' + t[0].row) + ' from the sheet completely? This cannot be undone from the page.')) return;
    entryAction($('#delete-btn'), 'delete', { rows: t }, 'Deleted ' + t.map(x => 'row ' + x.row).join(' + '));
  });

  /* ======================= Prefill from a paid invoice ======================= */
  function prefill() {
    const p = new URLSearchParams(location.search);
    if (!p.has('desc')) return;
    const set = (n, v) => { if (v != null && v !== '') F(n).value = v; };
    set('date', p.get('date')); set('desc', p.get('desc')); set('client', p.get('client'));
    set('guests', p.get('guests')); set('remarks', p.get('remarks'));
    if (p.get('feeCount')) { F('feeCount').value = p.get('feeCount'); feeTouched = true; } else if (p.get('guests')) F('feeCount').value = p.get('guests');
    const m = p.get('method'); if (m) { const r = $$('input[name=method]').find(x => x.value === m); if (r) r.checked = true; }
    if (p.get('paid')) {
      $('#calc').open = true;
      $('#calc-paid').value = digits(p.get('paid')).toLocaleString('id-ID');
      $('#calc-fee').value = digits(p.get('fee')).toLocaleString('id-ID');
      $('#calc-paid').dispatchEvent(new Event('input', { bubbles: true }));
    }
    $('#from-invoice').textContent = 'Filled in from invoice ' + (p.get('remarks') || '') + '. Check the amounts, then add.';
    $('#from-invoice').hidden = false;
    history.replaceState(null, '', location.pathname);
  }

  /* ======================= Connect Google Sheet ======================= */
  const cDlg = $('#connect-dialog'), cForm = $('#connect-form');
  const openConnect = $('#open-connect');
  if (openConnect) openConnect.addEventListener('click', () => { $('#connect-error').hidden = true; cDlg.showModal(); });
  cForm.addEventListener('submit', async ev => {
    if (ev.submitter && ev.submitter.value === 'cancel') return;
    ev.preventDefault();
    const btn = $('#connect-save'), err = $('#connect-error');
    err.hidden = true; btn.disabled = true; btn.textContent = 'Checking…';
    try {
      const out = await api('connect', { url: cForm.elements.url.value });
      cDlg.close();
      toast('Connected to “' + out.spreadsheet + '”');
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      err.textContent = e.message; err.hidden = false;
    } finally { btn.disabled = false; btn.textContent = 'Check & connect'; }
  });

  resetForm(false);
  prefill();
  renderPreview();
  load(store.get('cf_tab') || '');  if (window.__bsReady) window.__bsReady();
})();
