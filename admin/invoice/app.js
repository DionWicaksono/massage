/* Blissful Senja invoice admin — page logic */
(function () {
  'use strict';

  const S = window.BS_SETTINGS || {};
  const P = window.BS_PRICING;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const idr = n => 'IDR ' + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const digits = s => Number(String(s || '').replace(/\D/g, '')) || 0;

  const state = { bookings: [], filter: 'open', q: '', editing: null, busy: false };

  /* ======================= API ======================= */
  async function api(action, data) {
    const res = await fetch('api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-BS-Admin': '1' },
      credentials: 'same-origin',
      body: JSON.stringify(Object.assign({ action }, data || {})),
    });
    let out;
    try { out = await res.json(); } catch (e) { throw new Error('Server error (' + res.status + ').'); }
    if (out.signedOut) { location.reload(); throw new Error(out.error); }
    if (!out.ok) throw new Error(out.error || 'Something went wrong.');
    return out;
  }

  function upsert(b) {
    const i = state.bookings.findIndex(x => x.invoice === b.invoice);
    if (i >= 0) state.bookings[i] = b; else state.bookings.push(b);
  }

  async function load() {
    try {
      const out = await api('list');
      state.bookings = out.bookings || [];
      renderList();
      fillTherapists();
    } catch (e) {
      $('#list').innerHTML = '<p class="empty">Could not load bookings.<br><small>' + esc(e.message) + '</small></p>';
    }
  }

  /* ======================= Toast ======================= */
  let toastTimer;
  function toast(msg, isError) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    t.classList.toggle('is-error', !!isError);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isError ? 6000 : 3000);
  }

  /* ======================= Tabs ======================= */
  function showTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.tab === name));
    $('#view-list').hidden = name !== 'list';
    $('#view-form').hidden = name !== 'form';
    window.scrollTo(0, 0);
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    if (t.dataset.tab === 'form' && !state.editing) resetForm();
    showTab(t.dataset.tab);
  }));

  /* ======================= List ======================= */
  const bookingItems = b => BSInvoice.itemsOf(b);
  const STATUS_LABEL = { pending: 'Pending', confirmed: 'Confirmed', paid: 'Paid', cancelled: 'Cancelled' };
  const sessionKey = b => (b.sessionDate || '9999-99-99') + ' ' + (b.sessionTime || '99:99');

  function visible() {
    const q = state.q.trim().toLowerCase();
    let rows = state.bookings.filter(b => {
      if (state.filter === 'open' && !(b.status === 'pending' || b.status === 'confirmed')) return false;
      if (!['open', 'all'].includes(state.filter) && b.status !== state.filter) return false;
      if (!q) return true;
      return [b.invoice, b.name, b.whatsapp, b.email, b.treatment, b.address, b.receivedBy].join(' ').toLowerCase().includes(q);
    });
    if (state.filter === 'open') rows.sort((a, b) => sessionKey(a).localeCompare(sessionKey(b)));
    else rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return rows;
  }

  function renderList() {
    const rows = visible();
    const el = $('#list');
    if (!rows.length) {
      el.innerHTML = '<p class="empty">' + (state.bookings.length ? 'Nothing here.' : 'No bookings yet. Tap “New booking” to add one.') + '</p>';
      return;
    }
    el.innerHTML = rows.map(card).join('');
  }

  function card(b) {
    const when = [b.sessionDate ? BSInvoice.fmtDate(b.sessionDate, true) : 'No date', b.sessionTime].filter(Boolean).join(' · ');
    const wa = waNumber(b.whatsapp);
    const actions = [];
    if (b.status === 'pending') {
      actions.push(btn('confirm', 'Confirm', 'primary'), btn('brief', 'Therapist info'), btn('edit', 'Edit'), btn('cancel', 'Cancel booking', 'quiet'));
    } else if (b.status === 'confirmed') {
      actions.push(btn('invoice', 'Invoice', 'primary'), btn('brief', 'Therapist info'), btn('paid', 'Mark paid'), btn('edit', 'Edit'),
        btn('pending', 'Unconfirm', 'quiet'), btn('cancel', 'Cancel booking', 'quiet'));
    } else if (b.status === 'paid') {
      actions.push(btn('invoice', 'Invoice', 'primary'), btn('cashflow', 'Add to cash flow'), btn('brief', 'Therapist info'), btn('edit', 'Edit'), btn('unpaid', 'Undo paid', 'quiet'));
    } else {
      actions.push(btn('pending', 'Restore', 'quiet'));
    }
    const paidLine = b.status === 'paid'
      ? '<p class="card-paid">Paid · ' + esc(b.paymentMethod) + (b.receivedBy ? ' · ' + esc(b.receivedBy) : '') + ' · ' + esc(BSInvoice.fmtDateTime(b.paidAt)) + '</p>' : '';
    return '<article class="card status-' + esc(b.status) + '" data-inv="' + esc(b.invoice) + '">' +
      '<div class="card-top"><span class="inv-no">' + esc(b.invoice) + '</span><span class="badge badge-' + esc(b.status) + '">' + esc(STATUS_LABEL[b.status] || b.status) + '</span></div>' +
      '<h3 class="card-name">' + esc(b.name) + '</h3>' +
      '<p class="card-treat">' + bookingItems(b).map(i => (i.qty > 1 ? i.qty + ' × ' : '') + esc(i.treatment) + (i.duration ? ' · ' + esc(i.duration) : '')).join('<br>') + '</p>' +
      ((b.persons > 1 || b.therapists > 1) ? '<p class="card-group">' + esc(groupLabel(b)) + '</p>' : '') +
      '<div class="card-meta"><span>' + esc(when) + '</span><strong>' + idr(b.total) + '</strong></div>' +
      (b.address ? '<p class="card-addr">' + esc(b.address) + '</p>' : '') +
      '<p class="card-links">' +
        (wa ? '<a href="https://wa.me/' + wa + '" target="_blank" rel="noopener">WhatsApp</a>' : '') +
        (b.mapsLink ? '<a href="' + esc(b.mapsLink) + '" target="_blank" rel="noopener">Map</a>' : '') +
        '<span class="muted">Booked ' + esc(BSInvoice.fmtDateTime(b.createdAt)) + '</span>' +
      '</p>' + paidLine +
      '<div class="card-actions">' + actions.join('') + '</div>' +
      '</article>';
  }
  const groupLabel = b => (b.persons || 1) + ((b.persons || 1) > 1 ? ' persons' : ' person') + ' · ' + (b.therapists || 1) + ((b.therapists || 1) > 1 ? ' therapists' : ' therapist');
  const btn = (act, text, kind) => '<button class="btn btn-sm btn-' + (kind || 'ghost') + '" data-act="' + act + '">' + text + '</button>';

  $('#list').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b || state.busy) return;
    const inv = b.closest('.card').dataset.inv;
    const booking = state.bookings.find(x => x.invoice === inv);
    const act = b.dataset.act;
    if (act === 'edit') return startEdit(booking);
    if (act === 'invoice') return openInvoice(booking);
    if (act === 'paid') return openPaid(booking);
    if (act === 'brief') return openBrief(booking);
    if (act === 'cashflow') { location.href = cashflowUrl(booking); return; }
    const map = { confirm: 'confirmed', pending: 'pending', unpaid: 'confirmed', cancel: 'cancelled' };
    if (act === 'cancel' && !confirm('Cancel booking ' + inv + ' for ' + booking.name + '?')) return;
    if (act === 'unpaid' && !confirm('Remove the payment from ' + inv + '?')) return;
    await setStatus(inv, { status: map[act] }, b);
  });

  async function setStatus(invoice, extra, button) {
    state.busy = true;
    if (button) { button.disabled = true; button.dataset.label = button.textContent; button.textContent = 'Saving…'; }
    try {
      const out = await api('setStatus', Object.assign({ invoice }, extra));
      upsert(out.booking);
      renderList(); fillTherapists();
      toast(invoice + ' → ' + STATUS_LABEL[out.booking.status]);
      return out.booking;
    } catch (e) {
      toast(e.message, true);
      if (button) { button.disabled = false; button.textContent = button.dataset.label; }
      throw e;
    } finally { state.busy = false; }
  }

  $('#search').addEventListener('input', e => { state.q = e.target.value; renderList(); });
  $('#filters').addEventListener('click', e => {
    const c = e.target.closest('.chip'); if (!c) return;
    state.filter = c.dataset.filter;
    $$('.chip').forEach(x => x.classList.toggle('is-active', x === c));
    renderList();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#view-list').hidden) load(); });

  /* ======================= Form ======================= */
  const form = $('#booking-form');
  const F = name => form.elements[name];
  const itemsEl = $('#items');
  const dirty = { persons: false, therapists: false, nightQty: false };
  const treatmentDef = name => P.treatments.find(t => t.name === name);

  const TREATMENT_OPTIONS = (function () {
    const groups = {};
    P.treatments.forEach(t => (groups[t.group] = groups[t.group] || []).push(t));
    return '<option value="">Choose treatment</option>' +
      Object.keys(groups).map(g => '<optgroup label="' + esc(g) + '">' +
        groups[g].map(t => '<option>' + esc(t.name) + '</option>').join('') + '</optgroup>').join('') +
      '<option value="__other">Other (type a name)…</option>';
  })();
  $('#tableAmt').textContent = '+' + idr(P.tablePrice) + ' each';
  $('#nightAmt').textContent = '+' + idr(P.nightPrice) + ' each';

  const stepper = (cls, val) =>
    '<div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">−</button>' +
    '<input class="' + cls + '" inputmode="numeric" value="' + val + '"><button type="button" data-step="1" aria-label="More">+</button></div>';

  function addItem(data) {
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML =
      '<div class="item-head"><span class="item-no"></span><button type="button" class="link-btn item-remove">Remove</button></div>' +
      '<label class="field"><span>Treatment *</span><select class="it-treatment">' + TREATMENT_OPTIONS + '</select></label>' +
      '<div class="row-2">' +
        '<label class="field"><span>Duration / option</span><select class="it-duration"></select></label>' +
        '<div class="field"><span>Qty <em>(persons / packages)</em></span>' + stepper('it-qty', 1) + '</div>' +
      '</div>' +
      '<div class="row-2">' +
        '<label class="field"><span>Price each (IDR)</span><input class="it-price money" inputmode="numeric"></label>' +
        '<div class="field"><span>Line total</span><div class="line-total">IDR 0</div></div>' +
      '</div>' +
      '<p class="hint it-hint"></p>';
    itemsEl.appendChild(el);
    if (data) {
      const sel = $('.it-treatment', el);
      if (data.treatment && ![...sel.options].some(o => o.value === data.treatment)) {
        sel.add(new Option(data.treatment, data.treatment), sel.options.length - 1);
      }
      sel.value = data.treatment || '';
      fillDurations(el, data.duration);
      $('.it-qty', el).value = data.qty || 1;
      setMoney($('.it-price', el), data.unitPrice);
    } else {
      fillDurations(el);
    }
    renumber();
    return el;
  }

  function renumber() {
    const items = $$('.item', itemsEl);
    items.forEach((el, i) => {
      $('.item-no', el).textContent = 'Treatment ' + (i + 1);
      $('.item-remove', el).hidden = items.length < 2;
    });
  }

  function fillDurations(el, keep) {
    const t = treatmentDef($('.it-treatment', el).value);
    const sel = $('.it-duration', el);
    const opts = t ? t.options : [];
    if (opts.length) {
      sel.innerHTML = opts.map(o => '<option value="' + esc(o[0]) + '" data-price="' + o[1] + '">' + esc(o[0]) + '</option>').join('');
      if (keep && opts.some(o => o[0] === keep)) sel.value = keep;
      else if (keep) { sel.add(new Option(keep, keep)); sel.value = keep; }
    } else {
      sel.innerHTML = '<option value="">—</option>' + ['60 min', '90 min', '120 min', '150 min'].map(d => '<option>' + d + '</option>').join('');
      if (keep) { if (![...sel.options].some(o => o.value === keep)) sel.add(new Option(keep, keep)); sel.value = keep; }
    }
    $('.it-hint', el).textContent = $('.it-treatment', el).value && !opts.length ? 'Price on request — type the agreed price per person / package.' : '';
  }

  function applyListPrice(el) {
    const o = $('.it-duration', el).selectedOptions[0];
    if (o && o.dataset.price) setMoney($('.it-price', el), o.dataset.price);
    else if (treatmentDef($('.it-treatment', el).value)) setMoney($('.it-price', el), 0);
  }

  function readItems() {
    return $$('.item', itemsEl).map(el => ({
      treatment: $('.it-treatment', el).value === '__other' ? '' : $('.it-treatment', el).value,
      duration: $('.it-duration', el).value,
      qty: Math.max(1, digits($('.it-qty', el).value) || 1),
      unitPrice: digits($('.it-price', el).value),
    }));
  }

  // Suggest persons / therapists / night surcharge from the lines, unless the admin set them by hand
  function autoCounts() {
    const items = readItems().filter(i => i.treatment);
    if (!items.length) return;
    let persons = 0, therapists = 0, massagePersons = 0;
    items.forEach(i => {
      const t = treatmentDef(i.treatment) || {};
      persons += i.qty * (t.persons || 1);
      therapists += i.qty * (t.therapists || 1);
      if (t.massage) massagePersons += i.qty * (t.persons || 1);
    });
    const massage = massagePersons > 0;
    if (!dirty.persons) F('persons').value = persons;
    if (!dirty.therapists) F('therapists').value = therapists;
    const time = F('sessionTime').value;
    const isNight = !!time && (time >= P.nightFrom || time < P.nightUntil);
    if (!dirty.nightQty) F('nightQty').value = isNight && massage ? massagePersons : 0;
    $('#night-hint').textContent = isNight && massage ? 'Starts 22:00 or later: 1 per person having a massage' : '';
  }

  itemsEl.addEventListener('change', e => {
    const el = e.target.closest('.item'); if (!el) return;
    if (e.target.classList.contains('it-treatment')) {
      if (e.target.value === '__other') {
        const name = prompt('Treatment name:');
        if (name && name.trim()) e.target.add(new Option(name.trim(), name.trim(), true, true), e.target.options.length - 1);
        else e.target.value = '';
      }
      fillDurations(el); applyListPrice(el);
    }
    if (e.target.classList.contains('it-duration')) applyListPrice(el);
    autoCounts(); updateTotal();
  });
  itemsEl.addEventListener('click', e => {
    const rm = e.target.closest('.item-remove'); if (!rm) return;
    rm.closest('.item').remove(); renumber(); autoCounts(); updateTotal();
  });
  $('#add-item').addEventListener('click', () => {
    const el = addItem();
    $('.it-treatment', el).focus();
  });

  // +/− buttons on every stepper
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-step]'); if (!b) return;
    const inp = $('input', b.parentNode);
    const min = /tableQty|nightQty/.test(inp.name) ? 0 : 1;
    inp.value = Math.min(50, Math.max(min, (digits(inp.value) || 0) + Number(b.dataset.step)));
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  form.addEventListener('input', e => {
    const t = e.target;
    if (t.classList.contains('money')) {
      const n = digits(t.value); t.value = n ? n.toLocaleString('id-ID') : '';
    }
    if (t.name in dirty) dirty[t.name] = true;
    if (t.classList.contains('it-qty')) autoCounts();
    updateTotal();
  });
  F('sessionTime').addEventListener('change', () => { autoCounts(); updateTotal(); });

  function setMoney(input, n) { input.value = n ? Number(n).toLocaleString('id-ID') : ''; }

  function collect() {
    const items = readItems().filter(i => i.treatment);
    const tableQty = digits(F('tableQty').value), nightQty = digits(F('nightQty').value);
    const b = {
      name: F('name').value, whatsapp: F('whatsapp').value, email: F('email').value,
      address: F('address').value, mapsLink: F('mapsLink').value.trim(),
      items,
      persons: Math.max(1, digits(F('persons').value)), therapists: Math.max(1, digits(F('therapists').value)),
      therapistGender: F('therapistGender').value,
      sessionDate: F('sessionDate').value, sessionTime: F('sessionTime').value,
      tableQty, tablePrice: tableQty * P.tablePrice,
      nightQty, nightPrice: nightQty * P.nightPrice,
      extraLabel: F('extraLabel').value, extraAmount: digits(F('extraAmount').value),
      discountCode: F('discountCode').value, discountAmount: digits(F('discountAmount').value),
      notes: F('notes').value,
    };
    b.basePrice = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    b.total = Math.max(0, b.basePrice + b.tablePrice + b.nightPrice + b.extraAmount - b.discountAmount);
    return b;
  }
  function updateTotal() {
    $$('.item', itemsEl).forEach(el => {
      $('.line-total', el).textContent = idr((digits($('.it-qty', el).value) || 1) * digits($('.it-price', el).value));
    });
    const b = collect();
    $('#itemsTotal').textContent = idr(b.basePrice);
    $('#total').textContent = idr(b.total);
  }

  function resetForm() {
    state.editing = null;
    form.reset();
    itemsEl.innerHTML = '';
    addItem();
    Object.keys(dirty).forEach(k => (dirty[k] = false));
    F('persons').value = 1; F('therapists').value = 1; F('tableQty').value = 0; F('nightQty').value = 0;
    $('#night-hint').textContent = '';
    $$('.money', form).forEach(i => (i.value = ''));
    $('#more-price').open = false;
    $('#form-title').textContent = 'New booking';
    $('#form-sub').textContent = 'Booking time is recorded automatically when you save.';
    $('#form-save').textContent = 'Save booking';
    $('#tab-form').textContent = 'New booking';
    $('#form-error').hidden = true;
    updateTotal();
  }

  function startEdit(b) {
    resetForm();
    state.editing = b.invoice;
    ['name', 'whatsapp', 'email', 'address', 'mapsLink', 'therapistGender', 'sessionDate', 'sessionTime',
      'extraLabel', 'discountCode', 'notes'].forEach(k => { F(k).value = b[k] || ''; });
    itemsEl.innerHTML = '';
    bookingItems(b).forEach(addItem);
    F('persons').value = b.persons || 1;
    F('therapists').value = b.therapists || 1;
    F('tableQty').value = b.tableQty != null ? b.tableQty : (b.tableAddon ? 1 : 0);
    F('nightQty').value = b.nightQty != null ? b.nightQty : (b.nightSurcharge ? 1 : 0);
    Object.keys(dirty).forEach(k => (dirty[k] = true)); // keep the saved counts
    setMoney(F('extraAmount'), b.extraAmount);
    setMoney(F('discountAmount'), b.discountAmount);
    $('#more-price').open = !!(b.extraAmount || b.discountAmount || b.discountCode);
    $('#form-title').textContent = 'Edit ' + b.invoice;
    $('#form-sub').textContent = 'Booked ' + BSInvoice.fmtDateTime(b.createdAt) + ' · ' + (STATUS_LABEL[b.status] || '');
    $('#form-save').textContent = 'Save changes';
    $('#tab-form').textContent = 'Edit booking';
    updateTotal();
    showTab('form');
  }

  $('#form-cancel').addEventListener('click', () => { resetForm(); showTab('list'); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#form-error');
    err.hidden = true;
    const b = collect();
    const problem = !b.name.trim() ? 'Enter the client’s name.'
      : !b.items.length ? 'Choose at least one treatment.'
      : (b.mapsLink && !/^https?:\/\//i.test(b.mapsLink)) ? 'The Google Maps link should start with https://'
      : '';
    if (problem) { err.textContent = problem; err.hidden = false; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

    const save = $('#form-save');
    save.disabled = true; const label = save.textContent; save.textContent = 'Saving…';
    try {
      const out = state.editing
        ? await api('update', { invoice: state.editing, booking: b })
        : await api('create', { booking: b });
      upsert(out.booking);
      toast((state.editing ? 'Updated ' : 'Saved ') + out.booking.invoice);
      resetForm();
      state.filter = 'open'; state.q = ''; $('#search').value = '';
      $$('.chip').forEach(x => x.classList.toggle('is-active', x.dataset.filter === 'open'));
      renderList(); showTab('list');
      const cardEl = $('.card[data-inv="' + out.booking.invoice + '"]');
      if (cardEl) { cardEl.classList.add('flash'); cardEl.scrollIntoView({ block: 'center' }); }
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false;
    } finally {
      save.disabled = false; save.textContent = label;
    }
  });

  /* ======================= Mark paid ======================= */
  const paidDlg = $('#paid-dialog'), paidForm = $('#paid-form');
  let paidFor = null;

  function nowLocalInput() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).reduce((a, x) => (a[x.type] = x.value, a), {});
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
  }

  function openPaid(b) {
    paidFor = b;
    paidForm.reset();
    $('#paid-sub').textContent = b.invoice + ' · ' + b.name + ' · ' + idr(b.total);
    paidForm.elements.paidAt.value = nowLocalInput();
    $('#paid-error').hidden = true;
    syncMethod();
    paidDlg.showModal();
  }
  function syncMethod() {
    const cash = paidForm.elements.method.value === 'Cash';
    $('#received-field span').textContent = cash ? 'Received by (therapist) *' : 'Received by (optional)';
  }
  paidForm.addEventListener('change', syncMethod);
  paidForm.addEventListener('submit', async e => {
    if (e.submitter && e.submitter.value === 'cancel') return;
    e.preventDefault();
    const method = paidForm.elements.method.value;
    const receivedBy = paidForm.elements.receivedBy.value.trim();
    if (method === 'Cash' && !receivedBy) {
      $('#paid-error').textContent = 'Enter the therapist who received the cash.'; $('#paid-error').hidden = false; return;
    }
    const saveBtn = $('#paid-save'); saveBtn.disabled = true;
    try {
      const b = await setStatus(paidFor.invoice, { status: 'paid', paymentMethod: method, receivedBy, paidAt: paidForm.elements.paidAt.value });
      paidDlg.close();
      openInvoice(b);
    } catch (ex) {
      $('#paid-error').textContent = ex.message; $('#paid-error').hidden = false;
    } finally { saveBtn.disabled = false; }
  });

  function fillTherapists() {
    const names = [...new Set(state.bookings.map(b => (b.receivedBy || '').trim()).filter(Boolean))].sort();
    $('#therapists').innerHTML = names.map(n => '<option value="' + esc(n) + '">').join('');
  }

  /* ======================= Therapist info ======================= */
  const briefDlg = $('#brief-dialog');

  function briefText(b) {
    const items = bookingItems(b);
    const pct = P.therapistFeePercent != null ? P.therapistFeePercent : 50;
    const fee = Math.round((Number(b.basePrice) || 0) * pct / 100);
    const when = [b.sessionDate && BSInvoice.fmtDate(b.sessionDate, true), b.sessionTime && b.sessionTime + ' WITA'].filter(Boolean).join(' · ');
    const n = b.therapists || 1;
    const who = n + ' × ' + (b.therapistGender && !/no preference/i.test(b.therapistGender)
      ? b.therapistGender.replace(/therapist/i, 'therapist' + (n > 1 ? 's' : ''))
      : 'therapist' + (n > 1 ? 's' : '') + ' (any gender)');
    const paidAlready = b.status === 'paid' && b.paymentMethod !== 'Cash';
    const lines = [
      'Booking ' + b.invoice,
      'Treatment: ' + items.map(i => (i.qty > 1 ? i.qty + ' × ' : '') + i.treatment + (i.duration ? ' (' + i.duration + ')' : '')).join(', '),
      (b.persons || 1) > 1 ? 'Persons: ' + b.persons : null,
      (b.tableQty || 0) > 0 ? 'Bring massage table: ' + b.tableQty : null,
      'Location: ' + (b.address || '-'),
      b.mapsLink ? 'Map: ' + b.mapsLink : null,
      'Time: ' + (when || '-'),
      'Therapists: ' + who,
      paidAlready
        ? 'Client pay ' + idr(b.total) + ' (already paid by ' + b.paymentMethod + ', do not collect), Therapist\'s Fee ' + idr(fee)
        : 'Client pay ' + idr(b.total) + ', Therapist\'s Fee ' + idr(fee),
      n > 1 ? '(Fee is the total for ' + n + ' therapists)' : null,
      b.notes ? 'Notes: ' + b.notes : null,
    ];
    return lines.filter(l => l !== null).join('\n');
  }

  function openBrief(b) {
    $('#brief-sub').textContent = b.invoice + ' · ' + b.name;
    $('#brief-text').value = briefText(b);
    syncBriefWa();
    $('#brief-copy').textContent = 'Copy text';
    briefDlg.showModal();
  }
  function syncBriefWa() { $('#brief-wa').href = 'https://wa.me/?text=' + encodeURIComponent($('#brief-text').value); }
  $('#brief-text').addEventListener('input', syncBriefWa);
  $('#brief-close').addEventListener('click', () => briefDlg.close());
  briefDlg.addEventListener('click', e => { if (e.target === briefDlg) briefDlg.close(); });
  $('#brief-copy').addEventListener('click', async () => {
    const ta = $('#brief-text');
    let ok = false;
    try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (e) {
      ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    }
    $('#brief-copy').textContent = ok ? 'Copied ✓' : 'Select the text and copy';
  });

  /* ======================= Invoice ======================= */
  const invDlg = $('#invoice-dialog');
  let current = null; // { booking, blob, file, url }

  async function openInvoice(b) {
    if (current && current.url) URL.revokeObjectURL(current.url);
    current = null;
    $('#inv-title').textContent = 'Invoice ' + b.invoice;
    $('#inv-preview').innerHTML = '<p class="empty">Preparing PDF…</p>';
    $('#inv-hint').textContent = '';
    setInvButtons(false);
    invDlg.showModal();
    try {
      await waitFor(() => window.jspdf && window.BSInvoice);
      const doc = await BSInvoice.build(b, S);
      const blob = doc.output('blob');
      const name = BSInvoice.fileName(b);
      const file = new File([blob], name, { type: 'application/pdf' });
      current = { booking: b, blob, file, name, url: URL.createObjectURL(blob) };
      $('#inv-preview').innerHTML =
        '<div class="inv-summary">' +
          '<div><span class="muted">Client</span><strong>' + esc(b.name) + '</strong></div>' +
          '<div><span class="muted">Total</span><strong>' + idr(b.total) + '</strong></div>' +
          '<div><span class="muted">Status</span><strong>' + esc(b.status === 'paid' ? 'Paid · ' + b.paymentMethod : 'Amount due') + '</strong></div>' +
        '</div>' +
        '<a class="pdf-open" href="' + current.url + '" target="_blank" rel="noopener">' +
          '<span class="pdf-icon">PDF</span><span>' + esc(name) + '<small>Tap to preview</small></span></a>';
      const wa = waNumber(b.whatsapp);
      $('#inv-wa').hidden = !wa;
      if (wa) $('#inv-wa').href = 'https://wa.me/' + wa + '?text=' + encodeURIComponent(waText(b));
      const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      $('#inv-share').hidden = !canShare;
      $('#inv-hint').textContent = canShare
        ? 'Share PDF opens your phone’s share menu — pick WhatsApp and the client’s chat.'
        : 'Download the PDF, then attach it in WhatsApp.';
      setInvButtons(true);
    } catch (e) {
      $('#inv-preview').innerHTML = '<p class="empty">Could not create the PDF.<br><small>' + esc(e.message) + '</small></p>';
    }
  }
  function setInvButtons(on) { ['#inv-share', '#inv-download'].forEach(s => ($(s).disabled = !on)); }

  $('#inv-close').addEventListener('click', () => invDlg.close());
  invDlg.addEventListener('click', e => { if (e.target === invDlg) invDlg.close(); });
  paidDlg.addEventListener('click', e => { if (e.target === paidDlg) paidDlg.close(); });

  $('#inv-download').addEventListener('click', () => {
    if (!current) return;
    const a = document.createElement('a');
    a.href = current.url; a.download = current.name;
    document.body.appendChild(a); a.click(); a.remove();
  });
  $('#inv-share').addEventListener('click', async () => {
    if (!current) return;
    try {
      await navigator.share({ files: [current.file], title: 'Invoice ' + current.booking.invoice });
    } catch (e) {
      if (e.name !== 'AbortError') toast('Sharing failed — use Download instead.', true);
    }
  });

  /* ======================= Cash flow link ======================= */
  const SHORT = {
    'Balinese Traditional Massage': 'BM', 'Deep Tissue Massage': 'DT', 'Reflexology': 'Reflexology',
    'Foot Massage': 'Foot massage', 'Maderotherapy Massage': 'Madero', 'Lymphatic Drainage Massage': 'Lymphatic',
    'Anti-Cellulite Massage': 'Anti-cellulite', 'Hot Stone Massage': 'Hot stone',
    'Senja Body Ritual (Balinese Massage + Scrub & Lulur)': 'SBR',
    'Senja Rebalance Ritual (Full Body Massage + Facial Acupressure)': 'SRR',
    'Together at Senja (Couple Massage)': 'Couple massage', 'Senja Family Ritual (2 adults + 2 kids)': 'Family ritual',
  };
  function shortDesc(b) {
    const parts = bookingItems(b).map(i => {
      const dur = String(i.duration || '').replace(/^.*?(\d+)\s*min.*$/i, '$1m');
      return [SHORT[i.treatment] || i.treatment, dur].filter(Boolean).join(' ') + (i.qty > 1 ? ' (' + i.qty + ')' : '');
    });
    const t = b.tableQty || (b.tableAddon ? 1 : 0);
    return parts.join(' & ') + (t ? ' + ' + (t > 1 ? t + ' bed' : 'bed') : '');
  }
  function cashflowUrl(b) {
    const fee = Math.round((Number(b.basePrice) || 0) * (P.therapistFeePercent != null ? P.therapistFeePercent : 50) / 100);
    const method = { 'Bank transfer': 'Transfer', 'QRIS': 'QRIS', 'Cash': 'Cash' }[b.paymentMethod] || '';
    const q = new URLSearchParams({
      desc: shortDesc(b), client: b.name || '', guests: b.persons || 1, date: b.sessionDate || '',
      paid: b.total || 0, fee: fee, method: method, remarks: b.invoice,
    });
    return '../cashflow/?' + q.toString();
  }

  function greetName(n) {
    const first = String(n || '').trim().split(/\s+/)[0] || '';
    return /^(the|mr|mrs|ms|miss|dr)\.?$/i.test(first) ? String(n).trim() : first;
  }

  function waText(b) {
    const bank = S.bank || {};
    const lines = [
      'Hi ' + greetName(b.name) + ', thank you for booking with ' + ((S.business || {}).name || 'us') + '!',
      '',
      'Invoice ' + b.invoice,
      ...bookingItems(b).map(i => (i.qty > 1 ? i.qty + ' × ' : '') + i.treatment + (i.duration ? ' (' + i.duration + ')' : '')),
      (b.persons > 1 || b.therapists > 1) ? groupLabel(b) : null,
      [b.sessionDate && BSInvoice.fmtDate(b.sessionDate, true), b.sessionTime && b.sessionTime + ' WITA'].filter(Boolean).join(' · ') || null,
      (b.status === 'paid' ? 'Paid: ' : 'Total: ') + idr(b.total),
    ];
    if (b.status !== 'paid') {
      lines.push('', 'Bank transfer: ' + bank.bank_name + ' ' + bank.account_number + ' a.n. ' + bank.account_holder +
        (bank.swift ? ' (SWIFT ' + bank.swift + ')' : ''),
        'Or scan the QRIS on the invoice. Please mention ' + b.invoice + ' in your transfer note.');
    }
    lines.push('', 'I’ll send the PDF invoice in this chat.');
    return lines.filter(l => l !== null).join('\n');
  }

  /* ======================= Helpers ======================= */
  function waNumber(s) {
    let d = String(s || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    return d.length >= 8 ? d : '';
  }
  function waitFor(test, ms) {
    return new Promise((ok, bad) => {
      const t0 = Date.now();
      (function tick() {
        if (test()) return ok();
        if (Date.now() - t0 > (ms || 10000)) return bad(new Error('PDF library did not load. Check your connection and reload.'));
        setTimeout(tick, 100);
      })();
    });
  }

  /* ======================= Settings ======================= */
  const setDlg = $('#settings-dialog');
  $$('[data-open-settings]').forEach(b => b.addEventListener('click', () => {
    $('#connect-error').hidden = true; $('#password-error').hidden = true; setDlg.showModal();
  }));
  $('#settings-close').addEventListener('click', () => setDlg.close());
  setDlg.addEventListener('click', e => { if (e.target === setDlg) setDlg.close(); });

  async function settingsSubmit(ev, action, data, btn, errEl, okMsg, after) {
    ev.preventDefault();
    errEl.hidden = true; btn.disabled = true; const label = btn.textContent; btn.textContent = 'Checking…';
    try {
      await api(action, data);
      setDlg.close(); toast(okMsg); if (after) after();
    } catch (e) {
      errEl.textContent = e.message; errEl.hidden = false;
    } finally { btn.disabled = false; btn.textContent = label; }
  }
  $('#connect-form').addEventListener('submit', ev => settingsSubmit(ev, 'connect',
    { url: $('#connect-form').elements.url.value }, $('#connect-save'), $('#connect-error'),
    'Connected to your bookings sheet', () => setTimeout(() => location.reload(), 900)));
  $('#password-form').addEventListener('submit', ev => {
    const f = $('#password-form').elements;
    settingsSubmit(ev, 'changePassword', { current: f.current.value, next: f.next.value },
      $('#password-save'), $('#password-error'), 'Password changed', () => $('#password-form').reset());
  });

  resetForm();
  load();  if (window.__bsReady) window.__bsReady();
})();
