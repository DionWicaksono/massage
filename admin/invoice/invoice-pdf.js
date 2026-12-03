/* Builds the invoice PDF in the browser with jsPDF. */
(function () {
  'use strict';

  const C = {
    forest: [33, 55, 33],
    moss: [60, 94, 57],
    sage: [97, 124, 95],
    sageLight: [137, 159, 135],
    line: [200, 216, 192],
    tint: [242, 246, 239],
    tint2: [228, 236, 224],
    white: [255, 255, 255],
    paper: [242, 246, 239],
    gold: [194, 155, 108],      // from the logo
    goldSoft: [239, 228, 211],
    row: [248, 250, 246],
  };
  const PAGE_W = 210, PAGE_H = 297, M = 18;

  const cache = {};
  async function asset(url, kind) {
    if (cache[url] !== undefined) return cache[url];
    let val = null;
    try {
      const res = await fetch(url, { cache: 'force-cache' });
      if (res.ok) {
        const blob = await res.blob();
        val = kind === 'font' ? await blobToBase64(blob) : await blobToPngInfo(blob);
      }
    } catch (e) { val = null; }
    cache[url] = val;
    return val;
  }

  function blobToBase64(blob) {
    return new Promise((ok, bad) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1]);
      r.onerror = bad;
      r.readAsDataURL(blob);
    });
  }

  // Any image type the browser can show → PNG data URL + size (handles WEBP/JPG/PNG).
  async function blobToPngInfo(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      return { data: c.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight };
    } finally { URL.revokeObjectURL(url); }
  }

  const idr = n => 'IDR ' + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function fmtDate(ymd, withDay) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
    if (!m) return ymd || '-';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return (withDay ? DAYS[d.getUTCDay()] + ', ' : '') + (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1];
  }
  function fmtDateTime(s) {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(s || '');
    return m ? fmtDate(m[1]) + ', ' + m[2] : (s || '-');
  }

  let stampFont;
  function loadStampFont() {
    if (!stampFont) {
      stampFont = (async () => {
        try {
          const f = new FontFace('BSStamp', 'url(assets/Manrope-SemiBold.ttf)', { weight: '100 900' });
          document.fonts.add(await f.load());
        } catch (e) { /* falls back to system font */ }
      })();
    }
    return stampFont;
  }

  /* Rotated rubber-stamp, drawn on a canvas so it can be tilted. */
  function stampImage(b) {
    const W = 760, H = 330, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const col = 'rgba(60, 94, 57, 0.9)';
    g.translate(W / 2, H / 2);
    g.rotate(-8 * Math.PI / 180);
    g.strokeStyle = col; g.fillStyle = col;
    g.lineWidth = 10; roundRect(g, -330, -115, 660, 230, 26); g.stroke();
    g.lineWidth = 3; roundRect(g, -312, -97, 624, 194, 16); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 104px BSStamp, Manrope, Helvetica, Arial, sans-serif';
    g.fillText('PAID', 0, -22);
    g.font = '600 30px BSStamp, Manrope, Helvetica, Arial, sans-serif';
    const who = b.receivedBy ? ' · received by ' + b.receivedBy : '';
    fitText(g, (b.paymentMethod || '').toUpperCase() + who, 0, 50, 580);
    g.font = '500 26px BSStamp, Manrope, Helvetica, Arial, sans-serif';
    g.fillText(fmtDateTime(b.paidAt) + ' WITA', 0, 84 - 2);
    return { data: c.toDataURL('image/png'), w: W, h: H };
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function fitText(g, t, x, y, max) {
    let size = 30;
    while (g.measureText(t).width > max && size > 16) { size -= 2; g.font = '600 ' + size + 'px BSStamp, Manrope, Helvetica, Arial, sans-serif'; }
    g.fillText(t, x, y);
  }

  async function build(b, S) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });

    const [mReg, mBold, corm, logo, qris] = await Promise.all([
      asset('assets/Manrope-Regular.ttf', 'font'),
      asset('assets/Manrope-SemiBold.ttf', 'font'),
      asset('assets/Cormorant-Medium.ttf', 'font'),
      asset('assets/logo.png', 'img'),
      S.qris_image ? asset(S.qris_image, 'img') : null,
    ]);
    let SANS = 'helvetica', SERIF = 'times';
    if (mReg && mBold) {
      doc.addFileToVFS('Manrope-Regular.ttf', mReg); doc.addFont('Manrope-Regular.ttf', 'Manrope', 'normal');
      doc.addFileToVFS('Manrope-SemiBold.ttf', mBold); doc.addFont('Manrope-SemiBold.ttf', 'Manrope', 'bold');
      SANS = 'Manrope';
    }
    if (corm) { doc.addFileToVFS('Cormorant-Medium.ttf', corm); doc.addFont('Cormorant-Medium.ttf', 'Cormorant', 'normal'); SERIF = 'Cormorant'; }

    const font = (fam, style, size, color) => { doc.setFont(fam, style); doc.setFontSize(size); doc.setTextColor(...(color || C.forest)); };

    const biz = S.business || {}, bank = S.bank || {};
    const paid = b.status === 'paid';

    doc.setProperties({ title: 'Invoice ' + b.invoice + ' - ' + (biz.name || ''), author: biz.name || '', creator: biz.name || '' });

    const R = PAGE_W - M;
    const paintPage = () => { doc.setFillColor(...C.paper); doc.rect(0, 0, PAGE_W, PAGE_H, 'F'); };
    paintPage();

    /* ---------- Header: forest band with gold rule ---------- */
    const HEAD = 47;
    doc.setFillColor(...C.forest); doc.rect(0, 0, PAGE_W, HEAD, 'F');
    doc.setFillColor(...C.gold); doc.rect(0, HEAD, PAGE_W, 1.4, 'F');
    if (logo) {
      const h = 33, w = h * logo.w / logo.h;
      doc.addImage(logo.data, 'PNG', M - 2, 7, w, h, 'logo', 'MEDIUM');
    } else {
      font(SERIF, 'normal', 22, C.paper); doc.text(biz.name || '', M, 30);
    }
    font(SERIF, 'normal', 38, C.paper); doc.text('Invoice', R, 20.5, { align: 'right' });
    font(SANS, 'bold', 12.5, C.gold); doc.setCharSpace(0.6); doc.text(b.invoice, R, 28.5, { align: 'right' }); doc.setCharSpace(0);
    font(SANS, 'normal', 8.5, C.line);
    doc.text('Issued ' + fmtDate(todayYmd()), R, 34, { align: 'right' });
    const pill = paid ? 'PAID' : b.status === 'cancelled' ? 'CANCELLED' : 'AMOUNT DUE';
    font(SANS, 'bold', 7.5, C.forest); doc.setCharSpace(0.6);
    const pw = doc.getTextWidth(pill) + 9 + pill.length * 0.6;
    doc.setFillColor(...(paid ? C.line : C.gold)); doc.roundedRect(R - pw, 37, pw, 6.6, 3.3, 3.3, 'F');
    doc.text(pill, R - pw / 2, 41.5, { align: 'center' }); doc.setCharSpace(0);

    /* ---------- Billed to / Session cards ---------- */
    const label = (t, x, y, align, col) => { font(SANS, 'bold', 7, col || C.moss); doc.setCharSpace(0.6); doc.text(t.toUpperCase(), x, y, { align: align || 'left' }); doc.setCharSpace(0); };
    const top = HEAD + 7;
    const GAP = 6, colW = (PAGE_W - 2 * M - GAP) / 2, X2 = M + colW + GAP, PAD = 6;
    // measure both cards first so they share one height
    const drawLeft = (dry) => {
      let yl = top + 13.5;
      const tb = (t, lh, size, style, col, gapBefore) => {
        font(SANS, style, size, col); const ls = doc.splitTextToSize(String(t), colW - 2 * PAD);
        yl += gapBefore || 0;
        if (!dry) ls.forEach((ln, i) => doc.text(ln, M + PAD, yl + i * lh));
        yl += ls.length * lh;
      };
      tb(b.name, 5.4, 12, 'bold', C.forest);
      if (b.whatsapp) tb('WhatsApp ' + b.whatsapp, 4.6, 9.5, 'normal', C.forest, 0.6);
      if (b.email) tb(b.email, 4.6, 9.5, 'normal', C.forest);
      if (b.address) tb(b.address, 4.6, 9.5, 'normal', C.forest, 1.4);
      if (b.mapsLink) {
        yl += 1.4;
        if (!dry) {
          font(SANS, 'bold', 9, C.moss);
          doc.textWithLink('Open location in Google Maps  →', M + PAD, yl, { url: b.mapsLink });
        }
        yl += 4.6;
      }
      return yl;
    };
    const kvRows = [
      ['Date', fmtDate(b.sessionDate, true)],
      ['Time', b.sessionTime ? b.sessionTime + ' WITA' : ''],
      ((b.persons || 1) > 1 || (b.therapists || 1) > 1) ? ['Guests', (b.persons || 1) + ((b.persons || 1) > 1 ? ' persons' : ' person') + ' · ' +
        (b.therapists || 1) + ((b.therapists || 1) > 1 ? ' therapists' : ' therapist')] : null,
      ['Therapist', b.therapistGender],
      ['Booked on', fmtDateTime(b.createdAt)],
    ].filter(r => r && r[1]);
    const drawRight = (dry) => {
      let yr = top + 13.5;
      kvRows.forEach(([k, v]) => {
        font(SANS, 'bold', 9.5, C.forest);
        const ls = doc.splitTextToSize(String(v), colW - 2 * PAD - 26);
        if (!dry) {
          font(SANS, 'normal', 8.5, C.sage); doc.text(k, X2 + PAD, yr);
          font(SANS, 'bold', 9.5, C.forest); ls.forEach((ln, i) => doc.text(ln, X2 + PAD + 26, yr + i * 4.6));
        }
        yr += ls.length * 4.6 + 1.4;
      });
      return yr;
    };
    const cardBottom = Math.max(drawLeft(true), drawRight(true)) + 2;
    [[M, 'Billed to'], [X2, 'Session']].forEach(([x, t]) => {
      doc.setFillColor(...C.white); doc.setDrawColor(...C.line); doc.setLineWidth(0.3);
      doc.roundedRect(x, top, colW, cardBottom - top, 2.5, 2.5, 'FD');
      doc.setFillColor(...C.tint2); doc.roundedRect(x, top, colW, 9, 2.5, 2.5, 'F'); doc.rect(x, top + 5, colW, 4, 'F');
      doc.setFillColor(...C.gold); doc.circle(x + PAD + 0.8, top + 4.6, 0.9, 'F');
      label(t, x + PAD + 3.6, top + 5.8);
    });
    drawLeft(false); drawRight(false);
    let y = cardBottom + 6;

    /* ---------- Items ---------- */
    doc.setFillColor(...C.moss); doc.roundedRect(M, y, PAGE_W - 2 * M, 9, 2, 2, 'F'); doc.rect(M, y + 5, PAGE_W - 2 * M, 4, 'F');
    label('Description', M + 5, y + 5.8, 'left', C.paper); label('Amount', R - 5, y + 5.8, 'right', C.paper);
    y += 9;
    const DESC_W = PAGE_W - 2 * M - 55;
    let rowNo = 0;
    const item = (title, sub, amount, negative) => {
      font(SANS, 'bold', 10); const tl = doc.splitTextToSize(String(title || ''), DESC_W);
      font(SANS, 'normal', 8.5); const sl = sub ? doc.splitTextToSize(String(sub), DESC_W) : [];
      const h = 5.8 + (tl.length - 1) * 4.8 + (sl.length ? 4.3 + (sl.length - 1) * 4.0 : 0) + 3.4;
      doc.setFillColor(...(rowNo++ % 2 ? C.row : C.white)); doc.rect(M, y, PAGE_W - 2 * M, h, 'F');
      doc.setFillColor(...(negative ? C.gold : C.line)); doc.rect(M, y, 1.2, h, 'F');
      const t0 = y + 5.8;
      font(SANS, 'bold', 10, C.forest); tl.forEach((ln, i) => doc.text(ln, M + 5, t0 + i * 4.8));
      if (sl.length) {
        const sy = t0 + (tl.length - 1) * 4.8 + 4.3;
        font(SANS, 'normal', 8.5, C.sage); sl.forEach((ln, i) => doc.text(ln, M + 5, sy + i * 4.0));
      }
      font(SANS, negative ? 'bold' : 'normal', 10, negative ? C.moss : C.forest);
      doc.text((negative ? '- ' : '') + idr(amount), R - 5, t0, { align: 'right' });
      y += h;
    };
    itemsOf(b).forEach(i => {
      const sub = [i.duration, i.qty > 1 ? i.qty + ' × ' + idr(i.unitPrice) : ''].filter(Boolean).join(' · ');
      item(i.treatment, sub, i.qty * i.unitPrice);
    });
    const tq = b.tableQty != null ? b.tableQty : (b.tableAddon ? 1 : 0);
    const nq = b.nightQty != null ? b.nightQty : (b.nightSurcharge ? 1 : 0);
    if (tq && b.tablePrice) item('Massage table add-on', tq > 1 ? tq + ' × ' + idr(b.tablePrice / tq) : '', b.tablePrice);
    if (nq && b.nightPrice) item('Night surcharge', 'Massage starting from 22:00' + (nq > 1 ? ' · ' + nq + ' × ' + idr(b.nightPrice / nq) : ''), b.nightPrice);
    if (b.extraAmount) item(b.extraLabel || 'Additional item', '', b.extraAmount);
    if (b.discountAmount) item('Discount', b.discountCode ? 'Code: ' + b.discountCode : '', b.discountAmount, true);
    doc.setFillColor(...C.moss); doc.rect(M, y, PAGE_W - 2 * M, 0.6, 'F');

    y += 4;
    const TX = PAGE_W / 2 - 4, TW = R - TX;
    doc.setFillColor(...C.forest); doc.roundedRect(TX, y, TW, 13, 2.5, 2.5, 'F');
    doc.setFillColor(...C.gold); doc.roundedRect(TX, y, 3, 13, 1.5, 1.5, 'F'); doc.rect(TX + 1.5, y, 1.5, 13, 'F');
    font(SANS, 'bold', 8, C.gold); doc.setCharSpace(0.7); doc.text(paid ? 'TOTAL PAID' : 'TOTAL DUE', TX + 8, y + 8.2); doc.setCharSpace(0);
    font(SANS, 'bold', 14, C.white); doc.text(idr(b.total), R - 5, y + 8.7, { align: 'right' });
    const totalTop = y;
    y += 13;

    /* ---------- Notes ---------- */
    if (b.notes) {
      const beside = true;
      const nx = M, nw = beside ? TX - M - 5 : PAGE_W - 2 * M;
      const ny = beside ? totalTop : y + 6;
      font(SANS, 'normal', 9); const nl = doc.splitTextToSize(String(b.notes), nw - 11);
      const nh = Math.max(beside ? 13 : 0, 10.5 + nl.length * 4.3);
      doc.setFillColor(...C.goldSoft); doc.roundedRect(nx, ny, nw, nh, 2.5, 2.5, 'F');
      doc.setFillColor(...C.gold); doc.roundedRect(nx, ny, 1.6, nh, 0.8, 0.8, 'F');
      label('Notes', nx + 6, ny + 5.6);
      font(SANS, 'normal', 9, C.forest); nl.forEach((ln, i) => doc.text(ln, nx + 6, ny + 10.8 + i * 4.3));
      y = Math.max(y, ny + nh);
    }

    /* ---------- Payment ---------- */
    const FOOT = 15, boxH = 48;
    let by = Math.max(y + 6, PAGE_H - FOOT - 6 - boxH);
    if (by + boxH > PAGE_H - FOOT - 4) { doc.addPage(); paintPage(); by = M; }
    doc.setFillColor(...C.tint2); doc.roundedRect(M, by, PAGE_W - 2 * M, boxH, 3, 3, 'F');
    doc.setFillColor(...C.moss); doc.roundedRect(M, by, 2.2, boxH, 1.1, 1.1, 'F'); doc.rect(M + 1.1, by, 1.1, boxH, 'F');

    const qrSize = 35, qrX = paid ? R - 74 : R - 7 - qrSize, qrY = by + 4.5;
    label(paid ? 'Payment details' : 'How to pay', M + 8, by + 8.5);
    font(SANS, 'normal', 8.5, C.sage); doc.text('Bank transfer', M + 8, by + 15);
    font(SANS, 'bold', 11.5, C.moss); doc.text(bank.bank_name || '', M + 8, by + 20.5);
    font(SANS, 'bold', 17, C.forest); doc.setCharSpace(0.5); doc.text(bank.account_number || '', M + 8, by + 28); doc.setCharSpace(0);
    font(SANS, 'normal', 9.5, C.forest); doc.text('a.n. ' + (bank.account_holder || ''), M + 8, by + 33.5);
    if (bank.swift) {
      const hx = M + 8 + doc.getTextWidth('a.n. ' + (bank.account_holder || '')) + 6;
      font(SANS, 'normal', 8.5, C.sage); doc.text('SWIFT', hx, by + 33.5);
      const lw = doc.getTextWidth('SWIFT') + 1.6;
      font(SANS, 'bold', 9.5, C.forest); doc.text(bank.swift, hx + lw, by + 33.5);
    }
    if (S.payment_note && !paid) {
      font(SANS, 'normal', 8.5, C.moss);
      textBlock(doc, S.payment_note.replace(/invoice number/i, 'invoice number (' + b.invoice + ')'), M + 8, by + 40, qrX - M - 18, 4.2);
    }
    doc.setDrawColor(...C.sageLight); doc.setLineWidth(0.3); doc.line(qrX - 7, by + 7, qrX - 7, by + boxH - 7);
    if (paid) {
      // Paid: the stamp takes the place of the QR code
      await loadStampFont();
      const st = stampImage(b), w = 70, h = w * st.h / st.w;
      doc.addImage(st.data, 'PNG', R - 3 - w, by + (boxH - h) / 2, w, h, 'stamp' + b.invoice, 'MEDIUM');
    } else {
      doc.setFillColor(...C.white); doc.roundedRect(qrX - 2, qrY - 2, qrSize + 4, qrSize + 4, 1.5, 1.5, 'F');
      if (qris) {
        const r = Math.min(qrSize / qris.w, qrSize / qris.h), w = qris.w * r, h = qris.h * r;
        doc.addImage(qris.data, 'PNG', qrX + (qrSize - w) / 2, qrY + (qrSize - h) / 2, w, h, 'qris', 'MEDIUM');
      } else {
        doc.setDrawColor(...C.sageLight); doc.setLineDashPattern([1.5, 1.5], 0);
        doc.rect(qrX, qrY, qrSize, qrSize); doc.setLineDashPattern([], 0);
        font(SANS, 'bold', 9, C.sageLight); doc.text('QRIS', qrX + qrSize / 2, qrY + qrSize / 2, { align: 'center' });
      }
      font(SANS, 'bold', 7.5, C.moss); doc.text(S.qris_label || 'Scan to pay', qrX + qrSize / 2, by + boxH - 3.2, { align: 'center' });
    }

    /* ---------- Footer band ---------- */
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFillColor(...C.gold); doc.rect(0, PAGE_H - FOOT - 1, PAGE_W, 1, 'F');
      doc.setFillColor(...C.forest); doc.rect(0, PAGE_H - FOOT, PAGE_W, FOOT, 'F');
      const fy = PAGE_H - FOOT / 2 + 1.6;
      font(SERIF, 'normal', 12.5, C.paper); doc.text(S.footer_note || '', M, fy);
      font(SANS, 'normal', 8, C.line);
      const contact = [biz.whatsapp && 'WhatsApp ' + biz.whatsapp, biz.email, biz.website].filter(Boolean).join('   ·   ');
      doc.text(contact, R, fy, { align: 'right' });
    }
    return doc;
  }

  function textBlock(doc, text, x, y, w, lh) {
    const lines = doc.splitTextToSize(String(text || ''), w);
    lines.forEach((ln, i) => doc.text(ln, x, y + i * lh));
    return y + lines.length * lh;
  }

  function todayYmd() {
    // Bali time regardless of the device's timezone
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return p;
  }

  function fileName(b) {
    const n = (b.name || '').replace(/[\\/:*?"<>|#%&{}$!'@+`=.,;()\[\]]+/g, '').trim().replace(/\s+/g, '-');
    return 'Invoice-' + b.invoice + (n ? '-' + n : '') + '.pdf';
  }

  /** Treatment lines of a booking; older single-treatment bookings become one line. */
  function itemsOf(b) {
    if (Array.isArray(b.items) && b.items.length) return b.items;
    return [{ treatment: b.treatment || '', duration: b.duration || '', qty: 1, unitPrice: Number(b.basePrice) || 0 }];
  }

  window.BSInvoice = { build, fileName, idr, fmtDate, fmtDateTime, itemsOf };
})();
