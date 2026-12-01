/* SINDIICAT Team app · orders, selling, stock, returns, live alerts, approvals and books.
 * Every rule (approvals, stock, refunds, locks) is enforced in the database; this file only shows screens.
 */
(() => {
  'use strict';
  const BR = location.pathname.includes('/admin') ? '../brand/' : 'brand/';
  const cfg = window.ZS_CONFIG || {};
  const $app = document.getElementById('app');
  const C = window.ZSCelebrate || { confetti() {}, chime() {}, moment() {}, welcome() { return Promise.resolve(); } };

  // ================================================================ helpers
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const inr = (v) => {
    const n = num(v);
    if (n === null || Number.isNaN(n)) return '—';
    const d = Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2;
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  };
  const signed = (v) => { const n = num(v) || 0; return `<span class="amt ${n < 0 ? 'neg' : n > 0 ? 'pos' : ''}">${n > 0 ? '+' : ''}${esc(inr(n))}</span>`; };
  const pct = (x) => (x === null || x === undefined ? '—' : `${(Number(x) * 100).toFixed(1).replace(/\.0$/, '')}%`);
  const when = (s) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const day = (s) => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const monthName = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const ago = (s) => {
    const m = Math.round((Date.now() - new Date(s)) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    return day(s);
  };
  const istStart = (d) => new Date(`${d}T00:00:00+05:30`).toISOString();
  const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode */ } },
  };
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const Plug = (window.Capacitor && window.Capacitor.Plugins) || {};
  // Links to WhatsApp, phone, the shop: open in the right app (Android hands them to the system)
  const openExternal = (url) => { if (NATIVE) location.href = url; else window.open(url, '_blank'); };
  if (NATIVE) {
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href');
      if (/^(https?:|tel:|mailto:)/i.test(href)) { e.preventDefault(); openExternal(href); }
    });
  }
  // Screens load live from our server, so normal changes reach every phone on their own.
  // Only when the Android shell itself changes (rare) do we offer a one-tap reinstall.
  if (NATIVE && Plug.App && Plug.App.getInfo) {
    setTimeout(async () => {
      try {
        const [info, r] = await Promise.all([Plug.App.getInfo(), fetch('../app/version.json', { cache: 'no-store' })]);
        const latest = r.ok ? Number((await r.json()).build) : 0;
        if (!latest || latest <= Number(info.build)) return;
        const bar = document.createElement('button');
        bar.className = 'app-update';
        bar.textContent = 'A new version of the app is ready. Tap to install.';
        bar.onclick = () => { location.href = 'https://github.com/idivyesh304/Z-Shirt/releases/latest/download/SINDIICAT-Team.apk'; bar.remove(); };
        document.body.appendChild(bar);
      } catch (_) { /* offline or old server: nothing to show */ }
    }, 2500);
  }
  const shopUrl = () => cfg.SHOP_URL || location.href.replace(/admin\/.*$/, '').split('?')[0];
  const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
  const sizeSort = (a, b) => (SIZE_ORDER.indexOf(a) + 99) % 99 - (SIZE_ORDER.indexOf(b) + 99) % 99 || String(a).localeCompare(String(b));

  const TYPE = {
    expense: 'Expense', income: 'Income', capital_in: 'Capital in', partner_payout: 'Partner payout', reversal: 'Reversal',
    setting_change: 'Change setting', share_rule: 'Profit / loss split', price_change: 'Price change', stock_writeoff: 'Damaged stock',
    hr_policy: 'HR rules', salary_change: 'Salary', decision: 'Partner decision', discount: 'Big discount', purchase_order: 'Purchase order',
  };
  const EXP_CAT = [['production', 'Production / blanks / printing'], ['ads', 'Ads (Instagram / Meta / Google)'], ['influencer', 'Influencer'], ['packaging', 'Packaging'],
    ['shipping', 'Courier / shipping'], ['rent', 'Rent & bills'], ['salary', 'Salary'], ['software', 'Apps & software'], ['equipment', 'Equipment (printer, heat press, furniture)'],
    ['interest', 'Loan interest / bank charges'], ['tax', 'Income tax paid'], ['other', 'Other']];
  const STAGES = [['planned', 'Planned'], ['blanks', 'Blanks bought'], ['printing', 'Printing'], ['quality_check', 'Quality check'], ['ready', 'Ready · in stock']];
  const MAKING = [['queued', 'Queued'], ['printing', 'Printing'], ['quality_check', 'Quality check'], ['ready', 'Ready']];
  const KIND = { capital_in: 'Capital in', partner_payout: 'Partner payout', expense: 'Expense', income: 'Income', sale: 'Sale', refund: 'Refund' };
  const RULE = { investment: 'By investment ratio', equal: 'Equally (25% each)', custom: 'Custom %' };
  const CHANNEL = { website: 'Website', app: 'App', instagram: 'Instagram', whatsapp: 'WhatsApp', referral: 'Referral', store: 'Store',
    event: 'Event', stall: 'Event stall', influencer: 'Influencer' };
  const IN_PERSON = ['store', 'event', 'stall'];
  const SELL_CHANNELS = [['store', 'Store'], ['event', 'Event'], ['stall', 'Stall'], ['instagram', 'Instagram'], ['whatsapp', 'WhatsApp'], ['referral', 'Referral'], ['influencer', 'Influencer']];
  const soldByName = (o) => (o.sold_by ? memberName(o.sold_by) : o.sold_by_name || '');
  const STATUS = { placed: 'New', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', rto: 'RTO', returned: 'Returned' };
  const NEXT = { placed: ['confirmed', 'Confirm'], confirmed: ['packed', 'Mark packed'], packed: ['shipped', 'Ship'], shipped: ['delivered', 'Mark delivered'] };
  const SETTING_LABEL = {
    employee_petty_limit: 'Spend without approval', all_partner_limit: 'All-partner approval above', shipping_fee: 'Delivery charge',
    free_shipping_above: 'Free delivery above', cod_enabled: 'Cash on delivery (1 on / 0 off)', max_store_discount_pct: 'Max discount on manual orders (%)',
    low_stock_alert: 'Low-stock alert at (pieces)', return_window_days: 'Exchange / return window (days)',
    loyalty_points_per_100: 'SINDIICAT Club points per ₹100', loyalty_max_redeem_pct: 'Max % of an order paid by points',
    income_tax_rate_pct: 'Income tax on profit (%)',
  };
  const MONEY_SETTINGS = ['employee_petty_limit', 'all_partner_limit', 'shipping_fee', 'free_shipping_above'];
  const ICON = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    orders: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 9h6M9 13h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    sales: '<svg viewBox="0 0 24 24"><path d="M3 17l5-5 4 4 8-8M14 8h6v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    finance: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M7 15h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 6V4h10v2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    reports: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    store: '<svg viewBox="0 0 24 24"><path d="M3 9l1.5-5h15L21 9M3 9h18M3 9v1a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0V9M5 13v7h14v-7M10 20v-4h4v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    sell: '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    stock: '<svg viewBox="0 0 24 24"><path d="M8 4 4 6l1.5 4L8 9v11h8V9l2.5 1L20 6l-4-2a4 4 0 0 1-8 0z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" fill-opacity=".25"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 2 1.3 3 2.5 3C11 9 11 6 12 3z" fill="currentColor" fill-opacity=".2"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    shop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9M3 9h18v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v7h14v-7"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h11v9H2zM13 10h4l4 4v2h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
    rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c4 2 6 6 5 11l-3 3h-4l-3-3c-1-5 1-9 5-11z"/><circle cx="12" cy="10" r="2"/><path d="M8 17l-2 4M16 17l2 4"/></svg>',
    userplus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20zM12 10v4M12 17v.5"/></svg>',
    rupee: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h12M6 9h12M6 4h3a5 5 0 0 1 0 10H6l8 7"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill="currentColor" fill-opacity=".25"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
    bang: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10M12 19v.5"/></svg>',
  };
  const gi = (k) => `<span class="gi" aria-hidden="true">${ICON[k]}</span>`;

  let toastTimer;
  function toast(msg, isErr = false) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `show${isErr ? ' err' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = ''; }, isErr ? 6000 : 2800);
  }
  const errText = (e) => {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/Could not find the (function|table)|schema cache|PGRST20[25]|does not exist/i.test(m)) return 'This screen needs the latest database update. In Supabase → SQL Editor run STEP-1, STEP-2 and STEP-3, then reopen the app.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No internet connection. Check your network and try again.';
    return m;
  };
  const biz = () => ({ name: (state.settings && state.settings.business_name) || cfg.BUSINESS_NAME || 'SINDIICAT', address: (state.settings && state.settings.business_address) || cfg.BUSINESS_ADDRESS || '',
    gstin: (state.settings && state.settings.gstin) || cfg.GSTIN || '' });

  // Small form dialog
  function ask({ title, html = '', fields = [], ok = 'Confirm', okClass = '' }) {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.innerHTML = `
        <form method="dialog">
          <h2 style="margin-top:0">${esc(title)}</h2>
          ${html}
          ${fields.map((f) => `
            <label for="f_${f.name}">${esc(f.label)}</label>
            ${f.type === 'textarea'
              ? `<textarea id="f_${f.name}" name="${f.name}" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`
              : f.type === 'select'
                ? `<select id="f_${f.name}" name="${f.name}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
                : `<input id="f_${f.name}" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.type === 'number' ? 'step="any" inputmode="decimal"' : ''} ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}">`}
            ${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}`).join('')}
          <div class="actions">
            <button type="button" class="btn ghost" value="cancel">Cancel</button>
            <button type="submit" class="btn ${okClass}" value="ok">${esc(ok)}</button>
          </div>
        </form>`;
      document.body.appendChild(dlg);
      const form = dlg.querySelector('form');
      let done = false;
      dlg.querySelector('[value=cancel]').onclick = () => dlg.close();
      form.onsubmit = (e) => { e.preventDefault(); done = true; resolve(Object.fromEntries(new FormData(form).entries())); dlg.close(); };
      dlg.addEventListener('close', () => { dlg.remove(); if (!done) resolve(null); });
      dlg.showModal();
      const first = dlg.querySelector('input, textarea, select');
      if (first) first.focus();
    });
  }

  // Full-height detail panel
  let panelEl = null;
  function panel(html) {
    closePanel();
    const scrim = document.createElement('div');
    scrim.className = 'panel-scrim';
    const p = document.createElement('section');
    p.className = 'panel';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-modal', 'true');
    p.innerHTML = `<button class="panel-close" aria-label="Close">${ICON.x}</button><div class="panel-body">${html}</div>`;
    document.body.append(scrim, p);
    scrim.onclick = closePanel;
    p.querySelector('.panel-close').onclick = closePanel;
    p.querySelector('.panel-close').focus();
    panelEl = { scrim, p };
    document.body.style.overflow = 'hidden';
    return p.querySelector('.panel-body');
  }
  function closePanel() {
    if (!panelEl) return;
    panelEl.scrim.remove(); panelEl.p.remove(); panelEl = null;
    document.body.style.overflow = '';
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });

  // ================================================================ setup
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('YOUR-PROJECT')) {
    $app.innerHTML = `<div class="login"><div class="logo"><img src="${BR}logo-white.png" alt="SINDIICAT"></div>
      <div class="card warnbox" style="margin-top:24px"><b>Almost there.</b><p class="muted">Open <code>web/config.js</code> and paste your Supabase project URL and anon key. The README explains where to find them.</p></div></div>`;
    return;
  }
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const state = {
    session: null, me: null, members: [], settings: {}, tab: 'home', view: null,
    orderFilter: null, orderChannel: 'all', orderSearch: '', approvalsFilter: 'mine', booksFilter: 'all', serviceFilter: 'open',
    stock: [], categories: [], notifs: [], lastSeen: 0, maxNotif: 0,
    sell: { channel: 'store', cart: [], discount: 0, method: 'cash', search: '', customer: {}, coupon: '' },
  };
  const partners = () => state.members.filter((m) => m.role === 'partner' && m.active);
  const memberName = (id) => (state.members.find((m) => m.id === id) || {}).name || '—';
  const isPartner = () => state.me && state.me.role === 'partner';
  const variantLabel = (vid) => { const v = state.stock.find((s) => s.variant_id === Number(vid)); return v ? `${v.product_name} · ${v.colour} / ${v.size}${v.fit && v.fit !== 'oversized' ? ` · ${fitLabel(v.fit)}` : ''}` : `#${vid}`; };
  const fitOfVariant = (vid) => (state.stock.find((s) => s.variant_id === Number(vid)) || {}).fit;
  const hasRegular = () => state.stock.some((v) => v.fit && v.fit !== 'oversized'); // more than one product type in stock
  const fitKey = (fit) => (FITS.some(([k]) => k === fit) ? fit : 'oversized');
  const fitTag = (fit) => (hasRegular() ? ` <span class="fit-pill ${fitKey(fit)}">${fitLabel(fit)}</span>` : '');
  const fitCompare = (rows) => {
    if (!rows || !rows.length) return '';
    const by = Object.fromEntries(rows.map((r) => [r.fit, r]));
    // a column per product type that has anything (Oversized and Regular always, Hoodie once it exists)
    const cols = FITS.filter(([k]) => k !== 'hoodie' || (by.hoodie && (Number(by.hoodie.units_sold) || Number(by.hoodie.printed_stock) || Number(by.hoodie.blank_stock) || Number(by.hoodie.live_designs))))
      .map(([k, l]) => [by[k] || {}, k, l]);
    const cell = (x, k, fmt) => `<td class="r">${fmt(x[k])}</td>`;
    const money = (v) => esc(inr(v || 0)), n = (v) => esc(String(v || 0)), pct = (v) => (v == null ? '—' : `${v}%`);
    const rowsDef = [['Pieces sold', 'units_sold', n], ['Revenue (after discounts)', 'revenue', money], ['Cost of pieces', 'cost', money], ['Gross profit', 'profit', (v) => signed(v || 0)], ['Margin', 'margin_pct', pct],
      ['Printed stock now', 'printed_stock', n], ['  worth at cost', 'printed_stock_value', money], ['Plain stock now', 'blank_stock', n], ['  worth at cost', 'blank_stock_value', money]];
    return `<div class="card table-wrap fit-compare"><table><thead><tr><th></th>${cols.map(([, k, l]) => `<th class="r"><span class="fit-pill ${k}">${esc(l)}</span></th>`).join('')}</tr></thead><tbody>
      ${rowsDef.map(([l, k, f]) => `<tr><td${l.startsWith('  ') ? ' class="muted"' : ''}>${esc(l.trim())}</td>${cols.map(([x]) => cell(x, k, f)).join('')}</tr>`).join('')}</tbody></table></div>`;
  };
  const productName = (pid) => { const v = state.stock.find((s) => s.product_id === Number(pid)); return v ? v.product_name : `#${pid}`; };

  async function q(promise) {
    const { data, error } = await promise;
    if (error) throw error;
    return data;
  }

  // ================================================================ auth
  function renderLogin(message = '') {
    $app.innerHTML = `
      <div class="login">
        <div class="logo"><img src="${BR}logo-white.png" alt="SINDIICAT"></div>
        <p class="sub">Team app · orders, stock, approvals and books.</p>
        ${message ? `<div class="card">${esc(message)}</div>` : ''}
        <form id="loginForm" class="card">
          <label for="email">E-mail</label>
          <input id="email" type="email" autocomplete="email" required>
          <label for="password">Password</label>
          <input id="password" type="password" autocomplete="current-password" required>
          <button class="btn block" type="submit" id="signinBtn">Sign in</button>
          <p class="hint">Your login is created by Divyesh. Ask him for your e-mail and first password, then change the password from More → My password.</p>
        </form>
      </div>`;
    const email = () => document.getElementById('email').value.trim().toLowerCase();
    const password = () => document.getElementById('password').value;
    document.getElementById('loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById('signinBtn');
      btn.disabled = true; btn.textContent = 'Signing in…';
      const { error } = await sb.auth.signInWithPassword({ email: email(), password: password() });
      if (error) {
        btn.disabled = false; btn.textContent = 'Sign in';
        const m = errText(error);
        toast(/invalid login/i.test(m) ? 'Wrong e-mail or password. Check for typos, or ask Divyesh to reset your login.'
          : /not confirmed/i.test(m) ? 'This login is not activated yet. Ask Divyesh to create it again with "Auto confirm" ticked.'
          : m, true);
      }
    };
  }

  async function boot() {
    if (!state.session) return renderLogin();
    try {
      state.members = await q(sb.from('members').select('*').order('role').order('name'));
      state.me = state.members.find((m) => m.auth_user_id === state.session.user.id) || null;
      if (!state.me) {
        $app.innerHTML = `<div class="login"><div class="logo"><img src="${BR}logo-white.png" alt="SINDIICAT"></div>
          <div class="card warnbox" style="margin-top:24px"><b>No access yet.</b>
          <p class="muted">${esc(state.session.user.email)} is not registered on the team. Ask a partner to add this e-mail, then sign in again.</p>
          <button class="btn ghost" id="out">Sign out</button></div></div>`;
        document.getElementById('out').onclick = () => sb.auth.signOut();
        return;
      }
      state.lastSeen = store.get(`zs_seen_${state.me.id}`, 0);
      await Promise.all([loadSettings(), loadStock(), loadNotifs(true)]);
      render();
      startLive();
      showWelcome().catch(() => {});
      alertNudge().catch(() => {});
      if (/[?&]alerts=1/.test(location.search)) setTimeout(openNotifs, 600);
    } catch (e) {
      $app.innerHTML = `<div class="login"><div class="card warnbox">Could not load: ${esc(errText(e))}</div></div>`;
    }
  }
  async function loadSettings() {
    const rows = await q(sb.from('settings').select('*'));
    state.settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    state.settingRows = rows;
  }
  async function loadStock() {
    const [stock, cats] = await Promise.all([
      q(sb.from('stock_board').select('*')),
      q(sb.from('categories').select('*').order('sort')),
    ]);
    state.stock = stock;
    state.categories = cats;
  }

  // ================================================================ live alerts + celebrations
  async function loadNotifs(first = false) {
    const rows = await q(sb.from('notifications').select('*').order('id', { ascending: false }).limit(60));
    const fresh = rows.filter((n) => n.id > state.maxNotif);
    state.notifs = rows;
    if (!first && state.maxNotif) fresh.reverse().forEach(react);
    if (rows.length) state.maxNotif = Math.max(state.maxNotif, rows[0].id);
    updateBell();
  }
  function react(n) {
    if (n.celebrate) {
      C.moment({
        title: n.title, sub: n.body || '', amount: n.amount ? inr(n.amount) : '',
        big: n.kind === 'milestone', kind: n.kind,
      });
    } else {
      C.chime('order');
      toast(n.title);
    }
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(n.title, { body: [n.amount ? inr(n.amount) : '', n.body].filter(Boolean).join(' · '), icon: 'icon.png', tag: `zs-${n.id}` }); } catch (_) { /* */ }
    }
    if (['order', 'sale', 'dispatch', 'client', 'status', 'service', 'payment'].includes(n.kind) && ['home', 'orders', 'sales', 'store'].includes(state.tab) && !panelEl) render();
  }
  function startLive() {
    try {
      sb.channel('zs-notifications')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, (payload) => {
          const n = payload.new;
          if (!n || n.id <= state.maxNotif) return;
          if (n.audience === 'partners' && !isPartner()) return;
          state.maxNotif = n.id;
          state.notifs.unshift(n);
          updateBell();
          react(n);
        })
        .subscribe();
    } catch (_) { /* polling below still works */ }
    setInterval(() => { if (!document.hidden) loadNotifs().catch(() => {}); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadNotifs().catch(() => {}); });
  }
  function updateBell() {
    const n = state.notifs.filter((x) => x.id > state.lastSeen).length;
    const b = document.getElementById('bellBadge');
    if (b) { b.textContent = n > 9 ? '9+' : n; b.hidden = n === 0; }
  }
  function openNotifs() {
    const ICONS = { order: ICON.bag, payment: ICON.rupee, milestone: ICON.trophy, status: ICON.arrow, service: ICON.refresh, stock: ICON.bang, approval: ICON.check, sale: ICON.shop, dispatch: ICON.truck, launch: ICON.rocket, client: ICON.userplus };
    const seen = state.lastSeen;
    const body = panel(`
      <h1>Alerts</h1>
      <p class="sub">New orders, payments, returns, low stock${isPartner() ? ' and approvals' : ''}.</p>
      ${!NATIVE && 'PushManager' in window && !store.get('zs_team_push', false) ? `<button class="btn cyan block" id="allowN" style="margin:0 0 12px">Turn on phone alerts (even when closed)</button>
        <p class="hint" style="margin-top:-4px">New orders and approvals will buzz this phone even when the app is closed. Pending approvals remind you every 20 minutes until you approve or reject.</p>` : ''}
      ${NATIVE ? `<button class="btn cyan block" id="allowNative" style="margin:0 0 12px">Turn on alerts for when the app is closed</button>
        <p class="hint" style="margin-top:-4px">Opens Chrome once on this phone. Sign in there with the same email and password, then tap "Allow". After that, approvals buzz this phone even when the app is closed, and remind you every 20 minutes until you approve or reject.</p>` : ''}
      ${state.notifs.length ? state.notifs.map((n) => `
        <div class="notif ${n.kind}${n.id > seen ? ' unread' : ''}" ${n.order_id ? `data-order="${n.order_id}" style="cursor:pointer"` : ''}>
          <div class="ic">${ICONS[n.kind] || ICON.star}</div>
          <div style="flex:1;min-width:0"><b>${esc(n.title)}</b>
            <div class="muted">${n.amount ? `${esc(inr(n.amount))} · ` : ''}${esc(n.body || '')}</div>
            <div class="muted" style="font-size:12px">${esc(ago(n.at))}</div></div>
        </div>`).join('') : '<div class="empty">No alerts yet. The first order will show up here.</div>'}`);
    state.lastSeen = state.maxNotif;
    store.set(`zs_seen_${state.me.id}`, state.lastSeen);
    updateBell();
    const allow = body.querySelector('#allowN');
    const allowNative = body.querySelector('#allowNative');
    if (allowNative) allowNative.onclick = () => turnOnAlerts();
    if (allow) allow.onclick = async () => { try { await enableTeamPush(); toast('Phone alerts on. You will get a buzz for every new order.'); C.chime(); } catch (e) { toast(errText(e), true); } openNotifs(); };
    body.querySelectorAll('[data-order]').forEach((el) => { el.onclick = () => openOrder(Number(el.dataset.order)); });
  }

  // ================================================================ ONE SEARCH: orders, customers, tees, vendors
  const svgI = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ROOM_NAME = { home: 'Home', counter: 'Counter', ordersroom: 'Orders', godown: 'Godown', hisaab: 'Hisaab', team: 'Team' };
  const MI = {
    approvals: 'M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    requests: 'M12 8v8M8 12h8M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    books: 'M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7M8 11h7',
    partners: 'M12 3v9h9M21 12a9 9 0 1 1-9-9',
    close: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
    po: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
    production: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
    visits: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
    store: 'M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6',
    sales: 'M5 20V10M12 20V4M19 20v-7',
    stock: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10',
    returns: 'M4 4v6h6M20 20v-6h-6M5.5 15a7 7 0 0 0 12 2.5M18.5 9A7 7 0 0 0 6.5 6.5',
    coupons: 'M3 12V4h8l10 10-8 8-10-10zM7.5 8.5h.01',
    influencers: 'M3 11v2l13 5V6L3 11zM16 9a3 3 0 0 1 0 6M6 13v5h3',
    reports: 'M5 20V10M12 20V4M19 20v-7',
    hr: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    decisions: 'M4 20h16M6 16V8h12v8M9 12l2 2 4-4',
    log: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    settings: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
    password: 'M14 7a4 4 0 1 1-3.4 6.1L4 19.5V16h3v-3h3',
    shop: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  };
  // ================================================================ FEATURE LIST (used by search; grouped like the shop)
  Object.assign(MI, {
    plus: MI.requests, layers: MI.production, doc: MI.po, book: MI.books, lock: MI.close, mega: MI.influencers, vote: MI.decisions,
    bill: 'M12 5v14M5 12h14', scan: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M7 12h10', cash: 'M3 7h18v10H3zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    hand: 'M7 11l4-4 3 3 4-4M17 6h3v3M4 20h16', wallet: 'M4 7h15a1 1 0 0 1 1 1v10H4zM4 7l12-3v3M16 13h1', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    pack: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10', bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2', print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
    whatsapp: 'M4 20l1.4-4A8 8 0 1 1 8 18.6zM9 9c0 3 3 6 6 6', pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z',
    tag: 'M3 12V4h8l10 10-8 8-10-10zM7.5 8.5h.01', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
    pie: 'M12 3v9h9M21 12a9 9 0 1 1-9-9', percent: 'M19 5L5 19M7 6a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM17 16a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', slip: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', leave: 'M4 6h16v14H4zM4 10h16M9 15l2 2 4-4',
    target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', team: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.5',
    check: 'M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', chart: 'M5 20V10M12 20V4M19 20v-7', history: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  });
  // t(label, hint, icon, where, extra) · where: 'tab:x' | 'more:x' | 'rep:x' (a report) | 'shop' | 'scan'
  // p: partners only, e: Mahendra only, kw: extra words people may type (English + Hinglish)
  const T = (label, hint, icon, to, x = {}) => ({ label, hint, icon, to, ...x });
  const ROOMS = {
    counter: { name: 'Counter', sub: 'Billing, cash and the store day', color: 'var(--lime)',
      hero: T('New bill', 'Scan tags or pick tees', 'bill', 'tab:sell', { kw: 'bill billing sell bechna invoice counter sale' }),
      tiles: [
        T('Scan tag', 'Add a tee by its QR tag', 'scan', 'scan', { kw: 'qr barcode scan' }),
        T("Today's sales", 'Bills and online sales by day', 'chart', 'tab:sales', { kw: 'aaj ki sale bikri sales today' }),
        T('HQ day', 'Open, close, count cash', 'cal', 'tab:store', { kw: 'hq store open close shop dukan register office' }),
        T('Store cash', 'Close the day, hand over cash', 'cash', 'more:cash', { kw: 'galla cash drawer handover close day' }),
        T('Petty cash', 'Give, spend, take back', 'wallet', 'tab:store', { kw: 'petty chhota kharcha' }),
        T('Coupons & combos', 'Codes for the counter', 'tag', 'more:coupons', { kw: 'coupon discount code combo offer' }),
      ] },
    ordersroom: { name: 'Orders', sub: 'Online orders and customers', color: 'var(--orange)',
      hero: T('All orders', 'Confirm, pack, ship', 'bag', 'tab:orders', { kw: 'order parcel pack ship confirm' }),
      tiles: [
        T('Returns & exchanges', 'Approve or reject requests', 'returns', 'more:returns', { kw: 'return exchange refund wapas replace' }),
        T('Print invoice + label', 'Open an order, tap Print', 'print', 'tab:orders', { kw: 'invoice label print shipping' }),
        T('Invoice on WhatsApp', 'Open an order, tap WhatsApp', 'whatsapp', 'tab:orders', { kw: 'whatsapp send invoice customer' }),
        T('RTO & COD', 'RTO by city, no-COD pincodes', 'pin', 'rep:returns', { p: 1, kw: 'rto cod pincode courier return' }),
        T('Top customers', 'Who buys most', 'star', 'rep:customers', { p: 1, kw: 'customer grahak top buyers' }),
      ] },
    godown: { name: 'Godown', sub: 'Stock, making and buying', color: 'var(--blue)', fits: true,
      hero: T('Stock', 'Every tee, colour and size', 'pack', 'tab:stock', { kw: 'stock maal inventory size colour godown' }),
      tiles: [
        T('Print QR price tags', 'Open a tee, pick a size, print', 'qr', 'tab:stock', { kw: 'qr tag price tag label sticker print' }),
        T('Price & badge', 'New, Bestseller, price change', 'tag', 'tab:stock', { p: 1, kw: 'price rate badge bestseller new sale' }),
        T('Publish to shop', 'Show a tee online', 'globe', 'tab:stock', { p: 1, kw: 'publish website online listing' }),
        T('Production', 'Blanks to ready stock', 'layers', 'more:production', { kw: 'production printing batch making dtf' }),
        T('Purchase orders', 'Make, approve, send on WhatsApp', 'doc', 'more:po', { kw: 'po purchase order vendor supplier whatsapp a4 buy' }),
        T('Receive goods', 'Open a PO, tick what arrived', 'truck', 'more:po', { kw: 'receive goods delivery arrived maal aaya' }),
        T('Report damage', 'Open a tee, report damaged pieces', 'alert', 'tab:stock', { kw: 'damage damaged missing kharab' }),
        T('Vendor visits', 'Tick-box factory notes', 'pin', 'more:visits', { p: 1, kw: 'vendor visit factory manufacturer ludhiana mumbai delhi' }),
      ] },
    hisaab: { name: 'Hisaab', sub: 'Partners only · money and accounts', color: 'var(--teal)', p: 1,
      hero: T('Approvals', 'Approve or reject', 'check', 'more:approvals', { kw: 'approve approval vote pending' }),
      tiles: [
        T('New money entry', 'Capital, payout, expense, income', 'plus', 'more:requests', { kw: 'money capital investment payout expense kharcha income paisa screenshot' }),
        T('Monthly bills', 'Rent, salary, light, internet', 'cal', 'more:bills', { kw: 'monthly bills fixed cost rent kiraya light bijli electricity internet wifi salary pagar phone due' }),
        T('Books', 'Every rupee in and out', 'book', 'more:books', { kw: 'books ledger hisaab khata entries' }),
        T('Partner shares', 'Invested, profit, settle-up', 'pie', 'more:partners', { kw: 'partner share split settle profit' }),
        T('Month close', 'Check bank, lock month', 'lock', 'more:close', { kw: 'month close bank lock' }),
        T('Profit & loss', 'Month, quarter, FY', 'chart', 'tab:finance', { kw: 'profit loss p&l finance munafa ebitda' }),
        T('Reports', 'Best sellers, ads, forecast', 'chart', 'tab:reports', { kw: 'report analysis best seller forecast ads' }),
        T('Tax & GST', 'GST, income tax', 'percent', 'tab:finance', { kw: 'tax gst income tax compliance' }),
        T('Cost sheet', 'What a tee costs', 'list', 'more:costs', { kw: 'cost costing lagat' }),
        T('Finance inputs', 'Depreciation, overheads', 'list', 'more:fininputs', { kw: 'depreciation overhead' }),
        T('Change log', 'Price and PO changes', 'history', 'more:changelog', { kw: 'change log history' }),
      ] },
    team: { name: 'Team', sub: 'People, growth and settings', color: 'var(--teal)',
      hero: T('Team & HR', 'Attendance, leave, salary', 'team', 'more:hr', { kw: 'attendance check in leave chhutti salary pagar payslip hr' }),
      tiles: [
        T('Expenses', 'Record one with the bill photo', 'plus', 'more:requests', { e: 1, kw: 'expense kharcha bill' }),
        T('Payslips', 'Salary by month', 'slip', 'more:hr', { kw: 'payslip salary slip pagar' }),
        T('Influencers', 'Codes, gifts, payments', 'mega', 'more:influencers', { kw: 'influencer creator promotion gift' }),
        T('Coupons & combos', 'Online and store codes', 'tag', 'more:coupons', { kw: 'coupon code combo discount' }),
        T('Sales targets', 'Monthly targets', 'target', 'more:targets', { p: 1, kw: 'target goal' }),
        T('Demand report', 'What customers ask for', 'chart', 'tab:reports', { e: 1, kw: 'demand report best seller' }),
        T('Partner voting', 'Big decisions', 'vote', 'more:decisions', { p: 1, kw: 'vote voting decision' }),
        T('Activity log', 'Who did what, when', 'log', 'more:log', { p: 1, kw: 'activity log audit history' }),
        T('Settings', 'Shop, money, HR rules', 'settings', 'more:settings', { kw: 'settings setting rules' }),
        T('My password', 'Change your login', 'password', 'more:password', { kw: 'password login' }),
        T('Open the shop', 'See what customers see', 'shop', 'shop', { kw: 'website shop store online' }),
      ] },
  };
  const seeTile = (t) => (isPartner() ? !t.e : !t.p);
  function openTile(t) {
    const to = t.to;
    if (to === 'shop') return openExternal(shopUrl());
    if (to === 'scan') { state.autoScan = true; return go('sell'); }
    if (to.startsWith('rep:')) { state.report = to.slice(4); return go('reports'); }
    if (to.startsWith('tab:')) return go(to.slice(4));
    return go('more', to.slice(5));
  }
  // ---------- strong search: features + data, Hinglish words, small typos, voice
  const HINGLISH = {
    hisaab: 'books accounts partner', hisab: 'books accounts partner', paisa: 'money', paise: 'money', rupay: 'money', maal: 'stock', kapda: 'stock tee',
    bikri: 'sales', becha: 'sales', aaj: 'today', chhutti: 'leave', chutti: 'leave', pagar: 'salary', tankhwa: 'salary', kharcha: 'expense', kharch: 'expense',
    galla: 'cash', wapas: 'return', vapas: 'return', grahak: 'customer', dukan: 'store', dukaan: 'store', lagat: 'cost', munafa: 'profit', fayda: 'profit',
    nuksan: 'loss', bhejo: 'send', chapo: 'print', chhapo: 'print', tshirt: 'tee', tshirts: 'tee', tees: 'tee', 't-shirt': 'tee', kharab: 'damage',
    aaya: 'receive', naya: 'new', nayi: 'new', slip: 'payslip', bill: 'bill', parcel: 'order', courier: 'order',
  };
  const FILLER = new Set(['ka', 'ki', 'ke', 'karo', 'kar', 'do', 'de', 'the', 'a', 'an', 'of', 'for', 'to', 'my', 'me', 'please', 'plz', 'show', 'open', 'kholo', 'dikhao', 'hai', 'kaha', 'kahan', 'where', 'is']);
  const SIZE_WORDS = new Set(['xs', 's', 'm', 'l', 'xl', 'xxl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl']);
  const lev1 = (a, b) => { // true when a and b differ by at most one letter (typo)
    if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return d + (a.length - i) + (b.length - j) <= 1;
  };
  const swap1 = (a, b) => { // "recieve" ~ "receive": two neighbouring letters swapped
    if (a.length !== b.length) return false;
    const diff = [...a].map((ch, i) => (ch === b[i] ? -1 : i)).filter((i) => i >= 0);
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  };
  // each typed word becomes a group of alternatives: "hisaab" → [hisaab, books, accounts, partner]
  const groupsOf = (raw) => raw.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w && !FILLER.has(w))
    .map((w) => (HINGLISH[w] ? [w, ...HINGLISH[w].split(' ')] : [w]));
  const tokensOf = (raw) => groupsOf(raw).flat();
  const wordHit = (tok, words) => words.some((w) => {
    if (w.startsWith(tok) || (tok.length >= 3 && w.includes(tok))) return true;
    if (tok.length < 5 || w.length < 5) return false; // short words: exact only, avoids "black" ~ "back"
    return lev1(tok, w) || swap1(tok, w.slice(0, tok.length)) || (tok.length >= 6 && lev1(tok, w.slice(0, tok.length)));
  });
  function featureIndex() {
    const P = isPartner();
    const list = [];
    Object.entries(ROOMS).forEach(([rk, R]) => {
      if (R.p && !P) return;
      [R.hero, ...R.tiles].filter(seeTile).forEach((t) => list.push({ ...t, room: R.name, rk }));
    });
    const extra = [
      T('Check in', 'Selfie and time for today', 'cal', 'tab:home', { e: 1, kw: 'check in attendance punch selfie hazri' }),
      T('Ask for leave', 'Partners approve it', 'leave', 'more:hr', { kw: 'leave chhutti holiday off' }),
      T('Hand over cash', 'Give store cash to a partner', 'hand', 'more:cash', { kw: 'hand over cash give partner' }),
      T('Sales by person', 'Who sold how much', 'chart', 'rep:people', { p: 1, kw: 'person staff seller' }),
      T('Slow stock', 'Tees that are not moving', 'chart', 'rep:deadstock', { p: 1, kw: 'dead slow stock not selling' }),
      T('Monthly report', 'One page for the month', 'chart', 'rep:monthly', { p: 1, kw: 'month monthly summary whatsapp' }),
      T('Ads & influencers report', 'Spend and what it brought', 'chart', 'rep:ads', { p: 1, kw: 'ads meta campaign spend' }),
      T('Cash forecast', 'Next 3 months', 'chart', 'rep:forecast', { p: 1, kw: 'forecast future cash next months' }),
      T('Investor view', 'Ownership and capital', 'chart', 'rep:investor', { p: 1, kw: 'investor ownership capital' }),
      T('Profit per tee', 'Oversized, Regular fit, Hoodie', 'tag', 'rep:profit', { p: 1, kw: 'profit per tee margin oversized regular hoodie' }),
      T('Best sellers', 'What sells most', 'star', 'rep:demand', { kw: 'best seller top demand popular' }),
    ].filter(seeTile).map((t) => ({ ...t, room: ROOM_NAME[t.to.startsWith('rep:') ? (P ? 'hisaab' : 'team') : t.to === 'more:hr' ? 'team' : 'counter'] || 'Aaj', rk: 'x' }));
    if (P) { // partner names find their share: "Jigar ka hisaab"
      const names = (state.members || []).map((m) => (m.name || '').toLowerCase()).join(' ');
      list.forEach((t) => { if (t.to === 'more:partners') t.kw = `${t.kw} ${names}`; });
    }
    return [...list, ...extra];
  }
  function rankFeatures(groups) {
    const real = groups.filter((g) => !SIZE_WORDS.has(g[0]) && !/^\d+$/.test(g[0]));
    if (!real.length) return [];
    return featureIndex().map((t) => {
      // match on the name, its keywords and its room (not the description, which caused false hits)
      const words = `${t.label} ${t.kw || ''} ${t.room}`.toLowerCase().split(/[^a-z0-9&]+/).filter(Boolean);
      const lab = t.label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      let hit = 0, score = 0;
      real.forEach((g) => { if (g.some((k) => wordHit(k, words))) { hit++; score += g.some((k) => wordHit(k, lab)) ? 6 : 2; } });
      return { t, hit, score: hit * 20 + score + (lab[0] && real[0].some((k) => lab[0].startsWith(k)) ? 5 : 0) };
    }).filter((x) => x.hit && x.hit >= Math.ceil(real.length / 2))
      .sort((x, y) => y.score - x.score).slice(0, 6);
  }

  async function openSearch(opts = {}) {
    const body = panel(`
      <div class="gs-bar"><span class="gs-ico">${ICON.search}</span><input id="gsIn" type="search" enterkeyhint="search" autocomplete="off"
        placeholder="Feature, order no, name, phone, tee…" aria-label="Search everything">
        ${SR ? `<button class="gs-mic" id="gsMic" aria-label="Speak">${svgI('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', 2)}</button>` : ''}</div>
      <div id="gsOut"></div>`);
    const input = body.querySelector('#gsIn'); const out = body.querySelector('#gsOut');
    const tries = isPartner() ? ['QR tag', 'Jigar ka hisaab', 'payslip', 'PO WhatsApp', 'aaj ki sale', 'black XL'] : ['QR tag', 'check in', 'chhutti', 'expense', 'aaj ki sale', 'black XL'];
    const idle = () => { out.innerHTML = `<p class="hint gs-hint">Find any feature, order, customer, tee or vendor. English or Hinglish, small spelling mistakes are fine.</p>
      <div class="gs-tries">${tries.map((x) => `<button data-try="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
      out.querySelectorAll('[data-try]').forEach((b) => { b.onclick = () => { input.value = b.dataset.try; run(); }; }); };
    idle();
    if (!opts.voice) setTimeout(() => input.focus(), 60);
    if (!state.stock || !state.stock.length) loadStock().catch(() => {});
    let timer = 0; let seq = 0;
    const like = (t) => `%${t.replace(/[%_,()*]/g, ' ').trim()}%`;
    const run = async () => {
      const raw = input.value.trim(); const my = ++seq;
      if (raw.length < 2) { idle(); return; }
      const toks = tokensOf(raw);
      const feats = rankFeatures(groupsOf(raw));
      const featHtml = feats.length ? `<div class="gs-sec"><div class="gs-h">Go to<span>${feats.length}</span></div>${feats.map((x, i) => `
        <button class="gs-row gs-feat${i === 0 ? ' best' : ''}" data-f="${i}"><span class="mt-ico">${svgI(MI[x.t.icon] || MI.chart)}</span><span class="work-main"><b>${esc(x.t.label)}</b><small>${esc(x.t.room)} · ${esc(x.t.hint)}</small></span></button>`).join('')}</div>` : '';
      out.innerHTML = `${featHtml}<div id="gsData"><div class="empty loading">Searching…</div></div>`;
      const wireFeats = () => out.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { closePanel(); openTile(feats[Number(b.dataset.f)].t); }; });
      wireFeats();
      // data search: digits → order no / phone; words → longest word for names
      const raw0 = raw.toLowerCase();
      const digits = raw.replace(/\D/g, '');
      const words = raw0.split(/\s+/).filter((w) => w.length >= 2 && !FILLER.has(w) && !SIZE_WORDS.has(w) && !/^\d+$/.test(w));
      const key = digits.length >= 3 && !words.length ? digits : (words.sort((x, y) => y.length - x.length)[0] || raw0);
      const L = like(key);
      const ph = digits.length >= 4 ? `,customer_phone.ilike.%${digits}%` : '';
      const safe = (p) => p.catch(() => []);
      const [orders, customers, vendors, visits] = await Promise.all([
        safe(q(sb.from('order_board').select('id,order_no,customer_name,customer_phone,total,status,created_at,pieces')
          .or(`order_no.ilike.${L},customer_name.ilike.${L},tracking_no.ilike.${L}${ph}`).order('created_at', { ascending: false }).limit(8))),
        safe(q(sb.from('customer_board').select('name,phone,orders,spend,last_order')
          .or(`name.ilike.${L}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ''}`).order('spend', { ascending: false, nullsFirst: false }).limit(6))),
        safe(q(sb.from('vendors').select('*').or(`name.ilike.${L},city.ilike.${L},code.ilike.${L}`).limit(6))),
        isPartner() ? safe(q(sb.from('vendor_visits').select('*').or(`name.ilike.${L},city.ilike.${L},contact_person.ilike.${L}`).order('visited_on', { ascending: false }).limit(6))) : [],
      ]);
      if (my !== seq) return;
      // tees: every word must match the tee (name, code, colour, fit) and size words pick the sizes
      const sizeToks = raw0.split(/\s+/).filter((w) => SIZE_WORDS.has(w)).map((w) => w.toUpperCase().replace(/^2XL$/, 'XXL'));
      const teeToks = toks.filter((w) => !SIZE_WORDS.has(w) && !FILLER.has(w) && !['tee', 'stock', 'qr', 'tag', 'price'].includes(w));
      const fitWord = (v) => fitLabel(v.fit).toLowerCase();
      const byProduct = new Map();
      (state.stock || []).filter((v) => v.product_active !== false).forEach((v) => {
        const hay = `${v.product_name} ${v.sku || ''} ${v.colour || ''} ${fitWord(v)} ${v.category || ''}`.toLowerCase();
        const hayW = hay.split(/[^a-z0-9]+/).filter(Boolean);
        if (teeToks.length && !teeToks.every((k) => hay.includes(k) || wordHit(k, hayW))) return;
        if (!teeToks.length && !sizeToks.length) return;
        if (sizeToks.length && !sizeToks.includes(String(v.size).toUpperCase())) return;
        const g = byProduct.get(v.product_id) || { v, pcs: 0, sizes: [] };
        g.pcs += Math.max(0, Number(v.stock) || 0); g.sizes.push(`${v.colour ? `${v.colour} ` : ''}${v.size}: ${Math.max(0, Number(v.stock) || 0)}`);
        byProduct.set(v.product_id, g);
      });
      const tees = [...byProduct.values()].slice(0, 8);
      const sec = (title, n, html) => (n ? `<div class="gs-sec"><div class="gs-h">${title}<span>${n}</span></div>${html}</div>` : '');
      const row = (attr, main, sub, side = '') => `<button class="gs-row" ${attr}><span class="work-main"><b>${main}</b><small>${sub}</small></span>${side ? `<span class="gs-side">${side}</span>` : ''}</button>`;
      const html = [
        sec('Orders', orders.length, orders.map((o) => row(`data-o="${o.id}"`, `${esc(o.order_no)} · ${esc(o.customer_name || 'Walk-in')}`,
          `${esc(day(o.created_at))} · ${o.pieces} pc${o.customer_phone ? ` · ${esc(o.customer_phone)}` : ''}`, `${esc(inr(o.total))}<small>${esc(o.status)}</small>`)).join('')),
        sec('Tees', tees.length, tees.map((g) => row(`data-p="${g.v.product_id}"`, esc(g.v.product_name),
          `${esc(fitLabel(g.v.fit))}${sizeToks.length ? ` · ${esc(g.sizes.slice(0, 4).join(', '))}` : g.v.sku ? ` · ${esc(g.v.sku)}` : ''}`, `${g.pcs} pcs<small>${esc(inr(g.v.price))}</small>`)).join('')),
        sec('Customers', customers.length, customers.map((c) => row(`data-c="${esc(c.phone || c.name)}"`, esc(c.name || 'No name'),
          `${esc(c.phone || '')} · ${c.orders} order${c.orders === 1 ? '' : 's'}`, `${esc(inr(c.spend))}<small>see orders</small>`)).join('')),
        sec('Vendors', vendors.length, vendors.map((v) => row(`data-v="${v.id}"`, esc(v.name), `${esc(v.code || '')}${v.city ? ` · ${esc(v.city)}` : ''}${v.phone ? ` · ${esc(v.phone)}` : ''}`)).join('')),
        sec('Vendor visits', visits.length, visits.map((r) => row(`data-vv="${r.id}"`, esc(r.name), `${esc(r.city)} · ${esc(day(r.visited_on))}${r.kind ? ` · ${esc(r.kind)}` : ''}`,
          r.verdict ? esc(VERDICT[r.verdict][0]) : '')).join('')),
      ].join('');
      const dataEl = out.querySelector('#gsData');
      dataEl.innerHTML = html || (feats.length ? '' : `<div class="empty">Nothing found for “${esc(raw)}”. Try one word, an order number or a phone number.</div>`);
      out.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { closePanel(); openOrder(Number(b.dataset.o)); }; });
      out.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { input.value = b.dataset.c; run(); }; });
      out.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { closePanel(); state.dailySub = 'stock'; state.tab = 'daily'; state.view = null; render(); setTimeout(() => openProductForm(Number(b.dataset.p)), 300); }; });
      out.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { const v = vendors.find((x) => x.id === Number(b.dataset.v)); closePanel(); if (isPartner() || v.created_by === state.me.id) vendorForm(v, () => {}); else { state.poTab = 'vendors'; go('more', 'po'); } }; });
      out.querySelectorAll('[data-vv]').forEach((b) => { b.onclick = () => { const r = visits.find((x) => x.id === Number(b.dataset.vv)); closePanel(); openVisit(r, () => { if (state.view === 'visits') render(); }); }; });
    };
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 220); };
    input.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(timer); run(); input.blur(); } };
    // voice: Chrome on Android/desktop; hidden where the phone's browser cannot listen
    const mic = body.querySelector('#gsMic');
    const listen = () => {
      if (!SR) return;
      const rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 1;
      mic.classList.add('on'); input.placeholder = 'Listening… say it in English or Hinglish';
      rec.onresult = (e) => { input.value = [...e.results].map((r) => r[0].transcript).join(' '); if (e.results[e.results.length - 1].isFinal) run(); };
      rec.onerror = () => { toast('Could not hear. Type instead, or allow the microphone.', true); };
      rec.onend = () => { mic.classList.remove('on'); input.placeholder = 'Feature, order no, name, phone, tee…'; };
      try { rec.start(); } catch (_) { mic.classList.remove('on'); }
    };
    if (mic) mic.onclick = listen;
    if (opts.voice) listen();
  }

  // ================================================================ shell
  // Bottom bar: Home · Store (HQ, Stock, Orders) · Finance (Sales, Finance; partners) · Reports · More
  const ALL_TABS = [['home', 'Home'], ['daily', 'Store'], ['finance', 'Finance'], ['reports', 'Reports'], ['more', 'More']];
  // "+ Bill" only where billing happens: Home and Daily
  const BILL_TABS = ['home', 'daily'];
  // screens that now live inside Daily or Finance
  const DAILY_SUBS = () => [['store', 'HQ'], ['stock', 'Stock'], ['orders', 'Orders'], ...(isPartner() ? [] : [['sales', 'Sales']])];
  const tabsFor = () => ALL_TABS.filter(([k]) => k !== 'finance' || isPartner());

  function render() {
    $app.innerHTML = `
      <div class="shell">
        <header class="top">
          <div class="brand brand-full"><img class="brand-logo" src="${BR}logo-white.png" alt="SINDIICAT"><small class="team-tag">Team</small></div>
          <button class="ask-pill" id="gsBtn" aria-label="Search anything"><span class="ask-ico">${ICON.search}</span><span class="ask-t">Search…</span>${SR ? `<span class="ask-mic">${svgI('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', 2)}</span>` : ''}</button>
          <div class="top-right">

            <button class="bell" id="bell" aria-label="Alerts">${ICON.bell}<span class="badge" id="bellBadge" hidden></span></button>
            <button class="me-chip" id="me" title="Sign out">${esc(state.me.name.split(' ')[0])}</button>
          </div>
          ${isPartner() ? '<button class="appr-bar" id="apprBar" hidden></button>' : ''}
        </header>
        <main id="view"><div class="empty loading">Loading…</div></main>
      </div>
      ${BILL_TABS.includes(state.tab) && !state.view ? '<button class="fab" id="fabBill" aria-label="New bill">+ Bill</button>' : ''}
      <nav class="tabs">${tabsFor().map(([k, label]) => `
        <button data-tab="${k}" class="${state.tab === k || (k === 'daily' && state.tab === 'sell') ? 'on' : ''}" aria-label="${label}">
          <span class="ico">${ICON[k === 'daily' ? 'store' : k]}</span>${label}${k === 'daily' || k === 'more' ? `<span class="badge" id="badge-${k}" hidden></span>` : ''}</button>`).join('')}
      </nav>`;
    document.getElementById('bell').onclick = openNotifs;
    document.getElementById('gsBtn').onclick = (e) => openSearch({ voice: !!(e.target.closest && e.target.closest('.ask-mic')) });
    const fab = document.getElementById('fabBill'); if (fab) fab.onclick = () => go('sell');
    document.getElementById('me').onclick = async () => {
      const dz = window.ZSDust;
      if (dz) setTimeout(() => { const b = document.getElementById('dustTog'); if (b) b.onclick = () => { dz.set(!dz.on()); b.textContent = `Neon dust: ${dz.on() ? 'On' : 'Off'}`; b.classList.toggle('on', dz.on()); }; }, 50);
      const ok = await ask({ title: 'Sign out?', html: `<p class="muted">Signed in as ${esc(state.me.name)} (${esc(state.me.role)}).</p>${dz ? `<p class="muted" style="margin-top:14px">Background on this phone</p><button type="button" class="btn small outline dust-tog ${dz.on() ? 'on' : ''}" id="dustTog">Neon dust: ${dz.on() ? 'On' : 'Off'}</button>` : ''}`, ok: 'Sign out', okClass: 'bad' });
      if (ok) sb.auth.signOut();
    };
    document.querySelectorAll('nav.tabs button').forEach((b) => {
      b.onclick = () => { state.tab = b.dataset.tab; state.view = null; render(); window.scrollTo(0, 0); };
    });
    updateBell();
    const view = document.getElementById('view');
    const fn = state.tab === 'more' && state.view ? VIEWS[state.view] : VIEWS[state.tab];
    (fn || VIEWS.home)(view).catch((e) => { view.innerHTML = `<div class="card warnbox">Something went wrong: ${esc(errText(e))}</div>`; });
    updateBadges();
  }
  function go(tab, view = null) {
    if (DAILY_SUBS().some(([k]) => k === tab)) { state.dailySub = tab; tab = 'daily'; }
    else if (tab === 'sales') { state.finSub = 'sales'; tab = 'finance'; }
    else if (tab === 'finance' && !view && state.finSub !== 'sales') state.finSub = 'finance';
    state.tab = tab; state.view = view; closePanel(); render(); window.scrollTo(0, 0);
  }

  async function updateBadges() {
    try {
      const [orders, svc, reqs] = await Promise.all([
        q(sb.from('orders').select('id,status,payment_method,payment_status').in('status', ['placed', 'confirmed', 'packed'])),
        q(sb.from('service_requests').select('id').in('status', ['open', 'approved'])),
        isPartner() ? q(sb.from('request_board').select('id,type,voters').eq('status', 'pending')) : Promise.resolve([]),
      ]);
      const act = orders.filter((o) => !(o.payment_method === 'online' && o.payment_status === 'pending')).length;
      const myApprovals = reqs.filter((r) => !(r.voters || []).some((v) => v.member_id === state.me.id)).length;
      const set = (id, n) => { const b = document.getElementById(id); if (b) { b.textContent = n; b.hidden = !n; } };
      set('badge-daily', act);
      set('badge-more', svc.length + myApprovals);
      // partners: bar on top of every screen while approvals wait for them
      const bar = document.getElementById('apprBar');
      if (bar) {
        const mine = reqs.filter((r) => !(r.voters || []).some((v) => v.member_id === state.me.id));
        const kinds = {}; mine.forEach((r) => { const k = TYPE[r.type] || 'Other'; kinds[k] = (kinds[k] || 0) + 1; });
        const what = Object.entries(kinds).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${n} ${k.toLowerCase()}${n > 1 && !/s$/.test(k) ? 's' : ''}`).join(' · ');
        bar.hidden = !mine.length || state.view === 'approvals';
        bar.innerHTML = `<span class="ab-n">${mine.length}</span><span class="ab-t"><b>${mine.length === 1 ? 'Approval' : 'Approvals'} waiting for you</b><small>${esc(what)}</small></span><span class="ab-go">Open ›</span>`;
        bar.onclick = () => go('more', 'approvals');
      }
      state.counts = { act, svc: svc.length, approvals: myApprovals };
    } catch (_) { /* badges are optional */ }
  }

  // ================================================================ HOME
  const VIEWS = {};
  const MILESTONES = [10000, 25000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000];

  VIEWS.home = async (view) => {
    const since = new Date(Date.now() - 13 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const emp = state.me.role === 'employee';
    const P = isPartner();
    const m0 = monthKey();
    const none = Promise.resolve(null);
    const safe = (p) => p.catch(() => null);
    const [daily, active, svc, summary, reqs, att, pv, leaves, targets, pos, months, mstat, monthOrders, myToday, blanks, pol, held, tDay, tWeek, bills] = await Promise.all([
      q(sb.from('sales_daily').select('*').gte('day', since)),
      q(sb.from('orders').select('id,status,payment_method,payment_status').in('status', ['placed', 'confirmed', 'packed'])),
      q(sb.from('service_requests').select('id,status').in('status', ['open', 'approved'])),
      P ? safe(q(sb.from('business_summary').select('*').single())) : none,
      P ? q(sb.from('request_board').select('id,voters').eq('status', 'pending')) : Promise.resolve([]),
      emp ? safe(q(sb.from('attendance').select('*').eq('member_id', state.me.id).eq('day', todayKey()))) : none,
      safe(q(sb.rpc('cash_day_preview', { p_day: null }))),
      P ? safe(q(sb.from('leave_requests').select('id').eq('status', 'pending'))) : none,
      safe(q(sb.rpc('target_progress', { p_month: m0 }))),
      P ? safe(q(sb.from('partner_positions').select('*'))) : none,
      P ? safe(q(sb.from('monthly_report').select('*').order('month', { ascending: false }).limit(6))) : none,
      P ? safe(q(sb.from('month_status').select('*'))) : none,
      safe(q(sb.from('order_board').select('channel,total,shipping,pieces,status,payment_method,payment_status,sold_by,sold_by_name,created_at')
        .gte('created_at', istStart(m0)).not('status', 'in', '(cancelled,rto,returned)'))),
      safe(q(sb.from('order_board').select('total,shipping,pieces,status,channel').eq('sold_by', state.me.id).gte('created_at', istStart(todayKey())).not('status', 'in', '(cancelled,rto,returned)'))),
      safe(q(sb.from('blank_stock').select('*'))),
      emp ? safe(q(sb.rpc('hr_policy'))) : none,
      P ? safe(q(sb.from('cash_with_partners').select('*'))) : none,
      safe(q(sb.rpc('target_now', { p_period: 'day' }))),
      safe(q(sb.rpc('target_now', { p_period: 'week' }))),
      P ? safe(q(sb.rpc('monthly_bill_board', { p_month: null }))) : none,
    ]);
    const billsDue = (bills || []).filter((b) => b.active && (b.status === 'overdue' || b.status === 'due_soon'));
    const t = daily.find((d) => d.day === todayKey()) || { orders: 0, value: 0, pieces: 0 };
    const ready = active.filter((o) => !(o.payment_method === 'online' && o.payment_status === 'pending'));
    const count = (s) => ready.filter((o) => o.status === s).length;
    const lim = num(state.settings.low_stock_alert) || 5;
    const low = state.stock.filter((s) => s.active && s.published && s.stock <= lim && !s.is_preorder);
    const lowBlanks = (blanks || []).filter((b) => b.qty <= lim);
    const myApprovals = reqs.filter((r) => !(r.voters || []).some((v) => v.member_id === state.me.id)).length;
    const hour = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
    const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const a = att && att[0];
    const paidOrders = (monthOrders || []).filter((o) => !(o.payment_method === 'online' && o.payment_status === 'pending'));

    const actions = [
      [emp && !a ? 1 : 0, 'cyan', 'Check in for today', 'Selfie + time, takes 5 seconds', () => window.scrollTo(0, 0)],
      [pv && !pv.closed && hour >= 20 ? 1 : 0, 'pink', "Close today's cash", 'Count the drawer and add a photo', () => go('store')],
      [(leaves || []).length, 'pink', 'leave requests', 'Mahendra is waiting for an answer', () => go('more', 'hr')],
      [count('placed'), 'lime', 'to confirm', 'New orders waiting', () => go('orders', null, (state.orderFilter = 'placed'))],
      [count('confirmed'), 'lime', 'to pack', 'Confirmed, not packed yet', () => go('orders', null, (state.orderFilter = 'confirmed'))],
      [count('packed'), 'cyan', 'to ship', 'Packed, hand to courier', () => go('orders', null, (state.orderFilter = 'packed'))],
      [svc.length, 'pink', 'exchange / return requests', 'Customers waiting for a reply', () => go('more', 'returns')],
      [myApprovals, 'pink', 'approvals need you', 'Nothing moves until partners approve', () => go('more', 'approvals')],
      [billsDue.length, 'pink', billsDue.length === 1 ? 'monthly bill to pay' : 'monthly bills to pay', billsDue.map((b) => b.name).slice(0, 3).join(', '), () => go('more', 'bills')],
      [low.length, 'pink', 'printed sizes running low', `At or below ${lim} pieces`, () => go('stock')],
      [lowBlanks.length, 'pink', 'blank tee sizes running low', 'Order plain tees before printing', () => go('stock')],
    ].filter((x) => x[0] > 0);

    // 14-day bars
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const k = new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      const d = daily.find((x) => x.day === k);
      days.push({ k, v: d ? Number(d.value) : 0 });
    }
    const max = Math.max(1, ...days.map((d) => d.v));
    const total14 = days.reduce((s, d) => s + d.v, 0);

    // monthly milestone + team targets
    const biz = (targets || []).find((x) => !x.member_id) || { target_pcs: 0, target_amount: 0, pcs: 0, amount: 0, orders: 0 };
    const people = (targets || []).filter((x) => x.member_id).sort((x, y) => Number(y.pcs) - Number(x.pcs) || Number(y.amount) - Number(x.amount));
    const lastDay = new Date(new Date(`${m0}T00:00:00`).getFullYear(), new Date(`${m0}T00:00:00`).getMonth() + 1, 0).getDate();
    const dayNo = Number(todayKey().slice(8, 10));
    const pace = (got, target) => (target ? Math.round((got / target) * 100) : 0);
    const meter = (got, target, money) => `<div class="tgt"><div class="row"><span>${money ? esc(inr(got)) : `${got} pcs`}${target ? ` <span class="muted">of ${money ? esc(inr(target)) : `${target} pcs`}</span>` : ''}</span>
      <b class="${pace(got, target) >= 100 ? 'pos' : ''}">${target ? `${pace(got, target)}%` : '—'}</b></div>
      <div class="meter"><span style="width:${Math.min(100, pace(got, target))}%"></span><i style="left:${(dayNo / lastDay) * 100}%" title="Where you should be today"></i></div></div>`;
    const hit = biz.target_pcs && biz.pcs >= biz.target_pcs;
    if (hit && !store.get(`zs_hit_${m0}`, false)) { store.set(`zs_hit_${m0}`, true); setTimeout(() => C.moment({ title: 'Monthly target smashed!', sub: `${biz.pcs} pieces sold this month`, big: true, kind: 'milestone' }), 600); }
    const milestoneCard = `<div class="card milestone">
        <div class="row"><b>${esc(monthName(m0))} milestone</b><span class="muted">day ${dayNo} of ${lastDay}</span></div>
        ${meter(Number(biz.pcs), Number(biz.target_pcs), false)}${meter(Number(biz.amount), Number(biz.target_amount), true)}
        ${!biz.target_pcs && !biz.target_amount ? `<div class="hint">No target set for this month yet.${P ? '' : ' Partners set it.'}</div>` : ''}
        ${P ? '<button class="btn small outline" id="setTargets" style="margin-top:10px">Set targets</button>' : ''}</div>`;
    const leaderboard = people.length ? `<div class="card">${people.map((p, i) => `<div class="lb-row${p.member_id === state.me.id ? ' me' : ''}">
        <span class="lb-rank">${i + 1}</span><span class="lb-name">${esc(p.name)}<small>${p.orders} orders · ${esc(inr(p.amount))}</small></span>
        <span class="lb-bar"><span style="width:${p.target_pcs ? Math.min(100, pace(p.pcs, p.target_pcs)) : 0}%"></span></span>
        <b>${p.pcs}${p.target_pcs ? `<small>/${p.target_pcs}</small>` : ''}</b></div>`).join('')}
        ${(() => { const others = paidOrders.filter((o) => !o.sold_by && o.sold_by_name); return others.length ? `<div class="muted" style="margin-top:8px">Others: ${[...new Set(others.map((o) => o.sold_by_name))].map(esc).join(', ')}</div>` : ''; })()}</div>` : '';

    // where sales came from this month
    const ch = {};
    paidOrders.forEach((o) => { ch[o.channel] = ch[o.channel] || { n: 0, v: 0, pcs: 0 }; ch[o.channel].n++; ch[o.channel].v += Number(o.total) - Number(o.shipping); ch[o.channel].pcs += Number(o.pieces); });
    const chRows = Object.entries(ch).sort((x, y) => y[1].v - x[1].v);
    const chMax = Math.max(1, ...chRows.map((r) => r[1].v));
    const channelCard = chRows.length ? `<div class="card hbars">${chRows.map(([k, r]) => `<div class="hbar"><span class="l">${esc(CHANNEL[k] || k)}</span>
        <span class="b"><i style="width:${(r.v / chMax) * 100}%"></i></span><span class="v">${esc(inr(r.v))} · ${r.pcs}</span></div>`).join('')}</div>` : '<div class="empty">No sales yet this month.</div>';

    // my share (full partner finance lives in the Finance tab)
    const mine_ = (pos || []).find((p) => p.partner_id === state.me.id);
    const partnerCards = mine_ ? `<div class="card pcard me"><div class="row"><b>My share</b><button class="linkish" data-goto="finance">Finance ›</button></div>
        <div class="row"><span class="muted">I invested</span><span class="amt">${esc(inr(mine_.capital))}</span></div>
        <div class="row"><span class="muted">My profit / loss (${esc(pct(mine_.result_share))})</span>${signed(mine_.result_amount)}</div>
        <div class="row"><span class="muted">If settled today</span>${signed(mine_.settlement_balance)}</div></div>` : '';

    // last 6 month closings
    const closings = (months || []).map((m) => ({ ...m, st: (mstat || []).find((x) => x.month === m.month) }));
    const closingCard = closings.length ? `<div class="card table-wrap"><table><thead><tr><th>Month</th><th class="r">Sales</th><th class="r">Spent</th><th class="r">Net</th><th class="r">Closing</th></tr></thead><tbody>
        ${closings.map((m) => `<tr><td>${esc(shortMonth(m.month))} ${m.st && m.st.locked ? gi('lock') : ''}<div class="muted">${m.orders} orders · ${m.pieces} pcs</div></td><td class="r">${esc(inr(Number(m.sales) - Number(m.refunds)))}</td>
          <td class="r">${esc(inr(m.expenses))}</td><td class="r">${signed(m.net_result)}</td><td class="r">${m.st ? esc(inr(m.st.closing_balance)) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '';

    const cashCard = pv && P ? `<div class="card cash-hero small-hero"><div class="row"><div><div class="k">Cash at the store now</div><div class="v">${esc(inr(pv.expected))}</div></div>
        ${pv.closed ? '<span class="pill approved">Closed ✓</span>' : '<button class="btn small" data-hand>I collected cash</button>'}</div>
        <div class="cash-flow"><span>Opening ${esc(inr(pv.opening))}</span><span class="pos">+ cash sales ${esc(inr(pv.cash_sales))}</span><span class="neg">− handed to partners ${esc(inr(pv.handed_over))}</span></div>
        <button class="linkish" id="toCash" style="margin-top:8px">Store cash details ›</button></div>`
      : emp ? `<div class="card cash-hero small-hero"><div class="row"><div><b>Store cash</b><div class="muted">Handing cash to a partner? Record it here.</div></div>
        ${pv && pv.closed ? '<span class="pill approved">Closed ✓</span>' : '<button class="btn small" data-hand>Hand over</button>'}</div>
        <button class="linkish" id="toCash" style="margin-top:8px">Close the day ›</button></div>` : '';

    const mine = myToday || [];
    const mineCard = `<div class="today" style="grid-template-columns:1fr 1fr 1fr">
        <div class="stat"><div class="k">I sold today</div><div class="v">${mine.reduce((s2, o) => s2 + Number(o.pieces), 0)} pcs</div></div>
        <div class="stat"><div class="k">Value</div><div class="v">${esc(inr(mine.reduce((s2, o) => s2 + Number(o.total) - Number(o.shipping), 0)))}</div></div>
        <div class="stat"><div class="k">Bills</div><div class="v">${mine.length}</div></div></div>`;
    const me = people.find((p) => p.member_id === state.me.id);

    // ---------- extra data: Mahendra's work list, partners' money due
    const [packList, openPOs, codRoad, pays] = await Promise.all([
      !P ? safe(q(sb.from('order_board').select('id,order_no,customer_name,items,status,payment_method,payment_status,created_at,pieces,channel')
        .in('status', ['placed', 'confirmed', 'packed']).order('created_at', { ascending: true }).limit(40))) : none,
      P ? safe(q(sb.from('po_board').select('id,po_no,vendor,grand_total,status').in('status', ['approved', 'sent', 'partly_received']))) : none,
      P ? safe(q(sb.from('order_board').select('total').eq('payment_method', 'cod').eq('status', 'shipped'))) : none,
      P ? safe(q(sb.from('employee_pay').select('monthly_salary'))) : none,
    ]);
    const dateLine = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
    const newBill = '<button class="btn block" data-goto="sell" style="margin:14px 0 6px">+ New bill</button>';
    const doNext = (list) => (list.length ? `<div class="action-list">${list.map(([n, c, t1, t2]) => `
        <button class="action ${c}" data-a="${actions.findIndex((x) => x[2] === t1)}"><span class="n">${n}</span><span class="t"><b>${t1}</b><span>${t2}</span></span><span class="go">›</span></button>`).join('')}</div>`
      : '<div class="all-clear"><b>All clear</b>Nothing waiting. Go make some content.</div>');
    const targetCard = (() => { const html = `
      ${(() => {
        const d = (tDay || []).find((x) => !x.member_id) || {};
        const w = (tWeek || []).find((x) => !x.member_id) || {};
        const dp = Number(d.target_pcs) || (biz.target_pcs ? Math.ceil(biz.target_pcs / lastDay) : 0);
        const da = Number(d.target_amount) || (biz.target_amount ? Math.ceil(biz.target_amount / lastDay) : 0);
        const people = (tDay || []).filter((x) => x.member_id && (Number(x.target_pcs) || Number(x.target_amount)));
        if (!dp && !da && !w.target_pcs && !people.length) return P ? '<div class="card"><div class="row"><b>No daily target yet</b><button class="linkish" data-more2="targets">Set targets ›</button></div></div>' : '';
        return `<div class="card"><div class="row"><b>Today's target</b>${P ? '<button class="linkish" data-more2="targets">Edit ›</button>' : ''}</div>
          ${dp ? meter(Number(t.pieces), dp, false) : ''}${da ? meter(Number(t.value), da, true) : ''}
          ${w.target_pcs || w.target_amount ? `<div class="muted" style="margin-top:10px">This week</div>${w.target_pcs ? meter(Number(w.pcs), Number(w.target_pcs), false) : ''}${w.target_amount ? meter(Number(w.amount), Number(w.target_amount), true) : ''}` : ''}
          ${people.length ? `<div class="muted" style="margin-top:10px">Each person today</div>${people.map((x) => `<div class="lb-row${x.member_id === state.me.id ? ' me' : ''}" style="grid-template-columns:1fr 70px auto"><span class="lb-name">${esc(x.name)}<small>${esc(inr(x.amount))}${Number(x.target_amount) ? ` of ${esc(inr(x.target_amount))}` : ''}</small></span>
            <span class="lb-bar"><span style="width:${x.target_pcs ? Math.min(100, (x.pcs / x.target_pcs) * 100) : 0}%"></span></span><b>${x.pcs}${x.target_pcs ? `<small>/${x.target_pcs}</small>` : ''}</b></div>`).join('')}` : ''}</div>`;
      })()}
`; return html; })();

    if (!P) {
      // ================= WORK HOME (Mahendra): today's jobs first
      const work = (packList || []).filter((o) => !(o.payment_method === 'online' && o.payment_status === 'pending'));
      const STEP = { placed: ['Confirm', 'lime'], confirmed: ['Pack', 'lime'], packed: ['Ship', 'cyan'] };
      const itemsTxt = (o) => (o.items || []).map((i) => `${i.qty}× ${i.name}${i.variant ? ` · ${i.variant}` : ''}`).join(', ');
      const lowRows = [
        ...low.sort((x, y) => x.stock - y.stock).map((s) => ({ n: s.stock, t: s.product_name, d: `${s.colour || ''} · ${s.size}${s.fit && s.fit !== 'oversized' ? ` · ${fitLabel(s.fit)}` : ''}`, k: 'Printed' })),
        ...lowBlanks.sort((x, y) => x.qty - y.qty).map((b) => ({ n: b.qty, t: `Blank ${b.fit_label || 'tee'}`, d: `${b.colour} · ${b.size}`, k: 'Blank' })),
      ];
      const otherJobs = actions.filter((x) => !['to confirm', 'to pack', 'to ship', 'printed sizes running low', 'blank tee sizes running low'].includes(x[2]));
      view.innerHTML = `
        <h1>${hello}, ${esc(state.me.name.split(' ')[0])}</h1>
        <p class="sub">${dateLine}</p>
        ${emp && pol ? `<div id="punchBox">${punchHtml(a, pol)}</div>` : ''}
        <h2>Today's work</h2>
        <div class="work-tiles">
          ${[['placed', 'To confirm'], ['confirmed', 'To pack'], ['packed', 'To ship']].map(([k, l]) => `
            <button class="work-tile ${count(k) ? 'hot' : ''}" data-of="${k}"><b>${count(k)}</b><span>${l}</span></button>`).join('')}
        </div>
        ${work.length ? `<div class="card work-list">${work.slice(0, 8).map((o) => `
          <button class="work-row" data-order="${o.id}">
            <span class="work-step ${STEP[o.status][1]}">${STEP[o.status][0]}</span>
            <span class="work-main"><b>${esc(o.order_no)} · ${esc(o.customer_name || 'Walk-in')}</b><small>${esc(itemsTxt(o))}</small></span>
            <span class="work-side">${o.payment_method === 'cod' ? '<span class="pill pending">COD</span>' : ''}<span class="muted">${o.pieces} pc</span></span>
          </button>`).join('')}
          ${work.length > 8 ? `<button class="linkish" data-goto="orders" style="margin-top:8px">See all ${work.length} orders ›</button>` : ''}</div>`
          : '<div class="all-clear"><b>No parcels waiting</b>Every order is packed and shipped.</div>'}
        ${otherJobs.length ? `<h2>Also waiting</h2>${doNext(otherJobs)}` : ''}
        <h2>Running low${lowRows.length ? ` · ${lowRows.length}` : ''}</h2>
        ${lowRows.length ? `<div class="card low-list">${lowRows.slice(0, 10).map((r) => `<div class="low-row"><span class="low-n ${r.n <= 0 ? 'out' : ''}">${r.n <= 0 ? 'Out' : r.n}</span>
            <span class="work-main"><b>${esc(r.t)}</b><small>${esc(r.d)} · ${r.k}</small></span></div>`).join('')}
          <button class="linkish" data-goto="stock" style="margin-top:8px">Open stock ›</button></div>`
          : `<div class="all-clear"><b>Stock looks fine</b>Nothing at or below ${lim} pieces.</div>`}
        ${newBill}
        ${emp ? `<h2>My sales</h2>${mineCard}${(() => { const md = (tDay || []).find((x) => x.member_id === state.me.id) || {}; const mw = (tWeek || []).find((x) => x.member_id === state.me.id) || {};
        return `<div class="card">${md.target_pcs || md.target_amount ? `<div class="muted">Today</div>${md.target_pcs ? meter(Number(md.pcs), Number(md.target_pcs), false) : ''}${md.target_amount ? meter(Number(md.amount), Number(md.target_amount), true) : ''}` : ''}
          ${mw.target_pcs ? `<div class="muted" style="margin-top:8px">This week</div>${meter(Number(mw.pcs), Number(mw.target_pcs), false)}` : ''}
          ${me ? `<div class="muted" style="margin-top:8px">${esc(monthName(m0))}</div>${meter(Number(me.pcs), Number(me.target_pcs), false)}` : ''}</div>`; })()}` : ''}
        ${cashCard}
        <h2>This month</h2>
        ${milestoneCard}
        ${people.length ? `<h2>Who's selling · ${esc(monthName(m0))}</h2>${leaderboard}` : ''}`;
      view.querySelectorAll('[data-of]').forEach((b) => { b.onclick = () => { state.orderFilter = b.dataset.of; go('orders'); }; });
      view.querySelectorAll('.work-row[data-order]').forEach((b) => { b.onclick = () => openOrder(Number(b.dataset.order)); });
    } else {
      // ================= MONEY HOME (partners): money first
      const net = (o) => Number(o.total) - Number(o.shipping);
      const monthSales = paidOrders.reduce((s2, o) => s2 + net(o), 0);
      const todays = paidOrders.filter((o) => o.created_at >= istStart(todayKey()));
      const tv = { value: todays.reduce((s2, o) => s2 + net(o), 0), orders: todays.length, pieces: todays.reduce((s2, o) => s2 + Number(o.pieces), 0) };
      const cur = (months || []).find((m) => String(m.month).slice(0, 7) === m0.slice(0, 7));
      const poDue = (openPOs || []).reduce((s2, x) => s2 + Number(x.grand_total || 0), 0);
      const codDue = (codRoad || []).reduce((s2, x) => s2 + Number(x.total || 0), 0);
      const salary = (pays || []).reduce((s2, x) => s2 + Number(x.monthly_salary || 0), 0);
      const holding = (held || []).filter((h) => Number(h.collected) > 0);
      const dueRow = (label, sub, amt, go2, cls = '') => `<button class="due-row" ${go2}><span class="work-main"><b>${label}</b><small>${sub}</small></span><span class="amt ${cls}">${esc(inr(amt))}</span><span class="go">›</span></button>`;
      view.innerHTML = `
        <h1>${hello}, ${esc(state.me.name.split(' ')[0])}</h1>
        <p class="sub">${dateLine}</p>
        <div class="money-hero">
          <div class="mh-main"><div class="k">Sold today</div><div class="v">${esc(inr(tv.value))}</div><div class="s">${tv.orders} orders · ${tv.pieces} pcs</div></div>
          <div class="mh-cell"><div class="k">${esc(monthName(m0))} sales</div><div class="v">${esc(inr(monthSales))}</div></div>
          <div class="mh-cell"><div class="k">${esc(monthName(m0))} profit</div><div class="v">${cur ? signed(cur.net_result) : '—'}</div></div>
          <div class="mh-cell wide"><div class="k">Money in the business (as per books)</div><div class="v">${summary ? esc(inr(summary.cash_balance)) : '—'}</div></div>
        </div>
        <h2>Money due</h2>
        <div class="card due-list">
          <div class="due-h">To pay</div>
          ${poDue ? dueRow('Vendors · open POs', `${(openPOs || []).length} PO${(openPOs || []).length === 1 ? '' : 's'} approved, not fully received`, poDue, 'data-go="po"', 'neg') : ''}
          ${salary ? dueRow('Salaries this month', 'Team monthly pay', salary, 'data-go="hr"', 'neg') : ''}
          ${!poDue && !salary ? '<div class="due-row static"><span class="work-main"><small>Nothing to pay right now</small></span></div>' : ''}
          <div class="due-h">Coming in</div>
          ${codDue ? dueRow('COD on the way', `${(codRoad || []).length} shipped parcel${(codRoad || []).length === 1 ? '' : 's'}, cash not collected yet`, codDue, 'data-goto="orders"', 'pos')
            : '<div class="due-row static"><span class="work-main"><small>No COD cash on the way</small></span></div>'}
          ${holding.length ? `<div class="due-h">Store cash partners have taken</div>${holding.map((h) => `<div class="due-row static"><span class="work-main"><b>${esc(h.name)}</b><small>${h.handovers} handover${h.handovers === 1 ? '' : 's'}</small></span><span class="amt">${esc(inr(h.collected))}</span></div>`).join('')}` : ''}
        </div>
        ${partnerCards}
        <h2>Do next</h2>
        ${doNext(actions)}
        ${targetCard}
        ${newBill}
        ${cashCard}
        <h2>This month</h2>
        ${milestoneCard}
        ${people.length ? `<h2>Who's selling · ${esc(monthName(m0))}</h2>${leaderboard}` : ''}
        <h2>Where sales came from</h2>${channelCard}
        <h2>Best sellers & demand</h2>
        <div id="demandBox"></div>
        <h2>Last 14 days</h2>
      <div class="card">
        <div class="row"><span class="muted">Sales</span><span class="amt">${esc(inr(total14))}</span></div>
        <div class="bars" aria-label="Daily sales for the last 14 days">${days.map((d, i) =>
          `<div class="${i === 13 ? 'today-bar' : d.v ? 'has' : ''}" style="height:${Math.max(4, (d.v / max) * 100)}%" title="${esc(day(d.k))}: ${esc(inr(d.v))}"></div>`).join('')}</div>
        <div class="bars-x"><span>${esc(new Date(days[0].k).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}</span><span>Today</span></div>
      </div>
        ${summary ? `<h2>Since the start</h2>
          <div class="grid">
            <div class="stat"><div class="k">Total sales</div><div class="v">${esc(inr(summary.total_sales))}</div></div>
            <div class="stat"><div class="k">Expenses</div><div class="v">${esc(inr(summary.total_expenses))}</div></div>
            <div class="stat" style="grid-column:1/-1"><div class="k">Profit / loss so far</div><div class="v">${signed(summary.business_result)}</div></div>
          </div>` : ''}
        ${closingCard ? `<h2>Last 6 months</h2>${closingCard}` : ''}
        <h2>All reports</h2><div class="chipset">${REPORTS.map(([k, l]) => `<button data-rep="${k}">${l}</button>`).join('')}<button data-go="production">Production</button><button data-go="hr">Team & HR</button><button data-go="influencers">Influencers</button><button data-go="coupons">Coupons</button></div>`;
      demandCard(view.querySelector('#demandBox'));
    }
    view.querySelectorAll('[data-a]').forEach((b) => { b.onclick = actions[Number(b.dataset.a)][4]; });
    view.querySelectorAll('[data-rep]').forEach((b) => { b.onclick = () => { state.report = b.dataset.rep; go('reports'); }; });
    view.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => go('more', b.dataset.go); });
    view.querySelectorAll('[data-goto]').forEach((b) => { b.onclick = () => go(b.dataset.goto); });
    view.querySelectorAll('[data-more2]').forEach((b) => { b.onclick = () => go('more', b.dataset.more2); });
    view.querySelectorAll('[data-hand]').forEach((b) => { b.onclick = () => cashHandover(() => VIEWS.home(view)); });
    const tc = view.querySelector('#toCash'); if (tc) tc.onclick = () => go('store');
    if (emp && pol) wirePunch(view.querySelector('#punchBox'), a, () => VIEWS.home(view));
    const st = view.querySelector('#setTargets'); if (st) st.onclick = () => go('more', 'targets');
  };

  function partnerFinanceHtml(pos, held) {
  let partnerCards = '';
  if (pos && pos.length) {
    const rule = state.settings.profit_rule;
    const split = state.settings.custom_split || {};
    const share = (p) => (rule === 'equal' ? 1 / pos.length : rule === 'investment' ? Number(p.investment_share || 0) : Number(split[p.partner_id] || 0) / 100);
    const netIn = pos.map((p) => ({ p, net: Number(p.capital) - Number(p.payouts) }));
    const total = netIn.reduce((s2, x) => s2 + x.net, 0);
    const diffs = netIn.map((x) => ({ name: x.p.name, d: Math.round(x.net - total * share(x.p)) }));
    const give = diffs.filter((x) => x.d < 0).map((x) => ({ ...x, d: -x.d })), get = diffs.filter((x) => x.d > 0).map((x) => ({ ...x }));
    const moves = [];
    for (const g of give) for (const r of get) { const amt = Math.min(g.d, r.d); if (amt > 0) { moves.push(`${esc(g.name.split(' ')[0])} → ${esc(r.name.split(' ')[0])}: <b>${esc(inr(amt))}</b>`); g.d -= amt; r.d -= amt; } }
    partnerCards = `<div class="partner-grid">${pos.map((p) => `<div class="card pcard${p.partner_id === state.me.id ? ' me' : ''}">
        <b>${esc(p.name)}</b>
        <div class="row"><span class="muted">Invested</span><span class="amt">${esc(inr(p.capital))}</span></div>
        ${Number(p.payouts) ? `<div class="row"><span class="muted">Taken out</span><span class="amt">${esc(inr(p.payouts))}</span></div>` : ''}
        ${(() => { const h = (held || []).find((x) => x.partner_id === p.partner_id); return h && Number(h.collected) ? `<div class="row"><span class="muted">Store cash collected</span><span class="amt">${esc(inr(h.collected))}</span></div>` : ''; })()}
        <div class="row"><span class="muted">Profit / loss (${esc(pct(p.result_share))})</span>${signed(p.result_amount)}</div>
        <div class="row" style="border-top:1px solid var(--line);padding-top:6px;margin-top:6px"><span class="muted">If settled today</span>${signed(p.settlement_balance)}</div></div>`).join('')}</div>
      <div class="card settle"><b>To make every partner equal (${esc(RULE[rule] || rule)})</b>
        ${moves.length ? `<div class="settle-list">${moves.map((m) => `<div>${m}</div>`).join('')}</div><div class="hint">Pay each other directly. When a partner pays the business instead, record it as Capital in.</div>`
          : '<div class="muted" style="margin-top:6px">Everyone has put in their fair share. Nothing to settle ✓</div>'}</div>`;
  }
  return partnerCards;
}

  async function targetsDialog(rows, done) {
    const team = state.members.filter((m) => m.active);
    const cur = (id) => rows.find((r) => (r.member_id || null) === id) || {};
    const v = await ask({ title: `Targets · ${monthName(monthKey())}`, html: '<p class="muted">Month runs from the 1st to the last day. Pieces and amount; leave 0 for no target.</p>',
      fields: [{ name: 'b_pcs', label: 'Whole business · pieces', type: 'number', value: cur(null).target_pcs || 0 }, { name: 'b_amt', label: 'Whole business · sales ₹', type: 'number', value: cur(null).target_amount || 0 }]
        .concat(team.flatMap((m) => [{ name: `p_${m.id}`, label: `${m.name} · pieces`, type: 'number', value: cur(m.id).target_pcs || 0 }, { name: `a_${m.id}`, label: `${m.name} · sales ₹`, type: 'number', value: cur(m.id).target_amount || 0 }])),
      ok: 'Save targets' });
    if (!v) return;
    try {
      await q(sb.rpc('set_target', { p_month: monthKey(), p_member: null, p_pcs: Number(v.b_pcs) || 0, p_amount: num(v.b_amt) || 0 }));
      for (const m of team) await q(sb.rpc('set_target', { p_month: monthKey(), p_member: m.id, p_pcs: Number(v[`p_${m.id}`]) || 0, p_amount: num(v[`a_${m.id}`]) || 0 }));
      toast('Targets saved'); done();
    } catch (e) { toast(errText(e), true); }
  }

  // ================================================================ ORDERS
  const ORDER_TABS = [['placed', 'New'], ['confirmed', 'To pack'], ['packed', 'To ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['rto', 'RTO'], ['returned', 'Returned'], ['cancelled', 'Cancelled'], ['awaiting', 'Awaiting payment'], ['all', 'All']];
  const awaiting = (o) => o.payment_method === 'online' && o.payment_status === 'pending' && o.status !== 'cancelled';
  const payPill = (o) => o.payment_status === 'paid' ? '<span class="pill paid">Paid</span>'
    : o.payment_status === 'refunded' ? '<span class="pill refunded">Refunded</span>'
    : o.payment_method === 'cod' ? '<span class="pill">COD</span>' : '<span class="pill placed">Awaiting payment</span>';

  VIEWS.orders = async (view) => {
    const rows = await q(sb.from('order_board').select('*').order('created_at', { ascending: false }).limit(400));
    const counts = Object.fromEntries(ORDER_TABS.map(([k]) => [k, 0]));
    rows.forEach((o) => { if (awaiting(o)) counts.awaiting++; else counts[o.status]++; counts.all++; });
    if (!state.orderFilter) state.orderFilter = ['placed', 'confirmed', 'packed', 'shipped'].find((k) => counts[k]) || 'all';
    const f = state.orderFilter;
    const s = state.orderSearch.trim().toLowerCase();
    const list = rows.filter((o) => {
      if (f === 'awaiting' ? !awaiting(o) : f !== 'all' && (o.status !== f || awaiting(o))) return false;
      if (state.orderChannel !== 'all' && o.channel !== state.orderChannel) return false;
      if (s && ![o.order_no, o.customer_name, o.customer_phone, o.tracking_no].join(' ').toLowerCase().includes(s)) return false;
      return true;
    });

    view.innerHTML = `
      <h1>Orders</h1>
      <input class="search-in" id="oSearch" type="search" placeholder="Search order no, name, phone, AWB" value="${esc(state.orderSearch)}">
      <div class="seg">${ORDER_TABS.filter(([k]) => counts[k] || ['placed', 'confirmed', 'packed', 'shipped', 'all'].includes(k)).map(([k, l]) =>
        `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}<span class="c">${counts[k]}</span></button>`).join('')}</div>
      <div class="seg">${[['all', 'All channels']].concat(Object.entries(CHANNEL)).map(([k, l]) =>
        `<button data-c="${k}" class="${state.orderChannel === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${list.length ? list.map(orderCard).join('') : `<div class="empty">${f === 'placed' ? 'No new orders right now.' : 'Nothing here.'}</div>`}`;

    view.querySelector('#oSearch').oninput = (e) => {
      state.orderSearch = e.target.value;
      clearTimeout(view._t);
      view._t = setTimeout(() => VIEWS.orders(view).then(() => { const el = view.querySelector('#oSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }), 250);
    };
    view.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { state.orderFilter = b.dataset.f; VIEWS.orders(view); }; });
    view.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { state.orderChannel = b.dataset.c; VIEWS.orders(view); }; });
    view.querySelectorAll('.order').forEach((c) => { c.onclick = (e) => { if (!e.target.closest('[data-next]')) openOrder(Number(c.dataset.id), rows); }; });
    view.querySelectorAll('[data-next]').forEach((b) => {
      b.onclick = async () => {
        const o = rows.find((x) => x.id === Number(b.dataset.next));
        if (await advance(o)) VIEWS.orders(view);
      };
    });
  };

  function orderCard(o) {
    const items = (o.items || []).map((i) => `${i.qty}× ${i.name} (${i.variant}${hasRegular() ? ` · ${fitLabel(fitOfVariant(i.variant_id))}` : ''})`).join(', ');
    const nx = NEXT[o.status];
    return `
      <div class="card order" data-id="${o.id}">
        <div class="order-top">
          <span class="order-no">${esc(o.order_no)}</span>
          <span class="ch ${o.channel}">${esc(CHANNEL[o.channel])}</span>
          ${o.open_requests ? '<span class="pill open">Return / exchange</span>' : ''}
          ${o.production_status && ['placed', 'confirmed'].includes(o.status) ? `<span class="pill" style="color:var(--cyan)">Making · ${esc((MAKING.find((m) => m[0] === o.production_status) || [])[1] || '')}</span>` : ''}
          ${o.coupon_code ? `<span class="pill">${esc(o.coupon_code)}</span>` : ''}
          ${soldByName(o) ? `<span class="pill">by ${esc(soldByName(o).split(' ')[0])}</span>` : ''}
          <span class="ago">${esc(ago(o.created_at))}</span>
        </div>
        <div style="margin-top:8px;font-weight:600">${esc(o.customer_name)}${o.address && o.address.city ? ` <span class="muted">· ${esc(o.address.city)}</span>` : ''}</div>
        <div class="order-items">${esc(items)}</div>
        <div class="order-foot">
          <span><span class="amt">${esc(inr(o.total))}</span> ${payPill(o)} <span class="pill ${o.status}">${esc(STATUS[o.status])}</span></span>
          ${nx && !awaiting(o) ? `<button class="btn small ${nx[0] === 'shipped' ? 'cyan' : ''}" data-next="${o.id}">${nx[1]}</button>` : ''}
        </div>
      </div>`;
  }

  // Moves an order one step forward. Asks only what that step needs.
  async function advance(o) {
    const nx = NEXT[o.status];
    if (!nx) return false;
    let courier = null, tracking = null;
    if (nx[0] === 'shipped') {
      const last = store.get('zs_last_courier', '');
      const v = await ask({
        title: `Ship ${o.order_no}`,
        fields: [
          { name: 'courier', label: 'Courier', required: true, value: last, placeholder: 'Delhivery, Shiprocket, DTDC…' },
          { name: 'tracking', label: 'Tracking / AWB number', placeholder: 'Paste from the courier app' },
        ],
        ok: 'Mark shipped', okClass: 'cyan',
      });
      if (!v) return false;
      courier = v.courier; tracking = v.tracking;
      store.set('zs_last_courier', courier);
    }
    try {
      await q(sb.rpc('set_order_status', { p_order_id: o.id, p_status: nx[0], p_note: null, p_courier: courier, p_tracking: tracking }));
      if (nx[0] === 'delivered') { C.confetti(0.6); C.chime(); }
      toast(`${o.order_no} · ${STATUS[nx[0]]}`);
      updateBadges();
      return true;
    } catch (e) { toast(errText(e), true); return false; }
  }

  const waText = (o, status = o.status) => {
    const first = (o.customer_name || '').split(' ')[0];
    const link = `${shopUrl()}?track=${o.order_no}`;
    const m = {
      placed: `Hi ${first}! Thanks for ordering from SINDIICAT. Your order ${o.order_no} is received.`,
      confirmed: `Hi ${first}! Your SINDIICAT order ${o.order_no} is confirmed. We'll pack it soon.`,
      packed: `Hi ${first}! Your SINDIICAT order ${o.order_no} is packed and leaves today.`,
      shipped: `Hi ${first}! Your SINDIICAT order ${o.order_no} is on the way${o.courier ? ` with ${o.courier}` : ''}${o.tracking_no ? ` (AWB ${o.tracking_no})` : ''}. Track it here: ${link}`,
      delivered: `Hi ${first}! Your SINDIICAT order ${o.order_no} was delivered. Hope you love the fit! Size not right? Request an exchange within ${state.settings.return_window_days || 7} days: ${link}`,
    };
    return m[status] || `Hi ${first}, about your SINDIICAT order ${o.order_no}.`;
  };

  async function openOrder(id, rows) {
    let o = rows && rows.find((x) => x.id === id);
    if (!o) o = await q(sb.from('order_board').select('*').eq('id', id).single());
    const a = o.address || {};
    const addr = [a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', ');
    const nx = NEXT[o.status];
    const canCancel = ['placed', 'confirmed', 'packed'].includes(o.status) && (o.payment_status !== 'paid' || isPartner());
    const body = panel(`
      <h1 style="margin-top:14px">${esc(o.order_no)}</h1>
      <div class="order-top"><span class="ch ${o.channel}">${esc(CHANNEL[o.channel])}</span><span class="pill ${o.status}">${esc(STATUS[o.status])}</span>${payPill(o)}</div>
      <p class="muted">Placed ${esc(when(o.created_at))}${o.created_by ? ` by ${esc(memberName(o.created_by))}` : ''}${soldByName(o) ? ` · <b style="color:var(--lime)">sale credited to ${esc(soldByName(o))}</b>` : ''}</p>

      <div class="card">
        <b>${esc(o.customer_name)}</b>
        ${o.customer_phone ? `<div class="muted">+91 ${esc(o.customer_phone)}</div>` : ''}
        ${addr ? `<div class="muted" style="margin-top:6px">${esc(addr)}</div>` : ''}
        <div class="actions">
          ${o.customer_phone ? `<a class="btn small outline" href="tel:+91${esc(o.customer_phone)}">Call</a>
            <a class="btn small good" target="_blank" rel="noopener" href="https://wa.me/91${esc(o.customer_phone)}?text=${encodeURIComponent(waText(o))}">WhatsApp update</a>` : ''}
          ${addr ? `<button class="btn small outline" id="copyAddr">Copy address</button>` : ''}
        </div>
      </div>

      <div class="card">
        ${(o.items || []).map((i) => `<div class="row"><span>${i.qty}× ${esc(i.name)}${fitTag(fitOfVariant(i.variant_id))} <span class="muted">· ${esc(i.variant)}</span></span><span class="amt">${esc(inr(i.price * i.qty))}</span></div>`).join('')}
        <div class="row" style="border-top:1px solid var(--line);margin-top:10px;padding-top:10px"><span class="muted">Items</span><span>${esc(inr(o.subtotal))}</span></div>
        ${Number(o.bundle_discount) ? `<div class="row"><span class="muted">Combo · ${esc(o.bundle_name)}</span><span class="neg">− ${esc(inr(o.bundle_discount))}</span></div>` : ''}
        ${Number(o.coupon_discount) ? `<div class="row"><span class="muted">Coupon ${esc(o.coupon_code)}</span><span class="neg">− ${esc(inr(o.coupon_discount))}</span></div>` : ''}
        ${Number(o.points_used) ? `<div class="row"><span class="muted">SINDIICAT Club points</span><span class="neg">− ${esc(inr(o.points_used))}</span></div>` : ''}
        ${Number(o.discount) - Number(o.bundle_discount || 0) - Number(o.coupon_discount || 0) - Number(o.points_used || 0) > 0 ? `<div class="row"><span class="muted">Discount</span><span class="neg">− ${esc(inr(Number(o.discount) - Number(o.bundle_discount || 0) - Number(o.coupon_discount || 0) - Number(o.points_used || 0)))}</span></div>` : ''}
        ${Number(o.shipping) ? `<div class="row"><span class="muted">Delivery</span><span>${esc(inr(o.shipping))}</span></div>` : ''}
        <div class="row"><b>Total</b><span class="amt">${esc(inr(o.total))}</span></div>
        <div class="muted" style="margin-top:6px">${o.payment_method === 'online' ? 'Paid online (Razorpay)' : o.payment_method === 'cod' ? 'Cash on delivery' : `Paid by ${esc(o.payment_method.toUpperCase())}`}</div>
      </div>

      ${o.courier ? `<div class="card"><div class="row"><span class="muted">Courier</span><b>${esc(o.courier)}</b></div>${o.tracking_no ? `<div class="row"><span class="muted">AWB</span><b>${esc(o.tracking_no)}</b></div>` : ''}</div>` : ''}
      ${o.note ? `<div class="card"><span class="muted">Note</span><div>${esc(o.note)}</div></div>` : ''}
      ${o.account_name || o.utm_campaign ? `<div class="card">${o.account_name ? `<div class="row"><span class="muted">SINDIICAT Club member</span><b>${esc(o.account_name)}</b></div>` : ''}${o.utm_source || o.utm_campaign ? `<div class="row"><span class="muted">Came from</span><b>${esc([o.utm_source, o.utm_campaign].filter(Boolean).join(' · '))}</b></div>` : ''}</div>` : ''}
      ${o.production_status ? `<div class="card" style="border-color:rgba(0,229,255,.4)"><b>Made to order · customer sees this</b>
        <div class="chipset" style="margin-top:10px">${MAKING.map(([k, l]) => `<button data-make="${k}" class="${o.production_status === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>` : ''}

      <h2>History</h2>
      <ol class="timeline">${(o.events || []).map((e) => `<li>${esc(STATUS[e.status] || e.status)}${e.note ? ` · ${esc(e.note)}` : ''}<small>${esc(when(e.at))}${e.by ? ` · ${esc(e.by)}` : ''}</small></li>`).join('')}</ol>

      <div class="actions">
        ${nx && !awaiting(o) ? `<button class="btn ${nx[0] === 'shipped' ? 'cyan' : ''}" id="oNext">${nx[1]}</button>` : ''}
        ${o.status === 'shipped' ? '<button class="btn bad" id="oRto">Mark RTO</button>' : ''}
      </div>
      <div class="actions">
        ${NATIVE ? `<button class="btn outline" id="oShare">Send invoice on WhatsApp</button>` : '<button class="btn outline" id="oPrint">Print invoice + label</button>'}
        ${canCancel ? '<button class="btn outline" id="oCancel" style="color:var(--pink)">Cancel order</button>' : ''}
      </div>
      ${awaiting(o) ? '<p class="hint">Waiting for the customer to finish paying online. Unpaid orders release their stock after 30 minutes.</p>' : ''}`);

    const reopen = () => openOrder(o.id);
    body.querySelectorAll('[data-make]').forEach((b) => {
      b.onclick = async () => { try { await q(sb.rpc('set_production_status', { p_order_id: o.id, p_status: b.dataset.make })); toast('Customer updated'); if (b.dataset.make === 'ready') C.confetti(0.4); reopen(); } catch (e) { toast(errText(e), true); } };
    });
    const cp = body.querySelector('#copyAddr');
    if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(`${o.customer_name}\n${addr}\n${o.customer_phone || ''}`); toast('Address copied'); } catch (_) { toast('Could not copy', true); } };
    const n = body.querySelector('#oNext');
    if (n) n.onclick = async () => { if (await advance(o)) reopen(); };
    const r = body.querySelector('#oRto');
    if (r) r.onclick = async () => {
      const v = await ask({ title: `RTO for ${o.order_no}?`, html: '<p class="muted">Stock goes back on the shelf automatically.</p>', fields: [{ name: 'note', label: 'Reason', placeholder: 'Customer refused / not reachable' }], ok: 'Mark RTO', okClass: 'bad' });
      if (!v) return;
      try { await q(sb.rpc('set_order_status', { p_order_id: o.id, p_status: 'rto', p_note: v.note || null, p_courier: null, p_tracking: null })); toast('Marked RTO · stock restored'); reopen(); } catch (e) { toast(errText(e), true); }
    };
    const c = body.querySelector('#oCancel');
    if (c) c.onclick = async () => {
      const v = await ask({ title: `Cancel ${o.order_no}?`, html: `<p class="muted">Stock goes back automatically.${o.payment_status === 'paid' ? ' This order is paid, so a refund is recorded in the books.' : ''}</p>`,
        fields: [{ name: 'note', label: 'Why?', type: 'textarea', required: true }], ok: 'Cancel order', okClass: 'bad' });
      if (!v) return;
      try { await q(sb.rpc('set_order_status', { p_order_id: o.id, p_status: 'cancelled', p_note: v.note, p_courier: null, p_tracking: null })); toast('Order cancelled'); reopen(); } catch (e) { toast(errText(e), true); }
    };
    const pr = body.querySelector('#oPrint');
    if (pr) pr.onclick = () => printInvoice(o);
    const sh = body.querySelector('#oShare');
    if (sh) sh.onclick = () => shareInvoice(o);
  }

  // In the phone app (no printer): the invoice goes to the customer as a WhatsApp message.
  function shareInvoice(o) {
    const lines = [
      `*${biz().name} · Invoice ${o.order_no}*`, day(o.created_at), '',
      ...(o.items || []).map((i) => `${i.qty} × ${i.name} (${i.variant}) — ${inr(i.price * i.qty)}`), '',
      Number(o.discount) ? `Discount: − ${inr(o.discount)}` : '', Number(o.shipping) ? `Delivery: ${inr(o.shipping)}` : '',
      `HSN ${state.settings.hsn_cotton || '61091000'} · GST ${(o.items || []).some((i) => Number(i.gst) > (num(state.settings.gst_rate_low) || 5)) ? 'incl. as per slab' : `${num(state.settings.gst_rate_low) || 5}% included`}`,
      `*Total: ${inr(o.total)}* (inclusive of all taxes)`,
      o.payment_method === 'cod' && o.payment_status !== 'paid' ? `Cash on delivery: ${inr(o.total)}` : 'Paid — thank you!',
      biz().gstin ? `GSTIN: ${biz().gstin}` : '',
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
    const text = encodeURIComponent(lines.join('\n'));
    openExternal(o.customer_phone ? `https://wa.me/91${o.customer_phone}?text=${text}` : `https://wa.me/?text=${text}`);
  }

  function printInvoice(o) {
    const a = o.address || {};
    const w = window.open('', '_blank');
    if (!w) return toast('Allow pop-ups to print', true);
    // prices include GST; split each line into taxable value + GST for the invoice
    const factor = Number(o.subtotal) ? (Number(o.total) - Number(o.shipping)) / Number(o.subtotal) : 1;
    let taxable = 0, gstSum = 0;
    const rows = (o.items || []).map((i) => {
      const rate = Number(i.gst || (i.price > (num(state.settings.gst_threshold) || 2500) ? num(state.settings.gst_rate_high) || 18 : num(state.settings.gst_rate_low) || 5));
      const gross = i.price * i.qty * factor;
      const tv = gross / (1 + rate / 100);
      taxable += tv; gstSum += gross - tv;
      return `<tr><td>${esc(i.name)}<br><small>${esc(i.variant)} · HSN ${esc(i.hsn || state.settings.hsn_cotton || '61091000')}</small></td><td>${i.qty}</td><td>${esc(inr(i.price))}</td><td>${rate}%</td><td>${esc(inr(i.price * i.qty))}</td></tr>`;
    }).join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.order_no)}</title>
      <style>body{font-family:system-ui,sans-serif;color:#000;margin:24px;font-size:13px}h1{margin:0;font-size:22px}table{width:100%;border-collapse:collapse;margin-top:14px}
      td,th{border-bottom:1px solid #ddd;padding:8px 4px;text-align:left}th:nth-child(n+2),td:nth-child(n+2){text-align:right}.tot td{border:0;font-weight:700}
      .label{border:2px dashed #000;padding:16px;margin-top:28px;font-size:15px;page-break-inside:avoid}.big{font-size:20px;font-weight:800}small{color:#555}</style></head><body>
      <h1>${esc(biz().name)}</h1>
      <div>${esc(biz().address || '')}${biz().gstin ? `<br>GSTIN: ${esc(biz().gstin)}` : ''}</div>
      <p><b>Invoice ${esc(o.order_no)}</b> · ${esc(day(o.created_at))}<br>Bill to: ${esc(o.customer_name)}${o.customer_phone ? ` · +91 ${esc(o.customer_phone)}` : ''}</p>
      <table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>GST</th><th>Amount</th></tr></thead><tbody>${rows}</tbody>
      <tfoot>${Number(o.discount) ? `<tr class="tot"><td colspan="4">Discount</td><td>− ${esc(inr(o.discount))}</td></tr>` : ''}
      ${Number(o.shipping) ? `<tr class="tot"><td colspan="4">Delivery</td><td>${esc(inr(o.shipping))}</td></tr>` : ''}
      <tr class="tot"><td colspan="4">Total (inclusive of all taxes)</td><td>${esc(inr(o.total))}</td></tr>
      <tr><td colspan="4"><small>Taxable value ${esc(inr(Math.round(taxable * 100) / 100))} · CGST ${esc(inr(Math.round(gstSum * 50) / 100))} · SGST ${esc(inr(Math.round(gstSum * 50) / 100))} (IGST ${esc(inr(Math.round(gstSum * 100) / 100))} if outside the state)</small></td><td></td></tr></tfoot></table>
      <p>Payment: ${o.payment_method === 'cod' ? `<b>CASH ON DELIVERY · collect ${esc(inr(o.total))}</b>` : 'Paid'}</p>
      ${o.channel !== 'store' ? `<div class="label"><div><small>SHIP TO</small></div><div class="big">${esc(o.customer_name)}</div>
        <div>${esc([a.line1, a.line2].filter(Boolean).join(', '))}</div><div>${esc(a.city || '')}, ${esc(a.state || '')} - <b>${esc(a.pincode || '')}</b></div>
        <div>Phone: +91 ${esc(o.customer_phone || '')}</div><div style="margin-top:8px"><b>${esc(o.order_no)}</b>${o.payment_method === 'cod' ? ` · COD ${esc(inr(o.total))}` : ' · PREPAID'}</div>
        <div style="margin-top:8px"><small>FROM</small> ${esc(biz().name)}${biz().address ? `, ${esc(biz().address)}` : ''}</div></div>` : ''}
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  }

  // ================================================================ SELL (store / Instagram / WhatsApp)
  VIEWS.sell = async (view) => {
    await loadStock();
    const s = state.sell;
    const maxDisc = isPartner() ? num(state.settings.max_partner_discount_pct) || 50 : num(state.settings.max_store_discount_pct) || 0;
    const freeDisc = num(state.settings.discount_free_pct) || 10;
    if (isPartner() && s.discount > freeDisc && !state.discReqs) {
      state.discReqs = (await q(sb.from('request_board').select('id,status,payload,description,raised_by').eq('type', 'discount').eq('raised_by', state.me.id).order('id', { ascending: false }).limit(20)).catch(() => []));
    }
    const products = [...new Map(state.stock.filter((v) => v.published && v.product_active && v.active).map((v) => [v.product_id, v])).values()];
    const term = s.search.trim().toLowerCase();
    const shown = products.filter((p) => !term || `${p.product_name} ${fitLabel(p.fit).toLowerCase()}`.toLowerCase().includes(term) ||
      state.stock.some((v) => v.product_id === p.product_id && v.colour.toLowerCase().includes(term)));
    const cart = s.cart.map((c) => ({ ...c, v: state.stock.find((x) => x.variant_id === c.variant_id) })).filter((c) => c.v);
    const sub = cart.reduce((t, c) => t + c.v.price * c.qty, 0);
    const disc = Math.round((sub * s.discount) / 100);
    const store_ = IN_PERSON.includes(s.channel);
    if (s.soldBy === undefined) s.soldBy = state.me.id;
    if (store_ && !['cash', 'upi'].includes(s.method)) s.method = 'cash';
    if (!store_ && !['upi', 'cod'].includes(s.method)) s.method = 'upi';
    const c = s.customer;

    view.innerHTML = `
      <div class="row" style="align-items:center"><h1>New bill</h1><button class="linkish" id="toSales">Today's sales ›</button></div>
      <div class="seg">${SELL_CHANNELS.map(([k, l]) => `<button data-ch="${k}" class="${s.channel === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="row2" style="grid-template-columns:1fr auto;align-items:start"><input class="search-in" id="sSearch" type="search" placeholder="Find a tee or colour" value="${esc(s.search)}">
        <button class="btn cyan" id="sScan" style="height:46px">Scan tag</button></div>
      <div id="picker">${shown.length ? shown.map((p) => {
        const vars = state.stock.filter((v) => v.product_id === p.product_id && v.active).sort((a, b) => a.colour.localeCompare(b.colour) || sizeSort(a.size, b.size));
        return `<div class="card"><div class="row"><b>${esc(p.product_name)}${fitTag(p.fit)}</b><span class="amt pos">${esc(inr(p.price))}</span></div>
          <div class="var-grid">${vars.map((v) => {
            const inCart = (s.cart.find((x) => x.variant_id === v.variant_id) || {}).qty || 0;
            return `<button class="var" data-add="${v.variant_id}" ${v.stock - inCart <= 0 && !v.is_preorder ? 'disabled' : ''}><i style="background:${esc(v.colour_hex)}"></i>${esc(v.colour)} ${esc(v.size)} <small>${v.stock - inCart}</small></button>`;
          }).join('')}</div></div>`;
      }).join('') : '<div class="empty">No live products yet. Add them in Stock.</div>'}</div>

      <h2>This ${store_ ? 'sale' : 'order'}</h2>
      <div class="card">
        ${cart.length ? cart.map((l) => `<div class="cart-line"><div class="grow"><b>${esc(l.v.product_name)}</b><div class="muted">${esc(l.v.colour)} / ${esc(l.v.size)}${hasRegular() ? ` · ${fitLabel(l.v.fit)}` : ''}</div></div>
          <div class="stepper"><button data-dec="${l.variant_id}" aria-label="One less">−</button><span>${l.qty}</span><button data-inc="${l.variant_id}" aria-label="One more">+</button></div>
          <span class="amt" style="min-width:72px;text-align:right">${esc(inr(l.v.price * l.qty))}</span></div>`).join('') : '<div class="muted">Tap a size above to add it.</div>'}
        ${maxDisc && !s.coupon ? `<label>Discount</label><div class="chipset">${[0, 5, 10, 15, 20, 25, 30, 40, 50].filter((d) => d <= maxDisc).map((d) => `<button data-disc="${d}" class="${s.discount === d ? 'on' : ''}">${d ? `${d}%` : 'None'}</button>`).join('')}</div>` : ''}
        ${isPartner() && s.discount > freeDisc ? (() => {
          const ok = (state.discReqs || []).filter((r) => r.status === 'approved' && !(r.payload || {}).used_order && Number((r.payload || {}).pct) >= s.discount);
          const waiting = (state.discReqs || []).filter((r) => r.status === 'pending');
          return `<div class="disc-warn">
            ${ok.length ? `<label for="sDiscReq" style="margin-top:0">Use an approved discount</label><select id="sDiscReq"><option value="">No, charge the extra to me</option>${ok.map((r) => `<option value="${r.id}" ${s.discReq === r.id ? 'selected' : ''}>#${r.id} · ${r.payload.pct}% · ${esc(r.description)}</option>`).join('')}</select>` : ''}
            ${!s.discReq ? `<b>Above ${freeDisc}% is on you.</b> The extra ${s.discount - freeDisc}% of this bill goes to your personal account, not the other partners'.
              <div class="muted" style="margin-top:4px">For a deal of ${num(state.settings.discount_bulk_pcs) || 25}+ tees, or any special case, ask all partners first.</div>
              <button class="btn small outline" id="askDisc" style="margin-top:8px">Ask partners to approve ${s.discount}%</button>${waiting.length ? `<div class="muted" style="margin-top:6px">${waiting.length} request(s) waiting for votes</div>` : ''}`
              : '<b class="pos">Approved by all partners. The business carries this discount.</b>'}</div>`;
        })() : ''}
        <label for="sCoupon">Coupon code</label>
        <div class="row2" style="grid-template-columns:1fr auto"><input id="sCoupon" value="${esc(s.coupon)}" placeholder="e.g. STORE100" style="text-transform:uppercase">
          <button class="btn small outline" id="sCouponBtn">${s.coupon ? 'Remove' : 'Apply'}</button></div>
        <div class="hint" id="sCouponMsg">${s.discount && !s.coupon ? 'A coupon replaces the manual discount.' : ''}</div>
        <label>Sold by (who gets the credit)</label>
        <div class="chipset">${state.members.filter((m) => m.active).map((m) => `<button data-sold="${m.id}" class="${s.soldBy === m.id ? 'on' : ''}">${esc(m.name.split(' ')[0])}</button>`).join('')}
          <button data-sold="other" class="${s.soldBy === 'other' ? 'on' : ''}">Someone else</button></div>
        ${s.soldBy === 'other' ? `<input id="sSoldName" placeholder="Name of the person who brought this sale" value="${esc(s.soldName || '')}" style="margin-top:8px">` : ''}
      </div>

      ${store_ ? `
        <details class="card"><summary class="muted" style="cursor:pointer">Customer name and phone (optional)</summary>
          <div class="row2"><div><label for="cName">Name</label><input id="cName" value="${esc(c.name || '')}"></div>
          <div><label for="cPhone">Phone</label><input id="cPhone" inputmode="numeric" value="${esc(c.phone || '')}"></div></div></details>` : `
        <div class="card">
          <label for="paste" style="margin-top:0">Paste the customer's message (we pick out phone, pincode and name)</label>
          <textarea id="paste" placeholder="Riya Shah\n12 Sunrise Flats, Bodakdev\nAhmedabad 380054\n98765 43210"></textarea>
          <div class="row2"><div><label for="cName">Name</label><input id="cName" value="${esc(c.name || '')}"></div>
          <div><label for="cPhone">Phone</label><input id="cPhone" inputmode="numeric" value="${esc(c.phone || '')}"></div></div>
          <label for="cLine1">Address</label><input id="cLine1" value="${esc(c.line1 || '')}">
          <div class="row2"><div><label for="cPin">Pincode</label><input id="cPin" inputmode="numeric" maxlength="6" value="${esc(c.pincode || '')}"></div>
          <div><label for="cCity">City</label><input id="cCity" value="${esc(c.city || '')}"></div></div>
          <label for="cState">State</label><input id="cState" value="${esc(c.state || '')}">
        </div>`}

      <div class="card">
        <label style="margin-top:0">Payment</label>
        <div class="chipset">${(store_ ? [['cash', 'Cash'], ['upi', 'UPI']] : [['upi', 'Prepaid (UPI)'], ['cod', 'Cash on delivery']]).map(([k, l]) => `<button data-pay="${k}" class="${s.method === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label for="sNote">Note (optional)</label><input id="sNote" placeholder="${store_ ? 'e.g. gift wrap' : 'e.g. DM from @username'}">
        <div id="sSum"><div class="row" style="margin-top:14px"><span class="muted">Items</span><span>${esc(inr(sub))}</span></div>
        ${disc ? `<div class="row"><span class="muted">Discount ${s.discount}%</span><span class="neg">− ${esc(inr(disc))}</span></div>` : ''}</div>
        <button class="btn block" id="sDone" ${cart.length ? '' : 'disabled'}>${store_ ? 'Complete sale' : 'Create order'} · ${esc(inr(sub - disc))}</button>
      </div>`;

    const keepForm = () => {
      ['cName', 'cPhone', 'cLine1', 'cPin', 'cCity', 'cState'].forEach((id) => {
        const el = view.querySelector(`#${id}`);
        if (el) s.customer[{ cName: 'name', cPhone: 'phone', cLine1: 'line1', cPin: 'pincode', cCity: 'city', cState: 'state' }[id]] = el.value;
      });
    };
    const redraw = () => { keepForm(); const y = window.scrollY; VIEWS.sell(view).then(() => window.scrollTo(0, y)); };
    view.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { s.channel = b.dataset.ch; redraw(); }; });
    view.querySelector('#toSales').onclick = () => go('sales');
    view.querySelector('#sSearch').oninput = (e) => {
      s.search = e.target.value;
      clearTimeout(view._t);
      view._t = setTimeout(() => { keepForm(); VIEWS.sell(view).then(() => { const el = view.querySelector('#sSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }); }, 200);
    };
    view.querySelectorAll('[data-add]').forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.add);
        const line = s.cart.find((x) => x.variant_id === id);
        if (line) line.qty++; else s.cart.push({ variant_id: id, qty: 1 });
        redraw();
      };
    });
    view.querySelectorAll('[data-inc]').forEach((b) => {
      b.onclick = () => {
        const l = s.cart.find((x) => x.variant_id === Number(b.dataset.inc));
        const v = state.stock.find((x) => x.variant_id === l.variant_id);
        if (!v.is_preorder && l.qty + 1 > v.stock) return toast(`Only ${v.stock} in stock`, true);
        l.qty++; redraw();
      };
    });
    view.querySelectorAll('[data-dec]').forEach((b) => {
      b.onclick = () => { const l = s.cart.find((x) => x.variant_id === Number(b.dataset.dec)); l.qty--; s.cart = s.cart.filter((x) => x.qty > 0); redraw(); };
    });
    view.querySelectorAll('[data-disc]').forEach((b) => { b.onclick = () => { s.discount = Number(b.dataset.disc); s.discReq = null; state.discReqs = null; redraw(); }; });
    if (view.querySelector('#sDiscReq')) view.querySelector('#sDiscReq').onchange = (e) => { s.discReq = e.target.value ? Number(e.target.value) : null; redraw(); };
    if (view.querySelector('#askDisc')) view.querySelector('#askDisc').onclick = async () => {
      const pcs = s.cart.reduce((t, x) => t + x.qty, 0);
      const v = await ask({ title: `Ask partners for ${s.discount}% off`, html: `<p class="muted">All ${partners().length} partners must approve. Once approved, the business carries the whole discount on one bill.</p>`,
        fields: [{ name: 'pieces', label: 'Tees in this deal', type: 'number', value: pcs || 25, required: true }, { name: 'why', label: 'Who is it for and why?', required: true, placeholder: 'College fest, 40 tees' }], ok: 'Send' });
      if (!v) return;
      try { await q(sb.rpc('raise_request', { p_type: 'discount', p_amount: null, p_description: v.why, p_proof_path: null, p_payload: { pct: s.discount, pieces: Number(v.pieces) } })); state.discReqs = null; toast('Sent. You will get an alert when all partners approve.'); redraw(); } catch (e) { toast(errText(e), true); }
    };
    view.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = () => { s.method = b.dataset.pay; redraw(); }; });
    view.querySelectorAll('[data-sold]').forEach((b) => { b.onclick = () => { s.soldBy = b.dataset.sold; redraw(); }; });
    if (view.querySelector('#sSoldName')) view.querySelector('#sSoldName').oninput = (e) => { s.soldName = e.target.value; };
    view.querySelector('#sCouponBtn').onclick = () => {
      s.coupon = s.coupon ? '' : view.querySelector('#sCoupon').value.trim().toUpperCase();
      if (s.coupon) s.discount = 0;
      redraw();
    };
    if (state.autoScan) { state.autoScan = false; setTimeout(() => { const sc = view.querySelector('#sScan'); if (sc) sc.click(); }, 350); }
    view.querySelector('#sScan').onclick = () => scanTag((code) => {
      const v = state.stock.find((x) => x.sku === code || String(x.variant_id) === code.replace(/^(ZS|SC):/, ''));
      if (!v) return toast(`Tag ${code} not found`, true);
      const line = s.cart.find((x) => x.variant_id === v.variant_id);
      if ((line ? line.qty : 0) + 1 > v.stock) return toast(`Only ${v.stock} of ${v.size} in stock`, true);
      if (line) line.qty++; else s.cart.push({ variant_id: v.variant_id, qty: 1 });
      C.chime();
      toast(`+1 ${v.product_name} · ${v.colour} / ${v.size}`);
      redraw();
    });
    // live price from the database: combos, coupon, discount
    if (cart.length) {
      sb.rpc('staff_quote', { p_channel: s.channel, p_items: s.cart.map((x) => ({ variant_id: x.variant_id, qty: x.qty })), p_discount_pct: s.discount,
        p_coupon: s.coupon || null, p_phone: (s.customer.phone || '').replace(/\D/g, '').slice(-10) || null }).then(({ data: qt, error }) => {
        if (error || !qt || !view.querySelector('#sSum')) return;
        view.querySelector('#sSum').innerHTML = `
          <div class="row" style="margin-top:14px"><span class="muted">Items</span><span>${esc(inr(qt.subtotal))}</span></div>
          ${qt.bundle_discount > 0 ? `<div class="row"><span class="muted">Combo · ${esc(qt.bundle_name)}</span><span class="neg">− ${esc(inr(qt.bundle_discount))}</span></div>` : ''}
          ${qt.manual_discount > 0 ? `<div class="row"><span class="muted">Discount ${s.discount}%</span><span class="neg">− ${esc(inr(qt.manual_discount))}</span></div>` : ''}
          ${qt.coupon_discount > 0 ? `<div class="row"><span class="muted">Coupon ${esc(qt.coupon_code)}</span><span class="neg">− ${esc(inr(qt.coupon_discount))}</span></div>` : ''}
          ${!store_ && qt.shipping > 0 ? `<div class="row"><span class="muted">Delivery</span><span>${esc(inr(qt.shipping))}</span></div>` : ''}`;
        const msg = view.querySelector('#sCouponMsg');
        if (s.coupon) { msg.textContent = qt.coupon_error || `${qt.coupon_code} applied`; msg.style.color = qt.coupon_error ? 'var(--pink)' : 'var(--lime)'; }
        view.querySelector('#sDone').textContent = `${store_ ? 'Complete sale' : 'Create order'} · ${inr(qt.total)}`;
      });
    }

    // Paste a DM → fields filled. Saves typing on every Instagram/WhatsApp order.
    const paste = view.querySelector('#paste');
    if (paste) {
      paste.oninput = () => {
        const txt = paste.value;
        const phone = (txt.replace(/[\s-]/g, '').match(/(?:\+?91)?([6-9]\d{9})/) || [])[1];
        const pin = (txt.match(/\b(\d{6})\b/) || [])[1];
        const lines = txt.split(/\n/).map((l) => l.trim()).filter(Boolean)
          .filter((l) => !(phone && l.replace(/\D/g, '').endsWith(phone) && l.replace(/[\d\s+-]/g, '').length < 3));
        if (phone) view.querySelector('#cPhone').value = phone;
        if (pin) { view.querySelector('#cPin').value = pin; lookupPin(pin); }
        if (lines.length && !view.querySelector('#cName').value) view.querySelector('#cName').value = lines[0].replace(/^name\s*[:-]\s*/i, '');
        const rest = lines.slice(1).map((l) => l.replace(new RegExp(`\\b${pin}\\b`), '').replace(/[,\s]+$/, '')).filter(Boolean);
        if (rest.length) view.querySelector('#cLine1').value = rest.join(', ');
      };
      const lookupPin = async (pin) => {
        try {
          const r = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
          const d = await r.json();
          const po = d && d[0] && d[0].PostOffice && d[0].PostOffice[0];
          if (po) { view.querySelector('#cCity').value = po.District; view.querySelector('#cState').value = po.State; }
        } catch (_) { /* fill manually */ }
      };
      view.querySelector('#cPin').oninput = (e) => { if (/^\d{6}$/.test(e.target.value)) lookupPin(e.target.value); };
    }

    view.querySelector('#sDone').onclick = async (e) => {
      keepForm();
      const btn = e.currentTarget;
      const cust = store_
        ? { name: s.customer.name || '', phone: s.customer.phone || '' }
        : { name: s.customer.name, phone: s.customer.phone, address: { line1: s.customer.line1, city: s.customer.city, state: s.customer.state, pincode: s.customer.pincode } };
      btn.disabled = true;
      try {
        const res = await q(sb.rpc('staff_create_order', {
          p_channel: s.channel, p_customer: cust, p_items: s.cart.map((x) => ({ variant_id: x.variant_id, qty: x.qty })),
          p_method: s.method, p_discount_pct: s.discount, p_note: view.querySelector('#sNote').value || null, p_coupon: s.coupon || null,
          p_sold_by: s.soldBy && s.soldBy !== 'other' ? s.soldBy : null, p_sold_by_name: s.soldBy === 'other' ? (s.soldName || '').trim() || null : null,
          p_discount_request: s.discReq || null,
        }));
        if (s.soldBy === 'other' && !(s.soldName || '').trim()) toast('Tip: write the seller name next time');
        C.confetti(0.5); C.chime();
        state.sell = { channel: s.channel, cart: [], discount: 0, method: s.method, search: '', customer: {}, coupon: '', soldBy: s.soldBy, soldName: s.soldName };
        toast(`${res.order_no} · ${inr(res.total)} saved`);
        VIEWS.sell(view);
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
  };

  // ================================================================ STOCK + PRODUCTS
  VIEWS.stock = async (view) => {
    await loadStock();
    const [blanks, dtf, gone] = await Promise.all([q(sb.from('blank_stock').select('*')).catch(() => []), q(sb.from('dtf_stock').select('*')).catch(() => []),
      q(sb.from('products').select('id,name,deleted_at,deleted_by').not('deleted_at', 'is', null).order('deleted_at', { ascending: false })).catch(() => [])]);
    const lim = num(state.settings.low_stock_alert) || 5;
    const ff = state.fitFilter || 'all';
    const fitOk = (f) => ff === 'all' || (f || 'oversized') === ff;
    const pcs = (f) => state.stock.filter((v) => v.active && (v.fit || 'oversized') === f).reduce((t, v) => t + Math.max(0, v.stock), 0);
    const groups = [...new Map(state.stock.filter((v) => fitOk(v.fit)).map((v) => [v.product_id, v])).values()].sort((a, b) => ((a.fit || '') > (b.fit || '') ? 1 : (a.fit || '') < (b.fit || '') ? -1 : a.product_name.localeCompare(b.product_name)));
    const totalPieces = state.stock.filter((v) => v.active && fitOk(v.fit)).reduce((t, v) => t + Math.max(0, v.stock), 0);
    const value = state.stock.filter((v) => v.active && fitOk(v.fit)).reduce((t, v) => t + Math.max(0, v.stock) * Number(v.price), 0);
    const blankFits = FITS.filter(([f]) => fitOk(f) && blanks.some((b) => (b.fit || 'oversized') === f));
    const blankMatrix = (rows) => {
      const cols = [...new Map(rows.map((b) => [b.colour, b.colour_hex])).entries()];
      const sizes = [...new Set(rows.map((b) => b.size))].sort(sizeSort);
      return `<table class="matrix"><thead><tr><th></th>${sizes.map((z) => `<th>${esc(z)}</th>`).join('')}</tr></thead><tbody>${cols.map(([cn, hex]) => `<tr><th class="c"><span class="dot-c" style="background:${esc(hex || '#000')}"></span>${esc(cn)}</th>${sizes.map((z) => {
        const b = rows.find((x) => x.colour === cn && x.size === z);
        return b ? `<td><span class="cell ${b.qty <= 0 ? 'zero' : b.qty <= lim ? 'low' : 'ok'}" style="display:grid;place-items:center">${b.qty}</span></td>` : '<td></td>';
      }).join('')}</tr>`).join('')}</tbody></table>`;
    };

    view.innerHTML = `
      <h1>Stock</h1>
      <p class="sub">${totalPieces} pieces in stock · worth ${esc(inr(value))} at selling price. Tap any number to add pieces.
        ${state.stock.some((v) => v.waiting > 0) ? `<br><b style="color:var(--cyan)">${state.stock.reduce((t, v) => t + Number(v.waiting || 0), 0)} customers waiting for a restock alert</b> (sizes marked with a dot).` : ''}</p>
      <div class="actions" style="margin:0 0 16px"><button class="btn" id="newProd">+ New product</button><button class="btn outline" id="toPo">Purchase orders</button></div>
      <div class="chipset fit-tabs" style="margin:0 0 16px">${[['all', 'All types', FITS.reduce((t, [f]) => t + pcs(f), 0)], ...FITS.map(([f, l]) => [f, l, pcs(f)])].map(([f, l, n]) => `<button data-ff="${f}" class="${ff === f ? 'on' : ''}">${esc(l)} · ${n}</button>`).join('')}</div>
      <div class="card blanks-card">
        <div class="row"><div><b>Plain stock: tees and hoodies (before printing)</b><div class="muted">${FITS.map(([f, l]) => `${blanks.filter((b) => (b.fit || 'oversized') === f).reduce((t, b) => t + Math.max(0, b.qty), 0)} ${l}`).join(' · ')} · used automatically when a batch of the same fit starts printing</div></div></div>
        ${blankFits.length ? blankFits.map(([f, l]) => `<div class="fit-head"><span class="fit-pill ${f}">${esc(l)}</span></div>${blankMatrix(blanks.filter((b) => (b.fit || 'oversized') === f))}`).join('')
          : '<div class="muted" style="margin-top:8px">No plain tees in this fit yet. Add your first purchase.</div>'}
        <div class="actions"><button class="btn small" data-blank="purchase">+ Bought blanks</button><button class="btn small outline" data-dmg="blank" style="color:var(--pink)">Damaged blanks</button></div>
      </div>
      <div class="card blanks-card">
        <div class="row"><div><b>DTF prints (ready to press)</b><div class="muted">${dtf.reduce((t, d) => t + Math.max(0, d.qty), 0)} prints · used automatically when a batch starts printing</div></div></div>
        ${dtf.length ? dtf.map((d) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(d.name)}<div class="muted">${d.bought || 0} bought · ${d.used || 0} used${d.cost_per_print ? ` · ${esc(inr(d.cost_per_print))}/print` : ''}</div></span>
          <b class="${d.qty <= lim ? 'neg' : 'pos'}">${d.qty}</b></div>`).join('') : '<div class="muted" style="margin-top:8px">Not tracking DTF prints yet.</div>'}
        <div class="actions"><button class="btn small" data-dtf="purchase">+ Bought DTF prints</button><button class="btn small outline" data-dmg="dtf" style="color:var(--pink)">Damaged prints</button></div>
      </div>
      <h2>Printed tees (ready to sell)</h2>
      ${groups.length ? groups.map((g) => {
        const vars = state.stock.filter((v) => v.product_id === g.product_id && v.active);
        const colours = [...new Map(vars.map((v) => [v.colour, v.colour_hex])).entries()];
        const sizes = [...new Set(vars.map((v) => v.size))].sort(sizeSort);
        const tot = vars.reduce((t, v) => t + Math.max(0, v.stock), 0);
        return `<div class="card">
          <div class="row"><div><b>${esc(g.product_name)}</b> <span class="fit-pill ${esc(g.fit || 'oversized')}">${esc(fitLabel(g.fit))}</span>${g.line === 'plain' ? ' <span class="fit-pill plain">Pure Essence</span>' : ''}
            <div class="muted">${esc(inr(g.price))}${Number(g.mrp) > Number(g.price) ? ` · MRP ${esc(inr(g.mrp))}` : ''} · ${tot} pcs</div></div>
            <span class="pill ${g.published ? (g.product_active ? 'approved' : 'cancelled') : 'pending'}">${g.published ? (g.product_active ? 'Live' : 'Hidden') : 'Draft'}</span></div>
          <table class="matrix"><thead><tr><th></th>${sizes.map((sz) => `<th>${esc(sz)}</th>`).join('')}</tr></thead>
            <tbody>${colours.map(([cn, hex]) => `<tr><th class="c"><span class="dot-c" style="background:${esc(hex)}"></span>${esc(cn)}</th>${sizes.map((sz) => {
              const v = vars.find((x) => x.colour === cn && x.size === sz);
              if (!v) return '<td></td>';
              const cls = v.stock <= 0 ? 'zero' : v.stock <= lim ? 'low' : 'ok';
              return `<td><button class="cell ${cls}" data-v="${v.variant_id}" aria-label="${esc(cn)} ${esc(sz)}: ${v.stock} pieces">${v.stock}${v.waiting > 0 ? '<sup>●</sup>' : ''}</button></td>`;
            }).join('')}</tr>`).join('')}</tbody></table>
          <div class="actions">
            <button class="btn small outline" data-edit="${g.product_id}">Edit</button>
            <button class="btn small outline label-btn" data-label="${g.product_id}">${(g.labels && g.labels.length) ? esc(g.labels.map(labelName).join(' · ')) : 'Pick a badge'}</button>
            ${g.line === 'plain' ? `<button class="btn small" data-fromblank="${g.product_id}">+ Move from blanks</button>` : ''}
            ${!g.published && isPartner() ? `<button class="btn small" data-pub="${g.product_id}">Publish to shop</button>` : ''}
            ${g.published && isPartner() ? `<button class="btn small outline" data-price="${g.product_id}">Change price</button>` : ''}
            ${g.published ? `<a class="btn small outline" target="_blank" rel="noopener" href="${esc(shopUrl())}">View in shop</a>` : ''}
            <button class="btn small outline" data-tags="${g.product_id}">QR tags</button>
            ${g.drop_name ? `<span class="pill" style="align-self:center">${esc(g.drop_name)}${g.drop_at && new Date(g.drop_at) > Date.now() ? ` · ${esc(when(g.drop_at))}` : ''}</span>` : ''}
            ${g.is_preorder ? '<span class="pill" style="align-self:center">Pre-order</span>' : ''}
            ${isPartner() && g.cost_price !== null ? `<span class="pill" style="align-self:center">Cost ${esc(inr(g.cost_price))} · margin ${Number(g.price) ? Math.round((1 - g.cost_price / g.price) * 100) : 0}%</span>` : ''}
          </div>
        </div>`;
      }).join('') : '<div class="empty">No products yet. Add your first tee.</div>'}
      <button class="btn block outline" data-dmg="tee" style="color:var(--pink)">Report damaged printed tees</button>
      ${gone.length ? `<details class="card" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">Deleted products (${gone.length})</summary>
        ${gone.map((p) => `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><span>${esc(p.name)}<div class="muted">deleted ${esc(day(p.deleted_at))} · ${esc(memberName(p.deleted_by))}</div></span>
          ${isPartner() ? `<button class="btn small outline" data-restore="${p.id}">Restore</button>` : ''}</div>`).join('')}</details>` : ''}`;

    view.querySelectorAll('[data-label]').forEach((b) => {
      b.onclick = async () => { const g = state.stock.find((v) => v.product_id === Number(b.dataset.label)); if (await pickLabels(g.product_id, g.product_name, [badgeOf(g)])) { await loadStock(); VIEWS.stock(view); } };
    });
    view.querySelectorAll('[data-fromblank]').forEach((b) => {
      b.onclick = async () => {
        const pid = Number(b.dataset.fromblank);
        const vars = state.stock.filter((v) => v.product_id === pid && v.active).sort((x, y) => x.colour.localeCompare(y.colour) || sizeSort(x.size, y.size));
        const g = vars[0];
        const bl = (v) => (blanks.find((x) => x.colour.toLowerCase() === v.colour.toLowerCase() && x.size === v.size && (x.fit || 'oversized') === (g.fit || 'oversized')) || {}).qty || 0;
        const body = panel(`<h1 style="margin-top:14px">Move plain tees to the shop</h1>
          <p class="sub">${esc(g.product_name)} · taken from ${esc(fitLabel(g.fit))} blank stock. No printing, so they are ready to sell right away.</p>
          ${vars.map((v) => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span><span class="dot-c" style="background:${esc(v.colour_hex)}"></span> ${esc(v.colour)} / ${esc(v.size)}<div class="muted">${bl(v)} plain in blank stock · ${v.stock} in shop</div></span>
            <input type="number" inputmode="numeric" min="0" max="${bl(v)}" data-mv="${v.variant_id}" placeholder="0" style="width:84px" ${bl(v) ? '' : 'disabled'}></div>`).join('')}
          <button class="btn block" id="mvGo" style="margin-top:16px">Move to shop</button>`);
        body.querySelector('#mvGo').onclick = async (e) => {
          const items = [...body.querySelectorAll('[data-mv]')].map((i) => ({ variant_id: Number(i.dataset.mv), qty: Number(i.value) || 0 })).filter((i) => i.qty > 0);
          if (!items.length) return toast('Enter how many to move', true);
          const firstEver = vars.every((v) => Number(v.stock) <= 0);
          e.currentTarget.disabled = true;
          try { const n = await q(sb.rpc('blanks_to_shop', { p_product: pid, p_items: items })); closePanel(); toast(`${n} Pure Essence tees now in the shop`); if (firstEver) await labelOnFirstStock(pid); VIEWS.stock(view); } catch (err) { toast(errText(err), true); e.target.disabled = false; }
        };
      };
    });
    view.querySelectorAll('[data-ff]').forEach((b) => { b.onclick = () => { state.fitFilter = b.dataset.ff; VIEWS.stock(view); }; });
    view.querySelectorAll('[data-dmg]').forEach((b) => { b.onclick = () => reportDamage(b.dataset.dmg, () => VIEWS.stock(view)); });
    view.querySelectorAll('[data-restore]').forEach((b) => {
      b.onclick = async () => { try { const n = await q(sb.rpc('restore_product', { p_id: Number(b.dataset.restore) })); toast(`${n} is back as a draft`); await loadStock(); VIEWS.stock(view); } catch (e) { toast(errText(e), true); } };
    });
    view.querySelector('#newProd').onclick = () => openProductForm();
    view.querySelector('#toPo').onclick = () => go('more', 'po');
    view.querySelectorAll('[data-dtf]').forEach((b) => {
      b.onclick = async () => {
        const buy = b.dataset.dtf === 'purchase';
        const prods = [...new Map(state.stock.map((x) => [x.product_id, x.product_name])).entries()];
        const v = await ask({ title: buy ? 'DTF prints bought' : 'Damaged DTF prints', fields: [
          { name: 'p', label: 'Design (tee)', type: 'select', options: prods }, { name: 'qty', label: 'Prints', type: 'number', required: true },
          ...(buy ? [{ name: 'cost', label: 'Total cost (₹, optional)', type: 'number' }] : []), { name: 'note', label: buy ? 'Vendor / bill no.' : 'What happened?' }], ok: 'Save' });
        if (!v) return;
        try { const left = await q(sb.rpc('add_dtf', { p_product: Number(v.p), p_qty: Number(v.qty), p_reason: b.dataset.dtf, p_cost: num(v.cost), p_note: v.note || null })); toast(`${left} DTF prints now`); VIEWS.stock(view); } catch (e) { toast(errText(e), true); }
      };
    });
    view.querySelectorAll('[data-blank]').forEach((b) => {
      b.onclick = async () => {
        const buy = b.dataset.blank === 'purchase';
        const v = await ask({ title: buy ? 'Blank tees bought' : 'Damaged blank tees', fields: [
          { name: 'fit', label: 'Type', type: 'select', value: FITS.some(([k]) => k === ff) ? ff : 'oversized', options: FITS },
          { name: 'colour', label: 'Colour', value: 'Black', required: true }, { name: 'size', label: 'Size', type: 'select', value: 'L', options: PRESET_SIZES.map((z) => [z, z]) },
          { name: 'qty', label: 'Pieces', type: 'number', required: true }, ...(buy ? [{ name: 'cost', label: 'Total cost (₹, optional)', type: 'number' }] : []),
          { name: 'note', label: buy ? 'Supplier / bill no.' : 'What happened?' }], ok: 'Save' });
        if (!v) return;
        const preset = PRESET_COLOURS.find((c) => c[0].toLowerCase() === v.colour.trim().toLowerCase());
        try { const left = await q(sb.rpc('add_blanks', { p_colour: v.colour, p_hex: preset ? preset[1] : null, p_size: v.size, p_qty: Number(v.qty), p_reason: b.dataset.blank, p_cost: num(v.cost), p_note: v.note || null, p_fit: v.fit }));
          toast(`${fitLabel(v.fit)} ${v.colour} ${v.size}: ${left} blank pieces now`); VIEWS.stock(view); } catch (e) { toast(errText(e), true); }
      };
    });
    view.querySelectorAll('[data-tags]').forEach((b) => {
      b.onclick = () => printTags(state.stock.filter((v) => v.product_id === Number(b.dataset.tags) && v.active && v.stock > 0).map((v) => ({ v, n: v.stock })));
    });
    view.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => stockCell(Number(b.dataset.v), () => VIEWS.stock(view)); });
    view.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => openProductForm(Number(b.dataset.edit)); });
    view.querySelectorAll('[data-pub]').forEach((b) => {
      b.onclick = async () => { try { await q(sb.rpc('publish_product', { p_id: Number(b.dataset.pub) })); C.confetti(0.7); toast('Live in the shop!'); VIEWS.stock(view); } catch (e) { toast(errText(e), true); } };
    });
    view.querySelectorAll('[data-price]').forEach((b) => {
      b.onclick = async () => {
        const g = state.stock.find((v) => v.product_id === Number(b.dataset.price));
        const v = await ask({
          title: `New price for ${g.product_name}`, html: `<p class="muted">Changes of up to ${esc(inr(num(state.settings.no_vote_below) || 0))} on price and MRP go live straight away. Bigger changes need all ${partners().length} partners.</p>`,
          fields: [{ name: 'price', label: 'Selling price (₹)', type: 'number', required: true, value: g.price }, { name: 'mrp', label: 'MRP (₹)', type: 'number', required: true, value: g.mrp },
            { name: 'why', label: 'Why?', required: true, placeholder: 'e.g. Diwali sale' }],
          ok: 'Send for approval',
        });
        if (!v) return;
        try { await q(sb.rpc('raise_request', { p_type: 'price_change', p_amount: null, p_description: v.why, p_proof_path: null, p_payload: { product_id: g.product_id, price: num(v.price), mrp: num(v.mrp) } }));
          const lim = num(state.settings.no_vote_below) || 0;
          if (Math.abs(num(v.price) - Number(g.price)) <= lim && Math.abs(num(v.mrp) - Number(g.mrp)) <= lim) { toast(`${g.product_name} is now ${inr(num(v.price))}. Small change, no vote needed.`); await loadStock(); VIEWS.stock(view); return; }
          toast('Sent to partners for approval'); } catch (e) { toast(errText(e), true); }
      };
    });
  };

  async function stockCell(vid, done) {
    const v = state.stock.find((x) => x.variant_id === vid);
    const body = panel(`
      <h1 style="margin-top:14px">${esc(v.product_name)}</h1>
      <p class="sub"><span class="dot-c" style="background:${esc(v.colour_hex)}"></span>${esc(v.colour)} / ${esc(v.size)} · <b>${v.stock}</b> in stock · SKU ${esc(v.sku)}</p>
      <h2>Add pieces from production</h2>
      <div class="chipset">${[1, 5, 10, 25, 50].map((n) => `<button data-q="${n}">+${n}</button>`).join('')}</div>
      <label for="qCustom">Or exact number</label>
      <div class="row2"><input id="qCustom" type="number" min="1" inputmode="numeric" placeholder="e.g. 36"><button class="btn" id="qAdd">Add</button></div>
      <label for="qNote">Note (optional)</label><input id="qNote" placeholder="Batch / printer name">
      <button class="btn outline block" id="qTag" style="margin-top:14px">Print QR price tags for this size</button>
      <h2>Piece-by-piece history</h2><div id="qHist" class="card"><div class="muted">Loading…</div></div>
      <h2>Damaged or missing piece?</h2>
      <p class="muted">Removing stock needs all ${partners().length} partners to approve.</p>
      <button class="btn outline block" id="qWo" style="color:var(--pink)">Report damaged stock</button>`);
    const add = async (n) => {
      try {
        const pidOf = (state.stock.find((x) => x.variant_id === vid) || {}).product_id;
        const firstEver = pidOf && state.stock.filter((x) => x.product_id === pidOf).every((x) => Number(x.stock) <= 0);
        const left = await q(sb.rpc('add_stock', { p_variant: vid, p_qty: n, p_reason: 'production', p_note: body.querySelector('#qNote').value || null }));
        toast(`+${n} added · ${left} in stock`);
        closePanel();
        if (firstEver) await labelOnFirstStock(pidOf);
        done();
      } catch (e) { toast(errText(e), true); }
    };
    body.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => add(Number(b.dataset.q)); });
    body.querySelector('#qAdd').onclick = () => { const n = Number(body.querySelector('#qCustom').value); if (n > 0) add(n); else toast('Enter a number', true); };
    q(sb.from('stock_history').select('*').eq('variant_id', vid).order('id', { ascending: false }).limit(50)).then((h) => {
      const RS = { opening: 'Opening stock', production: 'Printed / added', sale: 'Sold', cancel: 'Order cancelled', rto: 'RTO back', return: 'Returned', replacement_out: 'Exchange sent', writeoff: 'Written off', damaged: 'Damaged (vendor claim)', vendor_replace: 'Vendor replaced', damage_undo: 'Damage claim cancelled' };
      body.querySelector('#qHist').innerHTML = h.length ? h.map((x) => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span>${esc(RS[x.reason] || x.reason)}${x.order_no ? ` · ${esc(x.order_no)}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}
        <div class="muted">${esc(when(x.at))}${x.by_name ? ` · ${esc(x.by_name)}` : ''}</div></span><b class="${x.qty > 0 ? 'pos' : 'neg'}">${x.qty > 0 ? '+' : ''}${x.qty}</b></div>`).join('') : '<div class="muted">No movement yet.</div>';
    }).catch(() => {});
    body.querySelector('#qTag').onclick = async () => {
      const r = await ask({ title: 'How many tags?', fields: [{ name: 'n', label: 'Tags to print', type: 'number', required: true, value: Math.max(1, v.stock) }], ok: 'Print' });
      if (r) printTags([{ v, n: Math.min(200, Math.max(1, Number(r.n) || 1)) }]);
    };
    body.querySelector('#qWo').onclick = async () => {
      const r = await ask({ title: 'Report damaged stock', fields: [{ name: 'qty', label: 'How many pieces?', type: 'number', required: true, value: 1 }, { name: 'why', label: 'What happened?', required: true, placeholder: 'Print smudged, hole, lost…' }], ok: 'Send for approval', okClass: 'bad' });
      if (!r) return;
      try { await q(sb.rpc('raise_request', { p_type: 'stock_writeoff', p_amount: null, p_description: r.why, p_proof_path: null, p_payload: { variant_id: vid, qty: Number(r.qty) } })); toast('Sent to partners'); closePanel(); } catch (e) { toast(errText(e), true); }
    };
  }

  const PRESET_COLOURS = [['Black', '#0b0b0c'], ['White', '#ffffff'], ['Bone', '#e9e4d8'], ['Grey Melange', '#9a9a9f'], ['Navy', '#1b2a4a'], ['Olive', '#5b6236'],
    ['Maroon', '#6b1020'], ['Beige', '#d6c3a1'], ['Lavender', '#b9a6e0'], ['Lime', '#c6ff00'], ['Hot Pink', '#ff2e88'], ['Sky Blue', '#8cc8f0']];
  const PRESET_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
  // product types: tees in two fits, and hoodies
  const FITS = [['oversized', 'Oversized'], ['regular', 'Regular Fit'], ['hoodie', 'Hoodie']];
  const fitLabel = (f) => (f === 'regular' ? 'Regular Fit' : f === 'hoodie' ? 'Hoodie' : 'Oversized');
  const FIT_TYPE = { oversized: 'Oversized Tee', regular: 'Regular Fit Tee', hoodie: 'Hoodie' };
  const LABELS = [['new', 'New arrival'], ['premium', 'Premium'], ['bestseller', 'Bestseller'], ['limited', 'Limited edition'], ['restocked', 'Restocked'], ['prebook', 'Pre-book'], ['coming_soon', 'Coming soon'], ['none', 'No label']];
  const LABEL_HELP = { new: 'Shows in New arrivals', premium: 'Premium collection', bestseller: 'Pinned with bestsellers', limited: 'Few pieces, never restocked', restocked: 'Back in stock', prebook: 'Customers order now, you make it', coming_soon: 'Visible, cannot be ordered yet' };
  const labelName = (l) => (LABELS.find((x) => x[0] === (l || 'none')) || LABELS[LABELS.length - 1])[1];
  // ONE hand-picked badge per tee. New, Restocked and Bestseller are added by the app.
  const BADGES = [['none', 'No badge', 'Only the automatic labels'], ['premium', 'Premium', 'Premium collection'], ['limited', 'Limited edition', 'Few pieces, never restocked'],
    ['prebook', 'Pre-book', 'Customers order now, you make it'], ['coming_soon', 'Coming soon', 'Visible, cannot be ordered yet']];
  const BADGE_KEYS = BADGES.map((b) => b[0]);
  const badgeOf = (g) => ((g.badge || g.labels || []).find((x) => BADGE_KEYS.includes(x) && x !== 'none') || 'none');
  const autoNote = () => `<div class="hint auto-note"><b>Automatic:</b> <span class="lbl-auto">New</span> for ${num(state.settings.label_new_days) || 30} days after launch,
    <span class="lbl-auto">Restocked</span> when a sold-out size comes back, <span class="lbl-auto">Bestseller</span> from real sales. You don't need to set these.</div>`;
  const badgeButtons = (cur) => `<div class="label-pick">${BADGES.map(([k, l, h]) => `<button type="button" data-lp="${k}" class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}"><b>${l}</b><span>${h}</span></button>`).join('')}</div>`;
  async function pickLabels(pid, name, current) {
    let cur = (current || []).find((x) => BADGE_KEYS.includes(x)) || 'none';
    return new Promise((resolve) => {
      const draw = () => {
        const body = panel(`<h1 style="margin-top:14px">Badge for ${esc(name)}</h1>
          <p class="sub">Pick one. It shows on the tee in the shop.</p>
          ${badgeButtons(cur)}${autoNote()}
          <button class="btn block" id="lpSave" style="margin-top:16px">Save badge</button>`);
        body.querySelectorAll('[data-lp]').forEach((x) => { x.onclick = () => { cur = x.dataset.lp; draw(); }; });
        body.querySelector('#lpSave').onclick = async () => {
          try { await q(sb.rpc('set_product_labels', { p_product: pid, p_labels: cur === 'none' ? [] : [cur] })); closePanel(); toast(`${name}: ${cur === 'none' ? 'no badge' : labelName(cur)}`); resolve(true); } catch (e) { toast(errText(e), true); }
        };
      };
      draw();
    });
  }
  // New is automatic now, so first stock no longer needs a question
  async function labelOnFirstStock() {}

  const NECKS = ['Round neck', 'Rib crew neck', 'Polo collar', 'V neck', 'Henley'];
  const SLEEVES = ['Half sleeve', 'Full sleeve', 'Sleeveless'];
  const PRINTS = ['DTF print', 'Screen print', 'Puff print', 'Embroidery', 'Patchwork', 'No print (plain)'];
  const PLACES = ['Front', 'Back', 'Front and back', 'Pocket', 'Sleeve'];

  // ---------------- the listing: everything the shop needs, in one go
  async function openProductForm(pid) {
    const [prod, bundles] = await Promise.all([
      pid ? q(sb.from('products').select('*').eq('id', pid).single()) : null,
      q(sb.from('bundles').select('*').eq('active', true)).catch(() => []),
    ]);
    const existing = pid ? state.stock.filter((v) => v.product_id === pid) : [];
    const d = (prod && prod.details) || {};
    const live = prod && prod.published_at;
    const P = isPartner();
    const localDT = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '');
    const f = {
      line: (prod && prod.line) || 'designed',
      fit: (prod && prod.fit) || (FITS.some(([k]) => k === state.fitFilter) ? state.fitFilter : 'oversized'),
      name: prod ? prod.name : '', cat: prod && prod.category_id ? String(prod.category_id) : '', type: prod ? prod.type : 'Oversized Tee',
      desc: prod ? prod.description : '', highlights: (d.highlights || []).join('\n'),
      labels: new Set(prod ? [badgeOf({ labels: prod.labels && prod.labels.length ? prod.labels : [prod.shop_label] })].filter((x) => x !== 'none') : []),
      mrp: prod ? prod.mrp : '', price: prod ? prod.price : '', cost: prod && Number(prod.cost_price) ? prod.cost_price : '', fab: (prod && prod.fabric_type) || 'cotton',
      fabric: prod ? prod.fabric || '' : '100% Cotton', gsm: prod && prod.gsm ? prod.gsm : '', neck: d.neck || 'Round neck', sleeve: d.sleeve || 'Half sleeve',
      print_type: d.print_type || '', print_place: d.print_place || '', care: d.care || 'Machine wash cold, inside out. Do not iron on print.', model: d.model || '',
      drop: (prod && prod.drop_name) || '', dropAt: localDT(prod && prod.drop_at), limited: (prod && prod.limited_qty) || '',
      feat: !!(prod && prod.featured), active: prod ? prod.active : true,
      offer: 'none', ocode: '', okind: 'percent', oval: '', oend: '', ocombo: new Set(),
      colours: new Map(existing.length ? existing.map((v) => [v.colour, v.colour_hex]) : []),
      sizes: new Set(existing.length ? existing.map((v) => v.size) : ['S', 'M', 'L', 'XL', 'XXL']),
      images: prod ? [...(prod.images || [])] : [],
      stock: {},
    };
    if (!prod && f.line === 'plain') f.print_type = 'No print (plain)';
    const opt = (list, val) => list.map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('');
    const blanksFor = async () => (f.line === 'plain' ? q(sb.from('blank_stock').select('*').eq('fit', f.fit)).catch(() => []) : []);
    let blankRows = await blanksFor();
    const step = (n, t, sub2) => `<div class="lst-h"><span>${n}</span><div><b>${t}</b>${sub2 ? `<small>${sub2}</small>` : ''}</div></div>`;

    const draw = () => {
      const off = num(f.mrp) && num(f.price) && num(f.price) < num(f.mrp) ? Math.round((1 - num(f.price) / num(f.mrp)) * 100) : 0;
      const margin = P && num(f.cost) && num(f.price) ? Math.round((1 - num(f.cost) / num(f.price)) * 100) : null;
      const blankQty = (c, z) => ((blankRows.find((b) => b.colour.toLowerCase() === c.toLowerCase() && b.size === z) || {}).qty || 0);
      const sizes = [...f.sizes].sort(sizeSort);
      const body = panel(`
        <h1 style="margin-top:14px">${prod ? `Edit ${esc(prod.name)}` : 'List a new tee'}</h1>
        <p class="sub">${prod ? 'Change anything below and save.' : `Fill in everything once. The shop page, collections, offer and opening stock are all set when you save.${!P ? ' A partner publishes it to the shop.' : ''}`}</p>

        ${step(1, 'What is it?')}
        <div class="fit-choose">${[['designed', 'Designed tee', 'Printed with a design'], ['plain', 'Pure Essence', 'Plain tee, no design, listed by colour']].map(([k, l, s2]) => `<button type="button" data-line="${k}" class="${f.line === k ? 'on' : ''}"><b>${l}</b><span>${s2}</span></button>`).join('')}</div>
        <div class="fit-choose" style="margin-top:10px">${FITS.map(([k, l]) => `<button type="button" data-fit="${k}" class="${f.fit === k ? 'on' : ''}"><b>${l}</b><span>${k === 'regular' ? 'True to size, classic shoulder' : k === 'hoodie' ? 'Hooded, heavier fleece' : 'Dropped shoulder, boxy and long'}</span></button>`).join('')}</div>

        ${step(2, 'Name and category')}
        <label for="pName">Name</label><input id="pName" data-k="name" value="${esc(f.name)}" placeholder="${f.line === 'plain' ? `Pure Essence ${fitLabel(f.fit)}` : 'e.g. Kesari Sunset'}">
        ${f.line === 'plain' ? '<div class="hint">In the shop every colour shows as its own tee, named by colour, under Pure Essence.</div>' : ''}
        <div class="row2">
          <div><label for="pCat">Category</label><select id="pCat" data-k="cat"><option value="">None</option>${state.categories.map((c) => `<option value="${c.id}" ${f.cat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="new">+ New category</option></select></div>
          <div><label for="pType">Type</label><input id="pType" data-k="type" value="${esc(f.type)}" list="types"><datalist id="types"><option>Oversized Tee</option><option>Regular Fit Tee</option><option>Hoodie</option><option>Graphic Tee</option><option>Hoodie</option><option>Sweatshirt</option></datalist></div>
        </div>

        ${step(3, 'Badge', 'Pick one, or none')}
        ${badgeButtons([...f.labels][0] || 'none')}${autoNote()}
        ${P && (f.labels.has('coming_soon') || f.labels.has('limited') || f.drop || f.dropAt || f.limited) ? `<div class="row2">
          <div><label for="pDropAt">Launch date and time</label><input id="pDropAt" data-k="dropAt" type="datetime-local" value="${esc(f.dropAt)}"></div>
          <div><label for="pLimited">Limited to (pieces)</label><input id="pLimited" data-k="limited" type="number" inputmode="numeric" value="${esc(f.limited)}" placeholder="e.g. 50"></div></div>
          <label for="pDrop">Drop name (optional)</label><input id="pDrop" data-k="drop" value="${esc(f.drop)}" placeholder="e.g. Drop 01 · Chrome">
          <div class="hint">The shop shows a countdown until the launch time, then it goes on sale by itself.</div>` : ''}

        ${step(4, 'Price')}
        <div class="row2">
          <div><label for="pMrp">MRP (₹)</label><input id="pMrp" data-k="mrp" type="number" inputmode="decimal" value="${esc(f.mrp)}" ${live ? 'disabled' : ''}></div>
          <div><label for="pPrice">Selling price (₹)</label><input id="pPrice" data-k="price" type="number" inputmode="decimal" value="${esc(f.price)}" ${live ? 'disabled' : ''}></div>
        </div>
        <div class="hint" id="offHint">${live ? 'Price is locked on live products. Use "Change price" on the Stock card (all partners approve).' : off ? `Shop shows ${off}% OFF` : num(f.mrp) && num(f.price) ? 'No discount shown' : ''}</div>
        ${P ? `<div class="row2">
          <div><label for="pCost">Cost per piece (₹)</label><input id="pCost" data-k="cost" type="number" inputmode="decimal" value="${esc(f.cost)}" placeholder="Blank + print + packing"></div>
          <div><label for="pFab">GST group</label><select id="pFab" data-k="fab"><option value="cotton" ${f.fab !== 'synthetic' ? 'selected' : ''}>Cotton · HSN ${esc(state.settings.hsn_cotton || '61091000')}</option><option value="synthetic" ${f.fab === 'synthetic' ? 'selected' : ''}>Synthetic · HSN ${esc(state.settings.hsn_synthetic || '610990')}</option></select></div></div>
          <div class="hint" id="marginHint">${margin !== null ? `Margin ${margin}% before shipping and ads. Only partners see cost.` : 'Only partners see cost. Production batches update it automatically.'}</div>` : ''}

        ${P ? `${step(5, 'Offer on this tee', 'Optional')}
        <div class="chipset">${[['none', 'No offer'], ['code', 'Code for this tee'], ['combo', 'Add to a combo']].map(([k, l]) => `<button type="button" data-offer="${k}" class="${f.offer === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${f.offer === 'code' ? `<div class="row2"><div><label for="oCode">Code</label><input id="oCode" data-k="ocode" value="${esc(f.ocode)}" placeholder="e.g. KESARI20" style="text-transform:uppercase"></div>
          <div><label for="oKind">Type</label><select id="oKind" data-k="okind"><option value="percent" ${f.okind === 'percent' ? 'selected' : ''}>% off</option><option value="flat" ${f.okind === 'flat' ? 'selected' : ''}>₹ off</option></select></div></div>
          <div class="row2"><div><label for="oVal">${f.okind === 'percent' ? 'Percent off' : 'Rupees off'}</label><input id="oVal" data-k="oval" type="number" inputmode="decimal" value="${esc(f.oval)}"></div>
          <div><label for="oEnd">Valid till (optional)</label><input id="oEnd" data-k="oend" type="date" value="${esc(f.oend)}"></div></div>
          <div class="hint">Works only on this tee. Shows on its shop page and in the bag's coupon list.</div>` : ''}
        ${f.offer === 'combo' ? (bundles.length ? bundles.map((bn) => { const all = !(bn.product_ids || []).length; return `<label class="row" style="justify-content:flex-start;gap:10px;color:var(--text);padding:6px 0"><input type="checkbox" data-combo="${bn.id}" style="width:auto" ${all || f.ocombo.has(bn.id) ? 'checked' : ''} ${all ? 'disabled' : ''}> ${esc(bn.name)} <span class="muted">${all ? '(already every tee)' : `${(bn.product_ids || []).length} tees`}</span></label>`; }).join('') : '<div class="hint">No combos yet. Make one in More → Coupons & combos.</div>') : ''}` : ''}

        ${step(P ? 6 : 5, 'Product details', 'Shown on the shop page')}
        <div class="row2">
          <div><label for="pFabric">Fabric</label><input id="pFabric" data-k="fabric" value="${esc(f.fabric)}" placeholder="100% Cotton"></div>
          <div><label for="pGsm">GSM</label><input id="pGsm" data-k="gsm" type="number" inputmode="numeric" value="${esc(f.gsm)}" placeholder="${f.fit === 'regular' ? '180' : f.fit === 'hoodie' ? '320' : '240'}"></div>
        </div>
        <div class="row2">
          <div><label for="pNeck">Neck</label><select id="pNeck" data-k="neck">${opt(NECKS, f.neck)}</select></div>
          <div><label for="pSleeve">Sleeve</label><select id="pSleeve" data-k="sleeve">${opt(SLEEVES, f.sleeve)}</select></div>
        </div>
        ${f.line === 'plain' ? '' : `<div class="row2">
          <div><label for="pPrint">Print type</label><select id="pPrint" data-k="print_type"><option value="">Choose</option>${opt(PRINTS, f.print_type)}</select></div>
          <div><label for="pPlace">Print on</label><select id="pPlace" data-k="print_place"><option value="">Choose</option>${opt(PLACES, f.print_place)}</select></div>
        </div>`}
        <label for="pDesc">Description</label><textarea id="pDesc" data-k="desc" placeholder="The story of the design, how it feels, how to style it">${esc(f.desc)}</textarea>
        <label for="pHigh">Highlights (one per line)</label><textarea id="pHigh" data-k="highlights" placeholder="Heavy 240 GSM cotton&#10;Pre-shrunk, keeps its shape&#10;Print will not crack">${esc(f.highlights)}</textarea>
        <label for="pCare">Wash care</label><input id="pCare" data-k="care" value="${esc(f.care)}">
        <label for="pModel">Model info (optional)</label><input id="pModel" data-k="model" value="${esc(f.model)}" placeholder="e.g. Model is 5'11&quot; and wears L">

        ${step(P ? 7 : 6, 'Colours, sizes and photos')}
        <div class="chipset" id="pColours">${PRESET_COLOURS.map(([n, h]) => `<button type="button" data-col="${esc(n)}" data-hex="${h}" class="${f.colours.has(n) ? 'on' : ''}"><i style="background:${h}"></i>${esc(n)}</button>`).join('')}
          ${[...f.colours.entries()].filter(([n]) => !PRESET_COLOURS.some((x) => x[0] === n)).map(([n, h]) => `<button type="button" data-col="${esc(n)}" data-hex="${esc(h)}" class="on"><i style="background:${esc(h)}"></i>${esc(n)}</button>`).join('')}
          <button type="button" id="addCol">+ Other colour</button></div>
        <div class="chipset" id="pSizes" style="margin-top:10px">${PRESET_SIZES.map((z) => `<button type="button" data-size="${z}" class="${f.sizes.has(z) ? 'on' : ''}">${z}</button>`).join('')}</div>
        <div class="hint">${f.colours.size} colour(s) × ${f.sizes.size} size(s) = ${f.colours.size * f.sizes.size} variants${existing.length ? '. Existing sizes are never deleted.' : ''}</div>
        <label for="pImgs">Photos</label>
        <input id="pImgs" type="file" accept="image/*" multiple>
        <div class="thumbs">${f.images.map((src, i) => `<button type="button" class="linkish" data-rmimg="${i}" title="Remove"><img src="${esc(src)}" alt="Photo ${i + 1}"></button>`).join('')}</div>
        <div class="hint">First photo is the cover. Tap a photo to remove it. Without photos the shop draws the tee in its colour.</div>

        ${!prod && f.colours.size ? `${step(P ? 8 : 7, 'Opening stock', f.line === 'plain' ? `Taken from ${fitLabel(f.fit)} blank stock` : 'Pieces ready to sell now (optional)')}
          <div class="table-wrap"><table class="matrix"><thead><tr><th></th>${sizes.map((z) => `<th>${esc(z)}</th>`).join('')}</tr></thead><tbody>
          ${[...f.colours.entries()].map(([c, h]) => `<tr><th class="c"><span class="dot-c" style="background:${esc(h)}"></span>${esc(c)}</th>${sizes.map((z) => {
            const k = `${c}|${z}`; const mx = f.line === 'plain' ? blankQty(c, z) : 9999;
            return `<td><input class="stk-in" type="number" inputmode="numeric" min="0" ${f.line === 'plain' ? `max="${mx}" placeholder="${mx}"` : 'placeholder="0"'} data-stk="${esc(k)}" value="${esc(f.stock[k] || '')}" ${f.line === 'plain' && !mx ? 'disabled' : ''}></td>`;
          }).join('')}</tr>`).join('')}</tbody></table></div>
          ${f.line === 'plain' ? '<div class="hint">Grey number = plain pieces in blank stock you can move.</div>' : ''}` : ''}

        ${step(P ? (prod ? 8 : 9) : (prod ? 7 : 8), 'Show in the shop')}
        <label class="row" style="justify-content:flex-start;gap:10px;color:var(--text)"><input type="checkbox" data-k="feat" id="pFeat" style="width:auto" ${f.feat ? 'checked' : ''}> Feature it on the home page</label>
        ${prod ? `<label class="row" style="justify-content:flex-start;gap:10px;color:var(--text)"><input type="checkbox" data-k="active" id="pActive" style="width:auto" ${f.active ? 'checked' : ''}> Visible in the shop</label>` : ''}
        <div class="lst-sum">${esc(f.name || 'Untitled')} · ${f.line === 'plain' ? 'Pure Essence' : 'Designed'} · ${fitLabel(f.fit)}${f.labels.size ? ` · ${[...f.labels].map(labelName).join(', ')}` : ''}${num(f.price) ? ` · ${esc(inr(f.price))}` : ''}${off ? ` (${off}% off)` : ''}</div>
        <button class="btn block" id="pSave">${prod ? 'Save changes' : P ? 'Save and publish' : 'Save draft'}</button>
        ${prod && P ? '<button class="btn block outline" id="pDel" style="color:var(--pink);border-color:rgba(255,79,154,.4);margin-top:10px">Delete this product</button>' : ''}`);

      // every field writes straight into f, so a redraw never loses typing
      body.querySelectorAll('[data-k]').forEach((el) => {
        const k = el.dataset.k;
        const upd = () => { f[k] = el.type === 'checkbox' ? el.checked : el.value; if (k === 'mrp' || k === 'price' || k === 'cost') liveHints(); };
        el.addEventListener('input', upd); el.addEventListener('change', upd);
      });
      const liveHints = () => {
        const o = num(f.mrp) && num(f.price) && num(f.price) < num(f.mrp) ? Math.round((1 - num(f.price) / num(f.mrp)) * 100) : 0;
        const oh = body.querySelector('#offHint'); if (oh && !live) oh.textContent = o ? `Shop shows ${o}% OFF` : num(f.mrp) && num(f.price) ? (num(f.price) > num(f.mrp) ? 'Selling price cannot be more than MRP' : 'No discount shown') : '';
        const mh = body.querySelector('#marginHint'); if (mh && num(f.cost) && num(f.price)) mh.textContent = `Margin ${Math.round((1 - num(f.cost) / num(f.price)) * 100)}% before shipping and ads. Only partners see cost.`;
      };
      body.querySelectorAll('[data-stk]').forEach((el) => { el.oninput = () => { f.stock[el.dataset.stk] = el.value; }; });
      const redraw = () => { const y = panelEl.p.scrollTop; draw(); panelEl.p.scrollTop = y; };
      body.querySelectorAll('[data-line]').forEach((x) => {
        x.onclick = async () => {
          f.line = x.dataset.line;
          if (!prod && (!f.name || /^Pure Essence/.test(f.name))) f.name = f.line === 'plain' ? `Pure Essence ${fitLabel(f.fit)}` : '';
          if (f.line === 'plain') f.print_type = 'No print (plain)'; else if (f.print_type === 'No print (plain)') f.print_type = '';
          blankRows = await blanksFor(); redraw();
        };
      });
      body.querySelectorAll('[data-fit]').forEach((x) => {
        x.onclick = async () => {
          f.fit = x.dataset.fit;
          if (!prod && /^Pure Essence/.test(f.name)) f.name = `Pure Essence ${fitLabel(f.fit)}`;
          if (['', 'Oversized Tee', 'Regular Fit Tee', 'Hoodie'].includes(f.type.trim())) f.type = FIT_TYPE[f.fit] || 'Oversized Tee';
          blankRows = await blanksFor(); redraw();
        };
      });
      body.querySelectorAll('[data-lp]').forEach((x) => {
        x.onclick = () => {
          const k = x.dataset.lp;
          f.labels = new Set(k === 'none' ? [] : [k]);
          redraw();
        };
      });
      body.querySelectorAll('[data-offer]').forEach((x) => {
        x.onclick = () => {
          f.offer = x.dataset.offer;
          if (f.offer === 'code' && !f.ocode) f.ocode = `${(f.name || 'TEE').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8) || 'TEE'}10`;
          if (f.offer === 'code' && !f.oval) f.oval = '10';
          redraw();
        };
      });
      body.querySelectorAll('[data-combo]').forEach((x) => { x.onchange = () => { const id = Number(x.dataset.combo); if (x.checked) f.ocombo.add(id); else f.ocombo.delete(id); }; });
      body.querySelectorAll('[data-col]').forEach((x) => {
        x.onclick = () => { const n = x.dataset.col; if (f.colours.has(n)) { if (!existing.some((v) => v.colour === n)) f.colours.delete(n); else toast('Existing colours stay; hide them by editing stock instead'); } else f.colours.set(n, x.dataset.hex); redraw(); };
      });
      body.querySelector('#addCol').onclick = async () => {
        const v = await ask({ title: 'Add a colour', fields: [{ name: 'name', label: 'Colour name', required: true, placeholder: 'e.g. Acid Grey' }, { name: 'hex', label: 'Colour', type: 'color', value: '#777777' }], ok: 'Add' });
        if (v && v.name.trim()) { f.colours.set(v.name.trim(), v.hex); draw(); }
      };
      body.querySelectorAll('[data-size]').forEach((x) => {
        x.onclick = () => { const z = x.dataset.size; if (f.sizes.has(z)) { if (!existing.some((v) => v.size === z)) f.sizes.delete(z); } else f.sizes.add(z); redraw(); };
      });
      body.querySelectorAll('[data-rmimg]').forEach((x) => { x.onclick = () => { f.images.splice(Number(x.dataset.rmimg), 1); redraw(); }; });
      body.querySelector('#pImgs').onchange = async (e) => {
        const files = [...e.target.files];
        if (!files.length) return;
        toast(`Uploading ${files.length} photo(s)…`);
        for (const fl of files) {
          if (fl.size > 8 * 1024 * 1024) { toast(`${fl.name} is over 8 MB`, true); continue; }
          const path = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${fl.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-40)}`;
          const { error } = await sb.storage.from('products').upload(path, fl, { upsert: false });
          if (error) { toast(errText(error), true); continue; }
          f.images.push(sb.storage.from('products').getPublicUrl(path).data.publicUrl);
        }
        redraw();
      };
      const del = body.querySelector('#pDel');
      if (del) del.onclick = async () => {
        const left = existing.reduce((t, v) => t + Math.max(0, v.stock), 0);
        const v = await ask({ title: `Delete ${prod.name}?`, html: `<p class="muted">It disappears from the shop, stock and billing. Past orders, reports and books keep it. You can restore it later from the bottom of the Stock screen.</p>${left ? `<div class="disc-warn">${left} pieces are still in stock. They will be hidden too.</div>` : ''}`,
          fields: [{ name: 'why', label: 'Why? (optional)', placeholder: 'e.g. Added by mistake / design discontinued' }], ok: 'Delete', okClass: 'bad' });
        if (!v) return;
        try { await q(sb.rpc('delete_product', { p_id: prod.id, p_reason: v.why || null })); closePanel(); toast(`${prod.name} deleted`); await loadStock(); state.tab = 'stock'; render(); } catch (err) { toast(errText(err), true); }
      };

      body.querySelector('#pSave').onclick = async (e) => {
        const btn = e.currentTarget;
        const name = (f.name || (f.line === 'plain' ? `Pure Essence ${fitLabel(f.fit)}` : '')).trim();
        if (!name) return toast('Enter the product name', true);
        if (!live && (!num(f.mrp) || !num(f.price))) return toast('Enter MRP and selling price', true);
        if (!live && num(f.price) > num(f.mrp)) return toast('Selling price cannot be more than MRP', true);
        if (!f.colours.size || !f.sizes.size) return toast('Choose at least one colour and one size', true);
        if (P && f.offer === 'code' && (!/^[A-Za-z0-9_-]{3,20}$/.test(f.ocode.trim()) || !num(f.oval))) return toast('Offer: enter a code (3-20 letters/numbers) and a value', true);
        btn.disabled = true; btn.textContent = 'Saving…';
        const warn = [];
        try {
          let catId = f.cat;
          if (catId === 'new') {
            const v = await ask({ title: 'New category', fields: [{ name: 'name', label: 'Name', required: true, placeholder: 'e.g. Graphic Tees' }], ok: 'Create' });
            if (!v) { btn.disabled = false; btn.textContent = 'Save'; return; }
            catId = await q(sb.rpc('upsert_category', { p_name: v.name, p_sort: state.categories.length + 1 }));
          }
          const variants = [];
          f.colours.forEach((hex, colour) => f.sizes.forEach((size) => variants.push({ colour, colour_hex: hex, size })));
          const details = { neck: f.neck, sleeve: f.sleeve, print_type: f.line === 'plain' ? '' : f.print_type, print_place: f.line === 'plain' ? '' : f.print_place, care: f.care, model: f.model,
            highlights: f.highlights.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8) };
          const id = await q(sb.rpc('upsert_product', {
            p: {
              id: prod ? prod.id : null, name, category_id: catId ? Number(catId) : null, type: f.type,
              description: f.desc, fabric: f.fabric || null, gsm: f.gsm ? Number(f.gsm) : null,
              mrp: num(live ? prod.mrp : f.mrp), price: num(live ? prod.price : f.price), images: f.images,
              featured: !!f.feat, active: !!f.active, publish: true, variants, fit: f.fit, line: f.line, labels: [...f.labels], details,
            },
          }));
          if (P && id) {
            const wasDrop = prod && (prod.drop_name || prod.drop_at || prod.limited_qty);
            if (f.drop || f.dropAt || f.limited || wasDrop) {
              await q(sb.rpc('set_product_drop', { p_product: id, p_drop_name: f.drop || null, p_drop_at: f.dropAt ? new Date(f.dropAt).toISOString() : null,
                p_limited: f.limited ? Number(f.limited) : null, p_preorder: f.labels.has('prebook') })).catch((x) => warn.push(errText(x)));
            }
            if (f.cost !== '' && f.cost !== null && Number(f.cost) !== Number(prod && prod.cost_price)) await q(sb.rpc('set_cost_price', { p_product: id, p_cost: Number(f.cost) })).catch((x) => warn.push(errText(x)));
            if (f.fab && f.fab !== ((prod && prod.fabric_type) || 'cotton')) await q(sb.rpc('set_product_tax', { p_product: id, p_fabric_type: f.fab, p_hsn: null })).catch((x) => warn.push(errText(x)));
            if (f.offer === 'code') {
              await q(sb.rpc('save_coupon', { p: { code: f.ocode.trim().toUpperCase(), kind: f.okind, value: num(f.oval), channel: 'both', product_ids: [id],
                description: `${f.okind === 'percent' ? `${num(f.oval)}%` : inr(num(f.oval))} off ${name}`, ends_at: f.oend ? new Date(`${f.oend}T23:59:59`).toISOString() : null } })).catch((x) => warn.push(`Offer: ${errText(x)}`));
            }
            if (f.offer === 'combo') {
              for (const bn of bundles.filter((x) => f.ocombo.has(x.id) && (x.product_ids || []).length && !(x.product_ids || []).includes(id))) {
                await q(sb.rpc('save_bundle', { p: { ...bn, product_ids: [...bn.product_ids, id] } })).catch((x) => warn.push(`Combo: ${errText(x)}`));
              }
            }
          }
          // opening stock
          await loadStock();
          const want = Object.entries(f.stock).map(([k, v]) => [k, Number(v) || 0]).filter(([, n]) => n > 0);
          let added = 0;
          if (!prod && want.length) {
            const vid = (k) => { const [c, z] = k.split('|'); const v = state.stock.find((x) => x.product_id === id && x.colour === c && x.size === z); return v && v.variant_id; };
            if (f.line === 'plain') {
              added = await q(sb.rpc('blanks_to_shop', { p_product: id, p_items: want.map(([k, n]) => ({ variant_id: vid(k), qty: n })).filter((x) => x.variant_id) })).catch((x) => { warn.push(`Stock: ${errText(x)}`); return 0; });
            } else {
              for (const [k, n] of want) { const v = vid(k); if (v) { await q(sb.rpc('add_stock', { p_variant: v, p_qty: n, p_reason: 'opening', p_note: 'Opening stock at listing' })).then(() => { added += n; }).catch((x) => warn.push(`Stock: ${errText(x)}`)); } }
            }
            await loadStock();
          }
          closePanel();
          if (!prod && P) C.confetti(0.7);
          toast(warn.length ? `Saved, but: ${warn.join(' · ')}` : prod ? 'Saved' : P ? `Live in the shop${added ? ` with ${added} pieces` : ''}!` : 'Draft saved. A partner will publish it.', !!warn.length);
          state.dailySub = 'stock'; state.tab = 'daily'; render();
          return id;
        } catch (err) { toast(errText(err), true); btn.disabled = false; btn.textContent = prod ? 'Save changes' : P ? 'Save and publish' : 'Save draft'; }
      };
    };
    draw();
  }

  // ================================================================ DAILY: Orders · Stock · Store (· Sales for Mahendra)
  VIEWS.daily = async (view) => {
    const subs = DAILY_SUBS();
    const sub = subs.some(([k]) => k === state.dailySub) ? state.dailySub : subs[0][0];
    state.dailySub = sub;
    view.innerHTML = `<div class="seg top-seg" role="tablist" aria-label="Store">${subs.map(([k, l]) => `<button role="tab" aria-selected="${sub === k}" data-ds="${k}" class="${sub === k ? 'on' : ''}">${l}<span class="badge" id="seg-${k}" hidden></span></button>`).join('')}</div>
      <div id="dailyBody"><div class="empty loading">Loading…</div></div>`;
    view.querySelectorAll('[data-ds]').forEach((b) => { b.onclick = () => { state.dailySub = b.dataset.ds; state.view = null; VIEWS.daily(view); window.scrollTo(0, 0); }; });
    const c = state.counts || {};
    const ob = view.querySelector('#seg-orders'); if (ob && c.act) { ob.textContent = c.act; ob.hidden = false; }
    await VIEWS[sub](view.querySelector('#dailyBody'));
  };
  // ================================================================ FINANCE (partners): Sales · Finance
  VIEWS.finance = async (view) => {
    if (!isPartner()) { state.dailySub = 'sales'; state.tab = 'daily'; return VIEWS.daily(view); }
    const sub = state.finSub === 'finance' ? 'finance' : 'sales';
    view.innerHTML = `<div class="seg top-seg" role="tablist" aria-label="Finance">${[['sales', 'Sales'], ['finance', 'Finance']].map(([k, l]) => `<button role="tab" aria-selected="${sub === k}" data-fs="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="finBody"><div class="empty loading">Loading…</div></div>`;
    view.querySelectorAll('[data-fs]').forEach((b) => { b.onclick = () => { state.finSub = b.dataset.fs; VIEWS.finance(view); window.scrollTo(0, 0); }; });
    await (sub === 'sales' ? VIEWS.sales : VIEWS.financeMain)(view.querySelector('#finBody'));
  };

  // ================================================================ MONTHLY BILLS (partners): fixed costs every month
  const BILL_IDEAS = [['HQ rent', 'rent', 5], ['Mahendra salary', 'salary', 1], ['Light bill', 'rent', 10], ['Internet', 'rent', 10], ['Phone bill', 'rent', 10],
    ['Water bill', 'rent', 10], ['Maintenance', 'rent', 10], ['CA / accountant fees', 'software', 10], ['Website & domain', 'software', 10], ['Apps & software', 'software', 10]];
  const BILL_ST = { paid: ['Paid', 'ok'], waiting: ['Waiting for approval', 'wait'], overdue: ['Overdue', 'bad'], due_soon: ['Due soon', 'warn'], upcoming: ['Upcoming', 'muted'] };
  const monthStart = (d) => `${d.slice(0, 7)}-01`;
  const shiftMonth = (m, n) => { const d = new Date(`${m}T00:00:00`); d.setMonth(d.getMonth() + n); return d.toLocaleDateString('en-CA').slice(0, 7) + '-01'; };
  VIEWS.bills = async (view) => {
    if (!isPartner()) { view.innerHTML = '<div class="empty">Monthly bills are for partners.</div>'; return; }
    const month = state.billMonth || monthStart(todayKey());
    const rows = await q(sb.rpc('monthly_bill_board', { p_month: month }));
    const label = new Date(`${month}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const act = rows.filter((b) => b.active);
    const total = act.reduce((t, b) => t + Number(b.amount), 0);
    const paid = rows.filter((b) => b.status === 'paid').reduce((t, b) => t + Number(b.paid_amount || 0), 0);
    const left = act.filter((b) => b.status !== 'paid' && b.status !== 'waiting').reduce((t, b) => t + Number(b.amount), 0);
    const cat = (c) => (EXP_CAT.find((x) => x[0] === c) || [0, c])[1];
    view.innerHTML = `
      <h1>Monthly bills</h1>
      <p class="sub">Fixed costs you pay every month. Paying one records an expense in the books (with the bill photo and the usual approvals).</p>
      <div class="bill-month"><button class="btn small outline" id="bmPrev" aria-label="Previous month">‹</button><b>${esc(label)}</b><button class="btn small outline" id="bmNext" aria-label="Next month">›</button></div>
      <div class="kpi-row bill-kpi"><div><span>Every month</span><b>${esc(inr(total))}</b></div><div><span>Paid</span><b class="ok">${esc(inr(paid))}</b></div><div><span>Still to pay</span><b class="${left ? 'warn' : ''}">${esc(inr(left))}</b></div></div>
      <div class="bill-list">${rows.length ? rows.map((b) => { const [st, cls] = BILL_ST[b.status] || [b.status, 'muted']; return `
        <div class="card bill ${b.active ? '' : 'off'}">
          <div class="bill-top"><span><b>${esc(b.name)}</b><small>${esc(cat(b.category))} · due ${esc(day(b.due_date))}${b.note ? ` · ${esc(b.note)}` : ''}</small></span>
            <span class="bill-amt">${esc(inr(b.status === 'paid' ? b.paid_amount : b.amount))}<span class="bill-st ${cls}">${esc(st)}${b.paid_on ? ` ${esc(day(b.paid_on))}` : ''}</span></span></div>
          <div class="actions">
            ${b.active && !b.request_id ? `<button class="btn small" data-pay="${b.id}">Pay</button>` : ''}
            ${b.request_id ? `<button class="btn small outline" data-req="${b.request_id}">See entry #${b.request_id}</button>` : ''}
            ${b.active ? `<button class="btn small outline" data-edit="${b.id}">Edit</button>` : ''}
          </div>
        </div>`; }).join('') : '<div class="empty">No monthly bills yet. Add the ones you pay every month.</div>'}
      </div>
      <button class="btn block" id="bmAdd" style="margin-top:12px">+ Add a monthly bill</button>
      ${rows.length < 4 ? `<p class="hint" style="margin-top:14px">Quick add:</p><div class="gs-tries">${BILL_IDEAS.filter(([n]) => !rows.some((b) => b.name.toLowerCase() === n.toLowerCase())).map(([n], k) => `<button data-idea="${k}">${esc(n)}</button>`).join('')}</div>` : ''}
      ${backBtn}`;
    wireBack(view);
    const again = () => VIEWS.bills(view);
    view.querySelector('#bmPrev').onclick = () => { state.billMonth = shiftMonth(month, -1); again(); };
    view.querySelector('#bmNext').onclick = () => { state.billMonth = shiftMonth(month, 1); again(); };
    view.querySelector('#bmAdd').onclick = () => billForm(null, again);
    view.querySelectorAll('[data-idea]').forEach((b) => { const [n, c, d] = BILL_IDEAS[Number(b.dataset.idea)]; b.onclick = () => billForm({ name: n, category: c, due_day: d }, again); });
    view.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => billForm(rows.find((x) => x.id === Number(b.dataset.edit)), again); });
    view.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = () => payBill(rows.find((x) => x.id === Number(b.dataset.pay)), month, again); });
    view.querySelectorAll('[data-req]').forEach((b) => { b.onclick = () => go('more', 'approvals'); });
  };
  function billForm(b, done) {
    const isNew = !b || !b.id;
    const body = panel(`
      <h2>${isNew ? 'Add a monthly bill' : `Edit ${esc(b.name)}`}</h2>
      <form id="bf">
        <label for="bfN">What is it for</label><input id="bfN" required maxlength="60" value="${esc((b && b.name) || '')}" placeholder="HQ rent, Light bill, Internet…">
        <label for="bfA">Amount every month (₹)</label><input id="bfA" type="number" inputmode="decimal" min="0" step="1" required value="${b && b.amount != null ? esc(String(Number(b.amount))) : ''}" placeholder="For bills that change, put the usual amount">
        <label for="bfD">Due on day</label><select id="bfD">${Array.from({ length: 28 }, (_, k) => k + 1).map((d) => `<option ${(b && b.due_day ? b.due_day : 5) === d ? 'selected' : ''}>${d}</option>`).join('')}</select>
        <label for="bfC">Category in the books</label><select id="bfC">${EXP_CAT.map(([k, l]) => `<option value="${k}" ${(b && b.category ? b.category : 'rent') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <label for="bfNote">Note (optional)</label><input id="bfNote" maxlength="120" value="${esc((b && b.note) || '')}" placeholder="Account no., who to pay, how">
        <button class="btn block" style="margin-top:14px">${isNew ? 'Add bill' : 'Save changes'}</button>
        ${isNew ? '' : '<button type="button" class="btn block outline" id="bfStop" style="margin-top:8px">Stop this bill</button>'}
      </form>`);
    const save = async (extra = {}) => {
      try {
        await q(sb.rpc('save_monthly_bill', { p: { id: b && b.id ? b.id : null, name: body.querySelector('#bfN').value, amount: body.querySelector('#bfA').value,
          due_day: Number(body.querySelector('#bfD').value), category: body.querySelector('#bfC').value, note: body.querySelector('#bfNote').value, ...extra } }));
        closePanel(); toast(extra.active === false ? 'Bill stopped. Past payments stay in the books.' : isNew ? 'Bill added' : 'Bill saved'); done();
      } catch (e) { toast(errText(e), true); }
    };
    body.querySelector('#bf').onsubmit = (e) => { e.preventDefault(); save(); };
    const stop = body.querySelector('#bfStop');
    if (stop) stop.onclick = async () => { if (await ask({ title: `Stop ${b.name}?`, html: '<p class="muted">It leaves the list from now on. Payments already made stay in the books.</p>', ok: 'Stop bill' })) save({ active: false }); };
  }
  function payBill(b, month, done) {
    const label = new Date(`${month}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const body = panel(`
      <h2>Pay ${esc(b.name)}</h2>
      <p class="muted">${esc(label)} · due ${esc(day(b.due_date))}</p>
      <form id="pf">
        <label for="pfA">Amount paid (₹)</label><input id="pfA" type="number" inputmode="decimal" min="1" step="0.01" required value="${esc(String(Number(b.amount)))}">
        <label>Bill or payment screenshot</label>
        <label class="btn outline block file-pick" for="pfP" style="margin-top:6px">Choose photo / PDF from phone</label>
        <input id="pfP" type="file" accept="image/*,application/pdf" hidden>
        <div class="hint" id="pfName">Required. Kept forever.</div>
        <label for="pfNote">Note (optional)</label><input id="pfNote" maxlength="120" placeholder="UPI ref, paid by…">
        <button class="btn block" id="pfGo" style="margin-top:14px">Record payment</button>
        <p class="hint">Goes to the books as an expense (${esc((EXP_CAT.find((x) => x[0] === b.category) || [0, b.category])[1])}). Bigger amounts wait for partner approval, as usual.</p>
      </form>`);
    body.querySelector('#pfP').onchange = (e) => { const f = e.target.files[0]; if (f) body.querySelector('#pfName').textContent = `✓ ${f.name}`; };
    body.querySelector('#pf').onsubmit = async (e) => {
      e.preventDefault();
      const btn = body.querySelector('#pfGo'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const file = body.querySelector('#pfP').files[0];
        if (!file) throw new Error('Add the bill or payment screenshot first.');
        if (file.size > 10 * 1024 * 1024) throw new Error('File is larger than 10 MB.');
        const path = `${state.session.user.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60)}`;
        const { error } = await sb.storage.from('proofs').upload(path, file, { upsert: false });
        if (error) throw error;
        const note = body.querySelector('#pfNote').value.trim();
        const id = await q(sb.rpc('raise_request', { p_type: 'expense', p_amount: num(body.querySelector('#pfA').value),
          p_description: `${b.name} · ${label}${note ? ` · ${note}` : ''}`, p_proof_path: path,
          p_payload: { category: b.category, monthly_bill_id: b.id, bill_month: month } }));
        closePanel(); toast(`${b.name} recorded (entry #${id})`); C.chime(); done();
      } catch (err) { toast(errText(err), true); btn.disabled = false; btn.textContent = 'Record payment'; }
    };
  }

  VIEWS.more = async (view) => {
    await updateBadges();
    const c = state.counts || {};
    const items = [
      ['returns', 'Returns & exchanges', 'Replacement and return requests from customers', c.svc],
      isPartner() && ['approvals', 'Approvals', 'Expenses, payouts, price changes, damaged stock', c.approvals],
      ['requests', isPartner() ? 'New money entry' : 'Expenses', isPartner() ? 'Expense, income, capital, payout' : 'Record an expense with the bill photo'],
      ['po', 'Purchase orders', 'POs to vendors with GST, approvals and A4 PDF', c.po],
      isPartner() && ['visits', 'Vendor visits', 'Tick-box notes from manufacturer meetings'],
      ['production', 'Production tracker', 'Batches from blanks to ready stock'],
      ['hr', isPartner() ? 'Team & HR' : 'My attendance', isPartner() ? 'Attendance, leave, salary, HR rules' : 'Check in, leave, my salary'],
      ['coupons', 'Coupons & combos', 'Online and store codes, combo offers'],
      ['influencers', 'Influencers', 'Who promotes us and what it brings'],
      isPartner() && ['decisions', 'Partner voting', 'Big decisions, voted and recorded'],
      isPartner() && ['bills', 'Monthly bills', 'Rent, salary, light, internet: due dates and paid', c.bills],
      isPartner() && ['books', 'Books', 'Every rupee in and out'],
      isPartner() && ['partners', 'Partners', 'Each partner\'s investment and share'],
      isPartner() && ['close', 'Month close', 'Check the bank and lock the month'],
      isPartner() && ['log', 'Activity log', 'Who did what, when'],
      ['settings', 'Settings', 'Everything partners can change: shop, money, HR, targets, codes'],
      ['password', 'My password', 'Change your login password'],
    ].filter(Boolean);
    view.innerHTML = `
      <h1>More</h1>
      <div class="menu">${items.map(([k, t, d, n]) => `<button data-v="${k}"><span><span>${esc(t)}</span><span class="d">${esc(d)}</span></span>${n ? `<span class="badge">${n}</span>` : ''}</button>`).join('')}
        <button id="openShop"><span><span>Open the shop</span><span class="d">See what customers see</span></span></button>
      </div>`;
    view.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => go('more', b.dataset.v); });
    view.querySelector('#openShop').onclick = () => openExternal(shopUrl());
  };
  const backBtn = '<button class="linkish" id="back" style="margin-top:14px">‹ More</button>';
  const wireBack = (view) => { const b = view.querySelector('#back'); if (b) b.onclick = () => go('more'); };

  // ================================================================ VENDOR VISITS (partners)
  // Tick-box notes taken while meeting t-shirt manufacturers on sourcing trips.
  const VISIT_CITIES = ['Ludhiana', 'Mumbai', 'Delhi', 'Tiruppur', 'Surat', 'Ahmedabad'];
  const VISIT_KINDS = ['Own factory', 'Trader / wholesaler', 'Job worker (stitching)', 'Printer / embellisher', 'Fabric supplier', 'Packaging / labels'];
  // 40 tee colours selling in the Indian market right now
  const VISIT_COLOURS = {
    'Black': '#0b0b0b', 'White': '#ffffff', 'Off-white': '#f3efe4', 'Cream': '#efe3c4', 'Beige': '#d8c3a0', 'Sand': '#c9b48a', 'Khaki': '#a89a6a',
    'Navy blue': '#1c2541', 'Royal blue': '#2747b8', 'Sky blue': '#7cb8e8', 'Baby blue': '#b9d7f0', 'Teal': '#167b7b', 'Turquoise': '#2fbfb5',
    'Bottle green': '#0f4d32', 'Olive green': '#5f6b2e', 'Mint green': '#a8e6c4', 'Sage green': '#9caf88', 'Pista green': '#b5d68a',
    'Maroon': '#6b1e2a', 'Wine': '#5a1834', 'Red': '#c8202f', 'Cherry red': '#a3122a', 'Coral': '#f07a63', 'Peach': '#f6c3a4',
    'Baby pink': '#f6cbd6', 'Pink': '#ec6f9c', 'Lavender': '#c3b3e3', 'Lilac': '#b79ccf', 'Purple': '#5e2d82',
    'Mustard': '#d1a01f', 'Yellow': '#f4d03f', 'Lemon yellow': '#f6eb7a', 'Orange': '#ee7d22', 'Rust': '#a4471f',
    'Brown': '#6b4329', 'Coffee': '#4a3022', 'Charcoal grey': '#3a3d40', 'Grey melange': '#a3a5a6', 'Steel grey': '#6f7b84', 'Ash grey': '#c7c9c8',
  };
  const VISIT_TICKS = [
    ['What they make', ['Oversized tee', 'Regular fit tee', 'Drop shoulder', 'Polo', 'Hoodie', 'Sweatshirt', 'Joggers / shorts', 'Women / crop fit', 'Kids', 'Acid / washed tees', 'Blank tees (ready stock)']],
    ['Fabric', ['100% cotton combed', '100% cotton carded', 'Bio-washed cotton', 'Cotton Lycra', 'Poly-cotton', 'Polyester / dri-fit', 'French terry', 'Loop knit', 'Fleece', 'Pique', 'Slub', 'Organic cotton']],
    ['GSM they offer', ['160–180', '180–200', '200–220', '220–240', '240–260', '260–300', '300+']],
    ['Yarn count', ['20s', '24s', '26s', '30s', '34s', '40s']],
    ['Printing in-house', ['Screen print', 'Puff print', 'High density', 'DTF', 'DTG', 'Sublimation', 'Discharge', 'Foil', 'Reflective', 'Embroidery', 'Patch / applique', 'Heat transfer']],
    ['Wash & finish', ['Bio-wash', 'Silicone wash', 'Enzyme wash', 'Acid / stone wash', 'Garment dye', 'Tie-dye', 'Pre-shrunk', 'Compacted fabric', 'Anti-pilling']],
    ['Sizes', ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL', '6XL', '7XL']],
    ['Colours available', Object.keys(VISIT_COLOURS)],
    ['Colour services', ['Ready colour card', 'Pantone matching', 'Custom dyeing', 'Deep black that stays black', 'Many colours in stock']],
    ['Labels & packing', ['Printed neck label', 'Woven neck label', 'Size label', 'Wash care label', 'Hang tag', 'Polybag with our logo', 'Custom box / mailer', 'Barcode / SKU sticker', 'Fold & pack per piece']],
    ['Services', ['Free samples', 'Paid samples', 'Tech pack help', 'Pattern / fit making', 'Size set approval', 'Private / white label', 'Dropship to customer', 'Ready stock blanks', 'Small MOQ OK', 'Holds fabric for us', 'Re-order same shade']],
    ['Business terms', ['GST invoice', 'Credit possible', 'Ships all over India', 'Replaces defects', 'Written agreement OK', 'QC before dispatch', 'Has a catalogue', 'Works with other brands', 'Exports']],
    ['Certificates', ['OEKO-TEX', 'GOTS', 'ISO', 'SEDEX / BSCI', 'No certificates']],
    ['What we checked', ['Felt the fabric', 'Checked stitching', 'Checked print quality', 'Saw a washed sample', 'Saw the factory floor', 'Took samples', 'Met the owner']],
  ];
  const VISIT_FACTS = [
    ['moq_design', 'MOQ per design', 'pcs'], ['moq_colour', 'MOQ per colour', 'pcs'],
    ['rate_os', 'Rate · oversized tee', '₹/pc'], ['rate_rf', 'Rate · regular tee', '₹/pc'], ['rate_hd', 'Rate · hoodie', '₹/pc'],
    ['rate_print', 'Print rate', '₹/pc'], ['rate_hoodie', 'Rate · hoodie', '₹/pc'],
    ['sample_cost', 'Sample cost', '₹'], ['sample_days', 'Sample time', 'days'],
    ['prod_days', 'Production time', 'days'], ['capacity', 'Daily capacity', 'pcs/day'],
    ['advance', 'Advance', '%'], ['credit_days', 'Credit', 'days'],
  ];
  const VISIT_TEXT_FACTS = [['gstin', 'GST number'], ['brands', 'Brands they work for'], ['delivery', 'Delivery / transport'], ['payment', 'Payment terms in their words']];
  const VISIT_RATE = [['quality', 'Quality'], ['price', 'Price'], ['talk', 'Communication'], ['setup', 'Factory / setup'], ['gut', 'Our gut feeling']];
  const VERDICT = { shortlist: ['Shortlist', 'approved'], maybe: ['Maybe', 'pending'], no: ['Not for us', 'rejected'] };
  const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
  const visitScore = (r) => { const v = Object.values(r.ratings || {}).filter((x) => x); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };

  async function shrinkPhoto(file) {
    try {
      if (!/^image\//.test(file.type) || file.size < 700 * 1024) return file;
      const img = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
      return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch (_) { return file; }
  }

  VIEWS.visits = async (view) => {
    if (!isPartner()) { view.innerHTML = `${backBtn}<div class="empty">Vendor visits are for partners.</div>`; wireBack(view); return; }
    const rows = await q(sb.from('vendor_visits').select('*').order('visited_on', { ascending: false }).order('id', { ascending: false }));
    const city = state.visitCity || 'all'; const vf = state.visitVerdict || 'all'; const mode = state.visitMode || 'list';
    const cities = [...new Set([...VISIT_CITIES.slice(0, 3), ...rows.map((r) => r.city)])];
    const list = rows.filter((r) => (city === 'all' || r.city === city) && (vf === 'all' || r.verdict === vf || (vf === 'none' && !r.verdict)));
    const n = (c) => rows.filter((r) => c === 'all' || r.city === c).length;
    view.innerHTML = `${backBtn}
      <h1>Vendor visits</h1>
      <p class="sub">Tick what each manufacturer offers while you sit with them. Everything is saved for all partners.</p>
      <button class="btn block" id="vvNew" style="margin-top:0">+ New visit</button>
      <div class="seg" id="vvCity" style="margin-top:14px">${['all', ...cities].map((c) => `<button data-c="${esc(c)}" class="${city === c ? 'on' : ''}">${c === 'all' ? 'All cities' : esc(c)}<span class="c">${n(c)}</span></button>`).join('')}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <div class="chipset" id="vvVerdict">${[['all', 'All'], ['shortlist', 'Shortlist'], ['maybe', 'Maybe'], ['no', 'Not for us']].map(([k, l]) => `<button data-k="${k}" class="${vf === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="chipset" id="vvMode">${[['list', 'List'], ['compare', 'Compare']].map(([k, l]) => `<button data-m="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      </div>
      <div id="vvBody" style="margin-top:12px"></div>`;
    wireBack(view);
    const body = view.querySelector('#vvBody');
    const reload = () => VIEWS.visits(view);
    view.querySelector('#vvNew').onclick = () => openVisit(null, reload, city !== 'all' ? city : null);
    view.querySelectorAll('#vvCity [data-c]').forEach((b) => { b.onclick = () => { state.visitCity = b.dataset.c; reload(); }; });
    view.querySelectorAll('#vvVerdict [data-k]').forEach((b) => { b.onclick = () => { state.visitVerdict = b.dataset.k; reload(); }; });
    view.querySelectorAll('#vvMode [data-m]').forEach((b) => { b.onclick = () => { state.visitMode = b.dataset.m; reload(); }; });
    if (!list.length) { body.innerHTML = `<div class="empty">${rows.length ? 'No visits match these filters.' : 'No visits yet. Tap “+ New visit” at your first factory.'}</div>`; return; }
    const money = (v) => (v || v === 0 ? `₹${Number(v).toLocaleString('en-IN')}` : '—');
    if (mode === 'compare') {
      const cols = list.slice(0, 12);
      const best = (key, low = true) => { const v = cols.map((r) => Number((r.facts || {})[key])).filter((x) => x > 0); return v.length > 1 ? (low ? Math.min(...v) : Math.max(...v)) : null; };
      const cell = (r, key, unit) => { const v = (r.facts || {})[key]; if (v == null) return '<td class="muted">—</td>'; const b = best(key, key !== 'capacity'); const s = unit.startsWith('₹') ? money(v) : `${v} ${unit}`; return `<td class="${b != null && Number(v) === b ? 'vv-best' : ''}">${esc(s)}</td>`; };
      const groupCell = (r, items) => { const t = items.filter((i) => (r.ticks || []).includes(i)); return `<td>${t.length ? esc(t.join(', ')) : '<span class="muted">—</span>'}</td>`; };
      const G = Object.fromEntries(VISIT_TICKS);
      body.innerHTML = `<p class="sub">Neon = best among these ${cols.length}. Swipe sideways to see every vendor.</p>
        <div class="vv-cmp"><table>
          <thead><tr><th></th>${cols.map((r) => `<th data-id="${r.id}"><b>${esc(r.name)}</b><span>${esc(r.city)}${r.verdict ? ` · ${VERDICT[r.verdict][0]}` : ''}</span></th>`).join('')}</tr></thead>
          <tbody>
            <tr><th>Score</th>${cols.map((r) => { const s = visitScore(r); const top = Math.max(...cols.map(visitScore).filter(Boolean)); return `<td class="${s && s === top && cols.length > 1 ? 'vv-best' : ''}">${s ? `${s} / 5` : '—'}</td>`; }).join('')}</tr>
            <tr><th>Type</th>${cols.map((r) => `<td>${esc(r.kind || '—')}</td>`).join('')}</tr>
            ${VISIT_FACTS.map(([k, l, u]) => `<tr><th>${esc(l)}</th>${cols.map((r) => cell(r, k, u)).join('')}</tr>`).join('')}
            ${VISIT_RATE.map(([k, l]) => `<tr><th>${esc(l)}</th>${cols.map((r) => `<td class="vv-stars">${stars((r.ratings || {})[k]) || '—'}</td>`).join('')}</tr>`).join('')}
            <tr><th>Sizes</th>${cols.map((r) => { const z = G.Sizes.filter((i) => (r.ticks || []).includes(i)); return `<td>${z.length ? esc(z.length > 2 ? `${z[0]} to ${z[z.length - 1]}` : z.join(', ')) : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>
            <tr><th>Colours</th>${cols.map((r) => { const z = G['Colours available'].filter((i) => (r.ticks || []).includes(i)); const top = Math.max(...cols.map((x) => G['Colours available'].filter((i) => (x.ticks || []).includes(i)).length)); return `<td class="${z.length && z.length === top && cols.length > 1 ? 'vv-best' : ''}">${z.length ? `<b>${z.length}</b> · ${esc(z.join(', '))}` : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>
            ${['What they make', 'GSM they offer', 'Printing in-house', 'Wash & finish', 'Labels & packing', 'Services', 'Business terms'].map((g) => `<tr><th>${esc(g)}</th>${cols.map((r) => groupCell(r, G[g])).join('')}</tr>`).join('')}
          </tbody></table></div>`;
      body.querySelectorAll('th[data-id]').forEach((th) => { th.onclick = () => openVisit(rows.find((r) => r.id === Number(th.dataset.id)), reload); });
      return;
    }
    body.innerHTML = list.map((r) => {
      const f = r.facts || {}; const s = visitScore(r);
      const keys = [f.moq_design && `MOQ ${f.moq_design}`, f.rate_os && `Oversized ${money(f.rate_os)}`, f.rate_rf && `Regular ${money(f.rate_rf)}`, f.rate_hd && `Hoodie ${money(f.rate_hd)}`, f.sample_days && `Sample ${f.sample_days}d`, f.prod_days && `Bulk ${f.prod_days}d`].filter(Boolean);
      const ph = (r.whatsapp || r.phone || '').replace(/\D/g, '').slice(-10);
      return `<div class="card vv-card" data-id="${r.id}">
        <div class="row"><div><b class="vv-name">${esc(r.name)}</b>${r.verdict ? ` <span class="pill ${VERDICT[r.verdict][1]}">${VERDICT[r.verdict][0]}</span>` : ''}</div>${s ? `<span class="vv-score">${s}<small>/5</small></span>` : ''}</div>
        <div class="muted">${esc(r.city)} · ${esc(new Date(`${r.visited_on}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}${r.kind ? ` · ${esc(r.kind)}` : ''}${r.contact_person ? ` · ${esc(r.contact_person)}` : ''}</div>
        ${keys.length ? `<div class="vv-keys">${keys.map((k) => `<span>${esc(k)}</span>`).join('')}</div>` : ''}
        <div class="muted" style="margin-top:6px">${(r.ticks || []).length} things ticked${r.photos && r.photos.length ? ` · ${r.photos.length} photo${r.photos.length > 1 ? 's' : ''}` : ''}${r.follow_up ? ` · follow up ${esc(new Date(`${r.follow_up}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}` : ''}${r.vendor_id ? ' · in PO vendors' : ''}</div>
        ${r.next_step ? `<div style="margin-top:6px">Next: ${esc(r.next_step)}</div>` : ''}
        <div class="actions">
          ${ph.length === 10 ? `<a class="btn small outline" href="tel:+91${ph}" data-stop>Call</a><a class="btn small outline" target="_blank" rel="noopener" data-stop href="https://wa.me/91${ph}">WhatsApp</a>` : ''}
          <button class="btn small">Open</button>
        </div>
      </div>`;
    }).join('');
    body.querySelectorAll('.vv-card').forEach((c) => { c.onclick = (e) => { if (e.target.closest('[data-stop]')) return; openVisit(rows.find((r) => r.id === Number(c.dataset.id)), reload); }; });
  };

  function openVisit(row, done, presetCity) {
    const dk = `zs_visit_draft_${row ? row.id : 'new'}`;
    let draft = null; try { draft = JSON.parse(localStorage.getItem(dk) || 'null'); } catch (_) { /* no storage */ }
    const base = row ? { ...row, facts: { ...(row.facts || {}) }, ratings: { ...(row.ratings || {}) }, ticks: [...(row.ticks || [])], photos: [...(row.photos || [])] }
      : { city: presetCity || state.visitLastCity || 'Ludhiana', trip: state.visitLastTrip || '', visited_on: todayKey(), facts: {}, ratings: {}, ticks: [], photos: [] };
    const f = draft && draft._at && (!row || !row.updated_at || draft._at > Date.parse(row.updated_at)) ? { ...base, ...draft } : base;
    const restored = f !== base;
    const known = new Set(VISIT_TICKS.flatMap(([, it]) => it));
    const extra = (f.ticks || []).filter((t) => !known.has(t));
    const saveDraft = () => { try { localStorage.setItem(dk, JSON.stringify({ ...f, _at: Date.now() })); } catch (_) { /* fine */ } };
    const clearDraft = () => { try { localStorage.removeItem(dk); } catch (_) { /* fine */ } };
    const inp = (k, label, attrs = '') => `<label for="vv_${k}">${label}</label><input id="vv_${k}" data-k="${k}" value="${esc(f[k] || '')}" ${attrs}>`;
    const body = panel(`
      <h1 style="margin-top:14px">${row ? esc(row.name) : 'New vendor visit'}</h1>
      <p class="sub">${restored ? 'Your unsaved notes were brought back. ' : ''}Notes save on this phone as you type, even without internet.</p>
      <div class="lst-h">Where</div>
      <div class="chipset" id="vvCityPick">${[...new Set([...VISIT_CITIES, f.city].filter(Boolean))].map((c) => `<button type="button" data-c="${esc(c)}" class="${f.city === c ? 'on' : ''}">${esc(c)}</button>`).join('')}<button type="button" data-c="__other">+ Other city</button></div>
      <div class="row2"><div>${inp('trip', 'Trip (optional)', 'placeholder="e.g. Dec sourcing trip"')}</div><div><label for="vv_visited_on">Date</label><input id="vv_visited_on" data-k="visited_on" type="date" value="${esc(f.visited_on || todayKey())}"></div></div>
      <div class="lst-h">Vendor</div>
      ${inp('name', 'Business name', 'placeholder="e.g. Punjab Knit Fab"')}
      <label>Type</label>
      <div class="chipset" id="vvKind">${VISIT_KINDS.map((k) => `<button type="button" data-v="${esc(k)}" class="${f.kind === k ? 'on' : ''}">${esc(k)}</button>`).join('')}</div>
      <div class="row2"><div>${inp('contact_person', 'Contact person')}</div><div>${inp('phone', 'Phone', 'inputmode="tel" placeholder="98XXXXXXXX"')}</div></div>
      <div class="row2"><div>${inp('whatsapp', 'WhatsApp (if different)', 'inputmode="tel"')}</div><div>${inp('email', 'Email', 'type="email"')}</div></div>
      ${inp('address', 'Address / area', 'placeholder="e.g. Focal Point, Phase 8"')}
      ${inp('website', 'Website / Instagram')}
      <div class="lst-h">What they offer <span class="muted" id="vvTickN"></span></div>
      ${VISIT_TICKS.map(([g, items], gi) => `
        <details class="vv-group" ${gi < 3 || items.some((i) => f.ticks.includes(i)) ? 'open' : ''}>
          <summary>${esc(g)} <span class="vv-gn" data-gn="${gi}"></span></summary>
          <div class="vv-ticks">${items.map((i) => `<label class="vv-tick"><input type="checkbox" data-tick="${esc(i)}" ${f.ticks.includes(i) ? 'checked' : ''}>${VISIT_COLOURS[i] ? `<i class="vv-sw" style="background:${VISIT_COLOURS[i]}"></i>` : ''}<span>${esc(i)}</span></label>`).join('')}</div>
        </details>`).join('')}
      <details class="vv-group" open><summary>Anything else they offer</summary>
        <div class="vv-ticks" id="vvExtra">${extra.map((i) => `<label class="vv-tick"><input type="checkbox" data-tick="${esc(i)}" checked><span>${esc(i)}</span></label>`).join('')}</div>
        <div class="row" style="gap:8px;margin-top:8px"><input id="vvExtraIn" placeholder="Type and tap Add" style="flex:1"><button type="button" class="btn small outline" id="vvExtraAdd">Add</button></div>
      </details>
      <div class="lst-h">Their numbers</div>
      <div class="vv-facts">${VISIT_FACTS.map(([k, l, u]) => `<label class="vv-fact"><span>${esc(l)} <small>${esc(u)}</small></span><input data-fact="${k}" type="number" inputmode="decimal" step="any" min="0" value="${esc(f.facts[k] ?? '')}"></label>`).join('')}</div>
      ${VISIT_TEXT_FACTS.map(([k, l]) => `<label for="vvf_${k}">${esc(l)}</label><input id="vvf_${k}" data-fact="${k}" value="${esc(f.facts[k] || '')}">`).join('')}
      <div class="lst-h">Our rating</div>
      ${VISIT_RATE.map(([k, l]) => `<div class="vv-rate"><span>${esc(l)}</span><div data-rate="${k}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" class="${(f.ratings[k] || 0) >= n ? 'on' : ''}" aria-label="${n} of 5">★</button>`).join('')}</div></div>`).join('')}
      <div class="lst-h">Verdict</div>
      <div class="chipset" id="vvVer">${Object.entries(VERDICT).map(([k, [l]]) => `<button type="button" data-v="${k}" class="${f.verdict === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="hint">Shortlist adds them to PO vendors by itself, so you can make a purchase order in their name. Not for us switches them off for new POs.</div>
      <div class="row2"><div><label for="vv_follow_up">Follow up on</label><input id="vv_follow_up" data-k="follow_up" type="date" value="${esc(f.follow_up || '')}"></div><div>${inp('next_step', 'Next step', 'placeholder="e.g. Send tech pack"')}</div></div>
      <label for="vv_notes">Notes</label><textarea id="vv_notes" data-k="notes" placeholder="Anything to remember about them">${esc(f.notes || '')}</textarea>
      <div class="lst-h">Photos</div>
      <p class="hint">Visiting card, fabric swatches, samples, the factory.</p>
      <div class="vv-photos" id="vvPhotos"></div>
      <label class="btn outline block" style="margin-top:8px">+ Add photo<input type="file" accept="image/*" id="vvPhotoIn" hidden multiple></label>
      <button class="btn block" id="vvSave" style="margin-top:18px">${row ? 'Save changes' : 'Save visit'}</button>
      ${row ? `<div class="row" style="gap:8px;margin-top:10px">${row.vendor_id ? '<span class="muted">In PO vendors</span>' : '<button class="btn small outline" id="vvToVendor">Add to PO vendors</button>'}<button class="btn small bad" id="vvDel">Delete visit</button></div>` : ''}`);

    const countTicks = () => {
      body.querySelector('#vvTickN').textContent = f.ticks.length ? `· ${f.ticks.length} ticked` : '';
      VISIT_TICKS.forEach(([, items], gi) => { const n = items.filter((i) => f.ticks.includes(i)).length; body.querySelector(`[data-gn="${gi}"]`).textContent = n ? n : ''; });
    };
    countTicks();
    const one = (sel, key) => body.querySelectorAll(`${sel} [data-v]`).forEach((b) => { b.onclick = () => { f[key] = f[key] === b.dataset.v ? null : b.dataset.v; body.querySelectorAll(`${sel} [data-v]`).forEach((y) => y.classList.toggle('on', y.dataset.v === f[key])); saveDraft(); }; });
    one('#vvKind', 'kind'); one('#vvVer', 'verdict');
    const wireCity = () => body.querySelectorAll('#vvCityPick [data-c]').forEach((b) => {
      b.onclick = async () => {
        let c = b.dataset.c;
        if (c === '__other') { const v = await ask({ title: 'Which city?', fields: [{ name: 'c', label: 'City', required: true }], ok: 'Use this city' }); if (!v || !v.c.trim()) return; c = v.c.trim().replace(/^\w/, (x) => x.toUpperCase());
          if (!body.querySelector(`#vvCityPick [data-c="${CSS.escape(c)}"]`)) b.insertAdjacentHTML('beforebegin', `<button type="button" data-c="${esc(c)}">${esc(c)}</button>`); wireCity(); }
        f.city = c; body.querySelectorAll('#vvCityPick [data-c]').forEach((y) => y.classList.toggle('on', y.dataset.c === c)); saveDraft();
      };
    });
    wireCity();
    body.querySelectorAll('[data-k]').forEach((el) => { el.oninput = () => { f[el.dataset.k] = el.value; saveDraft(); }; });
    body.querySelectorAll('[data-fact]').forEach((el) => { el.oninput = () => { const v = el.value.trim(); if (v === '') delete f.facts[el.dataset.fact]; else f.facts[el.dataset.fact] = el.type === 'number' ? Number(v) : v; saveDraft(); }; });
    const wireTicks = () => body.querySelectorAll('[data-tick]').forEach((cb) => { cb.onchange = () => { const t = cb.dataset.tick; f.ticks = cb.checked ? [...new Set([...f.ticks, t])] : f.ticks.filter((x) => x !== t); countTicks(); saveDraft(); }; });
    wireTicks();
    const addExtra = () => { const i = body.querySelector('#vvExtraIn'); const t = i.value.trim(); if (!t) return; if (!f.ticks.includes(t)) { f.ticks.push(t); if (!known.has(t)) body.querySelector('#vvExtra').insertAdjacentHTML('beforeend', `<label class="vv-tick"><input type="checkbox" data-tick="${esc(t)}" checked><span>${esc(t)}</span></label>`); else { const cb = body.querySelector(`[data-tick="${CSS.escape(t)}"]`); if (cb) cb.checked = true; } } i.value = ''; wireTicks(); countTicks(); saveDraft(); };
    body.querySelector('#vvExtraAdd').onclick = addExtra;
    body.querySelector('#vvExtraIn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addExtra(); } };
    body.querySelectorAll('[data-rate]').forEach((g) => g.querySelectorAll('[data-n]').forEach((b) => {
      b.onclick = () => { const k = g.dataset.rate; const n = Number(b.dataset.n); f.ratings[k] = f.ratings[k] === n ? undefined : n; if (!f.ratings[k]) delete f.ratings[k];
        g.querySelectorAll('[data-n]').forEach((y) => y.classList.toggle('on', (f.ratings[k] || 0) >= Number(y.dataset.n))); saveDraft(); };
    }));
    // photos
    const pbox = body.querySelector('#vvPhotos');
    const drawPhotos = async () => {
      if (!f.photos.length) { pbox.innerHTML = ''; return; }
      pbox.innerHTML = f.photos.map((p, i) => `<div class="vv-ph" data-i="${i}"><span class="muted">…</span><button type="button" aria-label="Remove photo" data-rm="${i}">×</button></div>`).join('');
      pbox.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { f.photos.splice(Number(b.dataset.rm), 1); saveDraft(); drawPhotos(); }; });
      try {
        const { data } = await sb.storage.from('proofs').createSignedUrls(f.photos, 3600);
        (data || []).forEach((d, i) => { const el = pbox.querySelector(`[data-i="${i}"]`); if (el && d.signedUrl) { el.querySelector('span').outerHTML = `<a href="${esc(d.signedUrl)}" target="_blank" rel="noopener"><img src="${esc(d.signedUrl)}" alt="Visit photo ${i + 1}"></a>`; } });
      } catch (_) { /* offline: placeholders stay */ }
    };
    drawPhotos();
    body.querySelector('#vvPhotoIn').onchange = async (e) => {
      const files = [...e.target.files]; e.target.value = '';
      for (const file of files) {
        try { toast('Uploading photo…'); const path = await uploadProof(await shrinkPhoto(file), 'vendor-visits'); f.photos.push(path); saveDraft(); await drawPhotos(); toast('Photo added'); }
        catch (err) { toast(errText(err), true); }
      }
    };
    body.querySelector('#vvSave').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const id = await q(sb.rpc('save_vendor_visit', { p: { id: row ? row.id : null, city: f.city, trip: f.trip, visited_on: f.visited_on, name: f.name, kind: f.kind,
          contact_person: f.contact_person, phone: f.phone, whatsapp: f.whatsapp, email: f.email, address: f.address, website: f.website,
          ticks: f.ticks, facts: f.facts, ratings: f.ratings, verdict: f.verdict, follow_up: f.follow_up, next_step: f.next_step, notes: f.notes, photos: f.photos } }));
        clearDraft(); state.visitLastCity = f.city; state.visitLastTrip = f.trip;
        closePanel(); toast(row ? 'Visit saved' : `${f.name} saved`); if (!row) C.confetti(0.4); done(id);
      } catch (err) { btn.disabled = false; btn.textContent = row ? 'Save changes' : 'Save visit'; toast(`${errText(err)} Your notes are kept on this phone.`, true); }
    };
    const del = body.querySelector('#vvDel');
    if (del) del.onclick = async () => {
      const ok = await ask({ title: `Delete ${row.name}?`, html: '<p class="muted">This visit and its notes are removed for every partner. Photos stay in storage.</p>', ok: 'Delete', okClass: 'bad' });
      if (!ok) return;
      try { await q(sb.rpc('delete_vendor_visit', { p_id: row.id })); clearDraft(); closePanel(); toast('Visit deleted'); done(); } catch (err) { toast(errText(err), true); }
    };
    const tv = body.querySelector('#vvToVendor');
    if (tv) tv.onclick = () => {
      const t = f.ticks || []; const w = [];
      if (['Oversized tee', 'Drop shoulder', 'Acid / washed tees', 'Blank tees (ready stock)'].some((x) => t.includes(x))) w.push('oversized');
      if (['Regular fit tee', 'Polo', 'Women / crop fit', 'Kids'].some((x) => t.includes(x))) w.push('regular');
      if (['Hoodie', 'Sweatshirt'].some((x) => t.includes(x))) w.push('hoodie');
      if (['Own factory', 'Trader / wholesaler', 'Job worker (stitching)'].includes(f.kind) && !w.length) w.push('oversized', 'regular', 'hoodie');
      if (t.includes('DTF')) w.push('dtf'); if (t.includes('Embroidery')) w.push('embroidery'); if (t.includes('Patch / applique')) w.push('patchwork');
      if (!w.length) w.push('other');
      vendorForm(null, async (r) => {
        try { await q(sb.rpc('save_vendor_visit', { p: { ...f, id: row.id, vendor_id: r.id } })); toast(`Added to PO vendors as ${r.code}`); } catch (err) { toast(errText(err), true); }
        done();
      }, { works: w, name: f.name, contact_person: f.contact_person, phone: f.phone, email: f.email, address: f.address, city: f.city, gstin: f.facts.gstin, payment_terms: f.facts.payment, notes: `Met on ${f.visited_on}` });
    };
  }

  // ---------------- returns & exchanges
  VIEWS.returns = async (view) => {
    const rows = await q(sb.from('service_board').select('*').order('created_at', { ascending: false }).limit(200));
    const f = state.serviceFilter;
    const list = rows.filter((r) => (f === 'open' ? ['open', 'approved'].includes(r.status) : f === 'all' || r.status === f));
    view.innerHTML = `${backBtn}
      <h1>Returns & exchanges</h1>
      <p class="sub">Exchanges: anyone on the team can approve. Returns mean a refund, so a partner approves those.</p>
      <div class="seg">${[['open', 'Waiting'], ['completed', 'Done'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${list.length ? list.map((r) => `
        <div class="card" data-id="${r.id}">
          <div class="row"><div><span class="order-no">${esc(r.order_no)}</span> <span class="pill">${r.kind === 'replacement' ? 'Exchange' : 'Return'}</span> <span class="pill ${r.status}">${esc(r.status)}</span></div><span class="ago">${esc(ago(r.created_at))}</span></div>
          <div style="margin-top:8px;font-weight:600">${esc(r.customer_name)}</div>
          ${(r.item_list || []).map((i) => `<div class="muted">${i.qty}× ${esc(i.item)}${i.new ? ` → <b style="color:var(--cyan)">${esc(i.new)}</b>` : ''}</div>`).join('')}
          <div style="margin-top:8px">“${esc(r.reason)}”</div>
          ${r.resolution ? `<div class="muted" style="margin-top:4px">Reply: ${esc(r.resolution)}</div>` : ''}
          <div class="actions">
            ${r.customer_phone ? `<a class="btn small outline" target="_blank" rel="noopener" href="https://wa.me/91${esc(r.customer_phone)}?text=${encodeURIComponent(`Hi ${(r.customer_name || '').split(' ')[0]}, about your ${r.kind === 'replacement' ? 'exchange' : 'return'} request for SINDIICAT order ${r.order_no}: `)}">WhatsApp</a>` : ''}
            ${r.status === 'open' ? `<button class="btn small bad" data-act="reject">Reject</button><button class="btn small" data-act="approve">Approve</button>` : ''}
            ${r.status === 'approved' ? `<button class="btn small cyan" data-act="complete">${r.kind === 'replacement' ? 'Received old · sent new' : 'Received · refunded'}</button>` : ''}
          </div>
        </div>`).join('') : '<div class="empty">No requests here.</div>'}`;
    wireBack(view);
    view.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { state.serviceFilter = b.dataset.f; VIEWS.returns(view); }; });
    view.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = async () => {
        const id = Number(b.closest('[data-id]').dataset.id);
        const act = b.dataset.act;
        let note = null;
        if (act === 'reject' || act === 'approve') {
          const v = await ask({ title: act === 'reject' ? 'Reject request' : 'Approve request', fields: [{ name: 'note', label: act === 'reject' ? 'Reason (customer sees this)' : 'Message to customer (optional)', type: 'textarea', required: act === 'reject', placeholder: act === 'approve' ? 'Pickup on Thursday' : '' }], ok: act === 'reject' ? 'Reject' : 'Approve', okClass: act === 'reject' ? 'bad' : '' });
          if (!v) return;
          note = v.note || null;
        }
        if (act === 'complete') {
          const v = await ask({ title: 'Complete this request?', html: '<p class="muted">Stock updates automatically. Returns record the refund in the books.</p>', ok: 'Complete' });
          if (!v) return;
        }
        try { await q(sb.rpc('set_service_status', { p_id: id, p_action: act, p_note: note })); toast('Done'); VIEWS.returns(view); updateBadges(); } catch (e) { toast(errText(e), true); }
      };
    });
  };

  // ---------------- my password (no e-mail needed)
  VIEWS.password = async (view) => {
    view.innerHTML = `${backBtn}
      <h1>My password</h1>
      <p class="sub">Signed in as ${esc(state.session.user.email)}. Choose a new password only you know.</p>
      <form id="pwForm" class="card">
        <label for="pw1" style="margin-top:0">New password</label>
        <input id="pw1" type="password" autocomplete="new-password" minlength="8" required>
        <label for="pw2">Type it again</label>
        <input id="pw2" type="password" autocomplete="new-password" minlength="8" required>
        <div class="hint">At least 8 characters. Mix letters, numbers and a symbol.</div>
        <button class="btn block" type="submit" id="pwBtn">Change password</button>
      </form>`;
    wireBack(view);
    view.querySelector('#pwForm').onsubmit = async (e) => {
      e.preventDefault();
      const a = view.querySelector('#pw1').value, b = view.querySelector('#pw2').value;
      if (a.length < 8) return toast('Use at least 8 characters.', true);
      if (a !== b) return toast('The two passwords are different.', true);
      const btn = view.querySelector('#pwBtn'); btn.disabled = true;
      const { error } = await sb.auth.updateUser({ password: a });
      btn.disabled = false;
      if (error) return toast(errText(error), true);
      view.querySelector('#pwForm').reset();
      toast('Password changed. Use the new one next time.');
    };
  };

  // ---------------- settings
  VIEWS.settings = async (view) => {
    await loadSettings();
    const P = isPartner();
    const rows = (state.settingRows || []).filter((r) => r.kind !== 'object' && !['custom_split', 'profit_rule', 'loss_rule'].includes(r.key));
    const groups = ['Business', 'Selling', 'Tax & GST', 'Money & approvals', 'SINDIICAT Club', 'Shop'];
    const show = (r) => {
      const v = r.value;
      if (r.kind === 'switch') return Number(v) ? 'On' : 'Off';
      if (['employee_petty_limit', 'all_partner_limit', 'shipping_fee', 'free_shipping_above', 'gst_threshold'].includes(r.key)) return inr(v);
      if (/_pct$|gst_rate/.test(r.key)) return `${v}%`;
      return v === '' || v === null ? '—' : String(v);
    };
    const hub = [['targets', 'Sales targets (day / week / month)'], ['costs', 'Cost sheet per tee'], ['fininputs', 'Finance inputs'], ['hr', 'HR rules & salary'],
      ['coupons', 'Coupons & combos'], ['influencers', 'Influencers'], ['partners', 'Profit / loss split'], ['changelog', 'Change log']];
    view.innerHTML = `${backBtn}
      <h1>Settings</h1>
      <p class="sub">${P ? 'Everything that can change lives here. Changes apply straight away, are logged with your name, and all partners get an alert. Rules marked <b>all partners</b> protect you from each other, so they go for approval.' : 'Partners change these.'}</p>
      ${P ? `<div class="hub">${hub.map(([k, l]) => `<button data-hub="${k}"><span>${esc(l)}</span><span class="go">›</span></button>`).join('')}</div>` : ''}
      ${groups.map((g) => { const list = rows.filter((r) => (r.grp || 'Shop') === g); return list.length ? `<h2>${esc(g)}</h2><div class="card">${list.map((r) => `
        <div class="set-row"><span>${esc(r.label)}${r.protected ? ' <span class="pill pending">all partners</span>' : ''}</span>
          <span><b>${esc(show(r))}</b>${P ? ` <button class="linkish" data-k="${esc(r.key)}">Change</button>` : ''}</span></div>`).join('')}</div>` : ''; }).join('')}
      <div id="codPins"></div>`;
    wireBack(view);
    codPins(view.querySelector('#codPins')).catch(() => {});
    view.querySelectorAll('[data-hub]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.hub;
        if (k === 'partners') return splitDialog();
        go('more', k);
      };
    });
    view.querySelectorAll('[data-k]').forEach((b) => {
      b.onclick = async () => {
        const r = state.settingRows.find((x) => x.key === b.dataset.k);
        const field = r.kind === 'switch' ? { name: 'value', label: r.label, type: 'select', value: String(Number(r.value)), options: [['1', 'On'], ['0', 'Off']] }
          : { name: 'value', label: r.label, type: r.kind === 'number' ? 'number' : r.kind === 'time' ? 'time' : 'text', required: r.kind === 'number', value: r.value };
        const v = await ask({ title: r.label, html: r.protected ? `<p class="muted">This protects every partner, so all ${partners().length} must approve.</p>` : '<p class="muted">Applies straight away. Logged and all partners are told.</p>',
          fields: r.protected ? [field, { name: 'why', label: 'Why?', required: true }] : [field], ok: r.protected ? 'Send for approval' : 'Save' });
        if (!v) return;
        try {
          if (r.protected) {
            await q(sb.rpc('raise_request', { p_type: 'setting_change', p_amount: null, p_description: v.why, p_proof_path: null, p_payload: { key: r.key, value: num(v.value) } }));
            toast('Sent to partners for approval');
          } else {
            const val = r.kind === 'number' || r.kind === 'switch' ? num(v.value) : v.value;
            await q(sb.rpc('update_setting', { p_key: r.key, p_value: val }));
            toast('Saved'); VIEWS.settings(view);
          }
        } catch (e) { toast(errText(e), true); }
      };
    });
  };

  // ---------------- targets: day / week / month for the business and every person
  VIEWS.targets = async (view) => {
    const [rows, nowD, nowW, nowM] = await Promise.all([q(sb.from('standing_targets').select('*')), q(sb.rpc('target_now', { p_period: 'day' })), q(sb.rpc('target_now', { p_period: 'week' })), q(sb.rpc('target_now', { p_period: 'month' }))]);
    const people = [{ id: null, name: 'Whole business' }].concat(state.members.filter((m) => m.active).map((m) => ({ id: m.id, name: m.name })));
    const cur = (id, per) => rows.find((r) => (r.member_id || null) === id && r.period === per) || {};
    const prog = (id, per) => ({ day: nowD, week: nowW, month: nowM }[per].find((r) => (r.member_id || null) === id) || {});
    view.innerHTML = `${backBtn}
      <h1>Sales targets</h1>
      <p class="sub">Set pieces and ₹ for each person, per day, week (Mon–Sun) and month. They repeat until you change them. Sales count for the person chosen in "Sold by" on the bill.</p>
      ${people.map((p) => `<div class="card tgt-card"><b>${esc(p.name)}</b>
        <div class="tgt-grid"><span></span><span class="muted">Pieces</span><span class="muted">Sales ₹</span><span class="muted">Now</span>
        ${['day', 'week', 'month'].map((per) => { const c = cur(p.id, per); const g = prog(p.id, per); return `<span class="muted">${{ day: 'Daily', week: 'Weekly', month: 'Monthly' }[per]}</span>
          <input type="number" inputmode="numeric" min="0" data-t="${p.id || 'biz'}|${per}|pcs" value="${c.target_pcs || ''}" placeholder="0" ${isPartner() ? '' : 'disabled'}>
          <input type="number" inputmode="numeric" min="0" data-t="${p.id || 'biz'}|${per}|amt" value="${c.target_amount ? Number(c.target_amount) : ''}" placeholder="0" ${isPartner() ? '' : 'disabled'}>
          <span class="tgt-now">${g.pcs || 0} pcs<br><small>${esc(inr(g.amount || 0))}</small></span>`; }).join('')}</div></div>`).join('')}
      ${isPartner() ? '<button class="btn block" id="saveT">Save targets</button>' : ''}`;
    wireBack(view);
    const sv = view.querySelector('#saveT');
    if (sv) sv.onclick = async () => {
      sv.disabled = true;
      try {
        for (const p of people) for (const per of ['day', 'week', 'month']) {
          const pcs = Number(view.querySelector(`[data-t="${p.id || 'biz'}|${per}|pcs"]`).value) || 0;
          const amt = num(view.querySelector(`[data-t="${p.id || 'biz'}|${per}|amt"]`).value) || 0;
          const c = cur(p.id, per);
          if ((c.target_pcs || 0) !== pcs || Number(c.target_amount || 0) !== amt) await q(sb.rpc('set_standing_target', { p_member: p.id, p_period: per, p_pcs: pcs, p_amount: amt }));
        }
        C.confetti(0.5); toast('Targets saved'); VIEWS.targets(view);
      } catch (e) { sv.disabled = false; toast(errText(e), true); }
    };
  };

  // ---------------- cost sheet per tee (partners), feeds cost price + per-tee profit
  VIEWS.costs = async (view) => {
    await loadStock();
    const rows = await q(sb.from('product_costs').select('*'));
    const prods = [...new Map(state.stock.map((v) => [v.product_id, v])).values()].sort((a, b) => a.product_name.localeCompare(b.product_name));
    const F = [['blank', 'Blank tee'], ['dtf', 'DTF print'], ['printing', 'Pressing / printing'], ['packing', 'Packing'], ['tag_label', 'Tag & label'], ['other', 'Other'], ['shipping', 'Shipping (online, not in cost price)']];
    view.innerHTML = `${backBtn}
      <h1>Cost sheet</h1>
      <p class="sub">What one tee costs you. Saving updates the cost price used for profit per tee. Every change is logged.</p>
      ${prods.map((p) => { const c = rows.find((r) => r.product_id === p.product_id) || {}; const tot = F.slice(0, 6).reduce((t, [k]) => t + Number(c[k] || 0), 0);
        return `<div class="card"><div class="row"><b>${esc(p.product_name)}</b><span class="amt">${esc(inr(tot || p.cost_price || 0))}<small class="muted"> / tee</small></span></div>
          <div class="muted">Sells at ${esc(inr(p.price))} · margin ${Number(p.price) ? Math.round((1 - (tot || p.cost_price || 0) / (Number(p.price) / 1.05)) * 100) : 0}% after GST</div>
          <button class="btn small outline" data-cost="${p.product_id}" style="margin-top:8px">Edit costs</button></div>`; }).join('') || '<div class="empty">No products yet.</div>'}`;
    wireBack(view);
    view.querySelectorAll('[data-cost]').forEach((b) => {
      b.onclick = async () => {
        const pid = Number(b.dataset.cost); const c = rows.find((r) => r.product_id === pid) || {};
        const v = await ask({ title: `Cost of one ${productName(pid)}`, fields: F.map(([k, l]) => ({ name: k, label: `${l} (₹)`, type: 'number', value: c[k] ? Number(c[k]) : '' })).concat([{ name: 'notes', label: 'Notes', value: c.notes || '' }]), ok: 'Save' });
        if (!v) return;
        try { const cp = await q(sb.rpc('save_product_costs', { p_product: pid, p: Object.fromEntries(F.map(([k]) => [k, num(v[k]) || 0]).concat([['notes', v.notes || null]])) })); toast(`Cost price now ${inr(cp)}`); VIEWS.costs(view); } catch (e) { toast(errText(e), true); }
      };
    });
  };

  // ---------------- finance inputs (partners add / edit / remove; logged)
  const FIN_KIND = [['depreciation', 'Depreciation (equipment spread over months)'], ['overhead', 'Other running cost not in the books'], ['interest', 'Interest'], ['other_income', 'Other income'], ['tax_paid', 'Tax paid']];
  VIEWS.fininputs = async (view) => {
    const rows = await q(sb.from('finance_inputs').select('*').order('month', { ascending: false }).order('id', { ascending: false }));
    view.innerHTML = `${backBtn}
      <h1>Finance inputs</h1>
      <p class="sub">Numbers the books can't know, like depreciation of a heat press or a yearly cost split by month. They flow into EBITDA, EBIT, PBT and PAT. Any partner can add, edit or remove; every change is logged and everyone is told.</p>
      <button class="btn block" id="addFi" style="margin-bottom:12px">+ Add finance input</button>
      ${rows.length ? `<div class="card">${rows.map((r) => `<div class="set-row"><span>${esc(r.note)}<div class="muted">${esc(monthName(r.month))} · ${esc((FIN_KIND.find((k) => k[0] === r.kind) || [0, r.kind])[1])}</div></span>
        <span><b>${esc(inr(r.amount))}</b> <button class="linkish" data-fe="${r.id}">Edit</button> <button class="linkish" data-fd="${r.id}" style="color:var(--pink)">Remove</button></span></div>`).join('')}</div>` : '<div class="empty">Nothing added yet.</div>'}`;
    wireBack(view);
    const form = async (r = {}) => {
      const v = await ask({ title: r.id ? 'Edit finance input' : 'Add finance input', fields: [
        { name: 'kind', label: 'Type', type: 'select', value: r.kind || 'depreciation', options: FIN_KIND }, { name: 'month', label: 'Month', type: 'month', value: (r.month || monthKey()).slice(0, 7), required: true },
        { name: 'amount', label: 'Amount (₹)', type: 'number', value: r.amount || '', required: true }, { name: 'note', label: 'What is it?', value: r.note || '', required: true, placeholder: 'Heat press ₹36,000 ÷ 36 months' }], ok: 'Save' });
      if (!v) return;
      try { await q(sb.rpc('save_finance_input', { p: { id: r.id || null, kind: v.kind, month: `${v.month}-01`, amount: num(v.amount), note: v.note } })); toast('Saved'); VIEWS.fininputs(view); } catch (e) { toast(errText(e), true); }
    };
    view.querySelector('#addFi').onclick = () => form();
    view.querySelectorAll('[data-fe]').forEach((b) => { b.onclick = () => form(rows.find((r) => r.id === Number(b.dataset.fe))); });
    view.querySelectorAll('[data-fd]').forEach((b) => {
      b.onclick = async () => { const r = rows.find((x) => x.id === Number(b.dataset.fd)); if (!(await ask({ title: 'Remove this entry?', html: `<p class="muted">${esc(r.note)} · ${esc(inr(r.amount))}. The removal is logged.</p>`, ok: 'Remove', okClass: 'bad' }))) return;
        try { await q(sb.rpc('save_finance_input', { p: { id: r.id, note: r.note, delete: true } })); VIEWS.fininputs(view); } catch (e) { toast(errText(e), true); } };
    });
  };

  // ---------------- change log: every change to settings, costs, targets, finance inputs, coupons, products, salary
  VIEWS.changelog = async (view) => {
    const rows = await q(sb.from('change_log').select('*').order('id', { ascending: false }).limit(300));
    const T = { settings: 'Setting', product_costs: 'Cost sheet', standing_targets: 'Target', sales_targets: 'Monthly target', finance_inputs: 'Finance input', coupons: 'Coupon', bundles: 'Combo', products: 'Product', employee_pay: 'Salary', members: 'Team member' };
    const diff = (o, n) => {
      if (!o || !n) return '';
      return Object.keys(n).filter((k) => !['updated_at', 'updated_by'].includes(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k]))
        .map((k) => `${esc(k.replace(/_/g, ' '))}: <s>${esc(typeof o[k] === 'object' ? JSON.stringify(o[k]) : o[k] ?? '—')}</s> → <b>${esc(typeof n[k] === 'object' ? JSON.stringify(n[k]) : n[k] ?? '—')}</b>`).join('<br>');
    };
    view.innerHTML = `${backBtn}
      <h1>Change log</h1>
      <p class="sub">Who changed what and when. Nobody, not even a partner, can edit or delete this list.</p>
      ${rows.map((r) => `<div class="card"><div class="row"><b>${esc(T[r.table_name] || r.table_name)} ${r.action === 'INSERT' ? 'added' : r.action === 'DELETE' ? 'removed' : 'changed'}${r.table_name === 'settings' ? ` · ${esc(r.row_ref)}` : ''}</b><span class="muted">${esc(ago(r.at))}</span></div>
        <div class="muted">${esc(r.actor_name)} · ${esc(when(r.at))}</div>
        ${r.action === 'UPDATE' ? `<div style="margin-top:6px;font-size:13px">${diff(r.old_data, r.new_data) || '—'}</div>` : ''}</div>`).join('') || '<div class="empty">No changes yet.</div>'}`;
    wireBack(view);
  };

  async function splitDialog() {
    const split = state.settings.custom_split || {};
    const v = await ask({
      title: 'Profit / loss split',
      html: `<p class="muted">All ${partners().length} partners must approve. Custom % must add up to 100.</p>`,
      fields: [
        { name: 'profit', label: 'Profit is shared', type: 'select', value: state.settings.profit_rule, options: Object.entries(RULE) },
        { name: 'loss', label: 'Loss is shared', type: 'select', value: state.settings.loss_rule, options: Object.entries(RULE) },
        ...partners().map((m) => ({ name: `p_${m.id}`, label: `${m.name} — custom %`, type: 'number', value: split[m.id] ?? (100 / partners().length) })),
        { name: 'why', label: 'Why?', required: true, placeholder: 'As per partnership deed' },
      ],
      ok: 'Send for approval',
    });
    if (!v) return;
    const payload = { profit_rule: v.profit, loss_rule: v.loss };
    if ([v.profit, v.loss].includes('custom')) payload.split = Object.fromEntries(partners().map((m) => [m.id, num(v[`p_${m.id}`])]));
    try { await q(sb.rpc('raise_request', { p_type: 'share_rule', p_amount: null, p_description: v.why, p_proof_path: null, p_payload: payload })); toast('Sent to partners'); } catch (e) { toast(errText(e), true); }
  }

  // ---------------- approvals
  function requestDetail(r) {
    const p = r.payload || {};
    if (r.type === 'capital_in' || r.type === 'partner_payout') return `Partner: <b>${esc(memberName(p.partner_id))}</b>`;
    if (r.type === 'reversal') return `Reverses books entry <b>#${esc(p.entry_id)}</b>`;
    if (r.type === 'setting_change') return `${esc(SETTING_LABEL[p.key] || p.key)} → <b>${esc(MONEY_SETTINGS.includes(p.key) ? inr(p.value) : p.value)}</b>`;
    if (r.type === 'share_rule') {
      const sp = p.split ? `<br>${Object.entries(p.split).map(([id, v]) => `${esc(memberName(id))} ${esc(v)}%`).join(' · ')}` : '';
      return `Profit: <b>${esc(RULE[p.profit_rule])}</b> · Loss: <b>${esc(RULE[p.loss_rule])}</b>${sp}`;
    }
    if (r.type === 'price_change') return `${esc(productName(p.product_id))} → <b>${esc(inr(p.price))}</b> (MRP ${esc(inr(p.mrp))})`;
    if (r.type === 'stock_writeoff') return `${esc(variantLabel(p.variant_id))} · <b>${esc(p.qty)} piece(s)</b>${p.influencer_id ? ' · gift to influencer' : ''}`;
    if (r.type === 'expense' && p.category) return `${esc((EXP_CAT.find((c) => c[0] === p.category) || [0, p.category])[1])}${p.campaign ? ` · campaign <b>${esc(p.campaign)}</b>` : ''}`;
    if (r.type === 'discount') return `<b>${esc(p.pct)}% off</b> on ${esc(p.pieces)} tees${p.used_order ? ` · used on ${esc(p.used_order)}` : ''}`;
    if (r.type === 'salary_change') return `${esc(memberName(p.member_id))} → <b>${esc(inr(p.salary))}</b> / month`;
    if (r.type === 'hr_policy') return Object.entries(p.policy || {}).map(([k, v]) => `${esc(HR_LABEL[k] || k)}: <b>${esc(v ?? '—')}</b>`).join('<br>');
    if (r.type === 'decision') return `${p.rule === 'majority' ? `Majority (${Math.floor(partners().length / 2) + 1} of ${partners().length})` : `All ${partners().length} partners`}${p.details ? `<br>${esc(p.details)}` : ''}`;
    return '';
  }
  function requestCard(r, { canVote = true } = {}) {
    const voted = (r.voters || []).map((v) => v.member_id);
    const waiting = partners().filter((m) => !voted.includes(m.id));
    const need = r.required_approvals;
    const detail = requestDetail(r);
    return `
      <div class="card" data-id="${r.id}">
        <div class="row"><div><span class="pill">${esc(TYPE[r.type] || r.type)}</span> <span class="pill ${r.status}">${esc(r.status)}</span></div><div class="amt">${r.amount ? esc(inr(r.amount)) : ''}</div></div>
        <div style="margin-top:10px;font-weight:600">${esc(r.description)}</div>
        ${detail ? `<div class="muted" style="margin-top:4px">${detail}</div>` : ''}
        <div class="muted" style="margin-top:6px">#${r.id} · by ${esc(r.raised_by_name)} · ${esc(when(r.created_at))}</div>
        ${need ? `<div class="progress"><span style="width:${Math.min(100, (r.approvals / need) * 100)}%"></span></div><div class="muted">${r.approvals} of ${need} approvals${need === partners().length ? ' (all partners)' : ''}</div>`
          : '<div class="muted" style="margin-top:8px">Within the spending limit · recorded instantly</div>'}
        ${isPartner() ? `<div class="voters">${(r.voters || []).map((v) => `<span class="voter ${v.decision}">${esc(v.name)}${v.note && v.decision === 'reject' ? `: ${esc(v.note)}` : ''}</span>`).join('')}
          ${r.status === 'pending' ? waiting.map((m) => `<span class="voter wait">${esc(m.name)}</span>`).join('') : ''}</div>` : ''}
        <div class="actions">
          ${r.proof_path ? `<button class="btn ghost small" data-act="proof" data-path="${esc(r.proof_path)}">View proof</button>` : ''}
          ${r.payload && r.payload.po_id ? `<button class="btn small outline" data-act="po" data-po="${r.payload.po_id}">Open purchase order</button>` : ''}
          ${r.status === 'pending' && r.raised_by === state.me.id ? '<button class="btn ghost small" data-act="cancel">Withdraw</button>' : ''}
        </div>
        ${canVote && isPartner() && r.status === 'pending' && !voted.includes(state.me.id) ? `<div class="actions"><button class="btn bad" data-act="reject">Reject</button><button class="btn good" data-act="approve">Approve</button></div>` : ''}
      </div>`;
  }
  function wireRequestCards(root, reload) {
    root.querySelectorAll('[data-act]').forEach((btn) => {
      const card = btn.closest('[data-id]');
      if (!card) return;
      const id = Number(card.dataset.id);
      btn.onclick = async () => {
        const act = btn.dataset.act;
        try {
          if (act === 'proof') return showProof(btn.dataset.path);
          if (act === 'po') return openPo(Number(btn.dataset.po), reload);
          if (act === 'approve') {
            btn.disabled = true;
            const status = await q(sb.rpc('cast_vote', { p_request_id: id, p_decision: 'approve', p_note: null }));
            toast(status === 'approved' ? 'Approved and done.' : 'Your approval is recorded.');
          }
          if (act === 'reject') {
            const v = await ask({ title: 'Reject request', fields: [{ name: 'note', label: 'Reason (everyone will see this)', type: 'textarea', required: true }], ok: 'Reject', okClass: 'bad' });
            if (!v) return;
            const status = await q(sb.rpc('cast_vote', { p_request_id: id, p_decision: 'reject', p_note: v.note }));
            toast(status === 'rejected' ? 'Request rejected.' : 'Your rejection is recorded.');
          }
          if (act === 'cancel') {
            const v = await ask({ title: 'Withdraw this request?', html: '<p class="muted">It stays in the history as cancelled.</p>', ok: 'Withdraw', okClass: 'bad' });
            if (!v) return;
            await q(sb.rpc('cancel_request', { p_request_id: id }));
            toast('Request withdrawn.');
          }
          await loadSettings();
          reload();
          updateBadges();
        } catch (e) { btn.disabled = false; toast(errText(e), true); }
      };
    });
  }
  async function showProof(path) {
    const { data, error } = await sb.storage.from('proofs').createSignedUrl(path, 300);
    if (error) return toast(errText(error), true);
    await ask({ title: 'Proof', html: /\.pdf$/i.test(path) ? `<p><a class="linkish" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">Open PDF</a></p>` : `<img class="proof" src="${esc(data.signedUrl)}" alt="Proof">`, ok: 'Close' });
  }

  VIEWS.approvals = async (view) => {
    await loadStock();
    const rows = await q(sb.from('request_board').select('*').order('created_at', { ascending: false }).limit(200));
    const f = state.approvalsFilter;
    const list = rows.filter((r) => (f === 'mine' ? r.status === 'pending' && !(r.voters || []).some((v) => v.member_id === state.me.id)
      : f === 'pending' ? r.status === 'pending' : r.status !== 'pending'));
    view.innerHTML = `${backBtn}
      <h1>Approvals</h1>
      <p class="sub">Expenses above ${esc(inr(state.settings.employee_petty_limit))} need 2 partners; above ${esc(inr(state.settings.all_partner_limit))}, all ${partners().length}.
        Capital, payouts, price changes, damaged stock and settings always need all ${partners().length}.</p>
      <div class="seg">${[['mine', 'Waiting for me'], ['pending', 'All pending'], ['done', 'Decided']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${list.length ? list.map((r) => requestCard(r)).join('') : `<div class="empty">${f === 'mine' ? 'All caught up ✓' : 'Nothing here.'}</div>`}`;
    wireBack(view);
    view.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { state.approvalsFilter = b.dataset.f; VIEWS.approvals(view); }; });
    wireRequestCards(view, () => VIEWS.approvals(view));
  };

  // ---------------- money entries (expenses etc.)
  VIEWS.requests = async (view) => {
    const types = isPartner() ? ['expense', 'income', 'capital_in', 'partner_payout'] : ['expense', 'income'];
    const type = types.includes(state.newType) ? state.newType : 'expense';
    const petty = num(state.settings.employee_petty_limit), big = num(state.settings.all_partner_limit), n = partners().length;
    const mine = await q(sb.from('request_board').select('*').eq('raised_by', state.me.id).order('created_at', { ascending: false }).limit(30));
    if (!state.newCat) state.newCat = 'production';
    if (state.newCat === 'influencer') state.influencers = await q(sb.from('influencers').select('id,name,handle').eq('active', true).order('name'));
    const needsPartner = ['capital_in', 'partner_payout'].includes(type);
    const proofReq = ['expense', 'capital_in', 'partner_payout'].includes(type);
    view.innerHTML = `${backBtn}
      <h1>${isPartner() ? 'New money entry' : 'Expenses'}</h1>
      <form id="newForm" class="card">
        <label for="type" style="margin-top:0">What is this?</label>
        <select id="type">${types.map((t) => `<option value="${t}" ${t === type ? 'selected' : ''}>${TYPE[t]}</option>`).join('')}</select>
        ${needsPartner ? `<label for="partner">Which partner?</label><select id="partner" required><option value="">Choose…</option>${partners().map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>` : ''}
        ${type === 'expense' ? `<label for="cat">Category</label><select id="cat">${EXP_CAT.map(([k, l]) => `<option value="${k}" ${state.newCat === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          ${state.newCat === 'ads' ? '<label for="camp">Campaign name</label><input id="camp" placeholder="e.g. diwali (use the same word in the shop link: ?utm_campaign=diwali)">' : ''}
          ${state.newCat === 'influencer' ? `<label for="inf">Which influencer?</label><select id="inf"><option value="">—</option>${(state.influencers || []).map((i) => `<option value="${i.id}">${esc(i.name)}${i.handle ? ` (${esc(i.handle)})` : ''}</option>`).join('')}</select>` : ''}` : ''}
        <label for="amount">Amount (₹)</label><input id="amount" type="number" min="1" step="0.01" inputmode="decimal" required>
        <label for="desc">Description</label><textarea id="desc" required placeholder="${type === 'expense' ? 'e.g. 200 blank tees from Tiruppur' : 'What is this for?'}"></textarea>
        <label for="proof">${type === 'expense' ? 'Photo of the bill' : type === 'income' ? 'Proof (optional)' : 'Bank transfer screenshot'}</label>
        <label class="btn outline block file-pick" for="proof" style="margin-top:6px">${type === 'expense' ? 'Add bill photo' : 'Choose screenshot / PDF from phone'}</label>
        <input id="proof" type="file" accept="image/*,application/pdf" hidden>
        <div class="hint" id="proofName">${proofReq ? 'Required. Pick from your gallery, files, or take a photo. Kept forever, cannot be deleted.' : 'Optional.'}</div>
        <img id="proofPrev" class="proof" alt="" hidden style="margin-top:8px;max-height:220px;object-fit:contain">
        <div class="rule-box" id="ruleBox"></div>
        <button class="btn block" type="submit" id="submitBtn">Submit</button>
      </form>
      <h2>My recent entries</h2>
      ${mine.length ? mine.map((r) => requestCard(r, { canVote: false })).join('') : '<div class="empty">Nothing yet.</div>'}`;
    wireBack(view);
    const ruleBox = view.querySelector('#ruleBox');
    const upd = () => {
      const a = num(view.querySelector('#amount').value);
      ruleBox.textContent = type === 'expense'
        ? (!a ? `Up to ${inr(petty)}: recorded instantly · up to ${inr(big)}: 2 partners · above: all ${n}.` : a <= petty ? 'Recorded instantly (bill photo required).' : a <= big ? 'Needs 2 partners.' : `Needs ALL ${n} partners.`)
        : type === 'income' ? 'Needs 2 partners to confirm.'
        : `Needs ALL ${n} partners: your yes is counted, the other ${Math.max(n - 1, 0)} must approve. It goes into the books, partner capital and reports only after the last approval.`;
    };
    upd();
    view.querySelector('#amount').oninput = upd;
    view.querySelector('#proof').onchange = (e) => {
      const f = e.target.files[0], nm = view.querySelector('#proofName'), pv = view.querySelector('#proofPrev');
      if (!f) return;
      nm.textContent = `✓ ${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)`;
      if (/^image\//.test(f.type)) { pv.src = URL.createObjectURL(f); pv.hidden = false; } else pv.hidden = true;
    };
    view.querySelector('#type').onchange = (e) => { state.newType = e.target.value; VIEWS.requests(view); };
    if (view.querySelector('#cat')) view.querySelector('#cat').onchange = (e) => { state.newCat = e.target.value; VIEWS.requests(view); };
    view.querySelector('#newForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = view.querySelector('#submitBtn');
      btn.disabled = true; btn.textContent = 'Saving…';
      try {
        let proofPath = null;
        const file = view.querySelector('#proof').files[0];
        if (proofReq && !file) throw new Error(type === 'expense' ? 'Add the bill photo first.' : 'Add the bank screenshot first.');
        if (file) {
          if (file.size > 10 * 1024 * 1024) throw new Error('Photo is larger than 10 MB.');
          proofPath = `${state.session.user.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60)}`;
          const { error } = await sb.storage.from('proofs').upload(proofPath, file, { upsert: false });
          if (error) throw error;
        }
        const id = await q(sb.rpc('raise_request', {
          p_type: type, p_amount: num(view.querySelector('#amount').value), p_description: view.querySelector('#desc').value,
          p_proof_path: proofPath, p_payload: needsPartner ? { partner_id: view.querySelector('#partner').value }
            : type === 'expense' ? { category: state.newCat, campaign: view.querySelector('#camp') ? view.querySelector('#camp').value.trim().toLowerCase() || null : null,
              influencer_id: view.querySelector('#inf') && view.querySelector('#inf').value ? Number(view.querySelector('#inf').value) : null } : {},
        }));
        toast(`Entry #${id} saved`);
        VIEWS.requests(view);
      } catch (err) { toast(errText(err), true); btn.disabled = false; btn.textContent = 'Submit'; }
    };
    wireRequestCards(view, () => VIEWS.requests(view));
  };

  // ---------------- books
  VIEWS.books = async (view) => {
    const rows = await q(sb.from('ledger').select('*').order('id', { ascending: false }).limit(1500));
    const reversed = new Set(rows.filter((r) => r.reverses_entry).map((r) => r.reverses_entry));
    const f = state.booksFilter;
    const list = f === 'all' ? rows : rows.filter((r) => r.kind === f);
    view.innerHTML = `${backBtn}
      <h1>Books</h1>
      <p class="sub">Every entry, permanent. Sales and refunds are added automatically from orders. Mistakes are fixed with a reversal all partners approve.</p>
      <div class="seg">${[['all', 'All'], ['sale', 'Sales'], ['refund', 'Refunds'], ['expense', 'Expenses'], ['income', 'Income'], ['capital_in', 'Capital'], ['partner_payout', 'Payouts']].map(([k, l]) =>
        `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}<button id="csv">⬇ CSV</button></div>
      ${list.length ? `<div class="card table-wrap"><table><thead><tr><th>#</th><th>Date</th><th>Entry</th><th class="r">Amount</th></tr></thead><tbody>
        ${list.map((r) => `<tr><td class="muted">${r.id}</td><td class="muted" style="white-space:nowrap">${esc(day(r.entry_date))}</td>
          <td>${esc(r.description)}<div class="muted">${esc(KIND[r.kind])}${r.partner_id ? ` · ${esc(memberName(r.partner_id))}` : ''}${reversed.has(r.id) ? ' · <b>reversed</b>' : ''}</div>
          ${!r.reverses_entry && !reversed.has(r.id) && !['sale', 'refund'].includes(r.kind) ? `<button class="linkish" data-rev="${r.id}">Reverse</button>` : ''}</td>
          <td class="r">${signed(r.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No entries yet.</div>'}`;
    wireBack(view);
    view.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { state.booksFilter = b.dataset.f; VIEWS.books(view); }; });
    view.querySelector('#csv').onclick = () => {
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = ['id,date,type,description,partner,amount,order,reverses_entry'].concat(rows.slice().reverse().map((r) =>
        [r.id, r.entry_date, KIND[r.kind], r.description, r.partner_id ? memberName(r.partner_id) : '', r.amount, r.order_id, r.reverses_entry].map(cell).join(',')));
      const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
      Object.assign(document.createElement('a'), { href: url, download: `sindiicat-books-${todayKey()}.csv` }).click();
      URL.revokeObjectURL(url);
    };
    view.querySelectorAll('[data-rev]').forEach((b) => {
      b.onclick = async () => {
        const id = Number(b.dataset.rev);
        const v = await ask({ title: `Reverse entry #${id}?`, html: `<p class="muted">All ${partners().length} partners must approve. The original stays visible.</p>`, fields: [{ name: 'reason', label: 'Why?', type: 'textarea', required: true }], ok: 'Request reversal' });
        if (!v) return;
        try { await q(sb.rpc('raise_request', { p_type: 'reversal', p_amount: null, p_description: v.reason, p_proof_path: null, p_payload: { entry_id: id } })); toast('Sent to partners'); } catch (e) { toast(errText(e), true); }
      };
    });
  };

  // ---------------- partners
  VIEWS.partners = async (view) => {
    const rows = await q(sb.from('partner_positions').select('*'));
    const result = rows[0] ? num(rows[0].business_result) : 0;
    view.innerHTML = `${backBtn}
      <h1>Partners</h1>
      <p class="sub">Calculated live from the books with the split all partners agreed.</p>
      <div class="card">
        <div class="row"><span class="muted">Profit is shared</span><b>${esc(RULE[state.settings.profit_rule] || '—')}</b></div>
        <div class="row"><span class="muted">Loss is shared</span><b>${esc(RULE[state.settings.loss_rule] || '—')}</b></div>
        <div class="row"><span class="muted">Business result so far</span>${signed(result)}</div>
        <button class="btn small outline" id="chgSplit" style="margin-top:10px">Change split</button>
      </div>
      ${rows.map((p) => `
        <div class="card"${p.partner_id === state.me.id ? ' style="border-color:rgba(198,255,0,.5)"' : ''}>
          <div class="row"><b style="font-size:17px">${esc(p.name)}</b><span class="pill">${esc(pct(p.result_share))} share</span></div>
          <div class="row" style="margin-top:10px"><span class="muted">Invested</span><span class="amt">${esc(inr(p.capital))} <span class="muted">(${esc(pct(p.investment_share))})</span></span></div>
          <div class="row"><span class="muted">Paid out</span><span class="amt">${esc(inr(p.payouts))}</span></div>
          <div class="row"><span class="muted">Share of profit / loss</span>${signed(p.result_amount)}</div>
          <div class="row" style="border-top:1px solid var(--line);padding-top:10px;margin-top:10px"><b>If settled today</b>${signed(p.settlement_balance)}</div>
        </div>`).join('')}
      <p class="hint">"If settled today" = invested − paid out + share of profit or loss. Positive: gets back. Negative: owes. All rows add up to the money in the business.</p>`;
    wireBack(view);
    view.querySelector('#chgSplit').onclick = splitDialog;
  };

  // ---------------- month close
  VIEWS.close = async (view) => {
    const [months, sigs] = await Promise.all([q(sb.from('month_status').select('*').order('month', { ascending: false })), q(sb.from('month_close_signatures').select('*'))]);
    const first = new Date(); first.setDate(1); first.setHours(0, 0, 0, 0);
    const n = partners().length;
    view.innerHTML = `${backBtn}
      <h1>Month close</h1>
      <p class="sub">After each month ends, every partner checks the bank and signs. When all ${n} sign, the month locks forever.</p>
      ${months.length ? months.map((m) => {
        const ms = sigs.filter((s) => s.month === m.month);
        const ended = new Date(`${m.month}T00:00:00`) < first;
        const signedByMe = ms.some((s) => s.member_id === state.me.id);
        return `<div class="card">
          <div class="row"><b>${esc(monthName(m.month))}</b><span class="pill ${m.locked ? 'approved' : ended ? 'pending' : ''}">${m.locked ? 'locked' : ended ? `${m.signatures} of ${n} signed` : 'in progress'}</span></div>
          <div class="row"><span class="muted">Movement</span>${signed(m.month_movement)}</div>
          <div class="row"><span class="muted">Closing balance as per books</span><span class="amt">${esc(inr(m.closing_balance))}</span></div>
          ${ms.length ? `<div class="voters">${ms.map((s) => { const diff = num(s.bank_balance) - num(m.closing_balance); return `<span class="voter approve">${esc(memberName(s.member_id))}: ${esc(inr(s.bank_balance))}${Math.abs(diff) > 0.009 ? ` (diff ${esc(inr(diff))})` : ''}</span>`; }).join('')}</div>` : ''}
          ${ended && !m.locked && !signedByMe ? `<div class="actions"><button class="btn" data-sign="${m.month}" data-books="${m.closing_balance}">Check bank & sign</button></div>` : ''}
        </div>`;
      }).join('') : '<div class="empty">No entries yet.</div>'}`;
    wireBack(view);
    view.querySelectorAll('[data-sign]').forEach((b) => {
      b.onclick = async () => {
        const month = b.dataset.sign;
        const v = await ask({ title: `Sign ${monthName(month)}`, html: `<p class="muted">Books say <b>${esc(inr(b.dataset.books))}</b>. Enter what the bank + cash counter actually show on the last day.</p>`,
          fields: [{ name: 'bank', label: 'Actual closing balance (₹)', type: 'number', required: true }, { name: 'note', label: 'Note (optional)', type: 'textarea' }], ok: 'Sign month' });
        if (!v) return;
        const diff = num(v.bank) - num(b.dataset.books);
        if (Math.abs(diff) > 0.009) {
          const sure = await ask({ title: 'Balance does not match', html: `<p>Difference of <b>${esc(inr(diff))}</b>. Find the reason before signing. Sign anyway?</p>`, ok: 'Sign anyway', okClass: 'bad' });
          if (!sure) return;
        }
        try {
          const count = await q(sb.rpc('sign_month_close', { p_month: month, p_bank_balance: num(v.bank), p_note: v.note || null }));
          if (count >= n) C.moment({ title: `${monthName(month)} closed`, sub: 'All partners signed. The month is locked.', kind: 'status' }); else toast(`Signed (${count} of ${n})`);
          VIEWS.close(view);
        } catch (e) { toast(errText(e), true); }
      };
    });
  };

  // ---------------- activity log
  VIEWS.log = async (view) => {
    const rows = await q(sb.from('audit_log').select('*').order('id', { ascending: false }).limit(300));
    const label = (r) => {
      const d = r.new_data || {};
      if (r.table_name === 'votes') return `${d.decision === 'reject' ? 'Rejected' : 'Approved'} request #${d.request_id}`;
      if (r.table_name === 'requests') return r.action === 'INSERT' ? `Raised request #${r.row_ref}: ${TYPE[d.type] || ''}` : `Request #${r.row_ref} → ${d.status}`;
      if (r.table_name === 'ledger') return `Books entry #${r.row_ref}: ${KIND[d.kind] || ''} ${inr(d.amount)}`;
      if (r.table_name === 'orders') return r.action === 'INSERT' ? `Order ${d.order_no} created (${CHANNEL[d.channel] || ''})` : `Order ${d.order_no} → ${STATUS[d.status] || d.status}${(r.old_data || {}).payment_status !== d.payment_status ? ` · ${d.payment_status}` : ''}`;
      if (r.table_name === 'stock_moves') return `Stock ${d.qty > 0 ? '+' : ''}${d.qty} · ${variantLabel(d.variant_id)} (${d.reason})`;
      if (r.table_name === 'products') return `Product ${r.action === 'INSERT' ? 'added' : 'edited'}: ${d.name}`;
      if (r.table_name === 'service_requests') return `${d.kind === 'return' ? 'Return' : 'Exchange'} request #${r.row_ref} → ${d.status}`;
      if (r.table_name === 'month_close_signatures') return `Signed month ${d.month}`;
      if (r.table_name === 'settings') return `Setting changed: ${SETTING_LABEL[r.row_ref] || r.row_ref}`;
      if (r.table_name === 'members') return `Member ${r.action === 'INSERT' ? 'added' : 'changed'}: ${d.name || ''}`;
      return `${r.action} ${r.table_name}`;
    };
    view.innerHTML = `${backBtn}
      <h1>Activity log</h1>
      <p class="sub">Every action by every person, permanently. Changes made outside the app show as “system / database owner”.</p>
      ${rows.map((r) => `<div class="card"><div class="row"><b>${esc(label(r))}</b><span class="muted" style="white-space:nowrap">${esc(ago(r.at))}</span></div>
        <div class="muted" style="margin-top:4px">${r.actor_name === 'system / database owner' ? gi('alert') : ''}${esc(r.actor_name)}</div>
        <details style="margin-top:6px"><summary class="muted">Details</summary><pre style="white-space:pre-wrap;font-size:12px;color:var(--muted)">${esc(JSON.stringify({ before: r.old_data, after: r.new_data }, null, 2))}</pre></details></div>`).join('') || '<div class="empty">No activity yet.</div>'}`;
    wireBack(view);
  };

  // ================================================================ PHASE 3 · helpers
  const HR_LABEL = {
    shift_start: 'Shift starts', shift_end: 'Shift ends', grace_min: 'Grace (minutes late allowed)', lates_per_half_day: 'Late marks = half day',
    weekly_off: 'Weekly off', paid_leaves_per_month: 'Paid leaves per month', ot_after: 'Overtime after', ot_multiplier: 'Overtime pay × hourly rate', salary_days: 'Day rate = salary ÷ days', hours_per_day: 'Hourly rate = day rate ÷ hours',
    office_lat: 'Store latitude', office_lng: 'Store longitude', office_radius_m: 'Attendance radius (metres)',
    lunch_min: 'Lunch break (minutes)', half_day_allowed: 'Half day allowed',
  };
  const monthKey = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7) + '-01';
  const shortMonth = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

  async function uploadProof(file, folder) {
    if (!file) throw new Error('Add the photo first.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Photo is larger than 10 MB.');
    const path = `${state.session.user.id}/${folder}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-40)}`;
    const { error } = await sb.storage.from('proofs').upload(path, file, { upsert: false });
    if (error) throw error;
    return path;
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load a helper. Check the internet.'));
      document.head.appendChild(s);
    });
  }
  const b64ToBytes = (s) => {
    const raw = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
  };
  // The Android app cannot buzz when closed by itself, so alerts are switched on once in Chrome on the same phone.
  // This opens Chrome (any address outside our domain leaves the app) via the old link, which forwards to the team app.
  const ALERTS_IN_CHROME = 'https://idivyesh304.github.io/Z-Shirt/admin/?alerts=1';
  async function turnOnAlerts() {
    if (NATIVE) { openExternal(ALERTS_IN_CHROME); return false; }
    await enableTeamPush(); return true;
  }
  // Red strip until this person has alerts on at least one phone, so nobody misses an approval
  async function alertNudge() {
    const n = await q(sb.rpc('my_alert_devices'));
    if (n > 0 || document.getElementById('alertNudge')) return;
    const bar = document.createElement('button');
    bar.id = 'alertNudge'; bar.className = 'app-update alert-off';
    bar.textContent = isPartner() ? 'Phone alerts are OFF. You will miss approvals. Tap to turn on.' : 'Phone alerts are OFF. Tap to turn on.';
    bar.onclick = async () => {
      try { if (await turnOnAlerts()) { bar.remove(); toast('Phone alerts on. Approvals will buzz this phone even when the app is closed.'); C.chime(); } }
      catch (e) { toast(errText(e), true); }
    };
    document.body.appendChild(bar);
  }
  // Phone alerts even when the app is closed (installed web app on Android / iPhone home screen)
  async function enableTeamPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      throw new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone: Share → Add to Home Screen, open the app from there, then try again.' : 'This browser cannot do phone alerts.');
    }
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Alerts are blocked. Allow notifications for this site in browser settings.');
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await (await fetch(`${cfg.SUPABASE_URL}/functions/v1/push?key=1`)).json().catch(() => ({}));
      if (!key) throw new Error('Phone alerts are not switched on in the server yet.');
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    }
    const j = sub.toJSON();
    await q(sb.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }));
    store.set('zs_team_push', true);
  }

  // QR price tags: name, colour/size, price and a QR of the SKU. Scan it in Sell to bill in one tap.
  async function printTags(list) {
    if (!list.length) return toast('Nothing in stock to tag', true);
    if (NATIVE) return toast('Print tags from the team web app on a laptop (More → Open the shop → /admin).', true);
    const w = window.open('', '_blank');
    if (!w) return toast('Allow pop-ups to print', true);
    w.document.write('<p style="font-family:sans-serif">Making tags…</p>');
    try { await loadScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'); } catch (e) { w.close(); return toast(errText(e), true); }
    const qr = (txt) => { const g = window.qrcode(0, 'M'); g.addData(txt); g.make(); return g.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); };
    const tags = list.flatMap(({ v, n }) => Array.from({ length: n }, () => `
      <div class="t"><div class="b">SINDIICAT</div><div class="n">${esc(v.product_name)}</div><div class="s">${esc(v.colour)} · <b>${esc(v.size)}</b></div>
        <div class="q">${qr(v.sku)}</div><div class="p">${esc(inr(v.price))}${Number(v.mrp) > Number(v.price) ? ` <s>${esc(inr(v.mrp))}</s>` : ''}</div><div class="k">${esc(v.sku)}</div></div>`)).join('');
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>SINDIICAT tags</title><style>
      @page{margin:8mm}body{margin:0;font-family:system-ui,sans-serif;color:#000}.g{display:flex;flex-wrap:wrap;gap:4mm}
      .t{width:38mm;height:62mm;border:1px dashed #999;border-radius:3mm;padding:3mm;box-sizing:border-box;text-align:center;page-break-inside:avoid;display:flex;flex-direction:column;gap:1mm}
      .b{font-weight:900;letter-spacing:.5px;font-size:11px}.n{font-size:9px;line-height:1.15;height:21px;overflow:hidden}.s{font-size:10px}.q svg{width:24mm;height:24mm}
      .p{font-weight:800;font-size:14px}.p s{font-weight:400;font-size:9px;color:#555}.k{font-size:7px;color:#555}</style></head>
      <body><div class="g">${tags}</div><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
    w.document.close();
  }

  // Camera scanner for QR tags. Keeps scanning so Mahendra can scan a pile of tees one after another.
  async function scanTag(onCode) {
    let stream = null, stop = false, last = '', lastAt = 0;
    const body = panel(`<h1 style="margin-top:14px">Scan tag</h1>
      <p class="sub">Point the camera at the QR on the tag. Each scan adds one piece.</p>
      <div class="scan-box"><video id="scanV" playsinline muted></video><div class="scan-frame"></div></div>
      <label for="scanIn">Or type the code under the QR</label>
      <div class="row2" style="grid-template-columns:1fr auto"><input id="scanIn" placeholder="SC-OS-12-BLA-L" style="text-transform:uppercase"><button class="btn" id="scanAdd">Add</button></div>
      <button class="btn outline block" id="scanDone" style="margin-top:16px">Done</button>`);
    const done = () => { stop = true; if (stream) stream.getTracks().forEach((t) => t.stop()); closePanel(); };
    body.querySelector('#scanDone').onclick = done;
    panelEl.scrim.onclick = done;
    panelEl.p.querySelector('.panel-close').onclick = done;
    body.querySelector('#scanAdd').onclick = () => { const v = body.querySelector('#scanIn').value.trim().toUpperCase(); if (v) { onCode(v); body.querySelector('#scanIn').value = ''; } };
    const hit = (code) => {
      if (!code || (code === last && Date.now() - lastAt < 1500)) return;
      last = code; lastAt = Date.now();
      if (navigator.vibrate) navigator.vibrate(60);
      onCode(code.trim().toUpperCase());
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (_) { toast('Camera not allowed. Type the code instead.', true); return; }
    const video = body.querySelector('#scanV');
    video.srcObject = stream;
    await video.play().catch(() => {});
    let detector = null;
    if ('BarcodeDetector' in window) { try { detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (_) { detector = null; } }
    if (!detector) { try { await loadScript('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'); } catch (e) { toast(errText(e), true); } }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (stop || !document.body.contains(video)) return;
      try {
        if (video.readyState >= 2) {
          if (detector) {
            const codes = await detector.detect(video);
            if (codes[0]) hit(codes[0].rawValue);
          } else if (window.jsQR) {
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const r = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (r) hit(r.data);
          }
        }
      } catch (_) { /* keep scanning */ }
      setTimeout(tick, 180);
    };
    tick();
  }

  function printDoc(title, html) {
    if (NATIVE) {
      // no printer in the phone app: share the text instead
      const txt = html.replace(/<br\s*\/?>/g, '\n').replace(/<\/(tr|div|h1|h2|p)>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n');
      return openExternal(`https://wa.me/?text=${encodeURIComponent(`${title}\n${txt}`.slice(0, 3500))}`);
    }
    const w = window.open('', '_blank');
    if (!w) return toast('Allow pop-ups to print', true);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      body{font-family:system-ui,sans-serif;color:#000;margin:28px;font-size:13px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px;border-bottom:2px solid #000;padding-bottom:4px}
      table{width:100%;border-collapse:collapse}td,th{padding:6px 4px;border-bottom:1px solid #ddd;text-align:left}td.r,th.r{text-align:right}.big{font-size:20px;font-weight:800}
      .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.kpi{border:1px solid #ccc;border-radius:8px;padding:10px}.kpi b{display:block;font-size:18px}.muted{color:#666}
      .sig{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:40px}.sig div{border-top:1px solid #000;padding-top:6px;font-size:11px}</style></head>
      <body>${html}<script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  }




  // ---------------- what's in demand: best sellers of the week / 15 days / month, by tee, category, colour, size
  async function demandCard(root) {
    const st = state.demand || (state.demand = { days: 7, by: 'products' });
    root.innerHTML = '<div class="card"><div class="muted">Loading best sellers…</div></div>';
    let d;
    try { d = await q(sb.rpc('demand_report', { p_days: st.days })); } catch (e) { root.innerHTML = ''; return; }
    const list = d[st.by] || [];
    const top = list[0];
    const maxU = Math.max(1, ...list.map((x) => Number(x.units)));
    const label = { 7: 'this week', 15: 'last 15 days', 30: 'this month' }[st.days];
    root.innerHTML = `<div class="card demand">
      <div class="seg" style="margin-bottom:8px">${[[7, 'Week'], [15, '15 days'], [30, 'Month']].map(([k, l]) => `<button data-dd="${k}" class="${st.days === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="seg">${[['products', 'Tee'], ['categories', 'Category'], ['colours', 'Colour'], ['sizes', 'Size']].map(([k, l]) => `<button data-db="${k}" class="${st.by === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${top ? `<div class="crown"><span class="crown-ic">${ICON.crown}</span><div><div class="muted">Best seller ${label}</div>
          <b>${esc(top.name)}${st.by === 'products' && top.category ? ` <small class="muted">· ${esc(top.category)}</small>` : ''}</b>
          <div class="muted">${top.units} pcs${top.revenue ? ` · ${esc(inr(top.revenue))}` : ''}${st.by === 'products' && top.by_colour && top.by_colour[0] ? ` · mostly ${esc(top.by_colour[0].c)}` : ''}</div></div></div>
        <div class="hbars" style="margin-top:12px">${list.slice(0, 8).map((x, i) => `<div class="hbar"><span class="l">${i + 1}. ${st.by === 'colours' ? `<span class="dot-c" style="background:${esc(x.hex || '#888')}"></span>` : ''}${esc(x.name)}</span>
          <span class="b"><i style="width:${(x.units / maxU) * 100}%"></i></span><span class="v">${x.units} pcs</span></div>`).join('')}</div>
        ${st.by === 'products' ? list.filter((x) => Number(x.stock_left) <= (num(state.settings.low_stock_alert) || 5) && Number(x.units) > 0).slice(0, 3)
          .map((x) => `<div class="hot">${ICON.flame}<span><b>${esc(x.name)}</b> is selling fast: ${x.units} sold, only ${x.stock_left} left. Plan the next batch.</span></div>`).join('') : ''}`
        : `<div class="empty" style="padding:16px 0">No sales ${label} yet.</div>`}
      ${d.wanted && d.wanted.length ? `<div class="wanted"><b>Customers waiting for a restock</b>${d.wanted.slice(0, 5).map((w) => `<div class="row"><span>${esc(w.name)} · ${esc(w.colour)} / ${esc(w.size)}</span><b>${w.n} waiting</b></div>`).join('')}</div>` : ''}
    </div>`;
    root.querySelectorAll('[data-dd]').forEach((b) => { b.onclick = () => { st.days = Number(b.dataset.dd); demandCard(root); }; });
    root.querySelectorAll('[data-db]').forEach((b) => { b.onclick = () => { st.by = b.dataset.db; demandCard(root); }; });
  }

  // ---------------- first login: a personal welcome for each partner and for Mahendra
  async function showWelcome() {
    const w = await q(sb.rpc('my_welcome'));
    if (!w || w.welcomed_at) return;
    const first = (w.name || '').split(' ')[0];
    const others = (w.partners || []).filter((n) => n !== w.name).map((n) => n.split(' ')[0]);
    const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');
    let opts;
    if (w.role === 'partner') {
      const share = Number(w.total_capital) ? Math.round((Number(w.capital) / Number(w.total_capital)) * 100) : null;
      opts = {
        kicker: `Partner ${w.partner_no || ''} of ${(w.partners || []).length} · welcome to`,
        name: `Hey ${first}, welcome aboard.`,
        lines: [
          `You, ${list(others)} built this together. Every order, every rupee and every decision lives here, open to all four of you.`,
          'Nothing big moves without your OK: payouts, big expenses, price changes and stock write-offs wait for the partners to approve.',
          `${w.employee ? `${w.employee.split(' ')[0]} runs the store day to day. ` : ''}You'll get a buzz for every order, sale, dispatch and milestone.`,
          'Big fits. Zero apologies. Let’s make it big.',
        ],
        chips: [[Number(w.capital) ? inr(w.capital) : '—', 'you invested'], [share !== null ? `${share}%` : '—', 'of the capital'], [String(w.products || 0), 'tees live'], [String(w.orders || 0), 'orders so far']],
        button: "Let's go",
      };
    } else {
      const sh = w.shift || {};
      opts = {
        kicker: 'Welcome to the team',
        name: `Welcome, ${first}!`,
        lines: [
          `You run the SINDIICAT store: sales, stock, production and the cash counter. The partners trust you with all of it.`,
          `Your day: ${sh.shift_start || '10:00'} to ${sh.shift_end || '21:00'} with a ${sh.lunch_min || 30}-minute lunch. Punch in with a selfie on the Home screen.`,
          'Tap the big + to bill any sale in seconds. Pick who sold it, add a coupon, done.',
          'Every sale you make shows on the leaderboard. Go top it!',
        ],
        chips: [[String(w.products || 0), 'tees to sell'], [String(w.orders || 0), 'orders so far']],
        button: 'Start my day',
      };
    }
    await C.welcome(opts);
    await q(sb.rpc('mark_welcomed')).catch(() => {});
  }

  // ---------------- attendance punch card (Home + HR): check in → lunch → back → check out
  function punchHtml(a, pol) {
    const step = !a ? 'in' : a.out_at ? 'done' : !a.lunch_out_at ? 'lunch_or_out' : !a.lunch_in_at ? 'lunch_in' : 'out';
    const lunchMins = a && a.lunch_out_at && !a.lunch_in_at ? Math.floor((Date.now() - new Date(a.lunch_out_at)) / 6e4) : null;
    const cell = (k, v, extra = '') => `<div class="stat"><div class="k">${k}</div><div class="v" style="font-size:16px">${esc(v)}</div>${extra}</div>`;
    return `<div class="card punch-card">
      <div class="row"><b>Today · ${esc(new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))}</b><span class="muted">Shift ${esc(pol.shift_start)}–${esc(pol.shift_end)} · lunch ${esc(pol.lunch_min || 30)} min</span></div>
      <div class="punch-grid">
        ${cell('In', timeOf(a && a.in_at), a && a.late_min ? `<div class="neg" style="font-size:11px">${a.late_min} min late</div>` : '')}
        ${cell('Lunch', timeOf(a && a.lunch_out_at))}
        ${cell('Back', timeOf(a && a.lunch_in_at), a && a.lunch_over_min ? `<div class="neg" style="font-size:11px">${a.lunch_over_min} min over</div>` : '')}
        ${cell('Out', timeOf(a && a.out_at))}
      </div>
      ${step === 'in' ? '<label class="btn block punch-btn" for="selfie">Check in · take selfie</label>' : ''}
      ${step === 'lunch_or_out' ? '<div class="actions"><button class="btn cyan" data-punch="lunch_out">Start lunch</button><label class="btn outline punch-btn" for="selfie">Check out · selfie</label></div>' : ''}
      ${step === 'lunch_in' ? `<button class="btn block ${lunchMins > (pol.lunch_min || 30) ? 'bad' : 'cyan'}" data-punch="lunch_in" style="margin-top:12px">Back from lunch · ${lunchMins} min</button>` : ''}
      ${step === 'out' ? '<label class="btn block outline punch-btn" for="selfie">Check out · take selfie</label>' : ''}
      ${step === 'done' ? '<div class="all-clear" style="margin-top:12px"><b>Done for today ✓</b>See you tomorrow.</div>' : '<input id="selfie" type="file" accept="image/*" capture="user" hidden>'}
    </div>`;
  }
  function wirePunch(root, a, reload) {
    const selfie = root.querySelector('#selfie');
    if (selfie) selfie.onchange = async () => {
      const file = selfie.files[0];
      if (!file) return;
      toast('Saving attendance…');
      try {
        const [path, loc] = await Promise.all([uploadProof(file, 'hr'), locate()]);
        const r = await q(sb.rpc('punch', { p_kind: a ? 'out' : 'in', p_photo: path, p_lat: loc && loc.lat, p_lng: loc && loc.lng }));
        if (!a) { if (r.late_min) toast(`Checked in · ${r.late_min} min late`); else { C.confetti(0.4); toast('Checked in on time. Have a great day!'); } } else toast('Checked out. Good work today!');
        reload();
      } catch (e) { toast(errText(e), true); }
    };
    root.querySelectorAll('[data-punch]').forEach((b) => {
      b.onclick = async () => {
        try {
          const loc = await locate();
          await q(sb.rpc('punch', { p_kind: b.dataset.punch, p_photo: null, p_lat: loc && loc.lat, p_lng: loc && loc.lng }));
          toast(b.dataset.punch === 'lunch_out' ? 'Enjoy your lunch' : 'Welcome back');
          reload();
        } catch (e) { toast(errText(e), true); }
      };
    });
  }

  // ================================================================ DAILY CASH CLOSE
  VIEWS.cash = async (view) => {
    const P = isPartner();
    const [pv, rows, moves, held] = await Promise.all([
      q(sb.rpc('cash_day_preview', { p_day: null })),
      P ? q(sb.from('cash_closes').select('*').order('day', { ascending: false }).limit(31)) : Promise.resolve([]),
      q(sb.from('cash_moves').select('*').eq('kind', 'handover').order('id', { ascending: false }).limit(60)),
      P ? q(sb.from('cash_with_partners').select('*')) : Promise.resolve([]),
    ]);
    const today = moves.filter((m) => m.day === pv.day);
    const handRow = (m) => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)">
        <span><b>${esc(memberName(m.taken_by))}</b> took cash${m.reason && m.reason.includes(' · ') ? ` · ${esc(m.reason.split(' · ').slice(1).join(' · '))}` : ''}
        <div class="muted">${esc(day(m.day))} ${esc(timeOf(m.created_at))} · recorded by ${esc(memberName(m.by_member))}${m.photo_path ? ` · <button class="linkish" data-ph="${esc(m.photo_path)}">photo</button>` : ''}</div></span>
        <b class="neg">${esc(inr(m.amount))}</b></div>`;
    view.innerHTML = `${backBtn}
      <h1>Store cash</h1>
      <p class="sub">Cash comes in only from sales. It leaves only when a partner collects it, and every handover is recorded with that partner's name.${P ? '' : ' Only partners see the drawer amount.'}</p>
      ${P ? `<div class="card cash-hero">
        <div class="k">Cash at the store right now</div>
        <div class="v">${esc(inr(pv.expected))}</div>
        <div class="cash-flow"><span>Opening ${esc(inr(pv.opening))}</span><span class="pos">+ cash sales ${esc(inr(pv.cash_sales))}</span>
          <span class="neg">− handed to partners ${esc(inr(pv.handed_over))}</span>${Number(pv.cash_refunds) ? `<span class="neg">− cash refunds ${esc(inr(pv.cash_refunds))}</span>` : ''}</div>
        ${pv.closed ? '<div class="all-clear" style="margin-top:12px"><b>Today is closed ✓</b></div>' : '<button class="btn block" data-hand style="margin-top:14px">I collected cash from the store</button>'}
      </div>
      <h2>Cash each partner has collected</h2>
      <div class="card">${held.map((h) => `<div class="row" style="padding:6px 0"><span>${esc(h.name)}<div class="muted">${h.handovers} handover${h.handovers === 1 ? '' : 's'}${h.last_at ? ` · last ${esc(ago(h.last_at))}` : ''}</div></span><b>${esc(inr(h.collected))}</b></div>`).join('')}
        <div class="hint">This cash belongs to the business. Deposit it in the bank or use it for approved expenses.</div></div>`
      : `<div class="card cash-hero">${pv.closed ? '<div class="all-clear"><b>Today is closed ✓</b>See you tomorrow.</div>'
        : '<b>Handing cash to a partner?</b><div class="muted" style="margin-top:4px">Record it right away, with the partner\'s name and the amount.</div><button class="btn block" data-hand style="margin-top:14px">Hand over cash to a partner</button>'}</div>`}
      ${today.length ? `<h2>Today's handovers</h2><div class="card">${today.map(handRow).join('')}</div>` : ''}
      ${pv.closed ? '' : `<h2>Close the day</h2>
      <form class="card" id="ccForm">
        <label for="ccCount" style="margin-top:0">Cash you counted in the drawer</label><input id="ccCount" type="number" inputmode="decimal" required>
        <label for="ccPhoto">Photo of the counted cash</label><input id="ccPhoto" type="file" accept="image/*" capture="environment" required>
        <label for="ccNote">Note (optional)</label><input id="ccNote">
        <div class="hint" id="ccDiff">${P ? '' : 'Count carefully. Partners compare it with the sales.'}</div>
        <button class="btn block" type="submit" id="ccBtn">Close today</button>
      </form>`}
      ${moves.length > today.length ? `<h2>Earlier handovers</h2><div class="card">${moves.filter((m) => m.day !== pv.day).slice(0, 30).map(handRow).join('')}</div>` : ''}
      ${P ? `<h2>Daily closes</h2>
      ${rows.length ? `<div class="card table-wrap"><table><thead><tr><th>Day</th><th class="r">Expected</th><th class="r">Counted</th><th class="r">Diff</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${esc(day(r.day))}<div class="muted">${esc(memberName(r.by_member))} · sales ${esc(inr(r.cash_sales))} · handed ${esc(inr(r.cash_out))}</div></td><td class="r">${esc(inr(r.expected))}</td><td class="r">${esc(inr(r.counted))}</td>
          <td class="r">${Number(r.difference) ? signed(r.difference) : '<span class="pos">✓</span>'} <button class="linkish" data-ph="${esc(r.photo_path)}">photo</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No closes yet.</div>'}` : ''}`;
    wireBack(view);
    view.querySelectorAll('[data-ph]').forEach((b) => { b.onclick = () => showProof(b.dataset.ph); });
    view.querySelectorAll('[data-hand]').forEach((b) => { b.onclick = () => cashHandover(() => VIEWS.cash(view)); });
    const f = view.querySelector('#ccForm');
    if (!f) return;
    if (P) view.querySelector('#ccCount').oninput = (e) => {
      const d = num(e.target.value) === null ? null : num(e.target.value) - num(pv.expected);
      view.querySelector('#ccDiff').innerHTML = d === null ? '' : d === 0 ? '<b class="pos">Matches exactly.</b>' : `<b class="neg">${d < 0 ? 'Short' : 'Extra'} by ${esc(inr(Math.abs(d)))}</b>`;
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = view.querySelector('#ccBtn'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const path = await uploadProof(view.querySelector('#ccPhoto').files[0], 'cash');
        const r = await q(sb.rpc('close_cash_day', { p_counted: num(view.querySelector('#ccCount').value), p_cash_out: 0, p_note: view.querySelector('#ccNote').value || null, p_photo: path, p_day: null }));
        if (P) toast(Number(r.difference) === 0 ? 'Cash matches. Day closed.' : 'Day closed. Partners were told about the difference.');
        else { C.confetti(0.4); toast('Day closed. Thank you!'); }
        VIEWS.cash(view);
      } catch (err) { btn.disabled = false; btn.textContent = 'Close today'; toast(errText(err), true); }
    };
  };

  // Cash leaves the store only as a handover to a named partner
  function cashHandover(done) {
    const P = isPartner();
    const body = panel(`<h1 style="margin-top:14px">${P ? 'I collected cash' : 'Hand over cash'}</h1>
      ${P ? `<p class="sub">Recorded in your name: <b>${esc(state.me.name)}</b>. All partners are told.</p>`
        : `<label>Which partner took the cash?</label><div class="chipset" id="hoWho">${partners().map((m) => `<button data-who="${m.id}">${esc(m.name)}</button>`).join('')}</div>`}
      <label for="hoAmt">Amount (₹)</label><input id="hoAmt" type="number" inputmode="decimal" required>
      <label for="hoNote">Note (optional)</label><input id="hoNote" placeholder="e.g. weekly collection, to deposit in bank">
      <label for="hoPhoto">Photo (optional: partner with the cash / counted notes)</label><input id="hoPhoto" type="file" accept="image/*">
      <button class="btn block" id="hoGo" style="margin-top:16px">Record handover</button>`);
    let who = P ? state.me.id : null;
    body.querySelectorAll('[data-who]').forEach((b) => { b.onclick = () => { who = b.dataset.who; body.querySelectorAll('[data-who]').forEach((x) => x.classList.toggle('on', x === b)); }; });
    body.querySelector('#hoGo').onclick = async (e) => {
      if (!who) return toast('Choose the partner who took the cash', true);
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const file = body.querySelector('#hoPhoto').files[0];
        const path = file ? await uploadProof(file, 'cash') : null;
        const r = await q(sb.rpc('cash_handover', { p_amount: num(body.querySelector('#hoAmt').value), p_taken_by: who, p_note: body.querySelector('#hoNote').value || null, p_photo: path }));
        closePanel(); toast(`${inr(r.amount)} handed to ${r.taken_by} · recorded`); done();
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
  }

  // ================================================================ SALES (today's sales, online + offline)
  VIEWS.sales = async (view) => {
    const range = state.salesRange || 'today';
    const from = range === 'today' ? todayKey() : range === 'yesterday' ? new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
      : new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const to = range === 'yesterday' ? todayKey() : null;
    let qy = sb.from('order_board').select('*').gte('created_at', istStart(from)).neq('status', 'cancelled').order('created_at', { ascending: false });
    if (to) qy = qy.lt('created_at', istStart(to));
    const rows = (await q(qy)).filter((o) => !(o.payment_method === 'online' && o.payment_status !== 'paid'));
    const off = rows.filter((o) => IN_PERSON.includes(o.channel)), on = rows.filter((o) => !IN_PERSON.includes(o.channel));
    const sum = (a) => a.reduce((t, o) => t + Number(o.total) - Number(o.shipping), 0);
    const pcs = (a) => a.reduce((t, o) => t + Number(o.pieces), 0);
    const by = (key, label) => {
      const m = {};
      rows.forEach((o) => { const k = label(o); m[k] = m[k] || { n: 0, v: 0, p: 0 }; m[k].n++; m[k].v += Number(o.total) - Number(o.shipping); m[k].p += Number(o.pieces); });
      const list = Object.entries(m).sort((a, b) => b[1].v - a[1].v);
      const mx = Math.max(1, ...list.map((x) => x[1].v));
      return list.length ? `<div class="card hbars">${list.map(([k, r]) => `<div class="hbar"><span class="l">${esc(k)}</span><span class="b"><i style="width:${(r.v / mx) * 100}%"></i></span><span class="v">${esc(inr(r.v))} · ${r.p}</span></div>`).join('')}</div>` : '';
    };
    const payMix = (a, m) => sum(a.filter((o) => o.payment_method === m));
    view.innerHTML = `
      <div class="row" style="align-items:center"><h1>Sales</h1><button class="btn small" id="newBill">+ New bill</button></div>
      <div class="seg">${[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days']].map(([k, l]) => `<button data-r="${k}" class="${range === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="grid">
        <div class="stat hero"><div class="k">Total sales</div><div class="v">${esc(inr(sum(rows)))}</div><div class="muted">${rows.length} bills · ${pcs(rows)} pieces</div></div>
        <div class="stat"><div class="k">${gi('shop')}Offline (store, events, stalls)</div><div class="v">${esc(inr(sum(off)))}</div><div class="muted">${off.length} bills · ${pcs(off)} pcs</div></div>
        <div class="stat"><div class="k">${gi('globe')}Online (web, app, DMs)</div><div class="v">${esc(inr(sum(on)))}</div><div class="muted">${on.length} orders · ${pcs(on)} pcs</div></div>
      </div>
      ${off.length ? `<div class="cash-flow" style="margin:8px 0 0">Offline paid by: <span>Cash ${esc(inr(payMix(off, 'cash')))}</span><span>UPI ${esc(inr(payMix(off, 'upi')))}</span></div>` : ''}
      ${on.length ? `<div class="cash-flow" style="margin:4px 0 0">Online: <span>Prepaid ${esc(inr(sum(on.filter((o) => o.payment_status === 'paid'))))}</span><span>COD to collect ${esc(inr(sum(on.filter((o) => o.payment_status !== 'paid'))))}</span></div>` : ''}
      <h2>By channel</h2>${by('channel', (o) => CHANNEL[o.channel] || o.channel) || '<div class="empty">No sales yet.</div>'}
      <h2>By person</h2>${by('person', (o) => soldByName(o) || 'Website (no one)')}
      <h2>Bills</h2>${rows.length ? rows.map(orderCard).join('') : '<div class="empty">No sales yet. Tap + New bill.</div>'}`;
    view.querySelector('#newBill').onclick = () => go('sell');
    view.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { state.salesRange = b.dataset.r; VIEWS.sales(view); }; });
    view.querySelectorAll('.order').forEach((c) => { c.onclick = (e) => { if (!e.target.closest('[data-next]')) openOrder(Number(c.dataset.id), rows); }; });
    view.querySelectorAll('[data-next]').forEach((b) => { b.onclick = async () => { if (await advance(rows.find((x) => x.id === Number(b.dataset.next)))) VIEWS.sales(view); }; });
  };

  // ================================================================ STORE (day register, cash, petty cash, stock at a glance)
  VIEWS.store = async (view) => {
    const P = isPartner();
    const emp = state.me.role === 'employee';
    const [reg, pol, att, petty, myPetty] = await Promise.all([
      q(sb.rpc('store_register', { p_days: 14 })).catch(() => []),
      emp ? q(sb.rpc('hr_policy')).catch(() => null) : Promise.resolve(null),
      emp ? q(sb.from('attendance').select('*').eq('member_id', state.me.id).eq('day', todayKey())).catch(() => []) : Promise.resolve([]),
      q(sb.from('petty_board').select('*')).catch(() => []),
      q(sb.from('petty_moves').select('*').order('id', { ascending: false }).limit(20)).catch(() => []),
    ]);
    await loadStock();
    const today = reg.find((r) => r.day === todayKey()) || {};
    const pieces = state.stock.filter((v) => v.active).reduce((t, v) => t + Math.max(0, v.stock), 0);
    const lim = num(state.settings.low_stock_alert) || 5;
    const low = state.stock.filter((v) => v.active && v.published && v.stock <= lim && !v.is_preorder).length;
    const myBal = (petty.find((x) => x.holder === state.me.id) || {}).balance;
    view.innerHTML = `
      <h1>HQ</h1>
      ${emp && pol ? `<div id="punchBox">${punchHtml(att[0], pol)}</div>` : ''}
      <div class="card store-day">
        <div class="row"><b>Store hours · ${esc(new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))}</b>
          <span class="pill ${today.closed_at ? 'approved' : today.opened_at ? 'pending' : 'cancelled'}">${today.closed_at ? 'Closed' : today.opened_at ? 'Open' : 'Not opened'}</span></div>
        <div class="punch-grid" style="grid-template-columns:1fr 1fr">
          <div class="stat"><div class="k">Opened</div><div class="v" style="font-size:16px">${esc(timeOf(today.opened_at))}</div><div class="muted" style="font-size:11px">${esc(today.opened_by || '')}</div></div>
          <div class="stat"><div class="k">Closed</div><div class="v" style="font-size:16px">${esc(timeOf(today.closed_at))}</div><div class="muted" style="font-size:11px">${esc(today.closed_by || '')}</div></div>
        </div>
        ${P ? `<div class="punch-grid" style="grid-template-columns:repeat(3,1fr);margin-top:0">
          <div class="stat"><div class="k">Opening balance</div><div class="v" style="font-size:15px">${esc(inr(today.opening))}</div></div>
          <div class="stat"><div class="k">Cash sales</div><div class="v pos" style="font-size:15px">${esc(inr(today.cash_sales))}</div></div>
          <div class="stat"><div class="k">UPI sales</div><div class="v" style="font-size:15px">${esc(inr(today.upi_sales))}</div></div></div>` : ''}
        <div class="muted">${today.bills || 0} bills · ${today.pieces || 0} pieces sold at the store today</div>
        ${!today.opened_at ? '<button class="btn block" id="openStore" style="margin-top:12px">Open the store</button>' : ''}
      </div>
      <div id="cashBox"></div>
      <h2>Petty cash</h2>
      <div class="card">
        ${emp || myBal !== undefined ? `<div class="row"><span>My petty cash</span><b class="amt">${esc(inr(myBal || 0))}</b></div>` : ''}
        ${P ? petty.map((x) => `<div class="row" style="padding:4px 0"><span>${esc(x.name)}</span><b class="amt">${esc(inr(x.balance))}</b></div>`).join('') || '<div class="muted">No petty cash given yet.</div>' : ''}
        <div class="actions">${myBal > 0 ? '<button class="btn small" id="pettySpend">Spend from petty cash</button>' : ''}${P ? '<button class="btn small outline" id="pettyGive">Give petty cash</button><button class="btn small ghost" id="pettyBack">Take back</button>' : ''}</div>
        <div class="hint">Petty cash is separate from the sales drawer. Every spend needs a bill photo and goes into the books as an expense.</div>
        ${myPetty.length ? `<div style="margin-top:10px">${myPetty.slice(0, 8).map((m) => `<div class="row" style="padding:5px 0;border-top:1px solid var(--line)"><span>${esc(m.reason)}<div class="muted">${esc(day(m.day))} · ${esc(memberName(m.holder))}${m.photo_path ? ` · <button class="linkish" data-ph="${esc(m.photo_path)}">bill</button>` : ''}</div></span>
          <b class="${m.kind === 'topup' ? 'pos' : 'neg'}">${m.kind === 'topup' ? '+' : '−'} ${esc(inr(m.amount))}</b></div>`).join('')}</div>` : ''}
      </div>
      <h2>Stock at the store</h2>
      <div class="card"><div class="row"><span>${pieces} printed pieces ready to sell</span><button class="linkish" id="toStock">Stock ›</button></div>
        ${low ? `<div class="neg" style="margin-top:4px">${low} sizes running low</div>` : ''}</div>
      <div id="dmgBox"></div>
      <h2>Day register · last 14 days</h2>
      <div class="card table-wrap"><table><thead><tr><th>Day</th><th>Open</th><th>Close</th>${P ? '<th class="r">Opening</th><th class="r">Cash sales</th><th class="r">Handed</th><th class="r">Closing</th><th class="r">Diff</th>' : '<th class="r">Bills</th>'}</tr></thead><tbody>
        ${reg.map((r) => `<tr><td style="white-space:nowrap">${esc(new Date(`${r.day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}</td><td>${esc(timeOf(r.opened_at))}</td><td>${esc(timeOf(r.closed_at))}</td>
          ${P ? `<td class="r">${esc(inr(r.opening))}</td><td class="r">${esc(inr(r.cash_sales))}</td><td class="r">${esc(inr(r.handed_over))}</td><td class="r">${r.counted !== null ? esc(inr(r.counted)) : '—'}</td>
            <td class="r">${r.difference === null ? '—' : Number(r.difference) ? signed(r.difference) : '<span class="pos">✓</span>'}</td>` : `<td class="r">${r.bills}</td>`}</tr>`).join('')}</tbody></table></div>`;
    if (emp && pol) wirePunch(view.querySelector('#punchBox'), att[0], () => VIEWS.store(view));
    view.querySelectorAll('[data-ph]').forEach((b) => { b.onclick = () => showProof(b.dataset.ph); });
    view.querySelector('#toStock').onclick = () => go('stock');
    damageSection(view.querySelector('#dmgBox'));
    const os = view.querySelector('#openStore');
    if (os) os.onclick = async () => { try { await q(sb.rpc('store_open', { p_note: null })); C.chime(); toast('Store is open. Have a great day!'); VIEWS.store(view); } catch (e) { toast(errText(e), true); } };
    const sp = view.querySelector('#pettySpend');
    if (sp) sp.onclick = () => pettySpend(() => VIEWS.store(view));
    const pg = view.querySelector('#pettyGive');
    if (pg) pg.onclick = () => pettyGive(false, () => VIEWS.store(view));
    const pb = view.querySelector('#pettyBack');
    if (pb) pb.onclick = () => pettyGive(true, () => VIEWS.store(view));
    // store cash (handovers + daily close) underneath
    const box = view.querySelector('#cashBox');
    await VIEWS.cash(box);
    const back = box.querySelector('#back'); if (back) back.remove();
    const h1 = box.querySelector('h1'); if (h1) { const h2 = document.createElement('h2'); h2.textContent = 'Store cash'; h1.replaceWith(h2); }
  };

  // ================================================================ PURCHASE ORDERS
  const PO_TYPES = {
    garment: { label: 'Garments', short: 'Garments', hsn: '61091000', gst: 5, unit: 'pcs', hint: 'Oversized tees, regular tees and hoodies · plain or printed · many items in one PO' },
    plain: { label: 'Plain T-shirts (old)', short: 'Plain tees', hsn: '61091000', gst: 5, unit: 'pcs', hint: 'Old plain-tee POs. New ones are Garments.', hidden: true },
    dtf: { label: 'DTF prints', short: 'DTF', hsn: '4908', gst: 18, unit: 'pcs', hint: 'Transfers by design, size and placement' },
    embroidery: { label: 'Embroidery', short: 'Embroidery', hsn: '998821', gst: 5, unit: 'pcs', hint: 'Job work on our garments' },
    patchwork: { label: 'Patchwork', short: 'Patches', hsn: '5810', gst: 5, unit: 'pcs', hint: 'Embroidered, woven, chenille or PVC patches' },
    other: { label: 'Other purchase', short: 'Other', hsn: '', gst: 18, unit: 'pcs', hint: 'Packaging, labels, tags, anything else' },
  };
  // what a vendor does for us (one vendor can do many)
  const WORKS = [['oversized', 'Oversized tees'], ['regular', 'Regular tees'], ['hoodie', 'Hoodies'], ['dtf', 'DTF'], ['embroidery', 'Embroidery'], ['patchwork', 'Patchwork'], ['other', 'Other']];
  const PO_WORKS = { garment: ['oversized', 'regular', 'hoodie'], plain: ['oversized', 'regular', 'hoodie'], dtf: ['dtf'], embroidery: ['embroidery'], patchwork: ['patchwork'], other: ['other'] };
  const worksOf = (v) => ((v.works && v.works.length) ? v.works : PO_WORKS[v.category] || ['other']);
  const worksText = (v) => worksOf(v).map((w) => (WORKS.find(([k]) => k === w) || [w, w])[1]).join(' · ');
  const PO_STATUS = { draft: ['Draft', ''], pending: ['Waiting for approval', 'pending'], approved: ['Approved', 'approved'], rejected: ['Rejected', 'rejected'],
    sent: ['Sent to vendor', 'shipped'], partly_received: ['Partly received', 'confirmed'], received: ['Received', 'delivered'], cancelled: ['Cancelled', 'cancelled'] };
  const GST_RATES = [0, 5, 12, 18, 28, 40];
  const PAY_TERMS = ['100% advance', '50% advance, 50% on delivery', 'Full payment on delivery', '7 days credit after delivery', '15 days credit after delivery', '30 days credit after delivery'];
  let gstStates = [];
  const stateName = (c) => (gstStates.find((s) => s.code === c) || {}).name || c || '';
  const myStateCode = () => String((state.settings && state.settings.business_state_code) || '24');

  // GSTIN shape + check digit (same rule the GST portal uses)
  function gstinOk(g) {
    const cs = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g || '')) return false;
    let s = 0; let f = 1;
    for (let i = 0; i < 14; i++) { const p = cs.indexOf(g[i]) * f; s += Math.floor(p / 36) + (p % 36); f = f === 1 ? 2 : 1; }
    return cs[(36 - (s % 36)) % 36] === g[14];
  }
  // ₹ in words, Indian style
  function rupeesInWords(amount) {
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = (n) => (n < 20 ? a[n] : `${b[Math.floor(n / 10)]}${n % 10 ? ` ${a[n % 10]}` : ''}`);
    const three = (n) => `${n >= 100 ? `${a[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' : ''}` : ''}${n % 100 ? two(n % 100) : ''}`;
    let n = Math.round(Number(amount) || 0);
    if (!n) return 'Rupees Zero Only';
    const parts = [];
    const cr = Math.floor(n / 10000000); n %= 10000000;
    const lk = Math.floor(n / 100000); n %= 100000;
    const th = Math.floor(n / 1000); n %= 1000;
    if (cr) parts.push(`${cr > 99 ? three(cr) : two(cr)} Crore`);
    if (lk) parts.push(`${two(lk)} Lakh`);
    if (th) parts.push(`${two(th)} Thousand`);
    if (n) parts.push(three(n));
    return `Rupees ${parts.join(' ')} Only`;
  }
  // same maths as the server (the server's numbers are the ones saved)
  function poTotals(items, vendor, freight) {
    const mode = !vendor ? 'cgst_sgst' : !vendor.gstin ? 'none' : vendor.state_code === myStateCode() ? 'cgst_sgst' : 'igst';
    const r2 = (x) => Math.round(x * 100) / 100;
    let sub = 0; let disc = 0; let tax = 0;
    items.forEach((it) => {
      const g = r2((Number(it.qty) || 0) * (Number(it.rate) || 0));
      const t = r2(g * (1 - (Number(it.disc_pct) || 0) / 100));
      sub += g; disc += g - t; tax += r2(t * (mode === 'none' ? 0 : Number(it.gst_rate) || 0) / 100);
    });
    const fr = r2(Number(freight) || 0);
    const frTax = mode !== 'none' && fr > 0 ? r2(fr * (num(state.settings.po_freight_gst) ?? 18) / 100) : 0;
    const raw = sub - disc + tax + fr + frTax;
    const grand = Math.round(raw);
    const allTax = tax + frTax;
    return { mode, sub, disc, taxable: sub - disc, tax: allTax, cgst: mode === 'cgst_sgst' ? r2(allTax / 2) : 0, sgst: mode === 'cgst_sgst' ? allTax - r2(allTax / 2) : 0,
      igst: mode === 'igst' ? allTax : 0, freight: fr, frTax, round: grand - raw, grand };
  }
  const taxModeText = (mode, v) => (mode === 'none' ? 'Vendor not GST registered · no GST charged'
    : mode === 'igst' ? `Other state (${stateName(v && v.state_code)}) · IGST` : `Same state (${stateName(myStateCode())}) · CGST + SGST`);

  async function poLoadRefs() {
    const [vendors, terms, states] = await Promise.all([
      q(sb.from('vendors').select('*').order('code')),
      q(sb.from('po_terms').select('*').order('sort')),
      gstStates.length ? gstStates : q(sb.from('gst_states').select('*').order('code')),
    ]);
    gstStates = states;
    return { vendors, terms };
  }

  VIEWS.po = async (view) => {
    const tab = state.poTab || 'orders';
    let refs; let rows;
    try { [refs, rows] = await Promise.all([poLoadRefs(), q(sb.from('po_board').select('*').order('created_at', { ascending: false }).limit(300))]); }
    catch (e) { view.innerHTML = `${backBtn}<h1>Purchase orders</h1><div class="card warnbox">${esc(errText(e))}</div>`; wireBack(view); return; }
    const f = state.poFilter || 'open';
    const FILTERS = [['open', 'Open'], ['pending', 'Waiting'], ['approved', 'Approved'], ['sent', 'With vendor'], ['received', 'Received'], ['draft', 'Drafts'], ['closed', 'Rejected / cancelled'], ['all', 'All']];
    const match = (r) => (f === 'all' ? true : f === 'open' ? ['draft', 'pending', 'approved', 'sent', 'partly_received', 'rejected'].includes(r.status)
      : f === 'sent' ? ['sent', 'partly_received'].includes(r.status) : f === 'closed' ? ['rejected', 'cancelled'].includes(r.status) : r.status === f);
    const list = rows.filter(match);
    const monthStart = new Date(); monthStart.setDate(1);
    const kWait = rows.filter((r) => r.status === 'pending');
    const kOpen = rows.filter((r) => ['approved', 'sent', 'partly_received'].includes(r.status)).reduce((t, r) => t + Number(r.grand_total), 0);
    const kMonth = rows.filter((r) => !['draft', 'cancelled', 'rejected'].includes(r.status) && new Date(r.created_at) >= monthStart).reduce((t, r) => t + Number(r.grand_total), 0);
    const myVote = kWait.filter((r) => isPartner() && !(r.votes || []).some((v) => v.name === state.me.name)).length;
    view.innerHTML = `${backBtn}
      <h1>Purchase orders</h1>
      <p class="sub">${isPartner() ? 'Your PO needs the other 3 partners. Mahendra\'s PO needs all 4.' : 'Every PO you make needs all 4 partners to approve.'}</p>
      <div class="seg" id="poTabs">${[['orders', 'Orders'], ['vendors', `Vendors (${refs.vendors.filter((v) => v.active).length})`], ['terms', 'Terms']].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="poBody"></div>`;
    wireBack(view);
    view.querySelectorAll('#poTabs [data-t]').forEach((b) => { b.onclick = () => { state.poTab = b.dataset.t; VIEWS.po(view); }; });
    const body = view.querySelector('#poBody');
    const reload = () => VIEWS.po(view);

    if (tab === 'vendors') return poVendorsTab(body, refs, rows, reload);
    if (tab === 'terms') return poTermsTab(body, refs, reload);

    body.innerHTML = `
      <div class="grid">
        <div class="stat hero"><div class="k">Open orders with vendors</div><div class="v">${esc(inr(kOpen))}</div><div class="muted">${rows.filter((r) => ['approved', 'sent', 'partly_received'].includes(r.status)).length} POs approved, not fully received</div></div>
        <div class="stat"><div class="k">Waiting for approval</div><div class="v">${kWait.length}</div>${myVote ? `<div class="muted">${myVote} need your vote</div>` : ''}</div>
        <div class="stat"><div class="k">Ordered this month</div><div class="v">${esc(inr(kMonth))}</div></div>
      </div>
      <h2>New purchase order</h2>
      <div class="po-types">${Object.entries(PO_TYPES).filter(([, t]) => !t.hidden).map(([k, t]) => `<button data-new="${k}"><span class="po-ic">${PO_ICON[k]}</span><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></button>`).join('')}</div>
      <h2>Orders</h2>
      <div class="seg" id="poF">${FILTERS.map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}<span class="c">${rows.filter((r) => { const s = state.poFilter; state.poFilter = k; const ok = match(r); state.poFilter = s; return ok; }).length}</span></button>`).join('')}</div>
      ${list.map((r) => {
        const [lab, cls] = PO_STATUS[r.status] || [r.status, ''];
        const yes = (r.votes || []).filter((v) => v.decision === 'approve').length;
        return `<div class="card tap po-card" data-po="${r.id}">
          <div class="row"><div><b class="order-no">${esc(r.po_no)}</b><div class="muted">${esc(r.vendor.code)} · ${esc(r.vendor.name)}</div></div><span class="pill ${cls}">${esc(lab)}</span></div>
          <div class="order-foot"><span class="ch">${esc(PO_TYPES[r.po_type].short)}</span>
            ${r.status === 'pending' ? `<span class="muted">${yes} of ${r.required_approvals} approved</span>` : `<span class="muted">${(r.items || []).length} lines${r.delivery_date ? ` · by ${esc(day(r.delivery_date))}` : ''}</span>`}
            <b class="amt">${esc(inr(r.grand_total))}</b></div>
          <div class="muted" style="margin-top:6px">${esc(r.created_by_name)} · ${esc(ago(r.created_at))}</div>
        </div>`;
      }).join('') || '<div class="empty">No purchase orders here yet.</div>'}`;
    body.querySelectorAll('#poF [data-f]').forEach((b) => { b.onclick = () => { state.poFilter = b.dataset.f; VIEWS.po(view); }; });
    body.querySelectorAll('[data-new]').forEach((b) => { b.onclick = () => poForm(b.dataset.new, null, refs, reload); });
    body.querySelectorAll('[data-po]').forEach((c) => { c.onclick = () => openPo(Number(c.dataset.po), reload); });
    if (state.poOpen) { const id = state.poOpen; state.poOpen = null; openPo(id, reload); }
  };
  const PO_ICON = {
    garment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0"/><path d="M9 14h6M9 17h4"/></svg>',
    plain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z"/></svg>',
    dtf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 15l3-4 2 3 2-2 2 3M9 8h.01"/></svg>',
    embroidery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M8 12h1m2 0h1m2 0h1M12 8v1m0 2v1m0 2v1"/></svg>',
    patchwork: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4v6c0 4-3.5 7-8 8-4.5-1-8-4-8-8V7z"/><path d="M9 12l2 2 4-4"/></svg>',
    other: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10"/></svg>',
  };

  // ---------------- vendors
  function poVendorsTab(body, refs, rows, reload) {
    const vs = refs.vendors;
    const spent = (id) => rows.filter((r) => r.vendor_id === id && !['draft', 'cancelled', 'rejected'].includes(r.status)).reduce((t, r) => t + Number(r.grand_total), 0);
    body.innerHTML = `
      <button class="btn block" id="vNew" style="margin-top:0">+ New vendor</button>
      <p class="hint">One list for every vendor. A vendor visit marked Shortlist joins this list by itself. One vendor can do many kinds of work: tick them all. Enter the GSTIN and the state and PAN fill in by themselves.</p>
      ${vs.map((v) => `<div class="card ${v.active ? '' : 'po-off'}">
        <div class="row"><div><span class="code-tag" style="font-size:12px">${esc(v.code)}</span> <b style="margin-left:6px">${esc(v.name)}</b>
          <div class="muted" style="margin-top:6px">${esc(worksText(v))} · ${esc(stateName(v.state_code) || 'state not set')}${v.city ? ` · ${esc(v.city)}` : ''}</div></div>
          ${v.active ? '' : '<span class="pill cancelled">Inactive</span>'}</div>
        <div class="set-row"><span class="muted">GSTIN</span><span>${v.gstin ? esc(v.gstin) : '<span class="muted">Not registered</span>'}</span></div>
        <div class="set-row"><span class="muted">Contact</span><span>${esc(v.contact_person || '')} ${esc(v.phone || '')}</span></div>
        <div class="set-row"><span class="muted">Ordered so far</span><span class="amt">${esc(inr(spent(v.id)))}</span></div>
        <div class="actions">
          ${v.phone ? `<a class="btn small outline" href="tel:${esc(v.phone)}">Call</a><button class="btn small outline" data-wa="${esc(v.phone)}">WhatsApp</button>` : ''}
          ${isPartner() || v.created_by === state.me.id ? `<button class="btn small ghost" data-edit="${v.id}">Edit</button>` : ''}
        </div></div>`).join('') || '<div class="empty">No vendors yet. Add the people you buy from.</div>'}`;
    body.querySelector('#vNew').onclick = () => vendorForm(null, reload);
    body.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => vendorForm(vs.find((v) => v.id === Number(b.dataset.edit)), reload); });
    body.querySelectorAll('[data-wa]').forEach((b) => { b.onclick = () => openExternal(`https://wa.me/${waNum(b.dataset.wa)}`); });
  }
  const waNum = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? `91${d}` : d; };

  function vendorForm(v, done, preset = {}) {
    const x = v || { state_code: myStateCode(), ...preset };
    const picked = new Set(v ? worksOf(v) : preset.works || (preset.category ? PO_WORKS[preset.category] : []));
    const body = panel(`<h1 style="margin-top:14px">${v ? `Edit ${esc(v.code)}` : 'New vendor'}</h1>
      <p class="sub">${v ? 'The vendor code never changes.' : 'The code is made when you save.'}</p>
      <label>What they make or do for us (tick all)</label>
      <div class="g-chips" id="vWorks">${WORKS.map(([k, l]) => `<label class="g-chip"><input type="checkbox" data-w="${k}" ${picked.has(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>
      <label for="vName">Business name</label><input id="vName" value="${esc(x.name || '')}" placeholder="e.g. Shree Knit Fab">
      <div class="row2"><div><label for="vPerson">Contact person</label><input id="vPerson" value="${esc(x.contact_person || '')}"></div>
        <div><label for="vPhone">Phone</label><input id="vPhone" inputmode="tel" value="${esc(x.phone || '')}" placeholder="98XXXXXXXX"></div></div>
      <label for="vEmail">Email (optional)</label><input id="vEmail" type="email" value="${esc(x.email || '')}">
      <label for="vGst">GSTIN (leave empty if not registered)</label><input id="vGst" maxlength="15" style="text-transform:uppercase;letter-spacing:1px" value="${esc(x.gstin || '')}" placeholder="24ABCDE1234F1Z5">
      <div class="hint" id="vGstMsg"></div>
      <div class="row2"><div><label for="vState">State</label><select id="vState">${gstStates.map((s) => `<option value="${s.code}" ${s.code === x.state_code ? 'selected' : ''}>${s.code} · ${esc(s.name)}</option>`).join('')}</select></div>
        <div><label for="vPan">PAN</label><input id="vPan" maxlength="10" style="text-transform:uppercase" value="${esc(x.pan || '')}"></div></div>
      <label for="vAddr">Address</label><textarea id="vAddr" rows="2">${esc(x.address || '')}</textarea>
      <div class="row2"><div><label for="vCity">City</label><input id="vCity" value="${esc(x.city || '')}"></div><div><label for="vPin">Pincode</label><input id="vPin" inputmode="numeric" maxlength="6" value="${esc(x.pincode || '')}"></div></div>
      <details class="card" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">Bank and payment (optional)</summary>
        <label for="vBank">Bank name</label><input id="vBank" value="${esc(x.bank_name || '')}">
        <div class="row2"><div><label for="vAcc">Account number</label><input id="vAcc" inputmode="numeric" value="${esc(x.bank_account || '')}"></div><div><label for="vIfsc">IFSC</label><input id="vIfsc" style="text-transform:uppercase" value="${esc(x.ifsc || '')}"></div></div>
        <label for="vUpi">UPI ID</label><input id="vUpi" value="${esc(x.upi || '')}">
        <label for="vPay">Usual payment terms</label><input id="vPay" list="vPays" value="${esc(x.payment_terms || '')}"><datalist id="vPays">${PAY_TERMS.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      </details>
      <label for="vNotes">Notes</label><input id="vNotes" value="${esc(x.notes || '')}" placeholder="e.g. Best for 240 GSM black">
      ${v && isPartner() ? `<label class="po-check"><input type="checkbox" id="vActive" ${v.active ? 'checked' : ''}> Active (untick to stop using this vendor)</label>` : ''}
      <button class="btn block" id="vSave">${v ? 'Save changes' : 'Save vendor'}</button>`);
    const g = body.querySelector('#vGst'); const msg = body.querySelector('#vGstMsg');
    const check = () => {
      const val = g.value.toUpperCase().replace(/\s/g, '');
      if (!val) { msg.innerHTML = 'Not registered: no GST will be charged on POs to this vendor.'; body.querySelector('#vState').disabled = false; return; }
      if (val.length < 15) { msg.textContent = `${15 - val.length} more characters`; return; }
      if (!gstinOk(val)) { msg.innerHTML = '<span class="neg">This GSTIN is not valid. Check it again.</span>'; return; }
      body.querySelector('#vState').value = val.slice(0, 2); body.querySelector('#vState').disabled = true;
      body.querySelector('#vPan').value = val.slice(2, 12);
      msg.innerHTML = `<span class="pos">Valid GSTIN</span> · ${esc(stateName(val.slice(0, 2)))} · ${val.slice(0, 2) === myStateCode() ? 'CGST + SGST on POs' : 'IGST on POs'}`;
    };
    g.oninput = check; check();
    body.querySelector('#vSave').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      const val = (id) => body.querySelector(id).value;
      try {
        const r = await q(sb.rpc('save_vendor', { p: { id: v ? v.id : null, works: [...body.querySelectorAll('#vWorks [data-w]')].filter((c) => c.checked).map((c) => c.dataset.w), name: val('#vName'), contact_person: val('#vPerson'), phone: val('#vPhone'), email: val('#vEmail'),
          gstin: val('#vGst'), state_code: val('#vState'), pan: val('#vPan'), address: val('#vAddr'), city: val('#vCity'), pincode: val('#vPin'),
          bank_name: val('#vBank'), bank_account: val('#vAcc'), ifsc: val('#vIfsc'), upi: val('#vUpi'), payment_terms: val('#vPay'), notes: val('#vNotes'),
          active: body.querySelector('#vActive') ? body.querySelector('#vActive').checked : null } }));
        closePanel(); toast(v ? 'Vendor saved' : `Vendor ${r.code} added`); done(r);
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
  }

  // ---------------- terms library
  function poTermsTab(body, refs, reload) {
    const groups = ['all', ...Object.keys(PO_TYPES).filter((k) => !PO_TYPES[k].hidden || refs.terms.some((t) => t.po_type === k && t.active))];
    body.innerHTML = `
      <p class="sub">These show as tick boxes on every new PO. "Every PO" terms show on all types.${isPartner() ? '' : ' Partners can change them.'}</p>
      ${isPartner() ? '<button class="btn block" id="tNew" style="margin-top:0">+ Add a term</button>' : ''}
      ${groups.map((gk) => {
        const ts = refs.terms.filter((t) => t.po_type === gk);
        return `<h2>${gk === 'all' ? 'Every PO' : esc(PO_TYPES[gk].label)}</h2><div class="card">
          ${ts.map((t) => `<div class="set-row ${t.active ? '' : 'po-off'}"><span>${esc(t.body)}<div class="muted">${t.active ? (t.default_on ? 'Ticked by default' : 'Not ticked by default') : 'Turned off'}</div></span>
            ${isPartner() ? `<button class="btn small ghost" data-term="${t.id}">Edit</button>` : ''}</div>`).join('') || '<div class="muted">No terms yet.</div>'}</div>`;
      }).join('')}`;
    const edit = async (t) => {
      const v = await ask({ title: t ? 'Edit term' : 'New term', fields: [
        { name: 'type', label: 'Shows on', type: 'select', value: t ? t.po_type : 'all', options: groups.map((gk) => [gk, gk === 'all' ? 'Every PO' : PO_TYPES[gk].label]) },
        { name: 'body', label: 'Term', type: 'textarea', value: t ? t.body : '', required: true },
        { name: 'def', label: 'On a new PO', type: 'select', value: t && !t.default_on ? 'no' : 'yes', options: [['yes', 'Ticked'], ['no', 'Not ticked']] },
        ...(t ? [{ name: 'on', label: 'Status', type: 'select', value: t.active ? 'yes' : 'no', options: [['yes', 'In use'], ['no', 'Turned off']] }] : [])], ok: 'Save' });
      if (!v) return;
      try {
        await q(sb.rpc('save_po_term', { p_id: t ? t.id : null, p_type: v.type, p_body: v.body, p_default: v.def === 'yes', p_active: t ? v.on === 'yes' : true }));
        toast('Term saved'); reload();
      } catch (err) { toast(errText(err), true); }
    };
    const nb = body.querySelector('#tNew'); if (nb) nb.onclick = () => edit(null);
    body.querySelectorAll('[data-term]').forEach((b) => { b.onclick = () => edit(refs.terms.find((t) => t.id === Number(b.dataset.term))); });
  }

  // ---------------- the PO form (a different panel for every type)
  // ---------------- garment manufacturing PO: the spec sheet
  const G_PRODUCTS = [['oversized', 'Oversized tee'], ['regular', 'Regular fit tee'], ['hoodie', 'Hoodie']];
  const G_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL', '6XL', '7XL'];
  const G_MATERIALS = ['100% Cotton (combed, ring-spun)', '100% Cotton (carded)', 'Organic cotton', 'Cotton-Poly 60/40', 'Cotton-Lycra 95/5', 'Polyester (dri-fit)', 'Cotton fleece', 'Cotton-Poly fleece'];
  const G_KNITS = ['Single jersey', 'French terry (loopknit)', 'Fleece, 3-thread brushed', 'Fleece, 3-thread unbrushed', 'Interlock', 'Pique', 'Waffle', 'Rib'];
  const G_WASHES = ['Pre-shrunk (compacted)', 'Normal wash', 'Bio / enzyme wash', 'Silicon wash (soft hand)', 'Acid wash', 'Stone wash', 'Garment dyed', 'Snow wash', 'No wash'];
  const G_STITCH = ['Regular (single needle)', '50-50', 'Double stitching (twin needle)', 'Coverstitch / flatlock'];
  const G_PRINTS = ['Screen print · plastisol', 'Screen print · water-based', 'Discharge print', 'Puff print', 'High-density print', 'DTF transfer', 'DTG (direct to garment)', 'Sublimation',
    'Heat transfer vinyl', 'Foil print', 'Glitter print', 'Reflective print', 'Glow in the dark', 'Embroidery', 'Chenille patch', 'Applique', 'Rubber / silicone print'];
  const G_PLACES = ['Front centre', 'Back centre', 'Left chest', 'Right chest', 'Left sleeve', 'Right sleeve', 'Back neck', 'Bottom hem', 'Hood'];
  const G_MEASURE = ['Fit to chest', 'Garment chest (½)', 'Length (HPS)', 'Shoulder', 'Sleeve length', 'Sleeve opening', 'Neck width', 'Bottom width'];
  const G_MEASURE_HOOD = ['Hood height', 'Hood width', 'Cuff length', 'Bottom rib height'];
  const G_DOCS = ['GST tax invoice', 'E-way bill', 'Packing list', 'Transport receipt (LR)', 'Quality check report'];
  const G_DEFAULT = {
    product: 'oversized', style: '', drop: '', material: G_MATERIALS[0], knit: 'Single jersey', gsm: '240', yarn: '', washes: ['Pre-shrunk (compacted)', 'Bio / enzyme wash'],
    stitch: '50-50', thread_on: false, thread: '', stitch_note: '', neck: 'Round neck rib', rib: '2', side: 'Side seams', hem: 'Twin needle hem', tape: true,
    hood: 'Double layer hood', draw: 'Flat drawstring', eyelet: 'Metal eyelets', pocket: 'Kangaroo pocket', cuff: 'Rib cuffs and hem',
    unit: 'inch', tol: '0.5', measure: {}, prints: [], plus_extra: '',
    wash_label: true, wash_label_pos: 'Left side seam, 10 cm from the bottom', neck_label: 'Woven neck label', back_logo: 'None', back_logo_size: '', size_tag: true,
    hang_tag: true, barcode: true, label_note: '', fold: 'Standard fold with tissue', polybag: 'Individual polybag with suffocation warning', per_carton: '50',
    carton_mark: 'SINDIICAT · PO no · colour · size · pieces · carton x of y', pack_note: '',
    sample: true, sample_type: 'Fit sample, then pre-production sample', sample_qty: '2', sample_by: '', no_cut: true,
    aql: '2.5', shrink: '5', extra: '2', penalty: '1',
    transport: 'Vendor delivers to our address', transporter: '', freight_by: 'Vendor', partial: 'Not allowed', gst_bill: true, docs: ['GST tax invoice', 'E-way bill', 'Packing list', 'Transport receipt (LR)'],
    dispatch_note: '',
  };
  const gHsn = (prod) => (prod === 'hoodie' ? '61102000' : '61091000');
  const gProdLabel = (prod) => (G_PRODUCTS.find(([k]) => k === prod) || G_PRODUCTS[0])[1];
  const selectHtml = (id, opts, val) => `<select id="${id}">${opts.map((o) => `<option ${String(val) === String(o) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  function garmentSpec2Html(g) {
    const chk = (k, label) => `<label class="po-check"><input type="checkbox" id="g_${k}" ${g[k] ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    return `
      <h2>Labels and tags</h2><div class="card">
        ${chk('wash_label', 'Wash care label')}<label>Wash care label position<input id="g_wash_label_pos" value="${esc(g.wash_label_pos)}"></label>
        <div class="row2"><label>Neck / brand label${selectHtml('g_neck_label', ['Woven neck label', 'Printed (tagless) neck label', 'No neck label'], g.neck_label)}</label>
          <label>Back brand logo${selectHtml('g_back_logo', ['None', 'Printed', 'Embroidered', 'Woven patch', 'Rubber patch'], g.back_logo)}</label></div>
        <label>Back logo size and spot<input id="g_back_logo_size" value="${esc(g.back_logo_size)}" placeholder="e.g. 2 in wide, 3 in below the collar"></label>
        ${chk('size_tag', 'Size tag next to the wash care label')}${chk('hang_tag', 'Hang tag')}${chk('barcode', 'Barcode / QR sticker on the polybag')}
        <label>Label instructions<textarea id="g_label_note" rows="2">${esc(g.label_note)}</textarea></label>
      </div>
      <h2>Packing</h2><div class="card">
        <div class="row2"><label>Folding${selectHtml('g_fold', ['Standard fold with tissue', 'Standard fold', 'Roll fold', 'Flat, no fold'], g.fold)}</label>
          <label>Pieces per carton<input id="g_per_carton" type="number" inputmode="numeric" value="${esc(g.per_carton)}"></label></div>
        <label>Polybag${selectHtml('g_polybag', ['Individual polybag with suffocation warning', 'Individual polybag', 'No polybag'], g.polybag)}</label>
        <label>Carton marking<input id="g_carton_mark" value="${esc(g.carton_mark)}"></label>
        <label>Packaging terms<textarea id="g_pack_note" rows="2">${esc(g.pack_note)}</textarea></label>
      </div>
      <h2>Sample and quality</h2><div class="card">
        ${chk('sample', 'Sample required before bulk production')}
        <div class="row2"><label>Sample type${selectHtml('g_sample_type', ['Fit sample, then pre-production sample', 'Pre-production sample only', 'Fit sample only'], g.sample_type)}</label>
          <label>Sample pieces<input id="g_sample_qty" type="number" inputmode="numeric" value="${esc(g.sample_qty)}"></label></div>
        <label>Sample needed by<input id="g_sample_by" type="date" value="${esc(g.sample_by)}"></label>
        ${chk('no_cut', 'No bulk cutting before our written sample approval')}
        <div class="row2"><label>Inspection level (AQL)${selectHtml('g_aql', ['1.5', '2.5', '4.0'], g.aql)}</label><label>Extra pieces for rejects (%)<input id="g_extra" type="number" inputmode="decimal" value="${esc(g.extra)}"></label></div>
        <div class="row2"><label>Late delivery penalty (% of PO value per week)<input id="g_penalty" type="number" inputmode="decimal" value="${esc(g.penalty)}"></label>
          <label>Max shrinkage after wash (%)<input id="g_shrink" type="number" inputmode="decimal" value="${esc(g.shrink)}"></label></div>
      </div>
      <h2>Transport and dispatch</h2><div class="card">
        <div class="row2"><label>Transport${selectHtml('g_transport', ['Vendor delivers to our address', 'We pick up from the factory', 'By transport company (LR)', 'By courier'], g.transport)}</label>
          <label>Transporter name<input id="g_transporter" value="${esc(g.transporter)}" placeholder="optional"></label></div>
        <div class="row2"><label>Freight paid by${selectHtml('g_freight_by', ['Vendor', 'SINDIICAT'], g.freight_by)}</label><label>Part deliveries${selectHtml('g_partial', ['Not allowed', 'Allowed'], g.partial)}</label></div>
        ${chk('gst_bill', 'GST bill required')}
        <label>Documents with the goods</label><div class="g-chips">${G_DOCS.map((o) => `<label class="g-chip"><input type="checkbox" data-gdoc="${esc(o)}" ${(g.docs || []).includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>
        <label>Dispatch terms<textarea id="g_dispatch_note" rows="2" placeholder="e.g. dispatch only after our QC visit; call 1 day before">${esc(g.dispatch_note)}</textarea></label>
      </div>`;
  }
  // ---------------- garment PO with many items: common details once, one box per item
  const G_ITEM_KEYS = ['product', 'style', 'drop', 'material', 'knit', 'gsm', 'yarn', 'washes', 'stitch', 'thread_on', 'thread', 'stitch_note',
    'neck', 'rib', 'side', 'hem', 'tape', 'hood', 'draw', 'eyelet', 'pocket', 'cuff', 'prints', 'plus_extra'];
  const G_COMMON_KEYS = ['wash_label', 'wash_label_pos', 'neck_label', 'back_logo', 'back_logo_size', 'size_tag', 'hang_tag', 'barcode', 'label_note', 'fold', 'polybag',
    'per_carton', 'carton_mark', 'pack_note', 'sample', 'sample_type', 'sample_qty', 'sample_by', 'no_cut', 'aql', 'shrink', 'extra', 'penalty',
    'transport', 'transporter', 'freight_by', 'partial', 'gst_bill', 'docs', 'dispatch_note'];
  const G_BIG = new Set(['3XL', '4XL', '5XL', '6XL', '7XL']);
  const gPick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
  const gClone = (x) => JSON.parse(JSON.stringify(x));
  const gNewItem = (over = {}) => Object.assign(gClone(gPick(G_DEFAULT, G_ITEM_KEYS)), {
    code: '', style_id: null, chart: null, note: '', rate: '', gst_rate: 5, hsn: '', disc_pct: 0, sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    colours: [{ colour: 'Black', hex: '#0b0b0b', pantone: '', rate: '', q: {} }] }, gClone(over));
  // a sensible start when the product changes
  function gProductSwitch(it, prod) {
    it.product = prod;
    if (prod === 'hoodie') { if (Number(it.gsm) < 280) it.gsm = '320'; it.knit = 'Fleece, 3-thread brushed'; it.material = 'Cotton fleece'; it.neck = 'Hood (no neck rib)'; it.hem = 'Rib cuff'; }
    else {
      if (/fleece/i.test(it.knit || '')) it.knit = 'Single jersey';
      if (/fleece/i.test(it.material || '')) it.material = G_MATERIALS[0];
      if (it.neck === 'Hood (no neck rib)') it.neck = 'Round neck rib';
      if (it.hem === 'Rib cuff') it.hem = 'Twin needle hem';
      if (prod === 'regular' && Number(it.gsm) > 220) it.gsm = '180';
      if (prod === 'oversized' && Number(it.gsm) < 200) it.gsm = '240';
    }
    if (it.chart && it.chart.id) it.chart = null; // a saved chart belongs to one product
  }
  // old one-product garment POs and new many-item POs read the same way
  function gNorm(tech, lines = []) {
    const t = tech || {};
    const common = Object.assign(gPick(G_DEFAULT, G_COMMON_KEYS), gClone(t.common || gPick(t, G_COMMON_KEYS)));
    let items;
    if (Array.isArray(t.items) && t.items.length) items = t.items.map((it) => gNewItem(it));
    else {
      const it = gNewItem(gPick(t, G_ITEM_KEYS));
      if (t.measure && Object.keys(t.measure).length) it.chart = { id: null, name: 'Size chart', unit: t.unit || 'inch', tol: t.tol || '', measure: t.measure };
      it.colours = [];
      items = [it];
    }
    const hasQ = items.some((it) => it.colours.some((c) => Object.keys(c.q || {}).length));
    if (!hasQ && lines.length) {
      items.forEach((it) => { it.colours = []; });
      lines.forEach((l) => {
        const sp = l.specs || {};
        const it = items[Math.min(Number(sp.item) || 0, items.length - 1)];
        const base = Number(sp.base_rate ?? l.rate);
        if (it.rate === '' || it.rate == null) it.rate = base;
        let c = it.colours.find((x) => x.colour === l.colour && Number(x.rate === '' ? it.rate : x.rate) === base);
        if (!c) { c = { colour: l.colour || '', hex: l.colour_hex || '#000000', pantone: sp.pantone || '', rate: base === Number(it.rate) ? '' : base, q: {} }; it.colours.push(c); }
        c.q[l.size] = (c.q[l.size] || 0) + Number(l.qty);
        if (l.hsn) it.hsn = l.hsn; it.gst_rate = Number(l.gst_rate); it.disc_pct = Number(l.disc_pct) || 0;
      });
      items.forEach((it) => {
        const used = new Set(it.colours.flatMap((c) => Object.keys(c.q)));
        if (used.size) it.sizes = G_SIZES.filter((z) => used.has(z));
        if (!it.colours.length) it.colours = gNewItem().colours;
      });
    }
    return { common, items };
  }
  const gPcs = (it) => it.colours.reduce((t, c) => t + it.sizes.reduce((s, z) => s + (Number((c.q || {})[z]) || 0), 0), 0);
  const gName = (it) => it.style || gProdLabel(it.product);
  // one PO line per item × colour × size (receiving puts them into plain stock of that type)
  function gLines(items) {
    const out = [];
    items.forEach((it, k) => it.colours.forEach((c) => it.sizes.forEach((z) => {
      const qy = Number((c.q || {})[z]) || 0;
      if (qy <= 0) return;
      const base = Number(c.rate !== '' && c.rate != null ? c.rate : it.rate) || 0;
      out.push({ description: `#${k + 1} ${it.code ? `${it.code} ` : ''}${it.style ? `${it.style} · ` : ''}${gProdLabel(it.product)} · ${it.gsm} GSM · ${c.colour || 'Colour'}${c.pantone ? ` (${c.pantone})` : ''} · ${z}`,
        specs: { item: k, fit: it.product, pantone: c.pantone || null, base_rate: base }, hsn: it.hsn || gHsn(it.product), unit: 'pcs', qty: qy,
        rate: base + (G_BIG.has(z) ? Number(it.plus_extra) || 0 : 0), gst_rate: Number(it.gst_rate ?? 5), disc_pct: Number(it.disc_pct) || 0,
        colour: c.colour, colour_hex: c.hex, size: z, fit: it.product });
    })));
    return out;
  }
  const gSpecText = (it) => [it.material, it.gsm ? `${it.gsm} GSM` : '', it.knit, (it.washes || []).join(' + '), it.stitch,
    ...(it.prints || []).map((p) => `${p.type.replace(/ ·.*/, '')} ${p.place.toLowerCase()}`)].filter(Boolean).join(' · ');
  const gChartPoints = (prod) => [...G_MEASURE, ...(prod === 'hoodie' ? G_MEASURE_HOOD : [])];

  // the folded box for one item
  function gItemBox(it, k, gstMode) {
    const pcs = gPcs(it);
    const amt = gLines([it]).reduce((t, l) => t + l.qty * l.rate * (1 - (l.disc_pct || 0) / 100), 0);
    const warn = !pcs ? 'No pieces yet' : !(Number(it.rate) > 0) && !it.colours.every((c) => Number(c.rate) > 0) ? 'Rate missing' : '';
    return `<div class="card gi-box" data-gi="${k}">
      <div class="gi-top"><div><b>Item ${k + 1} · ${esc(gName(it))}</b><div class="muted">${it.code ? `<span class="code-tag">${esc(it.code)}</span> ` : ''}${esc(gProdLabel(it.product))}${it.chart ? ` · chart: ${esc(it.chart.name)}` : ''}</div></div>
        <div class="gi-amt"><b>${esc(inr(amt))}</b><small>${pcs} pcs${gstMode === 'none' ? '' : ` + ${Number(it.gst_rate)}% GST`}</small></div></div>
      <div class="gi-spec">${esc(gSpecText(it))}</div>
      <div class="gi-cols">${it.colours.filter((c) => c.colour).map((c) => { const n = it.sizes.reduce((s, z) => s + (Number((c.q || {})[z]) || 0), 0);
        return `<span><i style="background:${esc(c.hex || '#ccc')}"></i>${esc(c.colour)} <b>${n}</b></span>`; }).join('')}</div>
      ${warn ? `<div class="gi-warn">${warn}</div>` : ''}
      ${it.note ? `<div class="muted" style="margin-top:6px">Only for this item: ${esc(it.note)}</div>` : ''}
      <div class="gi-acts"><button type="button" class="btn small" data-gopen="${k}">Edit</button><button type="button" class="btn small outline" data-gcopy="${k}">Copy</button>
        <button type="button" class="btn small ghost" data-gstyle="${k}">${it.style_id ? 'Update style' : 'Save as style'}</button><button type="button" class="linkish" data-gdel="${k}" style="color:var(--pink);margin-left:auto">Remove</button></div>
    </div>`;
  }

  // the open box: everything about one item
  function gItemEditor(it, k, charts) {
    const hood = it.product === 'hoodie';
    const sel = (key, opts) => `<select data-k="${key}">${opts.map((o) => `<option ${String(it[key]) === String(o) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    const chk = (key, label) => `<label class="po-check"><input type="checkbox" data-k="${key}" ${it[key] ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    const myCharts = charts.filter((c) => c.product === it.product);
    const ch = it.chart;
    const chartMode = !ch ? '' : ch.id ? String(ch.id) : 'own';
    const pts = gChartPoints(it.product);
    return `<div class="card gi-edit" data-gi="${k}">
      <div class="row" style="align-items:center"><b>Item ${k + 1}</b>${it.code ? `<span class="code-tag">${esc(it.code)}</span>` : ''}</div>
      <div class="fit-choose g-prod">${G_PRODUCTS.map(([p, l]) => `<button type="button" data-gprod="${p}" class="${it.product === p ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="row2"><label>Style name<input data-k="style" value="${esc(it.style)}" placeholder="e.g. Night Oversized"></label><label>Drop / collection<input data-k="drop" value="${esc(it.drop)}" placeholder="optional"></label></div>

      <div class="gi-sec">Colours and pieces</div>
      <div class="g-chips gi-sizes">${G_SIZES.map((z) => `<label class="g-chip"><input type="checkbox" data-gsz="${z}" ${it.sizes.includes(z) ? 'checked' : ''}><span>${z}</span></label>`).join('')}</div>
      ${it.colours.map((c, ci) => `<div class="gc-row">
        <div class="gc-name"><input type="color" data-c="hex" value="${esc(c.hex || '#000000')}" aria-label="Shade"><input data-c="colour" list="gCols" value="${esc(c.colour)}" placeholder="Colour name">
          ${it.colours.length > 1 ? `<button type="button" class="gc-del" data-cdel="${ci}" aria-label="Remove colour">✕</button>` : ''}</div>
        <div class="gc-sz">${it.sizes.map((z) => `<label>${z}<input data-q="${z}" type="number" inputmode="numeric" min="0" value="${esc((c.q || {})[z] || '')}" placeholder="0"></label>`).join('')}</div>
        <div class="gc-more"><input data-c="pantone" value="${esc(c.pantone || '')}" placeholder="Pantone (optional)"><input data-c="rate" type="number" inputmode="decimal" min="0" value="${esc(c.rate ?? '')}" placeholder="${it.rate === '' ? 'Rate ₹ (optional)' : `Rate ₹${esc(it.rate)}`}"></div>
      </div>`).join('')}
      <button type="button" class="btn small outline" data-cadd>+ Add colour</button>
      <div class="row2" style="margin-top:10px"><label>Rate per piece (₹, before GST)<input data-k="rate" type="number" inputmode="decimal" min="0" value="${esc(it.rate)}"></label>
        <label>GST %<select data-k="gst_rate">${GST_RATES.map((g) => `<option ${Number(it.gst_rate) === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label></div>
      <div class="hint">Leave a colour's rate empty to use this rate.</div>
      <div class="row2"><label>Extra ₹ per piece for 3XL and bigger<input data-k="plus_extra" type="number" inputmode="decimal" min="0" value="${esc(it.plus_extra || '')}"></label>
        <label>Discount %<input data-k="disc_pct" type="number" inputmode="decimal" min="0" max="100" value="${esc(it.disc_pct || 0)}"></label></div>

      <div class="gi-sec">Fabric</div>
      <label>Material<input data-k="material" list="gMats" value="${esc(it.material)}"></label>
      <div class="row2"><label>Knit${sel('knit', G_KNITS)}</label><label>GSM<input data-k="gsm" type="number" inputmode="numeric" value="${esc(it.gsm)}"></label></div>
      <label>Yarn count (optional)<input data-k="yarn" value="${esc(it.yarn)}" placeholder="e.g. 24s combed"></label>
      <div class="g-chips">${G_WASHES.map((o) => `<label class="g-chip"><input type="checkbox" data-wash="${esc(o)}" ${(it.washes || []).includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>

      <div class="gi-sec">Stitching</div>
      <div class="row2"><label>Stitching style${sel('stitch', G_STITCH)}</label><label>Neck${sel('neck', ['Round neck rib', 'Crew neck rib with lycra', 'Mock neck', 'Hood (no neck rib)'])}</label></div>
      <div class="row2"><label>Body${sel('side', ['Side seams', 'Tubular (no side seams)'])}</label><label>Hem${sel('hem', ['Twin needle hem', 'Single needle hem', 'Raw edge', 'Rib cuff'])}</label></div>
      <div class="row2"><label>Neck rib (cm)<input data-k="rib" value="${esc(it.rib)}"></label><label>Special thread colour<input data-k="thread" value="${esc(it.thread)}" placeholder="none"></label></div>
      ${chk('tape', 'Shoulder-to-shoulder taping')}
      ${hood ? `<div class="row2"><label>Hood${sel('hood', ['Double layer hood', 'Single layer hood'])}</label><label>Drawstring${sel('draw', ['Flat drawstring', 'Round drawstring', 'No drawstring'])}</label></div>
        <div class="row2"><label>Eyelets${sel('eyelet', ['Metal eyelets', 'Stitched eyelets', 'No eyelets'])}</label><label>Pocket${sel('pocket', ['Kangaroo pocket', 'Zip pocket', 'No pocket'])}</label></div>
        <label>Cuffs and hem${sel('cuff', ['Rib cuffs and hem', 'Open hem'])}</label>` : ''}
      <label>Stitching instructions<input data-k="stitch_note" value="${esc(it.stitch_note)}" placeholder="optional"></label>

      <div class="gi-sec">Printing</div>
      ${(it.prints || []).map((pr, pi) => `<div class="g-print card-in"><div class="row"><b>Print ${pi + 1}</b><button type="button" class="linkish" data-pdel="${pi}" style="color:var(--pink)">Remove</button></div>
        <div class="row2"><label>Type<select data-p="type">${G_PRINTS.map((o) => `<option ${pr.type === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
          <label>Placement<select data-p="place">${G_PLACES.map((o) => `<option ${pr.place === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label></div>
        <div class="row2"><label>Size (in)<input data-p="size" value="${esc(pr.size || '')}" placeholder="10 × 12"></label><label>Colours<input data-p="colours" value="${esc(pr.colours || '')}" placeholder="2: white, lime"></label></div>
        <label>Artwork file<input data-p="art" value="${esc(pr.art || '')}" placeholder="e.g. Night_back_v3.pdf"></label></div>`).join('') || '<p class="hint" style="margin:0">No printing: plain garments.</p>'}
      <button type="button" class="btn small outline" data-padd>+ Add a print</button>

      <div class="gi-sec">Size chart</div>
      <select data-chart>
        <option value="" ${chartMode === '' ? 'selected' : ''}>No size chart</option>
        ${myCharts.map((c) => `<option value="${c.id}" ${chartMode === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        <option value="own" ${chartMode === 'own' ? 'selected' : ''}>Type the measurements here</option>
      </select>
      ${ch && ch.id ? `<div class="g-meas"><table><thead><tr><th></th>${G_SIZES.filter((z) => (ch.measure || {})[z]).map((z) => `<th>${z}</th>`).join('')}</tr></thead><tbody>
          ${pts.filter((pt) => G_SIZES.some((z) => ((ch.measure || {})[z] || {})[pt])).map((pt) => `<tr><td>${esc(pt)}</td>${G_SIZES.filter((z) => (ch.measure || {})[z]).map((z) => `<td>${esc(ch.measure[z][pt] || '—')}</td>`).join('')}</tr>`).join('')}
        </tbody></table></div><button type="button" class="btn small ghost" data-chcopy>Change for this item</button>` : ''}
      ${ch && !ch.id ? `<div class="row2"><label>Unit<select data-ch="unit">${['inch', 'cm'].map((u) => `<option ${ch.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
          <label>Tolerance (±)<input data-ch="tol" value="${esc(ch.tol || '0.5')}"></label></div>
        <div class="g-meas"><table><thead><tr><th></th>${it.sizes.map((z) => `<th>${z}</th>`).join('')}</tr></thead><tbody>
          ${pts.map((pt) => `<tr><td>${esc(pt)}</td>${it.sizes.map((z) => `<td><input data-meas="${esc(pt)}|${z}" inputmode="decimal" value="${esc(((ch.measure || {})[z] || {})[pt] ?? '')}"></td>`).join('')}</tr>`).join('')}
        </tbody></table></div>
        <label>Name to save this chart for next time<input data-ch="name" value="${esc(ch.name === 'Size chart' ? '' : ch.name || '')}" placeholder="e.g. Oversized 240 v1 (leave empty to keep it only in this PO)"></label>` : ''}

      <div class="gi-sec">Only for this item</div>
      <textarea data-k="note" rows="2" placeholder="Anything different from the common details below (labels, packing, delivery…)">${esc(it.note || '')}</textarea>
      <div class="row2"><label>HSN<input data-k="hsn" value="${esc(it.hsn || gHsn(it.product))}"></label><span></span></div>
      <div class="gi-acts"><button type="button" class="btn small" data-gdone="${k}">Done</button><button type="button" class="btn small outline" data-gcopy="${k}">Copy</button>
        <button type="button" class="btn small ghost" data-gstyle="${k}">${it.style_id ? 'Update style' : 'Save as style'}</button><button type="button" class="linkish" data-gdel="${k}" style="color:var(--pink);margin-left:auto">Remove</button></div>
    </div>`;
  }
  // read what was typed in the open box back into the item
  function gReadEditor(el, it, charts) {
    el.querySelectorAll('[data-k]').forEach((inp) => { it[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : inp.value; });
    it.thread_on = !!String(it.thread || '').trim();
    it.washes = [...el.querySelectorAll('[data-wash]')].filter((c) => c.checked).map((c) => c.dataset.wash);
    it.prints = [...el.querySelectorAll('.g-print')].map((p) => ({ type: p.querySelector('[data-p="type"]').value, place: p.querySelector('[data-p="place"]').value,
      size: p.querySelector('[data-p="size"]').value, colours: p.querySelector('[data-p="colours"]').value, art: p.querySelector('[data-p="art"]').value }));
    it.colours = [...el.querySelectorAll('.gc-row')].map((r) => {
      const q = {}; r.querySelectorAll('[data-q]').forEach((i) => { if (Number(i.value) > 0) q[i.dataset.q] = Number(i.value); });
      return { colour: r.querySelector('[data-c="colour"]').value.trim(), hex: r.querySelector('[data-c="hex"]').value, pantone: r.querySelector('[data-c="pantone"]').value.trim(),
        rate: r.querySelector('[data-c="rate"]').value, q };
    });
    const mode = el.querySelector('[data-chart]').value;
    if (!mode) it.chart = null;
    else if (mode === 'own') {
      const prev = it.chart && !it.chart.id ? it.chart : { id: null, name: '', unit: 'inch', tol: '0.5', measure: {} };
      const meas = {};
      el.querySelectorAll('[data-meas]').forEach((inp) => { if (inp.value.trim()) { const [pt, z] = inp.dataset.meas.split('|'); (meas[z] = meas[z] || {})[pt] = inp.value.trim(); } });
      const u = el.querySelector('[data-ch="unit"]'); const tl = el.querySelector('[data-ch="tol"]'); const nm = el.querySelector('[data-ch="name"]');
      it.chart = { id: null, name: nm ? nm.value.trim() : prev.name, unit: u ? u.value : prev.unit, tol: tl ? tl.value : prev.tol, measure: el.querySelector('[data-meas]') ? meas : prev.measure };
    } else {
      const c = charts.find((x) => String(x.id) === mode);
      if (c) it.chart = { id: c.id, name: c.name, unit: c.unit, tol: c.tol || '', measure: c.measure };
    }
    return it;
  }

  async function garmentPoForm(existing, refs, done) {
    refs = refs || await poLoadRefs();
    const ex = existing || {};
    let charts = []; let styles = [];
    const loadLib = async () => {
      [charts, styles] = await Promise.all([
        q(sb.from('size_charts').select('*').eq('active', true).order('name')).catch(() => []),
        q(sb.from('garment_styles').select('*').eq('active', true).order('name')).catch(() => []),
      ]);
    };
    await loadLib();
    const T = PO_TYPES.garment;
    const gstHigh = num(state.settings.gst_threshold) || 2500;
    const dk = `zs-gpo-${ex.id || 'new'}`;
    let G;
    if (ex._g) G = ex._g;
    else if (ex.tech || ex.items) G = gNorm(ex.tech, ex.items || []);
    else {
      // a new PO: the common details start from the last garment PO
      let last = null;
      try { last = (await q(sb.from('purchase_orders').select('tech').eq('po_type', 'garment').order('id', { ascending: false }).limit(1)))[0]; } catch (_) { /* fine */ }
      G = { common: last ? gNorm(last.tech).common : gPick(G_DEFAULT, G_COMMON_KEYS), items: [gNewItem()] };
    }
    let openK = ex._g ? (ex._open ?? -1) : (G.items.length === 1 && !gPcs(G.items[0]) ? 0 : -1);
    let draft = null;
    if (!ex._g) { try { draft = JSON.parse(localStorage.getItem(dk) || 'null'); } catch (_) { draft = null; } }
    if (draft && Date.now() - draft._at > 7 * 864e5) draft = null;

    const works = PO_WORKS.garment;
    const active = refs.vendors.filter((v) => v.active || v.id === Number(ex.vendor_id));
    const doers = active.filter((v) => (v.works || []).some((w) => works.includes(w)));
    const others = active.filter((v) => !doers.includes(v));
    const vOpt = (v) => `<option value="${v.id}" ${Number(ex.vendor_id) === v.id ? 'selected' : ''}>${esc(v.code)} · ${esc(v.name)}</option>`;
    const defTerms = refs.terms.filter((t) => t.active && (t.po_type === 'all' || t.po_type === 'garment'));
    const picked = new Set(existing && existing.terms ? existing.terms : defTerms.filter((t) => t.default_on).map((t) => t.body));
    const custom = existing && existing.terms ? existing.terms.filter((t) => !defTerms.some((d) => d.body === t)) : [];

    const body = panel(`<div class="po-form-head"><span class="po-ic big">${PO_ICON.garment}</span><div><h1 style="margin:0">${ex.id ? `Edit ${esc(ex.po_no)}` : 'New garment PO'}</h1><div class="muted">${esc(T.hint)}</div></div></div>
      <div id="gDraft"></div>
      <label for="poVendor">Vendor</label>
      <div class="po-vendor-row"><select id="poVendor"><option value="">Choose vendor</option>
        ${doers.length ? `<optgroup label="Makes garments">${doers.map(vOpt).join('')}</optgroup>` : ''}${others.length ? `<optgroup label="Other vendors">${others.map(vOpt).join('')}</optgroup>` : ''}</select>
        <button class="btn small outline" id="poNewV" type="button">+ New</button></div>
      <div class="po-gst" id="poGst"></div>
      <div class="row2"><div><label for="poDel">Delivery by</label><input id="poDel" type="date" value="${esc(ex.delivery_date || '')}"></div>
        <div><label for="poQuote">Vendor quotation ref</label><input id="poQuote" value="${esc(ex.quotation_ref || '')}" placeholder="optional"></div></div>
      <div class="row2"><div><label for="poShip">Deliver to</label><textarea id="poShip" rows="2">${esc(ex.ship_to || state.settings.po_ship_to || state.settings.business_address || '')}</textarea></div>
        <div><label for="poBill">Bill us at</label><textarea id="poBill" rows="2">${esc(ex.bill_to || state.settings.business_address || '')}</textarea></div></div>
      <datalist id="gCols">${Object.keys(VISIT_COLOURS).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <datalist id="gMats">${G_MATERIALS.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>
      <div class="row" style="align-items:baseline;margin-top:18px"><h2 style="margin:0">Items</h2><span class="muted" id="giCount"></span></div>
      <div id="giList"></div>
      <div class="actions"><button class="btn outline" id="giAdd" type="button">+ New item</button><button class="btn outline" id="giFromStyle" type="button">+ From saved style${styles.length ? ` (${styles.length})` : ''}</button></div>
      <details class="card g-common"><summary><b>Same for every item</b><div class="muted">Labels, packing, sample, quality and transport. Filled from your last garment PO; open to change.</div></summary>
        <div id="gCommon">${garmentSpec2Html(G.common)}</div></details>
      <div class="row2"><div><label for="poFr">Freight / courier (₹)</label><input id="poFr" type="number" inputmode="decimal" min="0" value="${esc(ex.freight || 0)}"></div>
        <div><label for="poAdv">Advance %</label><input id="poAdv" type="number" inputmode="decimal" min="0" max="100" value="${esc(ex.advance_pct || 0)}"></div></div>
      <label for="poPay">Payment terms</label><input id="poPay" list="poPays" value="${esc(ex.payment_terms || '')}" placeholder="Choose or type"><datalist id="poPays">${PAY_TERMS.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      <div class="card po-total" id="poTot"></div>
      <h2>Terms and conditions</h2>
      <div class="card po-terms">${defTerms.map((t) => `<label class="po-check"><input type="checkbox" data-term="${esc(t.body)}" ${picked.has(t.body) ? 'checked' : ''}><span>${esc(t.body)}${t.po_type !== 'all' ? ` <em>${esc(PO_TYPES[t.po_type].short)}</em>` : ''}</span></label>`).join('')}
        <label for="poCustom" style="margin-top:12px">Extra terms for this PO only (one per line)</label><textarea id="poCustom" rows="2">${esc(custom.join('\n'))}</textarea>
        <div class="actions" style="margin-top:8px"><button class="btn small ghost" type="button" id="tAll">Tick all</button><button class="btn small ghost" type="button" id="tNone">Untick all</button></div></div>
      <label for="poNotes">Note to vendor</label><textarea id="poNotes" rows="2" placeholder="Anything else the vendor should know">${esc(ex.notes || '')}</textarea>
      <div class="actions"><button class="btn outline" id="poDraft">Save draft</button><button class="btn" id="poSend">Save and send for approval</button></div>
      <p class="hint">Valid only after all 4 partners have signed (approved) it. Until then the PDF says NOT VALID. ${isPartner() ? 'The other 3 partners approve it.' : 'All 4 partners approve it.'} Nobody can change it after approval; make a copy instead.</p>`);

    const list = body.querySelector('#giList');
    const vendor = () => refs.vendors.find((v) => v.id === Number(body.querySelector('#poVendor').value));
    const syncOpen = () => { const el = list.querySelector('.gi-edit'); if (el && G.items[openK]) gReadEditor(el, G.items[openK], charts); };
    const readCommon = () => {
      const c = G.common;
      G_COMMON_KEYS.forEach((k) => { const el = body.querySelector(`#g_${k}`); if (el) c[k] = el.type === 'checkbox' ? el.checked : el.value; });
      c.docs = [...body.querySelectorAll('[data-gdoc]')].filter((x) => x.checked).map((x) => x.dataset.gdoc);
    };
    const collect = () => {
      syncOpen(); readCommon();
      return {
        id: ex.id || null, po_type: 'garment', vendor_id: body.querySelector('#poVendor').value,
        delivery_date: body.querySelector('#poDel').value || null, quotation_ref: body.querySelector('#poQuote').value, ship_to: body.querySelector('#poShip').value,
        bill_to: body.querySelector('#poBill').value, freight: Number(body.querySelector('#poFr').value) || 0, advance_pct: Number(body.querySelector('#poAdv').value) || 0,
        payment_terms: body.querySelector('#poPay').value, notes: body.querySelector('#poNotes').value, copied_from: ex.copied_from || null,
        tech: { v: 2, common: G.common, items: G.items },
        terms: [...[...body.querySelectorAll('[data-term]')].filter((c) => c.checked).map((c) => c.dataset.term), ...body.querySelector('#poCustom').value.split('\n').map((s) => s.trim()).filter(Boolean)],
      };
    };
    let dTimer = null; let armed = false; // keep a local copy only once the person has changed something
    body.addEventListener('input', () => { armed = true; }, true);
    body.addEventListener('click', (e) => { if (e.target.closest('button:not(#dUse):not(#dDrop)')) armed = true; }, true);
    const keepDraft = () => { if (!armed) return; clearTimeout(dTimer); dTimer = setTimeout(() => { try { const p = collect(); localStorage.setItem(dk, JSON.stringify({ p, _at: Date.now() })); } catch (_) { /* fine */ } }, 800); };
    const dropDraft = () => { try { localStorage.removeItem(dk); } catch (_) { /* fine */ } };

    const totals = () => {
      syncOpen();
      const ls = gLines(G.items);
      const t = poTotals(ls, vendor(), body.querySelector('#poFr').value);
      const pcs = ls.reduce((s, l) => s + l.qty, 0);
      body.querySelector('#giCount').textContent = `${G.items.length} item${G.items.length === 1 ? '' : 's'} · ${pcs} pcs`;
      body.querySelector('#poTot').innerHTML = `
        <div class="set-row"><span class="muted">${G.items.length} items · ${pcs} pieces · subtotal</span><span>${esc(inr(t.sub))}</span></div>
        ${t.disc ? `<div class="set-row"><span class="muted">Discount</span><span class="neg">− ${esc(inr(t.disc))}</span></div>` : ''}
        ${t.freight ? `<div class="set-row"><span class="muted">Freight</span><span>${esc(inr(t.freight))}</span></div>` : ''}
        ${t.mode === 'cgst_sgst' ? `<div class="set-row"><span class="muted">CGST</span><span>${esc(inr(t.cgst))}</span></div><div class="set-row"><span class="muted">SGST</span><span>${esc(inr(t.sgst))}</span></div>` : ''}
        ${t.mode === 'igst' ? `<div class="set-row"><span class="muted">IGST</span><span>${esc(inr(t.igst))}</span></div>` : ''}
        ${Math.abs(t.round) >= 0.01 ? `<div class="set-row"><span class="muted">Round off</span><span>${esc(inr(t.round))}</span></div>` : ''}
        <div class="po-grand"><span>Grand total</span><b>${esc(inr(t.grand))}</b></div><div class="muted">${esc(rupeesInWords(t.grand))}</div>`;
      const v = vendor();
      body.querySelector('#poGst').innerHTML = v ? `<span class="pill ${t.mode === 'none' ? 'pending' : 'confirmed'}">${esc(taxModeText(t.mode, v))}</span> <span class="muted">${v.gstin ? esc(v.gstin) : ''}</span>
        ${(v.works || []).some((w) => works.includes(w)) ? '' : '<div class="hint">This vendor is not marked as making garments. Tick it in Vendors if they do.</div>'}` : '';
      keepDraft();
    };
    const draw = () => {
      list.innerHTML = G.items.map((it, k) => (k === openK ? gItemEditor(it, k, charts) : gItemBox(it, k, vendor() && !vendor().gstin ? 'none' : ''))).join('');
      const ed = list.querySelector('.gi-edit');
      if (ed) {
        const it = G.items[openK];
        const redraw = () => { gReadEditor(ed, it, charts); draw(); };
        ed.querySelectorAll('[data-gprod]').forEach((b) => { b.onclick = () => { gReadEditor(ed, it, charts); gProductSwitch(it, b.dataset.gprod); it.hsn = gHsn(it.product); draw(); }; });
        ed.querySelectorAll('[data-gsz]').forEach((c) => { c.onchange = () => { gReadEditor(ed, it, charts); it.sizes = G_SIZES.filter((z) => (z === c.dataset.gsz ? c.checked : it.sizes.includes(z))); draw(); }; });
        ed.querySelector('[data-cadd]').onclick = () => { gReadEditor(ed, it, charts); it.colours.push({ colour: '', hex: '#ffffff', pantone: '', rate: '', q: {} }); draw(); const ins = list.querySelectorAll('.gi-edit [data-c="colour"]'); if (ins.length) ins[ins.length - 1].focus(); };
        ed.querySelectorAll('[data-cdel]').forEach((b) => { b.onclick = () => { gReadEditor(ed, it, charts); it.colours.splice(Number(b.dataset.cdel), 1); draw(); }; });
        ed.querySelector('[data-padd]').onclick = () => { gReadEditor(ed, it, charts); it.prints.push({ type: G_PRINTS[0], place: 'Front centre' }); draw(); };
        ed.querySelectorAll('[data-pdel]').forEach((b) => { b.onclick = () => { gReadEditor(ed, it, charts); it.prints.splice(Number(b.dataset.pdel), 1); draw(); }; });
        ed.querySelector('[data-chart]').onchange = redraw;
        const cc = ed.querySelector('[data-chcopy]');
        if (cc) cc.onclick = () => { gReadEditor(ed, it, charts); it.chart = { id: null, name: '', unit: it.chart.unit, tol: it.chart.tol, measure: gClone(it.chart.measure || {}) }; draw(); };
        ed.querySelectorAll('[data-c="colour"]').forEach((inp) => { inp.addEventListener('change', () => { const hx = VISIT_COLOURS[inp.value.trim()]; if (hx) inp.closest('.gc-row').querySelector('[data-c="hex"]').value = hx; }); });
        const rate = ed.querySelector('[data-k="rate"]');
        rate.addEventListener('change', () => { if (Number(rate.value) > 0) ed.querySelector('[data-k="gst_rate"]').value = String(Number(rate.value) > gstHigh ? (state.settings.gst_rate_high ?? 18) : (state.settings.gst_rate_low ?? 5)); totals(); });
      }
      list.querySelectorAll('[data-gopen]').forEach((b) => { b.onclick = () => { syncOpen(); openK = Number(b.dataset.gopen); draw(); list.querySelector('.gi-edit').scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
      list.querySelectorAll('[data-gdone]').forEach((b) => { b.onclick = () => { syncOpen(); const k = openK; openK = -1; draw(); const box = list.querySelector(`[data-gi="${k}"]`); if (box) box.scrollIntoView({ block: 'nearest' }); }; });
      list.querySelectorAll('[data-gcopy]').forEach((b) => {
        b.onclick = () => {
          syncOpen(); const k = Number(b.dataset.gcopy);
          const c = gClone(G.items[k]); c.colours.forEach((x) => { x.q = {}; });
          G.items.splice(k + 1, 0, c); openK = k + 1; draw(); toast(`Item ${k + 1} copied. Change what is different and add the pieces.`);
          list.querySelector('.gi-edit').scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
      });
      list.querySelectorAll('[data-gdel]').forEach((b) => {
        b.onclick = async () => {
          syncOpen(); const k = Number(b.dataset.gdel);
          if (G.items.length === 1) return toast('A PO needs at least one item.', true);
          if (gPcs(G.items[k]) && !(await ask({ title: `Remove item ${k + 1}?`, html: `<p class="muted">${esc(gName(G.items[k]))} · ${gPcs(G.items[k])} pcs</p>`, ok: 'Remove', okClass: 'bad' }))) return;
          G.items.splice(k, 1); openK = openK === k ? -1 : openK > k ? openK - 1 : openK; draw();
        };
      });
      list.querySelectorAll('[data-gstyle]').forEach((b) => { b.onclick = (e) => saveStyle(Number(b.dataset.gstyle), e.currentTarget); });
      totals();
    };
    // keep the totals live while typing
    list.addEventListener('input', () => totals());
    body.querySelector('#gCommon').addEventListener('change', keepDraft);
    ['#poVendor', '#poFr'].forEach((s) => { const el = body.querySelector(s); el.addEventListener('change', () => draw()); el.addEventListener('input', totals); });
    ['#poDel', '#poQuote', '#poShip', '#poBill', '#poAdv', '#poPay', '#poNotes', '#poCustom'].forEach((s) => body.querySelector(s).addEventListener('input', keepDraft));

    // a typed size chart with a name is saved for next time
    const saveTypedChart = async (it) => {
      if (!it.chart || it.chart.id || !it.chart.name || !Object.keys(it.chart.measure || {}).length) return;
      // the same chart already saved: just use it. Same name, other numbers: save under a new name.
      const same = charts.find((c) => c.name.toLowerCase() === it.chart.name.toLowerCase());
      const canon = (m) => JSON.stringify(Object.keys(m || {}).sort().map((z) => [z, Object.keys(m[z] || {}).sort().map((k) => [k, String(m[z][k])])]));
      if (same && canon(same.measure) === canon(it.chart.measure) && same.product === it.product) { it.chart = { id: same.id, name: same.name, unit: same.unit, tol: same.tol || '', measure: same.measure }; return; }
      if (same) {
        let n = 2; while (charts.some((c) => c.name.toLowerCase() === `${it.chart.name} (${n})`.toLowerCase())) n += 1;
        toast(`A chart called ${it.chart.name} already exists, so this one is saved as ${it.chart.name} (${n}).`);
        it.chart.name = `${it.chart.name} (${n})`;
      }
      const id = await q(sb.rpc('save_size_chart', { p: { name: it.chart.name, product: it.product, unit: it.chart.unit, tol: it.chart.tol, measure: it.chart.measure } }));
      it.chart.id = id;
      G.items.forEach((x) => { if (x !== it && x.chart && !x.chart.id && x.chart.name === it.chart.name) x.chart.id = id; });
      await loadLib();
    };
    const saveStyle = async (k, btn) => {
      syncOpen();
      const it = G.items[k];
      const v = await ask({ title: it.style_id ? `Update style ${it.code}` : 'Save as style', html: '<p class="muted">Next time pick this style and only type the colours and pieces. Fabric, stitching, printing, size chart and rate come with it.</p>',
        fields: [{ name: 'name', label: 'Style name', value: it.style || '', required: true, placeholder: 'e.g. Night Oversized' }], ok: it.style_id ? 'Update' : 'Save style' });
      if (!v) return;
      btn.disabled = true;
      try {
        await saveTypedChart(it);
        const spec = gPick(it, [...G_ITEM_KEYS, 'sizes', 'gst_rate', 'hsn', 'colours', 'note']);
        const r = await q(sb.rpc('save_garment_style', { p: { id: it.style_id, name: v.name, product: it.product, spec, chart_id: it.chart && it.chart.id, rate: it.rate === '' ? null : Number(it.rate) } }));
        it.style = v.name.trim(); it.style_id = r.id; it.code = r.code;
        await loadLib(); toast(`Style ${r.code} saved`);
        body.querySelector('#giFromStyle').textContent = `+ From saved style (${styles.length})`;
      } catch (err) { toast(errText(err), true); }
      draw(); // the box shows what is saved now (for example the chart that was just saved)
    };
    body.querySelector('#giAdd').onclick = () => { syncOpen(); G.items.push(gNewItem()); openK = G.items.length - 1; draw(); list.querySelector('.gi-edit').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    body.querySelector('#giFromStyle').onclick = async () => {
      if (!styles.length) return toast('No saved styles yet. Fill an item and tap "Save as style".');
      const v = await ask({ title: 'Add from a saved style', fields: [{ name: 's', label: 'Style', type: 'select', value: styles[0].id, options: styles.map((s) => [s.id, `${s.code} · ${s.name} · ${gProdLabel(s.product)}${s.rate ? ` · ₹${Number(s.rate)}` : ''}`]) }], ok: 'Add item' });
      if (!v) return;
      const s = styles.find((x) => String(x.id) === v.s); if (!s) return;
      const c = s.chart_id ? charts.find((x) => x.id === s.chart_id) : null;
      const sp = gClone(s.spec || {});
      const it = gNewItem({ ...gPick(sp, [...G_ITEM_KEYS, 'sizes', 'gst_rate', 'hsn', 'note']), product: s.product, style: s.name, code: s.code, style_id: s.id, rate: s.rate == null ? '' : Number(s.rate),
        chart: c ? { id: c.id, name: c.name, unit: c.unit, tol: c.tol || '', measure: c.measure } : (sp.chart && !sp.chart.id ? sp.chart : null),
        colours: (sp.colours || []).length ? sp.colours.map((x) => ({ colour: x.colour, hex: x.hex || '#000000', pantone: x.pantone || '', rate: '', q: {} })) : gNewItem().colours });
      syncOpen(); G.items.push(it); openK = G.items.length - 1; draw();
      list.querySelector('.gi-edit').scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(`${s.code} added. Type the pieces per colour and size.`);
    };
    body.querySelector('#tAll').onclick = () => body.querySelectorAll('[data-term]').forEach((c) => { c.checked = true; });
    body.querySelector('#tNone').onclick = () => body.querySelectorAll('[data-term]').forEach((c) => { c.checked = false; });
    body.querySelector('#poNewV').onclick = () => {
      const p = collect();
      vendorForm(null, async (r) => { const nr = await poLoadRefs(); garmentPoForm(Object.assign({}, existing || {}, p, { vendor_id: r.id, _g: G, _open: openK, id: ex.id, po_no: ex.po_no }), nr, done); }, { works: ['oversized', 'regular', 'hoodie'] });
    };
    // unsaved work from last time
    if (draft && draft.p) {
      const box = body.querySelector('#gDraft');
      box.innerHTML = `<div class="card warnbox"><b>You have unsaved work on this PO</b> <span class="muted">from ${esc(ago(new Date(draft._at).toISOString()))}</span>
        <div class="actions" style="margin-top:8px"><button class="btn small" id="dUse" type="button">Continue it</button><button class="btn small ghost" id="dDrop" type="button">Start fresh</button></div></div>`;
      box.querySelector('#dUse').onclick = () => { const p = draft.p; garmentPoForm(Object.assign({}, existing || {}, p, { _g: gNorm(p.tech), _open: -1, id: ex.id, po_no: ex.po_no }), refs, done); };
      box.querySelector('#dDrop').onclick = () => { dropDraft(); box.innerHTML = ''; };
    }
    const save = async (send, btn) => {
      btn.disabled = true;
      try {
        const p = collect();
        if (!p.vendor_id) throw new Error('Choose the vendor.');
        const empty = G.items.findIndex((it) => !gPcs(it));
        if (empty >= 0) { openK = empty; draw(); throw new Error(`Item ${empty + 1} has no pieces. Type the pieces or remove the item.`); }
        const noRate = G.items.findIndex((it) => gLines([it]).some((l) => !(l.rate > 0)));
        if (noRate >= 0) { openK = noRate; draw(); throw new Error(`Item ${noRate + 1}: enter the rate per piece.`); }
        const noColour = G.items.findIndex((it) => it.colours.some((c) => !c.colour && Object.keys(c.q || {}).length));
        if (noColour >= 0) { openK = noColour; draw(); throw new Error(`Item ${noColour + 1}: a row has pieces but no colour name.`); }
        for (const it of G.items) await saveTypedChart(it);
        p.tech = { v: 2, common: G.common, items: G.items };
        p.items = gLines(G.items);
        const r = await q(sb.rpc('save_po', { p }));
        let st = 'draft';
        if (send) st = await q(sb.rpc('submit_po', { p_id: r.id }));
        dropDraft(); closePanel();
        toast(send ? (st === 'approved' ? `${r.po_no} approved` : `${r.po_no} sent to partners for approval`) : `${r.po_no} saved as draft`);
        if (send) C.chime();
        done(); setTimeout(() => openPo(r.id, done), 300);
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
    body.querySelector('#poDraft').onclick = (e) => save(false, e.currentTarget);
    body.querySelector('#poSend').onclick = (e) => save(true, e.currentTarget);
    draw();
  }

  async function poForm(type, existing, refs, done) {
    if (type === 'garment') return garmentPoForm(existing, refs, done);
    refs = refs || await poLoadRefs();
    await loadStock().catch(() => {});
    const T = PO_TYPES[type];
    const ex = existing || {};
    const products = [...new Map(state.stock.map((x) => [x.product_id, x.product_name])).entries()];
    const gstHigh = num(state.settings.gst_threshold) || 2500;
    // rows hold what the person types; lines are built from them at save time
    let rows = [];
    let spec = { fabric: '100% Cotton', gsm: '240', fit: 'Oversized', neck: 'Round neck', sleeve: 'Half sleeve' };
    const grid = type === 'plain';
    if (existing && existing.items) {
      const its = existing.items;
      if (grid) {
        spec = Object.assign(spec, (its[0] && its[0].specs) || {});
        const by = {};
        its.forEach((i) => { const k = `${i.colour}|${(i.specs && i.specs.base_rate) || i.rate}`; (by[k] = by[k] || { colour: i.colour, hex: i.colour_hex || '#000000', pantone: (i.specs && i.specs.pantone) || '', rate: (i.specs && i.specs.base_rate) || i.rate, gst_rate: i.gst_rate, disc_pct: i.disc_pct, hsn: i.hsn, sizes: {} }).sizes[i.size] = i.qty; });
        rows = Object.values(by);
      } else rows = its.map((i) => Object.assign({}, i.specs || {}, { description: i.description, hsn: i.hsn, unit: i.unit, qty: i.qty, rate: i.rate, gst_rate: i.gst_rate, disc_pct: i.disc_pct, product_id: i.product_id }));
    }
    if (!rows.length) rows = [grid ? { colour: 'Black', hex: '#0b0b0b', rate: '', sizes: {} } : { qty: '', rate: '' }];
    const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
    const vendorsOf = refs.vendors.filter((v) => v.active);
    const doesIt = (v) => worksOf(v).some((w) => PO_WORKS[type].includes(w));
    const doers = vendorsOf.filter(doesIt); const others = vendorsOf.filter((v) => !doesIt(v));
    const vOpt = (v) => `<option value="${v.id}" ${Number(ex.vendor_id) === v.id ? 'selected' : ''}>${esc(v.code)} · ${esc(v.name)}</option>`;
    const defTerms = refs.terms.filter((t) => t.active && (t.po_type === 'all' || t.po_type === type));
    const picked = new Set(existing ? existing.terms : defTerms.filter((t) => t.default_on).map((t) => t.body));
    const custom = existing ? existing.terms.filter((t) => !defTerms.some((d) => d.body === t)) : [];

    const rowHtml = (r, i) => {
      const common = `<div class="po-line-tax">
          <label>HSN / SAC<input data-f="hsn" value="${esc(r.hsn ?? T.hsn)}"></label>
          <label>GST %<select data-f="gst_rate">${GST_RATES.map((g) => `<option ${Number(r.gst_rate ?? T.gst) === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
          <label>Disc %<input data-f="disc_pct" type="number" inputmode="decimal" min="0" max="100" value="${esc(r.disc_pct ?? 0)}"></label>
        </div>`;
      const del = rows.length > 1 ? `<button class="linkish" data-del="${i}" style="color:var(--pink)">Remove</button>` : '';
      if (grid) {
        return `<div class="card po-row" data-i="${i}">
          <div class="row"><b>Colour ${i + 1}</b>${del}</div>
          <div class="row2"><label>Colour<input data-f="colour" list="gCols" value="${esc(r.colour || '')}" placeholder="Black"></label>
            <label>Shade<input data-f="hex" type="color" value="${esc(r.hex || '#000000')}"></label></div>
          <label>Pieces per size</label>
          <div class="po-sizes">${SIZES.map((z) => `<label>${z}<input data-size="${z}" type="number" inputmode="numeric" min="0" value="${esc((r.sizes || {})[z] || '')}" placeholder="0"></label>`).join('')}</div>
          <label>Rate per piece (₹, before GST)<input data-f="rate" type="number" inputmode="decimal" min="0" value="${esc(r.rate ?? '')}"></label>
          ${common}</div>`;
      }
      if (type === 'dtf') {
        return `<div class="card po-row" data-i="${i}">
          <div class="row"><b>Design ${i + 1}</b>${del}</div>
          <label>Design<select data-f="product_id"><option value="">Custom / new design</option>${products.map(([id, n]) => `<option value="${id}" ${Number(r.product_id) === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
          <label>Design name / file<input data-f="design" value="${esc(r.design || '')}" placeholder="e.g. Neon Static front"></label>
          <div class="row2"><label>Print size<select data-f="size">${['A3 (11.7 × 16.5 in)', 'A4 (8.3 × 11.7 in)', 'A5 (5.8 × 8.3 in)', 'Logo (3 × 3 in)', 'Sleeve (3 × 10 in)', 'Custom'].map((o) => `<option ${r.size === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
            <label>Custom size (in)<input data-f="custom" value="${esc(r.custom || '')}" placeholder="10 × 12"></label></div>
          <div class="row2"><label>Placement<select data-f="placement">${['Front', 'Back', 'Left chest', 'Right chest', 'Sleeve', 'Neck label', 'Front + back'].map((o) => `<option ${r.placement === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
            <label>Finish<select data-f="finish">${['Matte', 'Glossy', 'Puff', 'Glitter', 'Glow'].map((o) => `<option ${r.finish === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
          <div class="row2"><label>Prints<input data-f="qty" type="number" inputmode="numeric" min="1" value="${esc(r.qty ?? '')}"></label>
            <label>Rate per print (₹)<input data-f="rate" type="number" inputmode="decimal" min="0" value="${esc(r.rate ?? '')}"></label></div>
          ${common}</div>`;
      }
      if (type === 'embroidery') {
        return `<div class="card po-row" data-i="${i}">
          <div class="row"><b>Design ${i + 1}</b>${del}</div>
          <label>Design name / file<input data-f="design" value="${esc(r.design || '')}" placeholder="e.g. Z monogram"></label>
          <div class="row2"><label>Placement<select data-f="placement">${['Left chest', 'Centre chest', 'Back', 'Sleeve', 'Neck back', 'Cap front'].map((o) => `<option ${r.placement === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
            <label>Size (in)<input data-f="size" value="${esc(r.size || '')}" placeholder="3 × 3"></label></div>
          <div class="row2"><label>Stitch count<input data-f="stitches" type="number" inputmode="numeric" value="${esc(r.stitches || '')}" placeholder="8000"></label>
            <label>Thread colours<input data-f="threads" value="${esc(r.threads || '')}" placeholder="White, lime"></label></div>
          <label>Our garments sent for this job<input data-f="garments" type="number" inputmode="numeric" value="${esc(r.garments || '')}" placeholder="pieces"></label>
          <div class="row2"><label>Pieces<input data-f="qty" type="number" inputmode="numeric" min="1" value="${esc(r.qty ?? '')}"></label>
            <label>Rate per piece (₹)<input data-f="rate" type="number" inputmode="decimal" min="0" value="${esc(r.rate ?? '')}"></label></div>
          ${common}</div>`;
      }
      if (type === 'patchwork') {
        return `<div class="card po-row" data-i="${i}">
          <div class="row"><b>Patch ${i + 1}</b>${del}</div>
          <label>Design name / file<input data-f="design" value="${esc(r.design || '')}" placeholder="e.g. Z badge"></label>
          <div class="row2"><label>Patch type<select data-f="ptype">${['Embroidered', 'Woven', 'Chenille', 'PVC / rubber', 'Printed', 'Leather'].map((o) => `<option ${r.ptype === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
            <label>Backing<select data-f="backing">${['Iron-on', 'Sew-on', 'Velcro', 'Adhesive'].map((o) => `<option ${r.backing === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
          <div class="row2"><label>Size (in)<input data-f="size" value="${esc(r.size || '')}" placeholder="2.5 × 2.5"></label>
            <label>Border<select data-f="border">${['Merrow', 'Laser cut', 'Hot cut'].map((o) => `<option ${r.border === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
          <label>Colours<input data-f="colours" value="${esc(r.colours || '')}" placeholder="Black base, lime text"></label>
          <div class="row2"><label>Pieces<input data-f="qty" type="number" inputmode="numeric" min="1" value="${esc(r.qty ?? '')}"></label>
            <label>Rate per patch (₹)<input data-f="rate" type="number" inputmode="decimal" min="0" value="${esc(r.rate ?? '')}"></label></div>
          ${common}</div>`;
      }
      return `<div class="card po-row" data-i="${i}">
        <div class="row"><b>Item ${i + 1}</b>${del}</div>
        <label>What are you buying?<input data-f="description" value="${esc(r.description || '')}" placeholder="e.g. Kraft mailer box 10 × 12"></label>
        <div class="row2"><label>Quantity<input data-f="qty" type="number" inputmode="decimal" min="0" value="${esc(r.qty ?? '')}"></label>
          <label>Unit<select data-f="unit">${['pcs', 'box', 'roll', 'kg', 'mtr', 'set', 'job'].map((o) => `<option ${(r.unit || 'pcs') === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
        <label>Rate per unit (₹)<input data-f="rate" type="number" inputmode="decimal" min="0" value="${esc(r.rate ?? '')}"></label>
        ${common}</div>`;
    };

    const body = panel(`<div class="po-form-head"><span class="po-ic big">${PO_ICON[type]}</span><div><h1 style="margin:0">${existing && existing.id ? `Edit ${esc(existing.po_no)}` : 'New purchase order'}</h1><div class="muted">${esc(T.label)} · ${esc(T.hint)}</div></div></div>
      <label for="poVendor">Vendor</label>
      <div class="po-vendor-row"><select id="poVendor"><option value="">Choose vendor</option>${doers.length ? `<optgroup label="Does ${esc(T.short)}">${doers.map(vOpt).join('')}</optgroup>` : ''}${others.length ? `<optgroup label="Other vendors">${others.map(vOpt).join('')}</optgroup>` : ''}</select>
        <button class="btn small outline" id="poNewV" type="button">+ New</button></div>
      <div class="po-gst" id="poGst"></div>
      <div class="row2"><div><label for="poDel">Delivery by</label><input id="poDel" type="date" value="${esc(ex.delivery_date || '')}"></div>
        <div><label for="poQuote">Vendor quotation ref</label><input id="poQuote" value="${esc(ex.quotation_ref || '')}" placeholder="optional"></div></div>
      <label for="poShip">Deliver to</label><textarea id="poShip" rows="2">${esc(ex.ship_to || state.settings.po_ship_to || state.settings.business_address || '')}</textarea>
      ${type === 'plain' ? `<h2>Fabric and fit</h2><div class="card">
        <div class="row2"><label>Fabric<select id="sFab">${['100% Cotton', 'Cotton-Poly 60/40', 'Polyester', 'French terry', 'Heavyweight cotton'].map((o) => `<option ${spec.fabric === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label>GSM<input id="sGsm" type="number" inputmode="numeric" value="${esc(spec.gsm)}"></label></div>
        <div class="row2"><label>Fit<select id="sFit">${['Oversized', 'Drop shoulder', 'Boxy', 'Regular Fit', 'Hoodie'].map((o) => `<option ${spec.fit === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label>Neck<select id="sNeck">${['Round neck', 'Crew neck rib', 'Polo', 'V neck', 'Henley'].map((o) => `<option ${spec.neck === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div>
        <label>Sleeve<select id="sSleeve">${['Half sleeve', 'Full sleeve', 'Sleeveless'].map((o) => `<option ${spec.sleeve === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
        <div class="hint">Regular Fit lands in Regular plain stock and Hoodie in Hoodie plain stock when received; every other fit lands in Oversized.</div>
        <div class="hint">Garments up to ₹${esc(gstHigh)} a piece carry ${esc(state.settings.gst_rate_low ?? 5)}% GST; above that ${esc(state.settings.gst_rate_high ?? 18)}%. The GST % fills in from the rate.</div></div>` : ''}
      <h2>${grid ? 'Colours and sizes' : 'Items'}</h2>
      <div id="poRows"></div>
      <button class="btn block outline" id="poAdd" type="button" style="margin-top:0">+ Add ${grid ? 'another colour' : type === 'other' ? 'another item' : 'another design'}</button>
      <div class="row2"><div><label for="poFr">Freight / courier (₹)</label><input id="poFr" type="number" inputmode="decimal" min="0" value="${esc(ex.freight || 0)}"></div>
        <div><label for="poAdv">Advance %</label><input id="poAdv" type="number" inputmode="decimal" min="0" max="100" value="${esc(ex.advance_pct || 0)}"></div></div>
      <label for="poPay">Payment terms</label><input id="poPay" list="poPays" value="${esc(ex.payment_terms || '')}" placeholder="Choose or type"><datalist id="poPays">${PAY_TERMS.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      <div class="card po-total" id="poTot"></div>
      <h2>Terms and conditions</h2>
      <div class="card po-terms">${defTerms.map((t) => `<label class="po-check"><input type="checkbox" data-term="${esc(t.body)}" ${picked.has(t.body) ? 'checked' : ''}><span>${esc(t.body)}${t.po_type !== 'all' ? ` <em>${esc(PO_TYPES[t.po_type].short)}</em>` : ''}</span></label>`).join('')}
        <label for="poCustom" style="margin-top:12px">Extra terms for this PO only (one per line)</label><textarea id="poCustom" rows="2">${esc(custom.join('\n'))}</textarea>
        <div class="actions" style="margin-top:8px"><button class="btn small ghost" type="button" id="tAll">Tick all</button><button class="btn small ghost" type="button" id="tNone">Untick all</button></div></div>
      <label for="poNotes">Note to vendor</label><textarea id="poNotes" rows="2" placeholder="Anything else the vendor should know">${esc(ex.notes || '')}</textarea>
      <div class="actions"><button class="btn outline" id="poDraft">Save draft</button><button class="btn" id="poSend">Save and send for approval</button></div>
      <p class="hint">${isPartner() ? 'The other 3 partners approve it.' : 'All 4 partners approve it.'} Nobody can change it after approval. Make a copy instead.</p>`);

    const box = body.querySelector('#poRows');
    const read = () => {
      box.querySelectorAll('.po-row').forEach((el) => {
        const r = rows[Number(el.dataset.i)];
        el.querySelectorAll('[data-f]').forEach((inp) => { r[inp.dataset.f] = inp.value; });
        if (grid) { r.sizes = {}; el.querySelectorAll('[data-size]').forEach((inp) => { if (Number(inp.value) > 0) r.sizes[inp.dataset.size] = Number(inp.value); }); }
      });
    };
    const lines = () => {
      read();
      const out = [];
      if (type === 'plain') {
        const fab = body.querySelector('#sFab').value; const gsm = body.querySelector('#sGsm').value; const fit = body.querySelector('#sFit').value;
        const neck = body.querySelector('#sNeck').value; const sleeve = body.querySelector('#sSleeve').value;
        const sp = { fabric: fab, gsm, fit, neck, sleeve };
        rows.forEach((r) => SIZES.forEach((z) => {
          const qy = (r.sizes || {})[z];
          if (qy > 0) out.push({ description: `${/hood/i.test(fit) ? 'Hoodie' : `${fit} tee`} · ${gsm} GSM ${fab} · ${neck}, ${sleeve} · ${r.colour || 'Colour'} · ${z}`, specs: sp, hsn: r.hsn, unit: 'pcs', qty: qy, rate: r.rate, gst_rate: r.gst_rate, disc_pct: r.disc_pct, colour: r.colour, colour_hex: r.hex, size: z, fit: /^regular/i.test(fit) ? 'regular' : 'oversized' });
        }));
      } else {
        rows.forEach((r) => {
          const prodName = r.product_id ? (products.find(([id]) => id === Number(r.product_id)) || [])[1] : '';
          let d = r.description;
          if (type === 'dtf') d = `DTF transfer · ${r.design || prodName || 'Design'} · ${r.size === 'Custom' ? `${r.custom || ''} in` : r.size} · ${r.placement} · ${r.finish}`;
          if (type === 'embroidery') d = `Embroidery · ${r.design || 'Design'} · ${r.placement}${r.size ? ` · ${r.size} in` : ''}${r.stitches ? ` · ${r.stitches} stitches` : ''}${r.threads ? ` · ${r.threads}` : ''}`;
          if (type === 'patchwork') d = `${r.ptype} patch · ${r.design || 'Design'}${r.size ? ` · ${r.size} in` : ''} · ${r.backing} · ${r.border}${r.colours ? ` · ${r.colours}` : ''}`;
          const specs = Object.fromEntries(Object.entries(r).filter(([k]) => !['description', 'qty', 'rate', 'gst_rate', 'disc_pct', 'hsn', 'unit'].includes(k)));
          out.push({ description: d, specs, hsn: r.hsn, unit: r.unit || 'pcs', qty: r.qty, rate: r.rate, gst_rate: r.gst_rate, disc_pct: r.disc_pct, product_id: r.product_id || null });
        });
      }
      return out;
    };
    const vendor = () => refs.vendors.find((v) => v.id === Number(body.querySelector('#poVendor').value));
    const totals = () => {
      const t = poTotals(lines().map((l) => ({ ...l, gst_rate: l.gst_rate ?? T.gst })), vendor(), body.querySelector('#poFr').value);
      const pcs = lines().reduce((s, l) => s + (Number(l.qty) || 0), 0);
      body.querySelector('#poTot').innerHTML = `
        <div class="set-row"><span class="muted">${pcs} ${type === 'other' ? 'units' : 'pieces'} · subtotal</span><span>${esc(inr(t.sub))}</span></div>
        ${t.disc ? `<div class="set-row"><span class="muted">Discount</span><span class="neg">− ${esc(inr(t.disc))}</span></div>` : ''}
        <div class="set-row"><span class="muted">Taxable value</span><span>${esc(inr(t.taxable))}</span></div>
        ${t.freight ? `<div class="set-row"><span class="muted">Freight</span><span>${esc(inr(t.freight))}</span></div>` : ''}
        ${t.mode === 'cgst_sgst' ? `<div class="set-row"><span class="muted">CGST</span><span>${esc(inr(t.cgst))}</span></div><div class="set-row"><span class="muted">SGST</span><span>${esc(inr(t.sgst))}</span></div>` : ''}
        ${t.mode === 'igst' ? `<div class="set-row"><span class="muted">IGST</span><span>${esc(inr(t.igst))}</span></div>` : ''}
        ${Math.abs(t.round) >= 0.01 ? `<div class="set-row"><span class="muted">Round off</span><span>${esc(inr(t.round))}</span></div>` : ''}
        <div class="po-grand"><span>Grand total</span><b>${esc(inr(t.grand))}</b></div>
        <div class="muted">${esc(rupeesInWords(t.grand))}</div>`;
      const v = vendor();
      body.querySelector('#poGst').innerHTML = v ? `<span class="pill ${t.mode === 'none' ? 'pending' : 'confirmed'}">${esc(taxModeText(t.mode, v))}</span> <span class="muted">${v.gstin ? esc(v.gstin) : ''}</span>` : '';
    };
    const draw = () => {
      box.innerHTML = rows.map(rowHtml).join('');
      box.querySelectorAll('input, select').forEach((el) => { el.addEventListener('input', totals); el.addEventListener('change', totals); });
      box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => { read(); rows.splice(Number(b.dataset.del), 1); draw(); }; });
      // garments: GST % follows the rate (low slab up to the threshold)
      if (grid) box.querySelectorAll('.po-row [data-f="colour"]').forEach((inp) => {
        inp.addEventListener('change', () => { const hx = VISIT_COLOURS[inp.value.trim()]; if (hx) inp.closest('.po-row').querySelector('[data-f="hex"]').value = hx; });
      });
      if (grid) box.querySelectorAll('.po-row [data-f="rate"]').forEach((inp) => {
        inp.addEventListener('change', () => { const g = inp.closest('.po-row').querySelector('[data-f="gst_rate"]'); if (Number(inp.value) > 0) g.value = String(Number(inp.value) > gstHigh ? (state.settings.gst_rate_high ?? 18) : (state.settings.gst_rate_low ?? 5)); totals(); });
      });
      if (type === 'dtf') box.querySelectorAll('[data-f="product_id"]').forEach((sel) => {
        sel.addEventListener('change', () => { const d = sel.closest('.po-row').querySelector('[data-f="design"]'); if (sel.value && !d.value) d.value = sel.options[sel.selectedIndex].text; });
      });
      totals();
    };
    draw();
    body.querySelector('#poAdd').onclick = () => { read(); const last = rows[rows.length - 1] || {}; rows.push(grid ? { colour: '', hex: '#ffffff', rate: last.rate, gst_rate: last.gst_rate, sizes: {} } : { qty: '', rate: '', gst_rate: last.gst_rate, hsn: last.hsn }); draw(); };
    ['#poVendor', '#poFr', '#sFab', '#sGsm', '#sFit', '#sNeck', '#sSleeve'].forEach((s) => { const el = body.querySelector(s); if (el) { el.addEventListener('change', totals); el.addEventListener('input', totals); } });
    body.querySelector('#tAll').onclick = () => body.querySelectorAll('[data-term]').forEach((c) => { c.checked = true; });
    body.querySelector('#tNone').onclick = () => body.querySelectorAll('[data-term]').forEach((c) => { c.checked = false; });
    body.querySelector('#poNewV').onclick = () => {
      const keep = { rows: JSON.parse(JSON.stringify((read(), rows))) };
      vendorForm(null, async (r) => { const nr = await poLoadRefs(); rows = keep.rows; poForm(type, Object.assign({}, existing || {}, collect(), { vendor_id: r.id, items: null, _rows: rows }), nr, done); }, { category: type });
    };
    const collect = () => ({
      id: existing && existing.id ? existing.id : null, po_type: type, vendor_id: body.querySelector('#poVendor').value,
      delivery_date: body.querySelector('#poDel').value || null, quotation_ref: body.querySelector('#poQuote').value, ship_to: body.querySelector('#poShip').value,
      freight: Number(body.querySelector('#poFr').value) || 0, advance_pct: Number(body.querySelector('#poAdv').value) || 0, payment_terms: body.querySelector('#poPay').value,
      notes: body.querySelector('#poNotes').value, copied_from: ex.copied_from || null,
      terms: [...[...body.querySelectorAll('[data-term]')].filter((c) => c.checked).map((c) => c.dataset.term), ...body.querySelector('#poCustom').value.split('\n').map((s) => s.trim()).filter(Boolean)],
    });
    if (ex._rows) { rows = ex._rows; draw(); }
    const save = async (send, btn) => {
      btn.disabled = true;
      try {
        const p = collect();
        p.items = lines().map((l) => ({ ...l, gst_rate: Number(l.gst_rate ?? T.gst), disc_pct: Number(l.disc_pct) || 0, qty: Number(l.qty), rate: Number(l.rate) }));
        if (!p.vendor_id) throw new Error('Choose the vendor.');
        if (!p.items.length) throw new Error(grid ? 'Enter pieces for at least one size.' : 'Add at least one item.');
        const r = await q(sb.rpc('save_po', { p }));
        let st = 'draft';
        if (send) st = await q(sb.rpc('submit_po', { p_id: r.id }));
        closePanel();
        toast(send ? (st === 'approved' ? `${r.po_no} approved` : `${r.po_no} sent to partners for approval`) : `${r.po_no} saved as draft`);
        if (send) C.chime();
        done(); setTimeout(() => openPo(r.id, done), 300);
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
    body.querySelector('#poDraft').onclick = (e) => save(false, e.currentTarget);
    body.querySelector('#poSend').onclick = (e) => save(true, e.currentTarget);
  }

  // ---------------- the A4 designer page
  function poPaperHtml(po, opts = {}) {
    const b = biz();
    const v = po.vendor || {};
    const items = po.items || [];
    const mode = po.tax_mode;
    const garment = po.po_type === 'garment';
    const G = garment ? gNorm(po.tech, items) : null;
    const stamp = garment
      ? { draft: 'DRAFT – NOT VALID', pending: 'NOT VALID – AWAITING 4 SIGNATURES', rejected: 'REJECTED', cancelled: 'CANCELLED' }[po.status]
      : { draft: 'DRAFT', pending: 'AWAITING APPROVAL', rejected: 'REJECTED', cancelled: 'CANCELLED' }[po.status];
    const approvers = (po.votes || []).filter((x) => x.decision === 'approve');
    const hsn = {};
    items.forEach((i) => { const k = `${i.hsn || '—'}|${i.gst_rate}`; const h = hsn[k] || (hsn[k] = { hsn: i.hsn || '—', rate: Number(i.gst_rate), taxable: 0, tax: 0 }); h.taxable += Number(i.taxable); h.tax += Number(i.tax); });
    if (Number(po.freight)) { const k = `9965|${num(state.settings.po_freight_gst) ?? 18}`; const h = hsn[k] || (hsn[k] = { hsn: '9965 (freight)', rate: mode === 'none' ? 0 : num(state.settings.po_freight_gst) ?? 18, taxable: 0, tax: 0 }); h.taxable += Number(po.freight); h.tax += Number(po.freight_tax); }
    const m = (x) => Number(x || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const d = (x) => (x ? new Date(x).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
    return `<div class="zpo">
      ${stamp ? `<div class="zpo-stamp">${stamp}</div>` : ''}
      <div class="zpo-band"></div>
      <header class="zpo-head">
        <div><div class="zpo-logo"><i>S</i>INDII<span>CAT</span></div><div class="zpo-biz">${esc(b.name)}<br>${esc(b.address || '')}${b.gstin ? `<br>GSTIN ${esc(b.gstin)}` : ''} · State ${esc(stateName(myStateCode()))} (${esc(myStateCode())})
          ${state.settings.business_phone || state.settings.business_email ? `<br>${esc(state.settings.business_phone || '')} ${esc(state.settings.business_email || '')}` : ''}</div></div>
        <div class="zpo-title"><h1>Purchase Order</h1><div class="zpo-no">${esc(po.po_no)}</div><div class="zpo-type">${esc(PO_TYPES[po.po_type].label)}</div></div>
      </header>
      <div class="zpo-meta">
        <div><span>PO date</span><b>${d(po.po_date)}</b></div><div><span>Deliver by</span><b>${d(po.delivery_date)}</b></div>
        <div><span>Quotation ref</span><b>${esc(po.quotation_ref || '—')}</b></div><div><span>Tax</span><b>${mode === 'cgst_sgst' ? 'CGST + SGST' : mode === 'igst' ? 'IGST' : 'No GST'}</b></div>
      </div>
      <div class="zpo-parties">
        <div><h3>Vendor</h3><b>${esc(v.name)}</b> <em>${esc(v.code)}</em><br>${[v.address, v.city, v.pincode].filter(Boolean).map(esc).join(', ')}${v.address || v.city || v.pincode ? '<br>' : ''}
          ${v.gstin ? `GSTIN <b>${esc(v.gstin)}</b><br>` : 'Unregistered (no GSTIN)<br>'}${v.state_code ? `State ${esc(v.state || stateName(v.state_code))} (${esc(v.state_code)})` : ''}${v.pan ? ` · PAN ${esc(v.pan)}` : ''}${v.state_code || v.pan ? '<br>' : ''}
          ${esc(v.contact_person || '')} ${esc(v.phone || '')} ${esc(v.email || '')}</div>
        <div><h3>Deliver to</h3><b>${esc(b.name)}</b><br>${esc(po.ship_to || b.address || '')}<br>Place of supply: ${esc(stateName(myStateCode()))} (${esc(myStateCode())})
          ${garment && po.bill_to ? `<h3 style="margin-top:2.5mm">Bill to</h3>${esc(po.bill_to)}${b.gstin ? `<br>GSTIN ${esc(b.gstin)}` : ''}` : ''}</div>
      </div>
      ${garment ? garmentSummaryPaper(po, G) : `<table class="zpo-items"><thead><tr><th>#</th><th>Description</th><th>HSN/SAC</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Disc</th><th class="r">Taxable</th><th class="r">GST</th><th class="r">Amount</th></tr></thead>
        <tbody>${items.map((i) => `<tr><td>${i.line_no}</td><td>${esc(i.description)}</td><td>${esc(i.hsn || '')}</td><td class="r">${Number(i.qty)} ${esc(i.unit)}</td><td class="r">${m(i.rate)}</td>
          <td class="r">${Number(i.disc_pct) ? `${Number(i.disc_pct)}%` : '—'}</td><td class="r">${m(i.taxable)}</td><td class="r">${Number(i.gst_rate)}%</td><td class="r">${m(i.total)}</td></tr>`).join('')}</tbody></table>`}
      <div class="zpo-sums">
        <table class="zpo-hsn"><thead><tr><th>HSN/SAC</th><th class="r">Taxable</th>${mode === 'igst' ? '<th class="r">IGST</th>' : mode === 'cgst_sgst' ? '<th class="r">CGST</th><th class="r">SGST</th>' : ''}<th class="r">Tax</th></tr></thead>
          <tbody>${Object.values(hsn).map((h) => `<tr><td>${esc(h.hsn)}</td><td class="r">${m(h.taxable)}</td>${mode === 'igst' ? `<td class="r">${h.rate}%</td>` : mode === 'cgst_sgst' ? `<td class="r">${h.rate / 2}%</td><td class="r">${h.rate / 2}%</td>` : ''}<td class="r">${m(h.tax)}</td></tr>`).join('')}</tbody></table>
        <div class="zpo-total">
          <div><span>Subtotal</span><b>${m(po.subtotal)}</b></div>
          ${Number(po.discount) ? `<div><span>Discount</span><b>− ${m(po.discount)}</b></div>` : ''}
          <div><span>Taxable value</span><b>${m(po.taxable)}</b></div>
          ${Number(po.freight) ? `<div><span>Freight</span><b>${m(po.freight)}</b></div>` : ''}
          ${mode === 'cgst_sgst' ? `<div><span>CGST</span><b>${m(po.cgst)}</b></div><div><span>SGST</span><b>${m(po.sgst)}</b></div>` : ''}
          ${mode === 'igst' ? `<div><span>IGST</span><b>${m(po.igst)}</b></div>` : ''}
          ${Number(po.round_off) ? `<div><span>Round off</span><b>${m(po.round_off)}</b></div>` : ''}
          <div class="zpo-grand"><span>Grand total</span><b>₹ ${m(po.grand_total)}</b></div>
        </div>
      </div>
      <div class="zpo-words">${esc(rupeesInWords(po.grand_total))}</div>
      <div class="zpo-pay"><div><span>Payment terms</span><b>${esc(po.payment_terms || 'As agreed')}</b></div>${Number(po.advance_pct) ? `<div><span>Advance</span><b>${Number(po.advance_pct)}% · ₹ ${m(po.grand_total * po.advance_pct / 100)}</b></div>` : ''}
        ${v.bank_account || v.upi ? `<div><span>Pay to</span><b>${esc(v.bank_name || '')} ${esc(v.bank_account || '')} ${esc(v.ifsc || '')}${v.upi ? ` · UPI ${esc(v.upi)}` : ''}</b></div>` : ''}</div>
      ${po.notes ? `<div class="zpo-note"><b>Note:</b> ${esc(po.notes)}</div>` : ''}
      ${garment && !opts.short ? garmentCommonPaper(po, G.common) + garmentItemsPaper(po, G) : ''}
      ${garment && opts.short ? '<div class="zpo-note"><b>Short copy.</b> The full PO with every item\'s spec, the common details and the size charts is the one sent to the vendor.</div>' : ''}
      <div class="zpo-terms"><h3>Terms and conditions</h3><ol>${(po.terms || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>
      ${garment ? garmentSignPaper(po, d) : ''}
      <div class="zpo-sign"${garment ? ' style="display:none"' : ''}>
        <div><span>Prepared by</span><b>${esc(po.created_by_name)}</b><small>${d(po.created_at)}</small></div>
        <div class="zpo-appr"><span>Approved by</span><b>${approvers.length ? approvers.map((x) => esc(x.name)).join(', ') : '—'}</b><small>${po.approved_at ? d(po.approved_at) : ''}</small></div>
        <div><span>Vendor acceptance</span><b>&nbsp;</b><small>Sign, stamp and date</small></div>
      </div>
      <footer class="zpo-foot">This is a computer-generated purchase order from the SINDIICAT team app. Please quote ${esc(po.po_no)} on your invoice.</footer>
    </div>`;
  }
  // ---------------- garment PO on A4: one summary line per item, common details once, one box per item, each size chart once
  const gLineItem = (l, n) => Math.min(Number((l.specs || {}).item) || 0, n - 1);
  function garmentSummaryPaper(po, G) {
    const m = (x) => Number(x || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const lines = po.items || [];
    const rows = G.items.map((it, k) => {
      const ls = lines.filter((l) => gLineItem(l, G.items.length) === k);
      const rates = [...new Set(ls.map((l) => Number(l.rate)))].sort((a, b) => a - b);
      const gst = [...new Set(ls.map((l) => Number(l.gst_rate)))];
      const cols = [...new Set(ls.map((l) => l.colour).filter(Boolean))];
      return `<tr><td>${k + 1}</td><td><b>${esc(gName(it))}</b><small>${it.code ? `${esc(it.code)} · ` : ''}${esc(gProdLabel(it.product))}</small></td>
        <td>${esc([it.gsm ? `${it.gsm} GSM` : '', it.material, it.knit].filter(Boolean).join(', '))}${(it.prints || []).length ? `<small>${esc(it.prints.map((p) => `${p.type.replace(/ ·.*/, '')} ${p.place.toLowerCase()}`).join(', '))}</small>` : ''}</td>
        <td>${esc(cols.join(', '))}</td><td class="r">${ls.reduce((t, l) => t + Number(l.qty), 0)}</td>
        <td class="r">${rates.length > 1 ? `${m(rates[0])}–${m(rates[rates.length - 1])}` : m(rates[0])}</td><td class="r">${gst.join('/')}%</td>
        <td class="r">${m(ls.reduce((t, l) => t + Number(l.taxable), 0))}</td></tr>`;
    });
    return `<table class="zpo-items zg-sum"><thead><tr><th>#</th><th>Item</th><th>Fabric</th><th>Colours</th><th class="r">Pcs</th><th class="r">Rate</th><th class="r">GST</th><th class="r">Taxable</th></tr></thead>
      <tbody>${rows.join('')}<tr class="zg-sumtot"><td></td><td colspan="3"><b>${G.items.length} item${G.items.length === 1 ? '' : 's'}</b></td><td class="r"><b>${lines.reduce((t, l) => t + Number(l.qty), 0)}</b></td><td></td><td></td><td class="r"><b>${m(po.taxable)}</b></td></tr></tbody></table>`;
  }
  function garmentCommonPaper(po, g) {
    const yes = (x) => (x ? 'Yes' : 'No');
    const row = (k, v) => (v === '' || v == null ? '' : `<tr><th>${esc(k)}</th><td>${esc(String(v))}</td></tr>`);
    const block = (title, rows) => `<div class="zg-block"><h3>${esc(title)}</h3><table class="zg-kv"><tbody>${rows.join('')}</tbody></table></div>`;
    return `<div class="zpo-g zg-common"><h2 class="zg-title">Same for every item</h2>
      <div class="zg-two">
        ${block('Labels and tags', [row('Wash care label', g.wash_label ? `Yes · ${g.wash_label_pos || ''}` : 'No'), row('Neck label', g.neck_label), row('Back brand logo', g.back_logo === 'None' ? 'None' : `${g.back_logo}${g.back_logo_size ? ` · ${g.back_logo_size}` : ''}`),
          row('Size tag next to wash care', yes(g.size_tag)), row('Hang tag', yes(g.hang_tag)), row('Barcode / QR sticker', yes(g.barcode)), row('Instructions', g.label_note)])}
        ${block('Packing', [row('Folding', g.fold), row('Polybag', g.polybag), row('Pieces per carton', g.per_carton), row('Carton marking', g.carton_mark), row('Packaging terms', g.pack_note)])}
      </div>
      <div class="zg-two">
        ${block('Sample and quality', [row('Sample before bulk', g.sample ? `Yes · ${g.sample_type}` : 'No'), row('Sample pieces', g.sample ? g.sample_qty : ''), row('Sample needed by', g.sample && g.sample_by ? day(g.sample_by) : ''),
          row('Bulk cutting', g.no_cut ? 'Only after our written sample approval' : 'As agreed'), row('Max shrinkage', g.shrink ? `${g.shrink}%` : ''), row('Colour fastness', 'Must not bleed or fade in wash'),
          row('Inspection (AQL)', g.aql), row('Extra pieces for rejects', Number(g.extra) ? `${g.extra}%` : ''), row('Late delivery penalty', g.penalty ? `${g.penalty}% of PO value per week` : '')])}
        ${block('Transport and dispatch', [row('Deliver by', po.delivery_date ? day(po.delivery_date) : ''), row('Transport', g.transport), row('Transporter', g.transporter), row('Freight paid by', g.freight_by),
          row('Part deliveries', g.partial), row('GST bill required', yes(g.gst_bill)), row('Documents with goods', (g.docs || []).join(', ')), row('Dispatch terms', g.dispatch_note)])}
      </div></div>`;
  }
  const gChartKey = (c) => (c.id ? `id${c.id}` : `${c.name}|${JSON.stringify(c.measure)}`);
  function garmentItemsPaper(po, G) {
    const m = (x) => Number(x || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const lines = po.items || [];
    const chartNo = {}; let cn = 0;
    G.items.forEach((it) => { if (it.chart && Object.keys(it.chart.measure || {}).length) { const k = gChartKey(it.chart); if (!chartNo[k]) chartNo[k] = ++cn; } });
    const boxes = G.items.map((it, k) => {
      const ls = lines.filter((l) => gLineItem(l, G.items.length) === k);
      const sizes = G_SIZES.filter((z) => ls.some((l) => l.size === z));
      const cols = [...new Map(ls.map((l) => [`${l.colour}|${(l.specs || {}).pantone || ''}`, l])).values()];
      const pcs = ls.reduce((t, l) => t + Number(l.qty), 0);
      const hood = it.product === 'hoodie';
      const sp = (label, v) => (v ? `<span><em>${esc(label)}</em> ${esc(v)}</span>` : '');
      return `<div class="zg-item">
        <div class="zg-ih"><b>Item ${k + 1} · ${esc(gName(it))}</b><span>${it.code ? `${esc(it.code)} · ` : ''}${esc(gProdLabel(it.product))} · ${pcs} pcs · ₹ ${m(ls.reduce((t, l) => t + Number(l.taxable), 0))} + GST</span></div>
        <div class="zg-spec">
          ${sp('Fabric', [it.material, it.knit, it.gsm ? `${it.gsm} GSM` : '', it.yarn].filter(Boolean).join(', '))}
          ${sp('Wash', (it.washes || []).join(', ') || 'None')}
          ${sp('Stitching', [it.stitch, it.thread_on || it.thread ? `${it.thread} thread` : '', it.tape ? 'shoulder taping' : ''].filter(Boolean).join(', '))}
          ${sp('Construction', [it.neck, it.rib && !hood ? `rib ${it.rib} cm` : '', it.side, it.hem].filter(Boolean).join(', '))}
          ${hood ? sp('Hood', [it.hood, it.draw, it.eyelet, it.pocket, it.cuff].filter(Boolean).join(', ')) : ''}
          ${sp('Instructions', it.stitch_note)}
          ${sp('Printing', (it.prints || []).map((p) => [p.type, p.place, p.size ? `${p.size} in` : '', p.colours, p.art].filter(Boolean).join(' · ')).join(' | ') || 'None (plain)')}
          ${sp('Size chart', it.chart && Object.keys(it.chart.measure || {}).length ? `${it.chart.name || 'Size chart'} (chart ${chartNo[gChartKey(it.chart)]} below)` : 'As per approved sample')}
          ${Number(it.plus_extra) ? sp('3XL and bigger', `₹${it.plus_extra} extra per piece (in the rates)`) : ''}
        </div>
        <table class="zg-grid"><thead><tr><th>Colour</th>${sizes.map((z) => `<th>${z}</th>`).join('')}<th>Total</th><th>Rate ₹</th></tr></thead><tbody>
          ${cols.map((c) => { const per = sizes.map((z) => ls.filter((l) => l.colour === c.colour && (l.specs || {}).pantone === (c.specs || {}).pantone && l.size === z).reduce((t, l) => t + Number(l.qty), 0));
            const rs = [...new Set(ls.filter((l) => l.colour === c.colour).map((l) => Number((l.specs || {}).base_rate ?? l.rate)))];
            return `<tr><td><i class="zg-sw" style="background:${esc(c.colour_hex || '#ccc')}"></i>${esc(c.colour || '')}${c.specs && c.specs.pantone ? ` <small>${esc(c.specs.pantone)}</small>` : ''}</td>${per.map((n) => `<td>${n || '—'}</td>`).join('')}<td><b>${per.reduce((a, b) => a + b, 0)}</b></td><td>${rs.map(m).join('/')}</td></tr>`; }).join('')}
          ${cols.length > 1 ? `<tr class="zg-tot"><td>Total</td>${sizes.map((z) => `<td>${ls.filter((l) => l.size === z).reduce((t, l) => t + Number(l.qty), 0)}</td>`).join('')}<td><b>${pcs}</b></td><td></td></tr>` : ''}
        </tbody></table>
        ${it.note ? `<div class="zg-diff"><b>Only for this item:</b> ${esc(it.note)}</div>` : ''}
      </div>`;
    });
    // each size chart once, with the items that use it
    const charts = {};
    G.items.forEach((it, k) => { if (it.chart && Object.keys(it.chart.measure || {}).length) { const key = gChartKey(it.chart); (charts[key] = charts[key] || { c: it.chart, prod: it.product, items: [] }).items.push(k + 1); } });
    const chartHtml = Object.entries(charts).map(([key, { c, prod, items }]) => {
      const sizes = G_SIZES.filter((z) => Object.keys((c.measure || {})[z] || {}).length);
      const pts = gChartPoints(prod).filter((pt) => sizes.some((z) => (c.measure[z] || {})[pt]));
      return `<div class="zg-block zg-chart"><h3>Size chart ${chartNo[key]} · ${esc(c.name || 'Size chart')} (${esc(c.unit || 'inch')}${c.tol ? `, tolerance ± ${esc(c.tol)}` : ''}) · items ${items.join(', ')}</h3>
        <table class="zg-grid"><thead><tr><th>Measure</th>${sizes.map((z) => `<th>${z}</th>`).join('')}</tr></thead><tbody>
        ${pts.map((pt) => `<tr><td>${esc(pt)}</td>${sizes.map((z) => `<td>${esc((c.measure[z] || {})[pt] || '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }).join('');
    return `<div class="zpo-g"><h2 class="zg-title">Item details · ${G.items.length} item${G.items.length === 1 ? '' : 's'}</h2>${boxes.join('')}</div>
      ${chartHtml ? `<div class="zpo-g"><h2 class="zg-title">Size charts</h2>${chartHtml}<p class="zg-note">Length is measured from the highest point of the shoulder (HPS). Garment chest is measured flat, 1 inch below the armhole.</p></div>` : ''}`;
  }
  // 4 partner signatures: the PO is valid only when all four have approved it
  function garmentSignPaper(po, d) {
    const partners = (state.members || []).filter((m) => m.role === 'partner' && m.active !== false);
    const votes = po.votes || [];
    const tm = (x) => new Date(x).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    const all = partners.length && partners.every((m) => votes.some((v) => v.name === m.name && v.decision === 'approve'));
    return `<div class="zg-signs">
      <h3>${all ? 'Signed by all partners · this PO is valid' : 'Partner signatures · valid only when all four have signed'}</h3>
      <div class="zg-sgrid">${partners.map((m) => { const v = votes.find((x) => x.name === m.name);
        return `<div class="${v && v.decision === 'approve' ? 'ok' : ''}"><span>${esc(m.name)}</span>${v && v.decision === 'approve'
          ? `<b>Digitally signed</b><small>${esc(tm(v.at))}${v.note === 'Raised this request' ? ' · made this PO' : ''}</small>`
          : v && v.decision === 'reject' ? '<b>Rejected</b>' : '<b class="pend">Not signed yet</b>'}</div>`; }).join('')}</div>
      <div class="zg-vendor"><div><span>Prepared by</span><b>${esc(po.created_by_name)}</b><small>${d(po.created_at)}</small></div>
        <div><span>Vendor acceptance</span><b>&nbsp;</b><small>Sign, stamp and date, and send a copy back</small></div></div>
    </div>`;
  }
  const PO_CSS = `
    .zpo{position:relative;width:210mm;min-height:297mm;box-sizing:border-box;padding:12mm 13mm 14mm;background:#fff;color:#06080A;font-family:-apple-system,'Inter Tight',Segoe UI,system-ui,sans-serif;font-size:9.6pt;line-height:1.4;overflow:hidden}
    .zpo *{box-sizing:border-box}
    .zpo-band{position:absolute;left:0;right:0;top:0;height:6mm;background:linear-gradient(110deg,#06080A,#7FA300 55%,#ffa53a)}
    .zpo-stamp{position:absolute;top:118mm;left:50%;transform:translateX(-50%) rotate(-24deg);font-weight:900;font-size:46pt;letter-spacing:4px;color:rgba(255,79,154,.11);border:6px solid rgba(255,79,154,.13);padding:4mm 10mm;border-radius:6mm;white-space:nowrap;pointer-events:none}
    .zpo-head{display:flex;justify-content:space-between;gap:10mm;margin-top:4mm;padding-bottom:5mm;border-bottom:1.5px solid #ece6ff}
    .zpo-logo{font-family:Unbounded,system-ui,sans-serif;font-weight:800;font-size:22pt;letter-spacing:-1px;color:#06080A}
    .zpo-logo i{font-style:normal;color:#06080A}.zpo-logo span{color:#7FA300}
    .zpo-biz{font-size:8.6pt;color:#5d5675;margin-top:2mm;max-width:95mm}
    .zpo-title{text-align:right}.zpo-title h1{margin:0;font-size:17pt;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#06080A}
    .zpo-no{display:inline-block;margin-top:2mm;padding:1.5mm 4mm;border-radius:99px;background:#f1edff;color:#5b3fe0;font-weight:800;font-size:10.5pt;letter-spacing:.5px}
    .zpo-type{margin-top:1.5mm;font-size:8.6pt;color:#736c8c;font-weight:700;text-transform:uppercase;letter-spacing:1px}
    .zpo-meta{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm;margin:5mm 0}
    .zpo-meta div{background:#f7f4ff;border-radius:3mm;padding:2.5mm 3mm}.zpo-meta span,.zpo-pay span,.zpo-sign span{display:block;font-size:7.4pt;color:#8a83a3;text-transform:uppercase;letter-spacing:.8px;font-weight:700}
    .zpo-meta b{font-size:9.6pt}
    .zpo-parties{display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin-bottom:5mm}
    .zpo-parties>div{border:1px solid #ece6ff;border-radius:3mm;padding:3mm 4mm;font-size:8.8pt}
    .zpo-parties h3,.zpo-terms h3{margin:0 0 1.5mm;font-size:7.6pt;text-transform:uppercase;letter-spacing:1.2px;color:#06080A}
    .zpo-parties em{font-style:normal;font-size:7.6pt;font-weight:800;color:#5b3fe0;background:#f1edff;border-radius:99px;padding:.5mm 2mm;margin-left:1mm}
    .zpo table{width:100%;border-collapse:collapse}
    .zpo-items th{background:#06080A;color:#fff;font-size:7.6pt;text-transform:uppercase;letter-spacing:.6px;padding:2.2mm 1.6mm;text-align:left}
    .zpo-items th:first-child{border-radius:2mm 0 0 2mm}.zpo-items th:last-child{border-radius:0 2mm 2mm 0}
    .zpo-items td{padding:2.2mm 1.6mm;border-bottom:1px solid #f0ecfa;vertical-align:top;font-size:8.6pt}
    .zpo-items tr:nth-child(even) td{background:#fbfaff}
    .zpo .r{text-align:right;white-space:nowrap}
    .zpo-sums{display:grid;grid-template-columns:1.15fr 1fr;gap:5mm;margin-top:4mm;align-items:start}
    .zpo-hsn th{font-size:7.2pt;color:#8a83a3;text-transform:uppercase;text-align:left;padding:1.5mm;border-bottom:1px solid #ece6ff}.zpo-hsn td{font-size:8.2pt;padding:1.5mm;border-bottom:1px solid #f4f1fc}
    .zpo-total{border-radius:3mm;background:#f7f4ff;padding:3mm 4mm}
    .zpo-total div{display:flex;justify-content:space-between;padding:.8mm 0;font-size:9pt}.zpo-total span{color:#5d5675}
    .zpo-total .zpo-grand{margin-top:2mm;padding:2.5mm 3mm;border-radius:2.5mm;background:linear-gradient(110deg,#06080A,#7FA300);color:#fff;font-size:11.5pt}.zpo-total .zpo-grand span{color:#fff;font-weight:700}
    .zpo-words{margin-top:3mm;font-weight:700;font-size:9pt;color:#5b3fe0}
    .zpo-pay{display:flex;flex-wrap:wrap;gap:3mm 8mm;margin-top:3mm;padding:3mm 4mm;border:1px dashed #d9d0fb;border-radius:3mm;font-size:9pt}
    .zpo-note{margin-top:3mm;font-size:8.8pt}
    .zpo-terms{margin-top:4mm}.zpo-terms ol{margin:0;padding-left:5mm;font-size:8pt;color:#3d355a;columns:1}.zpo-terms li{margin-bottom:.8mm;break-inside:avoid}
    .zpo-sign{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm;margin-top:9mm}
    .zpo-sign div{border-top:1.5px solid #06080A;padding-top:2mm;font-size:8.8pt}.zpo-sign small{display:block;color:#8a83a3}
    .zpo-appr b{color:#0b8f63}
    .zpo-foot{position:absolute;left:13mm;right:13mm;bottom:6mm;font-size:7.2pt;color:#a8a1bd;text-align:center;border-top:1px solid #f0ecfa;padding-top:2mm}
    .zpo-items tr,.zpo-sums,.zpo-pay,.zpo-sign,.zpo-terms li{break-inside:avoid;page-break-inside:avoid}
    @page{size:A4;margin:0}@media print{body{margin:0}.zpo{min-height:296mm}}
    .zpo-g{margin-top:5mm}.zg-title{margin:0 0 3mm;font-size:11.5pt;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:#06080A;border-top:1.5px solid #ece6ff;padding-top:4mm}
    .zg-block{margin-bottom:3.5mm;break-inside:avoid}.zg-block h3,.zg-signs h3{margin:0 0 1.5mm;font-size:7.6pt;text-transform:uppercase;letter-spacing:1.2px;color:#06080A}
    .zg-two{display:grid;grid-template-columns:1fr 1fr;gap:4mm}
    .zg-kv{width:100%;border-collapse:collapse;font-size:8.3pt}.zg-kv th{text-align:left;font-weight:600;color:#736c8c;padding:1mm 2mm 1mm 0;width:38%;vertical-align:top}.zg-kv td{padding:1mm 0;border-bottom:1px solid #f0ecfa;vertical-align:top}
    .zg-grid{width:100%;border-collapse:collapse;font-size:8.2pt}.zg-grid th{background:#f7f4ff;font-size:7.4pt;text-transform:uppercase;letter-spacing:.6px;padding:1.4mm 1.6mm;text-align:center}
    .zg-grid th:first-child,.zg-grid td:first-child{text-align:left}.zg-grid td{padding:1.3mm 1.6mm;border-bottom:1px solid #f0ecfa;text-align:center}.zg-grid small{color:#8a83a3}
    .zg-grid .zg-tot td{font-weight:800;border-top:1.5px solid #06080A}.zg-sw{display:inline-block;width:3mm;height:3mm;border-radius:1mm;border:1px solid #ccc;margin-right:1.5mm;vertical-align:-.4mm}
    .zg-note{margin:1.2mm 0 0;font-size:7.8pt;color:#5d5675}
    .zg-signs{margin-top:7mm;break-inside:avoid}.zg-sgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm}
    .zg-sgrid div{border:1.5px solid #e6e0f7;border-radius:3mm;padding:2.5mm;min-height:19mm}.zg-sgrid div.ok{border-color:#7FA300;background:#f6fbe6}
    .zg-sgrid span,.zg-vendor span{display:block;font-size:7.4pt;color:#8a83a3;text-transform:uppercase;letter-spacing:.8px;font-weight:700}.zg-sgrid b{display:block;font-size:9pt;margin-top:1mm}.zg-sgrid b.pend{color:#c2410c}
    .zg-sgrid small,.zg-vendor small{display:block;color:#8a83a3;font-size:7.4pt}
    .zg-vendor{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-top:6mm}.zg-vendor div{border-top:1.5px solid #06080A;padding-top:2mm;font-size:8.8pt}
    .zg-sum td small{display:block;color:#8a83a3;font-size:7.4pt}.zg-sum .zg-sumtot td{border-top:1.5px solid #06080A;background:#fff}
    .zg-item{border:1px solid #e6e0f7;border-radius:3mm;padding:2.6mm 3mm;margin-bottom:3mm;break-inside:avoid}
    .zg-ih{display:flex;justify-content:space-between;gap:4mm;align-items:baseline;margin-bottom:1.5mm}.zg-ih b{font-size:10pt}.zg-ih span{font-size:8pt;color:#5d5675;text-align:right}
    .zg-spec{font-size:7.9pt;line-height:1.45;margin-bottom:1.8mm;color:#2a2440}.zg-spec span{margin-right:3mm;display:inline}.zg-spec em{font-style:normal;font-weight:800;color:#06080A;text-transform:uppercase;font-size:6.8pt;letter-spacing:.6px;margin-right:1mm}
    .zg-item .zg-grid td,.zg-item .zg-grid th{padding:1mm 1.4mm}
    .zg-diff{margin-top:1.5mm;font-size:7.9pt;background:#fff8e6;border-radius:2mm;padding:1.2mm 2mm}
`;

  function poPrint(po, opts = {}) {
    const w = window.open('', '_blank');
    if (!w) return toast('Allow pop-ups to print', true);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(po.po_no)}</title><style>body{margin:0;background:#eee}${PO_CSS}</style></head>
      <body>${poPaperHtml(po, opts)}<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
    w.document.close();
  }
  async function poPdfBlob(po, opts = {}) {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1';
    host.innerHTML = `<style>${PO_CSS}</style>${poPaperHtml(po, opts)}`;
    document.body.appendChild(host);
    try {
      // push any block that would be cut by a page edge onto the next page
      const root = host.querySelector('.zpo'); const PH = 1123; const TOPGAP = 45;
      const blocks = [...root.querySelectorAll('.zpo-items tbody tr, .zpo-sums, .zpo-words, .zpo-pay, .zpo-note, .zg-title, .zpo-g > .zg-block, .zg-two, .zg-item, .zg-signs, .zpo-terms h3, .zpo-terms li, .zpo-sign')];
      for (const el of blocks) {
        const r0 = root.getBoundingClientRect().top; const r = el.getBoundingClientRect();
        const top = r.top - r0; const bottom = r.bottom - r0;
        const edge = Math.ceil((top + 1) / PH) * PH - 40;      // keep 40px clear at the foot of each page
        if (bottom > edge && top < edge + 40) {
          const gap = Math.ceil(edge + 40 - top) + TOPGAP;
          if (el.tagName === 'TR') { const sp = document.createElement('tr'); sp.innerHTML = `<td colspan="9" style="height:${gap}px;padding:0;border:0;background:#fff"></td>`; el.before(sp); }
          else el.style.marginTop = `${(parseFloat(getComputedStyle(el).marginTop) || 0) + gap}px`;
        }
      }
      root.style.minHeight = `${Math.ceil(root.scrollHeight / PH) * PH}px`;
      const canvas = await window.html2canvas(root, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      const slice = Math.round(canvas.width * 297 / 210);
      const pages = Math.max(1, Math.round(canvas.height / slice));
      for (let i = 0; i < pages; i++) {
        const c = document.createElement('canvas'); c.width = canvas.width; c.height = slice;
        const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
        cx.drawImage(canvas, 0, i * slice, canvas.width, slice, 0, 0, canvas.width, slice);
        if (i) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
      }
      return pdf.output('blob');
    } finally { host.remove(); }
  }
  async function poPdfLink(po, opts = {}) {
    const blob = await poPdfBlob(po, opts);
    const path = `${state.session.user.id}/po/${po.po_no.replace(/[^A-Za-z0-9-]/g, '_')}-${Date.now()}.pdf`;
    const { error } = await sb.storage.from('proofs').upload(path, blob, { contentType: 'application/pdf', upsert: false });
    if (error) throw error;
    const { data, error: e2 } = await sb.storage.from('proofs').createSignedUrl(path, 60 * 60 * 24 * 7);
    if (e2) throw e2;
    return data.signedUrl;
  }

  // ---------------- one PO: preview, approvals, next steps
  async function openPo(id, done = () => {}) {
    let po;
    try { po = (await q(sb.from('po_board').select('*').eq('id', id)))[0]; } catch (e) { return toast(errText(e), true); }
    if (!po) return toast('PO not found', true);
    if (!gstStates.length) await poLoadRefs().catch(() => {});
    const [lab, cls] = PO_STATUS[po.status] || [po.status, ''];
    const mine = po.created_by === state.me.id;
    const voted = (po.votes || []).some((v) => v.name === state.me.name);
    const waiting = po.status === 'pending' ? partners().filter((p) => !(po.votes || []).some((v) => v.name === p.name)) : [];
    const editable = ['draft', 'rejected'].includes(po.status) && (isPartner() || mine);
    const body = panel(`
      <div class="row" style="margin-top:14px;align-items:center"><div><h1 style="margin:0">${esc(po.po_no)}</h1><div class="muted">${esc(po.vendor.code)} · ${esc(po.vendor.name)} · ${esc(PO_TYPES[po.po_type].label)}</div></div><span class="pill ${cls}">${esc(lab)}</span></div>
      <div class="po-sheet-wrap"><div class="po-sheet"><style>${PO_CSS}</style>${poPaperHtml(po)}</div></div>
      ${po.status === 'pending' || (po.votes || []).length ? `<div class="card"><b>Approvals</b> <span class="muted">${(po.votes || []).filter((v) => v.decision === 'approve').length} of ${po.required_approvals || partners().length}</span>
        <div class="voters">${(po.votes || []).map((v) => `<span class="voter ${v.decision}">${esc(v.name)}${v.note && v.decision === 'reject' ? `: ${esc(v.note)}` : ''}</span>`).join('')}${waiting.map((p) => `<span class="voter wait">${esc(p.name)}</span>`).join('')}</div></div>` : ''}
      ${po.status === 'cancelled' && po.cancelled_note ? `<div class="card warnbox">Cancelled: ${esc(po.cancelled_note)}</div>` : ''}
      ${['sent', 'partly_received', 'received'].includes(po.status) ? `<div class="card"><b>Received</b>${(po.items || []).map((i) => `<div class="set-row"><span>${esc(i.description)}</span><span>${Number(i.received_qty)} / ${Number(i.qty)}</span></div>`).join('')}</div>` : ''}
      <div class="actions">
        ${po.status === 'pending' && isPartner() && !voted ? '<button class="btn bad" id="pRej">Reject</button><button class="btn good" id="pApp">Approve</button>' : ''}
      </div>
      <div class="actions">
        ${editable ? '<button class="btn" id="pEdit">Edit</button><button class="btn good" id="pSubmit">Send for approval</button>' : ''}
        ${['approved'].includes(po.status) ? '<button class="btn good" id="pSent">Mark sent to vendor</button>' : ''}
        ${['approved', 'sent', 'partly_received'].includes(po.status) ? '<button class="btn cyan" id="pRecv">Receive goods</button>' : ''}
      </div>
      <div class="actions">
        ${!NATIVE ? '<button class="btn small outline" id="pPrint">Print A4</button>' : ''}
        <button class="btn small outline" id="pPdf">${po.po_type === 'garment' ? 'Full PDF' : NATIVE ? 'Open PDF' : 'Download PDF'}</button>
        ${po.po_type === 'garment' ? '<button class="btn small outline" id="pPdfShort">Short PDF</button>' : ''}
        ${['approved', 'sent', 'partly_received'].includes(po.status) ? '<button class="btn small outline" id="pWa">Send to vendor on WhatsApp</button>' : ''}
        <button class="btn small ghost" id="pCopy">Make a copy</button>
        ${po.status === 'pending' && mine ? '<button class="btn small ghost" id="pWithdraw">Withdraw</button>' : ''}
        ${!['received', 'partly_received', 'cancelled'].includes(po.status) && (isPartner() || (mine && ['draft', 'pending', 'rejected'].includes(po.status))) ? '<button class="btn small ghost" id="pCancel" style="color:var(--pink)">Cancel PO</button>' : ''}
      </div>`);
    // fit the A4 sheet to the panel width
    const wrap = body.querySelector('.po-sheet-wrap'); const sheet = body.querySelector('.po-sheet');
    const fit = () => { const s = Math.min(1, wrap.clientWidth / 794); sheet.style.transform = `scale(${s})`; wrap.style.height = `${sheet.scrollHeight * s}px`; };
    requestAnimationFrame(fit); setTimeout(fit, 300);
    const reopen = () => { done(); setTimeout(() => openPo(id, done), 200); };
    const on = (sel, fn) => { const el = body.querySelector(sel); if (el) el.onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (err) { toast(errText(err), true); } b.disabled = false; }; };
    on('#pApp', async () => { const s = await q(sb.rpc('cast_vote', { p_request_id: po.request_id, p_decision: 'approve', p_note: null })); toast(s === 'approved' ? 'PO approved' : 'Your approval is recorded'); reopen(); });
    on('#pRej', async () => {
      const v = await ask({ title: `Reject ${po.po_no}?`, fields: [{ name: 'note', label: 'Reason (everyone will see this)', type: 'textarea', required: true }], ok: 'Reject', okClass: 'bad' });
      if (!v) return; await q(sb.rpc('cast_vote', { p_request_id: po.request_id, p_decision: 'reject', p_note: v.note })); toast('Rejected'); reopen();
    });
    on('#pEdit', async () => { closePanel(); poForm(po.po_type, po, null, done); });
    on('#pSubmit', async () => { const s = await q(sb.rpc('submit_po', { p_id: po.id })); toast(s === 'approved' ? 'Approved' : 'Sent to partners for approval'); reopen(); });
    on('#pSent', async () => { await q(sb.rpc('po_action', { p_id: po.id, p_action: 'sent', p_note: null, p_items: [] })); toast('Marked as sent'); reopen(); });
    on('#pRecv', async () => poReceive(po, reopen));
    on('#pPrint', async () => poPrint(po));
    const pdf = async (opts) => {
      toast('Making the PDF…');
      if (NATIVE) { const url = await poPdfLink(po, opts); openExternal(url); return; }
      const blob = await poPdfBlob(po, opts); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${po.po_no.replace(/\//g, '-')}${opts.short ? '-short' : ''}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
    on('#pPdf', async () => pdf({}));
    on('#pPdfShort', async () => pdf({ short: true }));
    on('#pWa', async () => {
      toast('Making the PDF…');
      const url = await poPdfLink(po);
      const msg = `Hello ${po.vendor.contact_person || po.vendor.name},\n\nPlease find our purchase order *${po.po_no}* for ₹${Number(po.grand_total).toLocaleString('en-IN')}${po.delivery_date ? `, delivery by ${day(po.delivery_date)}` : ''}.\n\nPO (PDF): ${url}\n\nKindly confirm. Please quote the PO number on your invoice.\n\n${biz().name}`;
      openExternal(`https://wa.me/${waNum(po.vendor.phone)}?text=${encodeURIComponent(msg)}`);
    });
    on('#pCopy', async () => { closePanel(); const c = Object.assign({}, po, { id: null, po_no: '', status: 'draft', delivery_date: null, copied_from: po.id }); poForm(po.po_type, c, null, done); });
    on('#pWithdraw', async () => {
      const v = await ask({ title: 'Withdraw this PO?', html: '<p class="muted">It goes back to draft. You can edit and send it again.</p>', ok: 'Withdraw' });
      if (!v) return; await q(sb.rpc('cancel_request', { p_request_id: po.request_id })); toast('Back to draft'); reopen();
    });
    on('#pCancel', async () => {
      const v = await ask({ title: `Cancel ${po.po_no}?`, fields: [{ name: 'note', label: 'Why?', required: true }], ok: 'Cancel PO', okClass: 'bad' });
      if (!v) return; await q(sb.rpc('po_action', { p_id: po.id, p_action: 'cancel', p_note: v.note, p_items: [] })); toast('PO cancelled'); reopen();
    });
  }

  function poReceive(po, done) {
    const left = (po.items || []).filter((i) => Number(i.qty) > Number(i.received_qty));
    const body = panel(`<h1 style="margin-top:14px">Receive goods</h1>
      <p class="sub">${esc(po.po_no)} · ${esc(po.vendor.name)}. Count what arrived and passed the check.${['plain', 'garment'].includes(po.po_type) ? ' Garments go into plain stock (oversized, regular or hoodie).' : po.po_type === 'dtf' ? ' Prints for a listed design go into DTF stock.' : ''}</p>
      ${left.map((i, n) => `${po.po_type === 'garment' && (n === 0 || (left[n - 1].specs || {}).item !== (i.specs || {}).item) ? `<h3 style="margin:14px 0 6px">${esc(i.description.split(' · ').slice(0, 2).join(' · '))}</h3>` : ''}<div class="qty-cell" style="margin-bottom:8px"><span>${esc(i.description)}<br><small class="muted">${Number(i.received_qty)} of ${Number(i.qty)} received</small></span>
        <input type="number" inputmode="numeric" min="0" max="${Number(i.qty) - Number(i.received_qty)}" data-item="${i.id}" value="${Number(i.qty) - Number(i.received_qty)}"></div>`).join('')}
      <div class="hint">Damaged pieces? Receive only the good ones and report the rest under Store → Damaged goods.</div>
      <button class="btn block good" id="rGo">Save received</button>`);
    body.querySelector('#rGo').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const items = [...body.querySelectorAll('[data-item]')].map((inp) => ({ item_id: Number(inp.dataset.item), qty: Number(inp.value) || 0 })).filter((x) => x.qty > 0);
        if (!items.length) throw new Error('Enter what arrived.');
        const st = await q(sb.rpc('po_action', { p_id: po.id, p_action: 'receive', p_note: null, p_items: items }));
        closePanel(); C.chime(); toast(st === 'received' ? 'Fully received and added to stock' : 'Partly received'); done();
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
  }

  // ================================================================ DAMAGED GOODS → vendor claims
  const DMG_ITEM = { dtf: 'DTF print', blank: 'Blank tee', tee: 'Printed tee' };
  const DMG_ASK = { return: 'Return', refund: 'Refund', replace: 'Replace' };
  const DMG_STATUS = { reported: ['Reported', 'pending'], sent: ['With vendor', 'shipped'], replaced: ['Replaced', 'approved'], refunded: ['Refunded', 'approved'],
    settled: ['Settled', 'approved'], rejected: ['Vendor refused', 'rejected'], cancelled: ['Cancelled', 'cancelled'] };

  async function damageSection(box, opts = {}) {
    if (!box) return;
    let rows = [];
    try { rows = await q(sb.from('damage_board').select('*').order('created_at', { ascending: false }).limit(opts.all ? 200 : 30)); }
    catch (e) { box.innerHTML = `<h2>Damaged goods</h2><div class="card warnbox">${esc(errText(e))}</div>`; return; }
    const open = rows.filter((r) => ['reported', 'sent'].includes(r.status));
    const lost = rows.filter((r) => r.status === 'rejected').reduce((t, r) => t + Number(r.value || 0), 0);
    const atVendor = open.reduce((t, r) => t + Number(r.value || 0), 0);
    const list = opts.all ? rows : [...open, ...rows.filter((r) => !open.includes(r)).slice(0, 5)];
    box.innerHTML = `
      <h2>Damaged goods</h2>
      <div class="card">
        <div class="row"><div><b>Return, refund or replace from the vendor</b>
          <div class="muted">Damaged DTF prints, blank tees or printed tees. Add photos, they leave stock, and the claim follows the vendor until it is settled.</div></div></div>
        <div class="punch-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="stat"><div class="k">Open claims</div><div class="v" style="font-size:18px">${open.length}</div></div>
          <div class="stat"><div class="k">Value at vendors</div><div class="v" style="font-size:16px">${esc(inr(atVendor))}</div></div>
          <div class="stat"><div class="k">Lost (refused)</div><div class="v neg" style="font-size:16px">${esc(inr(lost))}</div></div>
        </div>
        <div class="actions" style="margin-top:0"><button class="btn small" data-new="dtf">Damaged DTF</button><button class="btn small" data-new="blank">Damaged blanks</button><button class="btn small" data-new="tee">Damaged printed tee</button></div>
      </div>
      ${list.map((r) => {
        const [lab, cls] = DMG_STATUS[r.status] || [r.status, ''];
        const live = ['reported', 'sent'].includes(r.status);
        return `<div class="card">
          <div class="row"><div><b>${r.qty} × ${esc(r.what || r.item_label)}</b><div class="muted">${esc(r.item_label)} · ${esc(r.vendor)} · asked to ${esc((DMG_ASK[r.ask] || r.ask).toLowerCase())}</div></div>
            <span class="pill ${cls}">${esc(lab)}</span></div>
          <div class="muted" style="margin-top:6px">${esc(r.reason)}</div>
          <div class="thumbs" data-photos="${esc(JSON.stringify(r.photos || []))}"></div>
          <div class="muted" style="margin-top:6px">#${r.id} · ${esc(r.reported_by_name || '')} · ${esc(ago(r.created_at))}${r.value ? ` · worth ${esc(inr(r.value))}` : ''}
            ${r.replaced_qty ? ` · ${r.replaced_qty} replaced` : ''}${Number(r.refund_amount) ? ` · ${esc(inr(r.refund_amount))} refund${r.refund_status ? ` (${esc(r.refund_status)})` : ''}` : ''}
            ${r.settle_note ? `<br>${esc(r.settle_note)}` : ''}${r.settle_photo ? ` · <button class="linkish" data-ph="${esc(r.settle_photo)}">refund proof</button>` : ''}</div>
          ${live ? `<div class="actions">
            ${r.status === 'reported' ? `<button class="btn small outline" data-act="sent" data-id="${r.id}">Sent to vendor</button>` : ''}
            <button class="btn small good" data-act="settle" data-id="${r.id}">Vendor settled</button>
            <button class="btn small outline" data-act="rejected" data-id="${r.id}" style="color:var(--pink)">Vendor refused</button>
            ${r.status === 'reported' && (isPartner() || r.reported_by === state.me.id) ? `<button class="btn small ghost" data-act="cancel" data-id="${r.id}">Cancel</button>` : ''}</div>` : ''}
        </div>`;
      }).join('') || ''}
      ${!opts.all && rows.length > list.length ? '<button class="linkish" id="dmgAll">See all claims ›</button>' : ''}`;
    const redo = () => damageSection(box, opts);
    box.querySelectorAll('[data-new]').forEach((b) => { b.onclick = () => reportDamage(b.dataset.new, redo); });
    box.querySelectorAll('[data-ph]').forEach((b) => { b.onclick = () => showProof(b.dataset.ph); });
    const all = box.querySelector('#dmgAll'); if (all) all.onclick = () => damageSection(box, { all: true });
    // photo thumbnails (private: signed for 5 minutes)
    box.querySelectorAll('[data-photos]').forEach(async (t) => {
      const paths = JSON.parse(t.dataset.photos || '[]');
      if (!paths.length) return;
      let data = [];
      try { ({ data } = await sb.storage.from('proofs').createSignedUrls(paths, 300)); } catch (_) { return; }
      t.innerHTML = (Array.isArray(data) ? data : []).map((d, i) => d.signedUrl ? `<img src="${esc(d.signedUrl)}" alt="Damage photo ${i + 1}" data-big="${esc(paths[i])}" style="cursor:pointer">` : '').join('');
      t.querySelectorAll('[data-big]').forEach((img) => { img.onclick = () => showProof(img.dataset.big); });
    });
    box.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = async () => {
        const r = rows.find((x) => x.id === Number(b.dataset.id));
        const act = b.dataset.act;
        try {
          if (act === 'sent') {
            const v = await ask({ title: 'Sent to the vendor?', fields: [{ name: 'note', label: 'How? (optional)', placeholder: 'e.g. Given to courier · AWB 1234' }], ok: 'Yes, sent' });
            if (!v) return;
            await q(sb.rpc('damage_update', { p_id: r.id, p_action: 'sent', p_qty: 0, p_amount: 0, p_note: v.note || null, p_photo: null }));
            toast('Marked as sent to the vendor');
          } else if (act === 'rejected') {
            const v = await ask({ title: 'Vendor refused?', html: `<p class="muted">${r.qty} pieces worth ${esc(inr(r.value || 0))} will be counted as a loss. Partners are told.</p>`,
              fields: [{ name: 'note', label: 'What did the vendor say?', required: true }], ok: 'Save', okClass: 'bad' });
            if (!v) return;
            await q(sb.rpc('damage_update', { p_id: r.id, p_action: 'rejected', p_qty: 0, p_amount: 0, p_note: v.note, p_photo: null }));
            toast('Saved. Partners are told.');
          } else if (act === 'cancel') {
            const v = await ask({ title: 'Cancel this claim?', html: `<p class="muted">Use this only if it was reported by mistake. The ${r.qty} pieces go back into stock.</p>`, ok: 'Cancel claim', okClass: 'bad' });
            if (!v) return;
            await q(sb.rpc('damage_update', { p_id: r.id, p_action: 'cancel', p_qty: 0, p_amount: 0, p_note: null, p_photo: null }));
            toast('Claim cancelled, pieces back in stock');
          } else if (act === 'settle') {
            return settleDamage(r, redo);
          }
          redo();
        } catch (e) { toast(errText(e), true); }
      };
    });
  }

  function settleDamage(r, done) {
    const body = panel(`<h1 style="margin-top:14px">Vendor settled</h1>
      <p class="sub">${r.qty} × ${esc(r.what || r.item_label)} · ${esc(r.vendor)}. Fill what the vendor gave back. It can be both.</p>
      <label for="sqQty">Pieces replaced (come back into stock)</label><input id="sqQty" type="number" inputmode="numeric" min="0" max="${r.qty}" value="${r.ask === 'replace' ? r.qty : 0}">
      <label for="sqAmt">Money refunded (₹)</label><input id="sqAmt" type="number" inputmode="decimal" min="0" value="${r.ask !== 'replace' && r.value ? r.value : 0}">
      <div class="hint">A refund goes into the books as income once partners approve it, like any other income.</div>
      <label for="sqPhoto">Photo of the refund (UPI screenshot or credit note)</label><input id="sqPhoto" type="file" accept="image/*">
      <label for="sqNote">Note (optional)</label><input id="sqNote" placeholder="e.g. 3 new prints received">
      <button class="btn block good" id="sqGo">Save</button>`);
    body.querySelector('#sqGo').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const amt = num(body.querySelector('#sqAmt').value) || 0;
        const f = body.querySelector('#sqPhoto').files[0];
        const photo = amt > 0 ? await uploadProof(f, 'damage') : (f ? await uploadProof(f, 'damage') : null);
        const st = await q(sb.rpc('damage_update', { p_id: r.id, p_action: 'settle', p_qty: Number(body.querySelector('#sqQty').value) || 0, p_amount: amt,
          p_note: body.querySelector('#sqNote').value || null, p_photo: photo }));
        closePanel(); C.chime(); toast(st === 'replaced' ? 'Replaced pieces are back in stock' : amt > 0 ? 'Saved. The refund is waiting for partner approval.' : 'Saved'); done();
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
  }

  async function reportDamage(item = 'dtf', done = () => {}) {
    await loadStock();
    const [blanks, dtf, vendors] = await Promise.all([q(sb.from('blank_stock').select('*')).catch(() => []), q(sb.from('dtf_stock').select('*')).catch(() => []),
      q(sb.from('vendor_names').select('vendor')).catch(() => [])]);
    let kind = item;
    const prods = [...new Map(state.stock.map((x) => [x.product_id, x.product_name])).entries()];
    const draw = () => {
      const body = panel(`<h1 style="margin-top:14px">Report damage</h1>
        <p class="sub">The pieces leave stock now. The claim stays open until the vendor replaces, refunds or refuses.</p>
        <div class="seg" id="dKind">${Object.entries(DMG_ITEM).map(([k, l]) => `<button type="button" data-k="${k}" class="${kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${kind === 'dtf' ? `<label for="dProd">Design</label><select id="dProd">${dtf.length ? dtf.map((d) => `<option value="${d.product_id}">${esc(d.name)} · ${d.qty} prints</option>`).join('') : prods.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select>`
          : kind === 'blank' ? `<label for="dBlank">Fit, colour and size</label><select id="dBlank">${blanks.filter((b) => b.qty > 0).map((b) => `<option value="${esc(b.colour)}|${esc(b.size)}|${esc(b.fit || 'oversized')}">${esc(fitLabel(b.fit))} · ${esc(b.colour)} / ${esc(b.size)} · ${b.qty} pcs</option>`).join('') || '<option value="">No blank stock</option>'}</select>`
          : `<label for="dProd">Tee</label><select id="dProd">${prods.filter(([id]) => state.stock.some((v) => v.product_id === id && v.stock > 0)).map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select>
             <label for="dVar">Colour and size</label><select id="dVar"></select>`}
        <label for="dQty">How many pieces?</label><input id="dQty" type="number" inputmode="numeric" min="1" value="1">
        <label for="dVendor">Vendor (who supplied it)</label><input id="dVendor" list="dVendors" placeholder="e.g. PrintHub / Tiruppur Knits">
        <datalist id="dVendors">${vendors.map((v) => `<option value="${esc(v.vendor)}">`).join('')}</datalist>
        <label>Ask the vendor to</label>
        <div class="seg" id="dAsk">${Object.entries(DMG_ASK).map(([k, l], i) => `<button type="button" data-a="${k}" class="${i === 2 ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label for="dWhy">What is wrong?</label><input id="dWhy" placeholder="e.g. Print peeling, hole near collar, wrong colour">
        <label for="dPhotos">Photos of the damage (one or more)</label><input id="dPhotos" type="file" accept="image/*" multiple>
        <div class="thumbs" id="dPrev"></div>
        <button class="btn block" id="dGo">Report damage</button>`);
      body.querySelectorAll('#dKind [data-k]').forEach((b) => { b.onclick = () => { kind = b.dataset.k; draw(); }; });
      body.querySelectorAll('#dAsk [data-a]').forEach((b) => { b.onclick = () => { body.querySelectorAll('#dAsk [data-a]').forEach((x) => x.classList.toggle('on', x === b)); }; });
      const fillVar = () => {
        const sel = body.querySelector('#dVar'); if (!sel) return;
        const pid = Number(body.querySelector('#dProd').value);
        sel.innerHTML = state.stock.filter((v) => v.product_id === pid && v.stock > 0).map((v) => `<option value="${v.variant_id}">${esc(v.colour)} / ${esc(v.size)} · ${v.stock} in stock</option>`).join('') || '<option value="">Nothing in stock</option>';
      };
      if (kind === 'tee') { body.querySelector('#dProd').onchange = fillVar; fillVar(); }
      const ph = body.querySelector('#dPhotos');
      ph.onchange = () => { body.querySelector('#dPrev').innerHTML = [...ph.files].slice(0, 6).map((f) => `<img src="${URL.createObjectURL(f)}" alt="">`).join(''); };
      body.querySelector('#dGo').onclick = async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const files = [...ph.files];
          if (!files.length) throw new Error('Add at least one photo of the damage.');
          if (files.length > 6) throw new Error('Up to 6 photos.');
          const photos = [];
          for (const f of files) photos.push(await uploadProof(f, 'damage'));
          const p = { item: kind, qty: Number(body.querySelector('#dQty').value), vendor: body.querySelector('#dVendor').value, reason: body.querySelector('#dWhy').value,
            ask: (body.querySelector('#dAsk .on') || {}).dataset.a, photos };
          if (kind === 'dtf') p.product_id = Number(body.querySelector('#dProd').value);
          if (kind === 'tee') p.variant_id = Number(body.querySelector('#dVar').value) || null;
          if (kind === 'blank') { const [c, z, f] = (body.querySelector('#dBlank').value || '||').split('|'); p.colour = c; p.size = z; p.fit = f || 'oversized'; }
          const id = await q(sb.rpc('report_damage', { p }));
          closePanel(); toast(`Claim #${id} saved. Partners are told.`); done();
        } catch (err) { btn.disabled = false; toast(errText(err), true); }
      };
    };
    draw();
  }

  function pettySpend(done) {
    const body = panel(`<h1 style="margin-top:14px">Spend petty cash</h1>
      <label for="psAmt">Amount (₹)</label><input id="psAmt" type="number" inputmode="decimal">
      <label for="psCat">Category</label><select id="psCat">${EXP_CAT.filter(([k]) => !['equipment', 'interest', 'tax', 'salary'].includes(k)).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
      <label for="psWhy">What did you buy?</label><input id="psWhy" placeholder="e.g. Packing tape + 50 courier bags">
      <label for="psPhoto">Photo of the bill</label><input id="psPhoto" type="file" accept="image/*">
      <button class="btn block" id="psGo" style="margin-top:16px">Save</button>`);
    body.querySelector('#psGo').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const path = await uploadProof(body.querySelector('#psPhoto').files[0], 'petty');
        const left = await q(sb.rpc('petty_spend', { p_amount: num(body.querySelector('#psAmt').value), p_reason: body.querySelector('#psWhy').value, p_category: body.querySelector('#psCat').value, p_photo: path }));
        closePanel(); toast(`Saved · ${inr(left)} petty cash left`); done();
      } catch (err) { btn.disabled = false; toast(errText(err), true); }
    };
  }
  async function pettyGive(back, done) {
    const v = await ask({ title: back ? 'Take petty cash back' : 'Give petty cash', fields: [
      { name: 'who', label: back ? 'From' : 'To', type: 'select', options: state.members.filter((m) => m.active && m.role === 'employee').map((m) => [m.id, m.name]) },
      { name: 'amt', label: 'Amount (₹)', type: 'number', required: true }, { name: 'note', label: 'Note (optional)' }], ok: back ? 'Take back' : 'Give' });
    if (!v) return;
    try { const bal = await q(sb.rpc('petty_topup', { p_holder: v.who, p_amount: num(v.amt), p_note: v.note || null, p_return: back })); toast(`Petty cash now ${inr(bal)}`); done(); } catch (e) { toast(errText(e), true); }
  }

  // ================================================================ FINANCE (partners)
  const PERIODS = () => {
    const d = new Date(); const y = d.getFullYear(); const mth = d.getMonth();
    const iso = (x) => x.toLocaleDateString('en-CA');
    const fyStart = mth >= 3 ? new Date(y, 3, 1) : new Date(y - 1, 3, 1);
    const qStart = new Date(y, Math.floor(mth / 3) * 3, 1);
    return {
      month: ['This month', iso(new Date(y, mth, 1)), iso(new Date(y, mth + 1, 1))],
      last: ['Last month', iso(new Date(y, mth - 1, 1)), iso(new Date(y, mth, 1))],
      quarter: ['This quarter', iso(qStart), iso(new Date(qStart.getFullYear(), qStart.getMonth() + 3, 1))],
      fy: [`FY ${fyStart.getFullYear()}-${String(fyStart.getFullYear() + 1).slice(2)}`, iso(fyStart), iso(new Date(fyStart.getFullYear() + 1, 3, 1))],
      all: ['Since start', '2020-01-01', iso(new Date(y + 1, 0, 1))],
    };
  };
  VIEWS.financeMain = async (view) => {
    if (!isPartner()) { view.innerHTML = '<div class="empty">Finance is for partners.</div>'; return; }
    const per = PERIODS();
    const k = state.finPeriod && per[state.finPeriod] ? state.finPeriod : 'month';
    const [label, from, to] = per[k];
    const [f, pos, held, summary] = await Promise.all([
      q(sb.rpc('finance_statement', { p_from: from, p_to: to })),
      q(sb.from('partner_positions').select('*')), q(sb.from('cash_with_partners').select('*')).catch(() => []),
      q(sb.from('business_summary').select('*').single()),
    ]);
    const cat = (c) => (EXP_CAT.find((x) => x[0] === c) || [0, c])[1];
    const line = (l, v, cls = '', note = '') => `<tr class="${cls}"><td>${l}${note ? `<div class="muted">${note}</div>` : ''}</td><td class="r">${typeof v === 'string' ? v : esc(inr(v))}</td></tr>`;
    const pnl = `
      <table class="pnl">
        ${line('Sales (incl. GST)', f.gross_sales)}
        ${line('− Refunds', -f.refunds)}
        ${line(`− GST collected (${f.gst_rate}%)`, -f.output_gst, '', 'Belongs to the government, paid with GSTR-3B')}
        ${line('Net revenue', f.revenue, 'sub')}
        ${line('− Cost of tees sold', -f.cogs, '', f.cogs_basis === 'cost price' ? 'Blank + DTF/print + packing, from cost price' : 'Using production spend (set cost prices for accuracy)')}
        ${line('Gross profit', f.gross_profit, 'sub')}
        ${Object.entries(f.expenses_by_category || {}).filter(([c]) => !['production', 'equipment', 'interest', 'tax'].includes(c)).map(([c, v]) => line(`− ${esc(cat(c))}`, -v)).join('')}
        ${line('EBITDA', f.ebitda, 'sub', 'Earnings before interest, tax, depreciation')}
        ${line('− Equipment written off', -f.depreciation)}
        ${line('EBIT', f.ebit, 'sub', 'Operating profit')}
        ${line('− Interest / bank charges', -f.interest)}
        ${line('+ Other income', f.other_income)}
        ${line('PBT', f.pbt, 'sub', 'Profit before tax')}
        ${line(`− Income tax (${f.tax_rate}%)`, -f.tax, '', 'Estimate. Advance tax is due 15 Jun / Sep / Dec / Mar')}
        ${line('PAT · Net profit', f.pat, 'total', 'Profit after tax')}
      </table>`;
    const fyLabel = per.fy[0];
    const now = new Date();
    const nextDue = (dayOfMonth) => { const x = new Date(now.getFullYear(), now.getMonth(), dayOfMonth); if (x < now) x.setMonth(x.getMonth() + 1); return x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
    view.innerHTML = `
      <h1>Finance</h1>
      <div class="seg">${Object.entries(per).map(([kk, [l]]) => `<button data-p="${kk}" class="${k === kk ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="sub">${esc(label)} · ${esc(day(from))} to ${esc(day(f.to))} · ${f.orders} orders</p>
      <div class="kpis">
        <div class="kpi"><span>Net revenue</span><b>${esc(inr(f.revenue))}</b></div>
        <div class="kpi"><span>Gross profit</span><b>${esc(inr(f.gross_profit))}</b><small>${f.gross_margin ?? '—'}% margin</small></div>
        <div class="kpi"><span>EBITDA</span><b class="${f.ebitda < 0 ? 'neg' : 'pos'}">${esc(inr(f.ebitda))}</b><small>${f.ebitda_margin ?? '—'}% margin</small></div>
        <div class="kpi"><span>EBIT</span><b>${esc(inr(f.ebit))}</b><small>${f.ebit_margin ?? '—'}%</small></div>
        <div class="kpi"><span>PBT</span><b>${esc(inr(f.pbt))}</b></div>
        <div class="kpi"><span>PAT · Net profit</span><b class="${f.pat < 0 ? 'neg' : 'pos'}">${esc(inr(f.pat))}</b><small>${f.net_margin ?? '—'}% net margin</small></div>
      </div>
      <h2>Profit & loss</h2>
      <div class="card report">${pnl}<div class="actions"><button class="btn small outline" id="finPrint">${NATIVE ? 'Share' : 'Print / PDF'}</button></div></div>
      <h2>By type: Oversized, Regular Fit, Hoodie</h2>
      <div id="byFit"><div class="card"><div class="muted">Loading…</div></div></div>
      <h2>Profit per tee</h2>
      <div id="perTee" class="card"><div class="muted">Loading…</div></div>
      <div class="chipset" style="margin-top:8px"><button data-more="costs">Edit cost sheet</button><button data-more="fininputs">Finance inputs (depreciation, overheads…)</button><button data-more="changelog">Change log</button></div>
      <h2>Partners · invested, profit & settle-up</h2>
      <div class="card"><div class="row"><span class="muted">Money in the business (books)</span><b class="amt">${esc(inr(summary.cash_balance))}</b></div>
        <div class="row"><span class="muted">Profit / loss since start</span>${signed(summary.business_result)}</div></div>
      ${partnerFinanceHtml(pos, held)}
      <h2>Tax & compliance</h2>
      <div class="card">
        <div class="row"><span>GST collected in this period</span><b>${esc(inr(f.output_gst))}</b></div>
        <div class="row"><span class="muted">GST on purchases (input credit)</span><span class="muted">add from bills with your CA</span></div>
        <div class="row"><span>Estimated income tax on profit</span><b>${esc(inr(f.tax))}</b></div>
        <div class="row"><span class="muted">Income tax already paid (expense category "Income tax paid")</span><span>${esc(inr(f.tax_paid))}</span></div>
        <table class="compliance">
          <tr><td>GSTR-1 (sales invoices)</td><td>monthly, by the 11th</td><td class="r">next ${esc(nextDue(11))}</td></tr>
          <tr><td>GSTR-3B (pay GST)</td><td>monthly, by the 20th</td><td class="r">next ${esc(nextDue(20))}</td></tr>
          <tr><td>Advance income tax</td><td>15 Jun · 15 Sep · 15 Dec · 15 Mar</td><td class="r">${esc(fyLabel)}</td></tr>
          <tr><td>Income tax return (firm)</td><td>31 Jul, or 31 Oct if audited</td><td class="r">${esc(fyLabel)}</td></tr>
          <tr><td>Partners' month close</td><td>after each month, in the app</td><td class="r"><button class="linkish" id="toClose">Open ›</button></td></tr>
        </table>
        <div class="hint">Tees up to ₹2,500 a piece carry 5% GST. Small businesses can choose quarterly GST filing (QRMP). Confirm dates and rates with your CA; this is a guide, not tax advice.</div>
        <button class="btn small outline" id="taxRate" style="margin-top:10px">Change income tax %</button>
      </div>
      <h2>Expenses by category</h2>
      ${Object.keys(f.expenses_by_category || {}).length ? `<div class="card hbars">${(() => { const e = Object.entries(f.expenses_by_category).sort((a, b) => b[1] - a[1]); const mx = Math.max(1, ...e.map((x) => x[1]));
        return e.map(([c, v]) => `<div class="hbar"><span class="l">${esc(cat(c))}</span><span class="b"><i class="neg" style="width:${(v / mx) * 100}%"></i></span><span class="v">${esc(inr(v))}</span></div>`).join(''); })()}</div>` : '<div class="empty">No expenses in this period.</div>'}
      <div class="chipset" style="margin-top:14px">${[['books', 'Books'], ['partners', 'Partners'], ['close', 'Month close'], ['approvals', 'Approvals'], ['requests', 'Money entry']].map(([kk, l]) => `<button data-more="${kk}">${l}</button>`).join('')}</div>`;
    view.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { state.finPeriod = b.dataset.p; VIEWS.financeMain(view); }; });
    q(sb.rpc('fit_summary', { p_from: from, p_to: to })).then((rows) => { const el = view.querySelector('#byFit'); if (el) el.innerHTML = fitCompare(rows) || '<div class="card muted">No sales yet.</div>'; }).catch(() => { const el = view.querySelector('#byFit'); if (el) el.innerHTML = ''; });
    q(sb.rpc('product_finance', { p_from: from, p_to: to })).then((pf) => {
      const el = view.querySelector('#perTee');
      if (!el) return;
      el.innerHTML = pf.length ? `<div class="table-wrap"><table class="pnl"><thead><tr><th>Tee</th><th class="r">Sold</th><th class="r">Revenue</th><th class="r">Gross</th><th class="r">EBITDA</th><th class="r">EBIT</th><th class="r">PBT</th><th class="r">Net</th><th class="r">Net / tee</th></tr></thead><tbody>
        ${pf.map((r) => `<tr><td>${esc(r.name)}<div class="muted">cost ${esc(inr(r.cost_per_tee))} · ${r.gross_margin ?? '—'}% gross</div></td><td class="r">${r.units}</td><td class="r">${esc(inr(r.revenue))}</td><td class="r">${esc(inr(r.gross_profit))}</td>
          <td class="r">${signed(r.ebitda)}</td><td class="r">${signed(r.ebit)}</td><td class="r">${signed(r.pbt)}</td><td class="r">${signed(r.net_profit)}</td><td class="r">${esc(inr(r.profit_per_tee))}</td></tr>`).join('')}</tbody></table></div>
        <div class="hint">Each tee carries its share of running costs by its share of revenue. Fix costs in the cost sheet.</div>` : '<div class="muted">No sales in this period.</div>';
    }).catch(() => {});
    view.querySelectorAll('[data-more]').forEach((b) => { b.onclick = () => go('more', b.dataset.more); });
    view.querySelector('#toClose').onclick = () => go('more', 'close');
    view.querySelector('#finPrint').onclick = () => printDoc(`SINDIICAT P&L ${label}`, `<h1>${esc(biz().name)} · Profit & loss</h1><p class="muted">${esc(label)}: ${esc(day(from))} to ${esc(day(f.to))}</p>${pnl.replace('class="pnl"', '')}`);
    view.querySelector('#taxRate').onclick = async () => {
      const v = await ask({ title: 'Income tax on profit (%)', html: '<p class="muted">Partnership firm: 30% + 4% cess = 31.2% (more if profit crosses ₹1 crore). All partners approve.</p>', fields: [{ name: 'value', label: 'Rate %', type: 'number', value: f.tax_rate, required: true }, { name: 'why', label: 'Why?', required: true, placeholder: 'As advised by CA' }], ok: 'Send for approval' });
      if (!v) return;
      try { await q(sb.rpc('raise_request', { p_type: 'setting_change', p_amount: null, p_description: v.why, p_proof_path: null, p_payload: { key: 'income_tax_rate_pct', value: num(v.value) } })); toast('Sent to partners'); } catch (e) { toast(errText(e), true); }
    };
  };

  // ================================================================ PRODUCTION TRACKER
  VIEWS.production = async (view) => {
    await loadStock();
    const [batches, made] = await Promise.all([
      q(sb.from('batch_board').select('*').order('created_at', { ascending: false }).limit(100)),
      q(sb.from('order_board').select('id,order_no,customer_name,production_status,status,items,created_at').not('production_status', 'is', null).in('status', ['placed', 'confirmed']).order('created_at')),
    ]);
    const open = batches.filter((b) => !['ready', 'cancelled'].includes(b.stage));
    const done = batches.filter((b) => ['ready', 'cancelled'].includes(b.stage));
    const stageIdx = (s) => STAGES.findIndex((x) => x[0] === s);
    const card = (b) => `<div class="card" data-b="${b.id}">
      <div class="row"><div><span class="order-no">${esc(b.code)}</span> <b>${esc(b.product_name)}</b></div><span class="pill ${b.stage === 'ready' ? 'approved' : b.stage === 'cancelled' ? 'cancelled' : 'pending'}">${esc((STAGES.find((s) => s[0] === b.stage) || [0, b.stage])[1])}</span></div>
      <div class="muted" style="margin-top:6px">${(b.item_list || []).map((i) => `${esc(i.label)} ×${i.qty}`).join(' · ')}</div>
      <div class="muted">${b.pieces} pcs${b.supplier ? ` · ${esc(b.supplier)}` : ''}${b.expected_date ? ` · due ${esc(day(b.expected_date))}` : ''}${isPartner() && Number(b.total_cost) ? ` · ${esc(inr(b.total_cost))} (${esc(inr(b.cost_per_piece))}/pc)` : ''}</div>
      ${!['ready', 'cancelled'].includes(b.stage) ? `<div class="stage-track">${STAGES.map(([k, l], i) => `<span class="${i <= stageIdx(b.stage) ? 'on' : ''}">${l}</span>`).join('')}</div>
        <div class="actions"><button class="btn small" data-next-stage="${b.id}">${stageIdx(b.stage) === STAGES.length - 2 ? 'Ready · add to stock' : `Move to ${STAGES[stageIdx(b.stage) + 1][1]}`}</button>
        <button class="btn small outline" data-edit-batch="${b.id}">Edit</button><button class="btn small ghost" data-cancel-batch="${b.id}">Cancel</button></div>` : ''}
    </div>`;
    view.innerHTML = `${backBtn}
      <h1>Production tracker</h1>
      <p class="sub">Every batch from blanks to ready stock. Marking a batch ready adds the pieces to stock and updates the cost per tee.</p>
      <button class="btn block" id="newBatch" style="margin-bottom:16px">+ New batch</button>
      ${made.length ? `<h2>Made-to-order queue · customers can see this</h2>${made.map((o) => `<div class="card">
        <div class="row"><div><span class="order-no">${esc(o.order_no)}</span> ${esc(o.customer_name)}</div><span class="ago">${esc(ago(o.created_at))}</span></div>
        <div class="muted">${(o.items || []).map((i) => `${i.qty}× ${esc(i.name)} (${esc(i.variant)})`).join(', ')}</div>
        <div class="chipset" style="margin-top:10px">${MAKING.map(([k, l]) => `<button data-mk="${o.id}" data-st="${k}" class="${o.production_status === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`).join('')}` : ''}
      <h2>In progress</h2>${open.length ? open.map(card).join('') : '<div class="empty">No batches in progress.</div>'}
      ${done.length ? `<h2>Finished</h2>${done.slice(0, 20).map(card).join('')}` : ''}`;
    wireBack(view);
    view.querySelector('#newBatch').onclick = () => batchForm(null, () => VIEWS.production(view));
    view.querySelectorAll('[data-mk]').forEach((b) => {
      b.onclick = async () => { try { await q(sb.rpc('set_production_status', { p_order_id: Number(b.dataset.mk), p_status: b.dataset.st })); toast('Customer can see the new status'); VIEWS.production(view); } catch (e) { toast(errText(e), true); } };
    });
    view.querySelectorAll('[data-next-stage]').forEach((b) => {
      b.onclick = async () => {
        const bt = batches.find((x) => x.id === Number(b.dataset.nextStage));
        const next = STAGES[stageIdx(bt.stage) + 1][0];
        if (next === 'ready' && !(await ask({ title: `${bt.code} ready?`, html: `<p class="muted">${bt.pieces} pieces will be added to stock now.</p>`, ok: 'Add to stock' }))) return;
        try { await q(sb.rpc('set_batch_stage', { p_id: bt.id, p_stage: next })); if (next === 'ready') C.moment({ title: `${bt.code} is ready`, sub: `${bt.pieces} pieces added to stock`, kind: 'status' }); else toast('Updated'); VIEWS.production(view); } catch (e) { toast(errText(e), true); }
      };
    });
    view.querySelectorAll('[data-edit-batch]').forEach((b) => { b.onclick = () => batchForm(batches.find((x) => x.id === Number(b.dataset.editBatch)), () => VIEWS.production(view)); });
    view.querySelectorAll('[data-cancel-batch]').forEach((b) => {
      b.onclick = async () => { if (!(await ask({ title: 'Cancel this batch?', ok: 'Cancel batch', okClass: 'bad' }))) return; try { await q(sb.rpc('set_batch_stage', { p_id: Number(b.dataset.cancelBatch), p_stage: 'cancelled' })); VIEWS.production(view); } catch (e) { toast(errText(e), true); } };
    });
  };

  function batchForm(b, done) {
    const products = [...new Map(state.stock.filter((v) => v.product_active).map((v) => [v.product_id, v])).values()];
    let pid = b ? b.product_id : (products[0] || {}).product_id;
    const qty = new Map(b ? (b.items || []).map((i) => [Number(i.variant_id), Number(i.qty)]) : []);
    const draw = () => {
      const vars = state.stock.filter((v) => v.product_id === pid && v.active).sort((x, y) => x.colour.localeCompare(y.colour) || sizeSort(x.size, y.size));
      const body = panel(`<h1 style="margin-top:14px">${b ? `Edit ${esc(b.code)}` : 'New production batch'}</h1>
        <label for="bProd">Product</label><select id="bProd" ${b ? 'disabled' : ''}>${products.map((p) => `<option value="${p.product_id}" ${p.product_id === pid ? 'selected' : ''}>${esc(p.product_name)}${hasRegular() ? ` · ${fitLabel(p.fit)}` : ''}</option>`).join('')}</select>
        <div class="hint">Plain tees are taken from the blank stock of the same fit when printing starts.</div>
        <label>Pieces per size</label>
        <div class="qty-grid">${vars.map((v) => `<label class="qty-cell"><span><span class="dot-c" style="background:${esc(v.colour_hex)}"></span>${esc(v.colour)} ${esc(v.size)}</span>
          <input type="number" min="0" inputmode="numeric" data-vq="${v.variant_id}" value="${qty.get(v.variant_id) || ''}" placeholder="0"></label>`).join('')}</div>
        <label for="bSup">Printer / supplier</label><input id="bSup" value="${esc(b ? b.supplier || '' : store.get('zs_last_supplier', ''))}" placeholder="e.g. Tiruppur Prints">
        <div class="row2"><div><label for="bBlank">Blanks cost (₹ total)</label><input id="bBlank" type="number" inputmode="decimal" value="${b ? b.blank_cost : ''}"></div>
          <div><label for="bPrint">Printing cost (₹ total)</label><input id="bPrint" type="number" inputmode="decimal" value="${b ? b.print_cost : ''}"></div></div>
        <div class="row2"><div><label for="bOther">Other (₹: tags, bags, transport)</label><input id="bOther" type="number" inputmode="decimal" value="${b ? b.other_cost : ''}"></div>
          <div><label for="bDue">Expected ready</label><input id="bDue" type="date" value="${b && b.expected_date ? b.expected_date : ''}"></div></div>
        <label for="bNotes">Notes</label><input id="bNotes" value="${esc(b ? b.notes || '' : '')}">
        <div class="rule-box" id="bSum"></div>
        <p class="hint">Costs here are for working out profit per tee. Pay the supplier with an Expense entry (bill photo) as usual.</p>
        <button class="btn block" id="bSave">${b ? 'Save' : 'Start batch'}</button>`);
      const upd = () => {
        let pcs = 0; body.querySelectorAll('[data-vq]').forEach((i) => { pcs += Number(i.value) || 0; });
        const cost = ['#bBlank', '#bPrint', '#bOther'].reduce((t, id) => t + (Number(body.querySelector(id).value) || 0), 0);
        body.querySelector('#bSum').innerHTML = `<b>${pcs} pieces</b>${cost && pcs ? ` · ${esc(inr(cost))} → <b>${esc(inr(Math.round((cost / pcs) * 100) / 100))} per tee</b>` : ''}`;
      };
      body.querySelectorAll('input').forEach((i) => { i.addEventListener('input', upd); });
      upd();
      body.querySelector('#bProd').onchange = (e) => { pid = Number(e.target.value); qty.clear(); draw(); };
      body.querySelector('#bSave').onclick = async () => {
        const items = [...body.querySelectorAll('[data-vq]')].map((i) => ({ variant_id: Number(i.dataset.vq), qty: Number(i.value) || 0 })).filter((i) => i.qty > 0);
        if (!items.length) return toast('Enter pieces for at least one size', true);
        store.set('zs_last_supplier', body.querySelector('#bSup').value);
        try {
          await q(sb.rpc('save_batch', { p: { id: b ? b.id : null, product_id: pid, items, supplier: body.querySelector('#bSup').value || null,
            blank_cost: num(body.querySelector('#bBlank').value) || 0, print_cost: num(body.querySelector('#bPrint').value) || 0, other_cost: num(body.querySelector('#bOther').value) || 0,
            expected_date: body.querySelector('#bDue').value || null, notes: body.querySelector('#bNotes').value || null } }));
          closePanel(); toast(b ? 'Saved' : 'Batch started'); done();
        } catch (e) { toast(errText(e), true); }
      };
    };
    if (!products.length) return toast('Add a product in Stock first', true);
    draw();
  }

  // ================================================================ HR · attendance, leave, salary, rules
  function locate() {
    return new Promise((res) => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    });
  }
  const timeOf = (s) => (s ? new Date(s).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');

  VIEWS.hr = async (view) => {
    const month = state.hrMonth || monthKey();
    const employees = state.members.filter((m) => m.role === 'employee' && m.active);
    const [pol, att, leaves, pay, salaries] = await Promise.all([
      q(sb.rpc('hr_policy')),
      q(sb.from('attendance').select('*').gte('day', month).order('day', { ascending: false })),
      q(sb.from('leave_requests').select('*').order('created_at', { ascending: false }).limit(60)),
      q(sb.rpc('hr_payroll', { p_month: month })).catch(() => []),
      q(sb.from('employee_pay').select('*')),
    ]);
    const today = todayKey();
    const mineToday = att.find((a) => a.member_id === state.me.id && a.day === today);
    const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return monthKey(d); });
    const payRow = (p) => `<div class="card"><div class="row"><b>${esc(p.name)}</b><span class="amt pos">${esc(inr(p.net_pay))}</span></div>
      <div class="pay-grid">
        <span>Salary</span><b>${esc(inr(p.monthly_salary))}</b><span>Working days so far</span><b>${p.working_days}</b>
        <span>Present</span><b>${p.present_days}</b><span>Paid leave</span><b>${p.paid_leave}</b>
        <span>Unpaid leave</span><b>${p.unpaid_leave}</b><span>Absent</span><b>${p.absent_days}</b>
        <span>Late marks</span><b>${p.late_count} (${p.late_half_days} half-day cut)</b><span>Overtime</span><b>${p.ot_hours} h × ${esc(inr(p.per_hour ?? 0))} = ${esc(inr(p.ot_pay))}</b>
        <span>Deductions</span><b class="neg">− ${esc(inr(p.deductions))}</b><span>Day rate</span><b>${esc(inr(p.per_day))}</b>
      </div>${!Number(p.monthly_salary) ? '<div class="hint">Salary not set yet. A partner sets it (all partners approve).</div>' : ''}</div>`;
    const leaveCard = (l) => `<div class="card" data-l="${l.id}"><div class="row"><div><b>${esc(memberName(l.member_id))}</b> · ${esc(day(l.from_day))}${l.to_day !== l.from_day ? ` – ${esc(day(l.to_day))}` : ''}</div><span class="pill ${l.status}">${esc(l.status)}</span></div>
      <div class="muted">${esc(l.kind.replace('_', ' '))} · ${esc(l.reason)}${l.note ? ` · reply: ${esc(l.note)}` : ''}</div>
      ${isPartner() && l.status === 'pending' ? '<div class="actions"><button class="btn small bad" data-lv="reject">Reject</button><button class="btn small good" data-lv="approve">Approve</button></div>' : ''}</div>`;

    view.innerHTML = `${backBtn}
      <h1>${isPartner() ? 'Team & HR' : 'My attendance'}</h1>
      ${state.me.role === 'employee' ? `
        ${punchHtml(mineToday, pol)}
        <h2>Ask for leave</h2>
        <form class="card" id="lvForm">
          <div class="row2"><div><label for="lvFrom" style="margin-top:0">From</label><input id="lvFrom" type="date" required min="${today}"></div><div><label for="lvTo" style="margin-top:0">To</label><input id="lvTo" type="date" required min="${today}"></div></div>
          <label for="lvKind">Type</label><select id="lvKind">${Number(pol.paid_leaves_per_month) ? `<option value="paid">Paid leave (${esc(pol.paid_leaves_per_month)} per month)</option>` : ''}<option value="unpaid">Unpaid leave (salary cut for those days)</option>${pol.half_day_allowed === false ? '' : '<option value="half_day">Half day</option>'}</select>
          <label for="lvWhy">Reason</label><input id="lvWhy" required placeholder="e.g. Family function">
          <button class="btn block" type="submit">Send to partners</button>
        </form>` : ''}
      ${isPartner() ? `
        <h2>Today</h2>
        ${employees.map((e) => { const a = att.find((x) => x.member_id === e.id && x.day === today); return `<div class="card"><div class="row"><b>${esc(e.name)}</b>
          <span class="pill ${a ? (a.out_at ? 'approved' : 'pending') : 'cancelled'}">${a ? (a.out_at ? 'Checked out' : 'At work') : 'Not checked in'}</span></div>
          ${a ? `<div class="muted">In ${esc(timeOf(a.in_at))}${a.late_min ? ` · <span class="neg">${a.late_min} min late</span>` : ''} · Out ${esc(timeOf(a.out_at))}
            ${a.in_photo ? `<button class="linkish" data-ph="${esc(a.in_photo)}">in selfie</button>` : ''} ${a.out_photo ? `<button class="linkish" data-ph="${esc(a.out_photo)}">out selfie</button>` : ''}</div>` : ''}</div>`; }).join('') || '<div class="empty">No employees.</div>'}` : ''}
      ${leaves.filter((l) => l.status === 'pending').length ? `<h2>Leave waiting</h2>${leaves.filter((l) => l.status === 'pending').map(leaveCard).join('')}` : ''}
      <h2>Salary · <select id="hrMonth" class="inline-select">${months.map((m) => `<option value="${m}" ${m === month ? 'selected' : ''}>${esc(monthName(m))}</option>`).join('')}</select></h2>
      ${pay.length ? pay.map(payRow).join('') : '<div class="empty">No salary data yet.</div>'}
      ${isPartner() ? `<div class="actions"><button class="btn small outline" id="hrPrint">Print payslips</button><button class="btn small outline" id="hrSalary">Change salary</button></div>` : ''}
      <h2>Attendance this month</h2>
      ${att.length ? `<div class="card table-wrap"><table><thead><tr><th>Day</th>${isPartner() ? '<th>Who</th>' : ''}<th>In</th><th>Out</th><th>Late</th></tr></thead><tbody>
        ${att.map((a) => `<tr><td>${esc(new Date(`${a.day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', weekday: 'short' }))}</td>${isPartner() ? `<td>${esc(memberName(a.member_id).split(' ')[0])}</td>` : ''}
          <td>${esc(timeOf(a.in_at))}</td><td>${esc(timeOf(a.out_at))}</td><td>${a.late_min ? `<span class="neg">${a.late_min}m</span>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No attendance yet this month.</div>'}
      <h2>HR rules</h2>
      <div class="card">${Object.keys(HR_LABEL).map((k) => `<div class="row" style="padding:5px 0"><span class="muted">${esc(HR_LABEL[k])}</span><b>${esc(pol[k] ?? '—')}</b></div>`).join('')}
        ${isPartner() ? '<button class="btn small outline" id="hrRules" style="margin-top:10px">Change HR rules</button><button class="btn small ghost" id="hrHere" style="margin-top:10px">Set store location to where I am</button>' : '<div class="hint">Partners change these together.</div>'}</div>
      ${leaves.filter((l) => l.status !== 'pending').length ? `<h2>Leave history</h2>${leaves.filter((l) => l.status !== 'pending').slice(0, 20).map(leaveCard).join('')}` : ''}`;
    wireBack(view);
    view.querySelector('#hrMonth').onchange = (e) => { state.hrMonth = e.target.value; VIEWS.hr(view); };
    view.querySelectorAll('[data-ph]').forEach((b) => { b.onclick = () => showProof(b.dataset.ph); });
    wirePunch(view, mineToday, () => VIEWS.hr(view));
    const lf = view.querySelector('#lvForm');
    if (lf) lf.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await q(sb.rpc('request_leave', { p_from: view.querySelector('#lvFrom').value, p_to: view.querySelector('#lvTo').value || view.querySelector('#lvFrom').value, p_kind: view.querySelector('#lvKind').value, p_reason: view.querySelector('#lvWhy').value }));
        toast('Sent to partners'); VIEWS.hr(view);
      } catch (err) { toast(errText(err), true); }
    };
    view.querySelectorAll('[data-lv]').forEach((b) => {
      b.onclick = async () => {
        const id = Number(b.closest('[data-l]').dataset.l);
        const ok = b.dataset.lv === 'approve';
        const v = await ask({ title: ok ? 'Approve leave' : 'Reject leave', fields: [{ name: 'note', label: ok ? 'Note (optional)' : 'Reason', required: !ok }], ok: ok ? 'Approve' : 'Reject', okClass: ok ? 'good' : 'bad' });
        if (!v) return;
        try { await q(sb.rpc('decide_leave', { p_id: id, p_approve: ok, p_note: v.note || null })); toast('Done'); VIEWS.hr(view); } catch (e) { toast(errText(e), true); }
      };
    });
    const hs = view.querySelector('#hrSalary');
    if (hs) hs.onclick = async () => {
      const v = await ask({ title: 'Change salary', html: `<p class="muted">All ${partners().length} partners must approve.</p>`, fields: [
        { name: 'm', label: 'Employee', type: 'select', options: employees.map((e) => [e.id, e.name]) },
        { name: 'salary', label: 'Monthly salary (₹)', type: 'number', required: true, value: (salaries[0] || {}).monthly_salary || '' },
        { name: 'why', label: 'Why?', required: true, placeholder: 'e.g. Joining salary / yearly raise' }], ok: 'Send for approval' });
      if (!v) return;
      try { await q(sb.rpc('raise_request', { p_type: 'salary_change', p_amount: num(v.salary), p_description: v.why, p_proof_path: null, p_payload: { member_id: v.m, salary: num(v.salary) } })); toast('Sent to partners'); } catch (e) { toast(errText(e), true); }
    };
    const hrules = view.querySelector('#hrRules');
    if (hrules) hrules.onclick = async () => {
      const keys = Object.keys(HR_LABEL).filter((k) => !['office_lat', 'office_lng'].includes(k));
      const v = await ask({ title: 'Change HR rules', html: '<p class="muted">Applies straight away. Logged, and all partners are told.</p>',
        fields: keys.map((k) => (k === 'weekly_off' ? { name: k, label: HR_LABEL[k], type: 'select', value: pol[k], options: ['None', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => [d, d]) }
          : k === 'half_day_allowed' ? { name: k, label: HR_LABEL[k], type: 'select', value: String(!!pol[k]), options: [['false', 'No'], ['true', 'Yes']] }
          : { name: k, label: HR_LABEL[k], type: /_start|_end|ot_after/.test(k) ? 'time' : 'number', value: pol[k] ?? '' })), ok: 'Save' });
      if (!v) return;
      const changed = {};
      keys.forEach((k) => { const nv = k === 'half_day_allowed' ? v[k] === 'true' : /_start|_end|ot_after|weekly_off/.test(k) ? v[k] : num(v[k]); if (String(nv ?? '') !== String(pol[k] ?? '')) changed[k] = nv; });
      if (!Object.keys(changed).length) return toast('Nothing changed');
      try { await q(sb.rpc('update_setting', { p_key: 'hr_policy', p_value: changed })); toast('HR rules saved'); VIEWS.hr(view); } catch (e) { toast(errText(e), true); }
    };
    const here = view.querySelector('#hrHere');
    if (here) here.onclick = async () => {
      const loc = await locate();
      if (!loc) return toast('Could not get location. Allow location and try at the store.', true);
      const v = await ask({ title: 'Lock attendance to the store?', html: `<p class="muted">Check-in will only work within ${esc(pol.office_radius_m || 200)} m of this spot (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}). Logged, and all partners are told.</p>`, ok: 'Lock to this spot' });
      if (!v) return;
      try { await q(sb.rpc('update_setting', { p_key: 'hr_policy', p_value: { office_lat: loc.lat, office_lng: loc.lng } })); toast('Attendance locked to the store'); VIEWS.hr(view); } catch (e) { toast(errText(e), true); }
    };
    const hp = view.querySelector('#hrPrint');
    if (hp) hp.onclick = () => printDoc(`Payslips ${monthName(month)}`, pay.map((p) => `<h1>${esc(biz().name)} · Payslip</h1><p>${esc(p.name)} · ${esc(monthName(month))}</p>
      <table>${[['Monthly salary', inr(p.monthly_salary)], ['Working days', p.working_days], ['Present', p.present_days], ['Paid leave', p.paid_leave], ['Unpaid leave', p.unpaid_leave], ['Absent', p.absent_days],
        ['Late marks', `${p.late_count} (${p.late_half_days} half-day cut)`], ['Day rate', inr(p.per_day)], ['Hourly rate', inr(p.per_hour ?? 0)], ['Overtime', `${p.ot_hours} h = ${inr(p.ot_pay)}`], ['Deductions', `− ${inr(p.deductions)}`]].map(([k, val]) => `<tr><td>${k}</td><td class="r">${esc(val)}</td></tr>`).join('')}
      <tr><td><b>Net pay</b></td><td class="r big">${esc(inr(p.net_pay))}</td></tr></table><div class="sig"><div>Employee</div><div>Partner</div><div>Partner</div><div>Date</div></div><div style="page-break-after:always"></div>`).join(''));
  };

  // ================================================================ COUPONS & COMBOS
  VIEWS.coupons = async (view) => {
    await loadStock();
    const [coupons, bundles, infl] = await Promise.all([
      q(sb.from('coupon_board').select('*').order('created_at', { ascending: false })),
      q(sb.from('bundles').select('*').order('created_at', { ascending: false })),
      q(sb.from('influencers').select('id,name').eq('active', true).order('name')),
    ]);
    const products = [...new Map(state.stock.map((v) => [v.product_id, v.product_name])).entries()];
    const chLabel = { online: 'Online only', store: 'In person only (store, events, stalls)', both: 'Online + in person' };
    const live = (c) => c.active && (!c.ends_at || new Date(c.ends_at) > Date.now()) && (!c.usage_limit || c.uses < c.usage_limit);
    view.innerHTML = `${backBtn}
      <h1>Coupons & combos</h1>
      <p class="sub">Customers type coupons at checkout; Mahendra types them in Sell. Combos apply on their own in the bag. One coupon per order.</p>
      ${isPartner() ? '<div class="actions" style="margin:0 0 12px"><button class="btn" id="newCoupon">+ New coupon</button><button class="btn outline" id="newBundle">+ New combo</button><button class="btn outline" id="teamCodes">Codes for every partner + Mahendra</button></div>' : ''}
      <h2>Coupons</h2>
      ${coupons.length ? coupons.map((c) => `<div class="card">
        <div class="row"><div><span class="code-tag">${esc(c.code)}</span> <span class="pill ${live(c) ? 'approved' : 'cancelled'}">${live(c) ? 'Live' : 'Off'}</span></div>
          <b class="amt">${c.kind === 'percent' ? `${Number(c.value)}% off` : `${esc(inr(c.value))} off`}</b></div>
        ${c.owner_name ? `<div style="margin-top:4px;color:var(--lime);font-weight:600;font-size:13px">${esc(c.owner_name)}'s personal code</div>` : ''}
        <div class="muted" style="margin-top:6px">${esc(chLabel[c.channel])}${Number(c.min_order) ? ` · min ${esc(inr(c.min_order))}` : ''}${c.max_discount ? ` · max ${esc(inr(c.max_discount))}` : ''}${c.first_order_only ? ' · first order only' : ''}
          · ${c.per_customer_limit}× per customer${c.usage_limit ? ` · ${c.usage_limit} total` : ''}${c.ends_at ? ` · ends ${esc(day(c.ends_at))}` : ''}${c.influencer_name ? ` · <b>${esc(c.influencer_name)}</b>` : ''}</div>
        ${c.description ? `<div class="muted">${esc(c.description)}</div>` : ''}
        <div class="row" style="margin-top:8px"><span>${c.uses} uses · ${esc(inr(c.revenue))} sales</span><span class="muted">${esc(inr(c.discount_given))} given</span></div>
        <div class="actions">${c.channel !== 'store' ? `<button class="btn small outline" data-share="${esc(c.code)}">Share shop link</button>` : ''}
          ${isPartner() ? `<button class="btn small ${c.active ? 'ghost' : ''}" data-tog="${c.id}" data-on="${c.active ? 0 : 1}">${c.active ? 'Turn off' : 'Turn on'}</button>` : ''}</div>
      </div>`).join('') : '<div class="empty">No coupons yet.</div>'}
      <h2>Combos</h2>
      ${bundles.length ? bundles.map((b) => `<div class="card"><div class="row"><b>${esc(b.name)}</b><span class="pill ${b.active ? 'approved' : 'cancelled'}">${b.active ? 'Live' : 'Off'}</span></div>
        <div class="muted">Any ${b.qty} for ${esc(inr(b.price))} · ${b.product_ids && b.product_ids.length ? b.product_ids.map((id) => esc((products.find((p) => p[0] === id) || [0, `#${id}`])[1])).join(', ') : 'all products'}</div>
        ${isPartner() ? `<div class="actions"><button class="btn small ghost" data-btog="${b.id}">${b.active ? 'Turn off' : 'Turn on'}</button></div>` : ''}</div>`).join('') : '<div class="empty">No combos yet. Try “Any 3 for ₹1,499”.</div>'}`;
    wireBack(view);
    view.querySelectorAll('[data-share]').forEach((b) => {
      b.onclick = async () => {
        const url = `${shopUrl()}?coupon=${encodeURIComponent(b.dataset.share)}`;
        try { if (navigator.share) await navigator.share({ title: 'SINDIICAT', text: `Use code ${b.dataset.share} on SINDIICAT`, url }); else { await navigator.clipboard.writeText(url); toast('Link copied: the code applies itself at checkout'); } } catch (_) { /* */ }
      };
    });
    view.querySelectorAll('[data-tog]').forEach((b) => { b.onclick = async () => { try { await q(sb.rpc('set_coupon_active', { p_id: Number(b.dataset.tog), p_active: b.dataset.on === '1' })); VIEWS.coupons(view); } catch (e) { toast(errText(e), true); } }; });
    view.querySelectorAll('[data-btog]').forEach((b) => {
      b.onclick = async () => { const x = bundles.find((y) => y.id === Number(b.dataset.btog)); try { await q(sb.rpc('save_bundle', { p: { ...x, product_ids: x.product_ids || [], active: !x.active } })); VIEWS.coupons(view); } catch (e) { toast(errText(e), true); } };
    });
    const tc = view.querySelector('#teamCodes');
    if (tc) tc.onclick = async () => {
      const team = state.members.filter((m) => m.active && !coupons.some((c) => c.member_id === m.id));
      if (!team.length) return toast('Everyone already has a personal code');
      const v = await ask({ title: 'Personal codes for the team', html: `<p class="muted">Creates one code for ${team.map((m) => esc(m.name.split(' ')[0])).join(', ')}. Customers get the discount; the sale is credited to that person (online and at the store).</p>`,
        fields: [{ name: 'value', label: 'Discount %', type: 'number', value: 10, required: true }, { name: 'per', label: 'Uses per customer', type: 'number', value: 1 }], ok: 'Create codes' });
      if (!v) return;
      let made = [];
      for (const m of team) {
        const code = `${m.name.split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}${Number(v.value)}`;
        try { await q(sb.rpc('save_coupon', { p: { code, kind: 'percent', value: num(v.value), channel: 'both', per_customer_limit: num(v.per) || 1, member_id: m.id, description: `${m.name}'s personal code` } })); made.push(code); } catch (e) { toast(`${code}: ${errText(e)}`, true); }
      }
      if (made.length) { C.confetti(0.6); toast(`Created ${made.join(', ')}`); }
      VIEWS.coupons(view);
    };
    const nc = view.querySelector('#newCoupon');
    if (nc) nc.onclick = () => couponDialog({}, infl, () => VIEWS.coupons(view));
    const nb = view.querySelector('#newBundle');
    if (nb) nb.onclick = async () => {
      const v = await ask({ title: 'New combo', html: '<p class="muted">The best combo applies by itself in the bag and at the store counter.</p>', fields: [
        { name: 'qty', label: 'How many tees', type: 'number', required: true, value: 3 },
        { name: 'price', label: 'For (₹ total)', type: 'number', required: true, placeholder: 'e.g. 1499' },
        { name: 'scope', label: 'Which tees', type: 'select', value: '', options: [['', 'Any product']].concat(products.map(([id, n]) => [id, `Only ${n}`])) },
        { name: 'name', label: 'Name customers see', placeholder: 'Any 3 for ₹1,499' }], ok: 'Create combo' });
      if (!v) return;
      try {
        await q(sb.rpc('save_bundle', { p: { name: v.name || `Any ${v.qty} for ${inr(v.price)}`, qty: Number(v.qty), price: num(v.price), product_ids: v.scope ? [Number(v.scope)] : [] } }));
        C.confetti(0.5); toast('Combo is live'); VIEWS.coupons(view);
      } catch (e) { toast(errText(e), true); }
    };
  };

  async function couponDialog(pre, infl, done) {
    const v = await ask({ title: 'New coupon', fields: [
      { name: 'code', label: 'Code', required: true, value: pre.code || '', placeholder: 'e.g. DIWALI15' },
      { name: 'kind', label: 'Type', type: 'select', value: 'percent', options: [['percent', '% off'], ['flat', '₹ off']] },
      { name: 'value', label: 'Value', type: 'number', required: true, placeholder: '15' },
      { name: 'channel', label: 'Where it works', type: 'select', value: pre.channel || 'both', options: [['both', 'Online + in person'], ['online', 'Online only'], ['store', 'In person only (store, events, stalls)']] },
      { name: 'min_order', label: 'Minimum order (₹)', type: 'number', value: 0 },
      { name: 'max_discount', label: 'Maximum discount (₹, optional)', type: 'number' },
      { name: 'per', label: 'Uses per customer', type: 'number', value: 1 },
      { name: 'limit', label: 'Total uses (optional)', type: 'number' },
      { name: 'ends', label: 'Ends on (optional)', type: 'date' },
      { name: 'first', label: 'Only for a first order?', type: 'select', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] },
      { name: 'inf', label: 'Influencer (special influencer discount)', type: 'select', value: pre.influencer_id || '', options: [['', '—']].concat(infl.map((i) => [i.id, i.name])) },
      { name: 'owner', label: 'Personal code of (sales are credited to them)', type: 'select', value: pre.member_id || '', options: [['', '—']].concat(state.members.filter((m) => m.active).map((m) => [m.id, m.name])) },
      { name: 'desc', label: 'Note (optional)', placeholder: 'e.g. Diwali Instagram post' }], ok: 'Create coupon' });
    if (!v) return;
    try {
      await q(sb.rpc('save_coupon', { p: { code: v.code, kind: v.kind, value: num(v.value), channel: v.channel, min_order: num(v.min_order) || 0, max_discount: num(v.max_discount),
        per_customer_limit: num(v.per) || 1, usage_limit: num(v.limit), ends_at: v.ends ? new Date(`${v.ends}T23:59:59+05:30`).toISOString() : null,
        first_order_only: v.first === 'yes', influencer_id: v.inf ? Number(v.inf) : null, member_id: v.owner || null, description: v.desc || null } }));
      C.confetti(0.5); toast(`${v.code.toUpperCase()} is live`); done();
    } catch (e) { toast(errText(e), true); }
  }

  // ================================================================ INFLUENCERS
  VIEWS.influencers = async (view) => {
    await loadStock();
    const rows = await q(sb.from('influencer_report').select('*').order('revenue', { ascending: false }));
    view.innerHTML = `${backBtn}
      <h1>Influencers</h1>
      <p class="sub">Give each creator their own coupon code. Sales with that code, what we paid them and gifted tees are tracked here.</p>
      <button class="btn block" id="newInf" style="margin-bottom:12px">+ Add influencer</button>
      ${rows.length ? rows.map((i) => { const cost = Number(i.paid); const roi = cost ? Number(i.revenue) / cost : null; return `<div class="card" data-i="${i.id}">
        <div class="row"><div><b>${esc(i.name)}</b> <span class="muted">${esc(i.handle || '')}${i.followers ? ` · ${Number(i.followers).toLocaleString('en-IN')} followers` : ''}</span></div>${i.active ? '' : '<span class="pill cancelled">Inactive</span>'}</div>
        <div class="kpi-row"><div><span>Orders</span><b>${i.orders}</b></div><div><span>Sales</span><b>${esc(inr(i.revenue))}</b></div><div><span>Paid</span><b>${esc(inr(cost))}</b></div><div><span>Tees gifted</span><b>${i.gifts}</b></div></div>
        <div class="muted">${i.codes ? `Codes: <b>${esc(i.codes)}</b>` : 'No code yet'}${roi !== null ? ` · <b class="${roi >= 1 ? 'pos' : 'neg'}">${roi.toFixed(1)}× return</b>` : ''}</div>
        <div class="actions">${isPartner() ? '<button class="btn small" data-code="1">Create code</button>' : ''}<button class="btn small outline" data-gift="1">Gift tees</button><button class="btn small outline" data-pay="1">Record payment</button><button class="btn small ghost" data-ed="1">Edit</button></div>
      </div>`; }).join('') : '<div class="empty">No influencers yet.</div>'}`;
    wireBack(view);
    const form = async (i = {}) => {
      const v = await ask({ title: i.id ? 'Edit influencer' : 'Add influencer', fields: [
        { name: 'name', label: 'Name', required: true, value: i.name || '' }, { name: 'handle', label: 'Handle', value: i.handle || '', placeholder: '@name' },
        { name: 'platform', label: 'Platform', type: 'select', value: i.platform || 'Instagram', options: [['Instagram', 'Instagram'], ['YouTube', 'YouTube'], ['Snapchat', 'Snapchat'], ['Other', 'Other']] },
        { name: 'followers', label: 'Followers', type: 'number', value: i.followers || '' }, { name: 'phone', label: 'Phone', value: i.phone || '' },
        { name: 'city', label: 'City', value: i.city || '' }, { name: 'notes', label: 'Notes (deal, deliverables)', type: 'textarea', value: i.notes || '' },
        ...(i.id ? [{ name: 'active', label: 'Status', type: 'select', value: i.active ? '1' : '0', options: [['1', 'Active'], ['0', 'Inactive']] }] : [])], ok: 'Save' });
      if (!v) return;
      try { await q(sb.rpc('save_influencer', { p: { id: i.id || null, ...v, followers: num(v.followers), active: v.active ? v.active === '1' : true } })); VIEWS.influencers(view); } catch (e) { toast(errText(e), true); }
    };
    view.querySelector('#newInf').onclick = () => form();
    view.querySelectorAll('[data-i]').forEach((card) => {
      const i = rows.find((x) => x.id === Number(card.dataset.i));
      card.querySelector('[data-ed]').onclick = () => form(i);
      const cb = card.querySelector('[data-code]');
      if (cb) cb.onclick = () => couponDialog({ code: (i.handle || i.name).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 14) + '10', channel: 'online', influencer_id: i.id }, [i], () => VIEWS.influencers(view));
      card.querySelector('[data-pay]').onclick = () => { state.newType = 'expense'; state.newCat = 'influencer'; go('more', 'requests'); };
      card.querySelector('[data-gift]').onclick = async () => {
        const vars = state.stock.filter((v) => v.active && v.stock > 0);
        const v = await ask({ title: `Gift tees to ${i.name}`, html: `<p class="muted">Stock goes out only after all ${partners().length} partners approve.</p>`, fields: [
          { name: 'v', label: 'Which tee', type: 'select', options: vars.map((x) => [x.variant_id, `${x.product_name} · ${x.colour} / ${x.size} (${x.stock})`]) },
          { name: 'qty', label: 'Pieces', type: 'number', value: 1, required: true }, { name: 'why', label: 'For what?', required: true, placeholder: 'Reel + 2 stories' }], ok: 'Send for approval' });
        if (!v) return;
        try { await q(sb.rpc('raise_request', { p_type: 'stock_writeoff', p_amount: null, p_description: `Gift to ${i.name}: ${v.why}`, p_proof_path: null, p_payload: { variant_id: Number(v.v), qty: Number(v.qty), influencer_id: i.id } })); toast('Sent to partners'); } catch (e) { toast(errText(e), true); }
      };
    });
  };

  // ================================================================ PARTNER VOTING
  VIEWS.decisions = async (view) => {
    const rows = await q(sb.from('request_board').select('*').eq('type', 'decision').order('created_at', { ascending: false }).limit(100));
    view.innerHTML = `${backBtn}
      <h1>Partner voting</h1>
      <p class="sub">Big calls (a new drop, a second store, hiring, a price strategy) get proposed, voted and stored forever. No more “who agreed to this?”.</p>
      <button class="btn block" id="newDec" style="margin-bottom:12px">+ Propose a decision</button>
      ${rows.length ? rows.map((r) => requestCard(r)).join('') : '<div class="empty">No decisions yet.</div>'}`;
    wireBack(view);
    wireRequestCards(view, () => VIEWS.decisions(view));
    view.querySelector('#newDec').onclick = async () => {
      const n = partners().length;
      const v = await ask({ title: 'Propose a decision', fields: [
        { name: 'title', label: 'Decision', required: true, placeholder: 'Launch Drop 02 with 300 pieces in December' },
        { name: 'details', label: 'Details (budget, dates, who does what)', type: 'textarea' },
        { name: 'rule', label: 'Passes with', type: 'select', value: 'all', options: [['all', `All ${n} partners`], ['majority', `Majority (${Math.floor(n / 2) + 1} of ${n})`]] }], ok: 'Start the vote' });
      if (!v) return;
      try { await q(sb.rpc('raise_request', { p_type: 'decision', p_amount: null, p_description: v.title, p_proof_path: null, p_payload: { rule: v.rule, details: v.details || null } })); toast('Vote started. Your yes is counted.'); VIEWS.decisions(view); } catch (e) { toast(errText(e), true); }
    };
  };

  // ================================================================ REPORTS (partners)
  const REPORTS = [['demand', 'Best sellers'], ['people', 'Sales by person'], ['customers', 'Customers'], ['deadstock', 'Slow stock'], ['returns', 'Returns & RTO'], ['profit', 'Profit per tee'], ['monthly', 'Monthly report'], ['ads', 'Ads & influencers'], ['forecast', 'Cash forecast'], ['investor', 'Investor view']];
  VIEWS.reports = async (view) => {
    const list = isPartner() ? REPORTS : REPORTS.filter(([k]) => k === 'demand');
    const r = list.some(([k]) => k === state.report) ? state.report : 'demand';
    view.innerHTML = `${state.tab === 'more' ? backBtn : ''}<h1>Reports</h1>
      <div class="seg">${list.map(([k, l]) => `<button data-r="${k}" class="${r === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="rep"><div class="empty loading">Loading…</div></div>`;
    wireBack(view);
    view.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { state.report = b.dataset.r; VIEWS.reports(view); }; });
    const el = view.querySelector('#rep');
    try { await REPORT_VIEWS[r](el); } catch (e) { el.innerHTML = `<div class="card warnbox">${esc(errText(e))}</div>`; }
  };
  const bars = (rows, key, label) => {
    const max = Math.max(1, ...rows.map((x) => Math.abs(Number(x[key]) || 0)));
    return `<div class="hbars">${rows.map((x) => `<div class="hbar"><span class="l">${esc(label(x))}</span><span class="b"><i class="${Number(x[key]) < 0 ? 'neg' : ''}" style="width:${(Math.abs(Number(x[key]) || 0) / max) * 100}%"></i></span><span class="v">${esc(inr(x[key]))}</span></div>`).join('')}</div>`;
  };
  const REPORT_VIEWS = {
    async demand(el) { await demandCard(el); },

    async people(el) {
      const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return monthKey(d); });
      const m = state.repMonth2 || months[0];
      const rows = await q(sb.rpc('target_progress', { p_month: m }));
      const biz = rows.find((r) => !r.member_id) || {};
      el.innerHTML = `<select id="pm" class="inline-select" style="margin-bottom:10px">${months.map((x) => `<option value="${x}" ${x === m ? 'selected' : ''}>${esc(monthName(x))}</option>`).join('')}</select>
        <div class="card table-wrap"><table><thead><tr><th>Person</th><th class="r">Bills</th><th class="r">Pieces</th><th class="r">Sales</th><th class="r">Target</th></tr></thead><tbody>
        ${rows.filter((r) => r.member_id).sort((a, b) => b.amount - a.amount).map((r) => `<tr><td>${esc(r.name)}<div class="muted">${esc(r.role)}</div></td><td class="r">${r.orders}</td><td class="r">${r.pcs}</td><td class="r">${esc(inr(r.amount))}</td>
          <td class="r">${r.target_pcs ? `${Math.round((r.pcs / r.target_pcs) * 100)}% of ${r.target_pcs}` : '—'}</td></tr>`).join('')}
        <tr><td><b>Whole business</b></td><td class="r"><b>${biz.orders || 0}</b></td><td class="r"><b>${biz.pcs || 0}</b></td><td class="r"><b>${esc(inr(biz.amount))}</b></td><td class="r">${biz.target_pcs ? `${Math.round((biz.pcs / biz.target_pcs) * 100)}%` : '—'}</td></tr></tbody></table></div>`;
      el.querySelector('#pm').onchange = (e) => { state.repMonth2 = e.target.value; REPORT_VIEWS.people(el); };
    },

    async customers(el) {
      const rows = await q(sb.from('customer_board').select('*').order('spend', { ascending: false, nullsFirst: false }).limit(300));
      const repeat = rows.filter((r) => Number(r.orders) > 1);
      el.innerHTML = `<div class="kpis"><div class="kpi"><span>Customers</span><b>${rows.length}</b></div><div class="kpi"><span>Came back</span><b>${repeat.length}</b><small>${rows.length ? Math.round((repeat.length / rows.length) * 100) : 0}% repeat</small></div>
          <div class="kpi"><span>Avg spend</span><b>${esc(inr(rows.length ? Math.round(rows.reduce((t, r) => t + Number(r.spend || 0), 0) / rows.length) : 0))}</b></div></div>
        <h2>Top customers</h2><div class="card table-wrap"><table><thead><tr><th>Customer</th><th class="r">Orders</th><th class="r">Spent</th><th class="r">Last</th></tr></thead><tbody>
        ${rows.slice(0, 50).map((r) => `<tr><td>${esc(r.name)}<div class="muted">${esc(r.phone)}${Number(r.rto) ? ` · <span class="neg">${r.rto} RTO</span>` : ''}${r.points ? ` · ${r.points} pts` : ''}</div></td><td class="r">${r.orders}</td><td class="r">${esc(inr(r.spend))}</td><td class="r">${esc(ago(r.last_order))}</td></tr>`).join('')}</tbody></table></div>
        <p class="hint">Message your repeat customers first when a new drop lands. They buy again.</p>`;
    },

    async deadstock(el) {
      await loadStock();
      const d = await q(sb.rpc('demand_report', { p_days: 30 }));
      const sold = new Map((d.products || []).map((x) => [x.product_id, Number(x.units)]));
      const prods = [...new Map(state.stock.filter((v) => v.active && v.product_active).map((v) => [v.product_id, v])).values()].map((p) => {
        const pcs = state.stock.filter((v) => v.product_id === p.product_id).reduce((t, v) => t + Math.max(0, v.stock), 0);
        const s30 = sold.get(p.product_id) || 0;
        return { ...p, pcs, s30, days: s30 ? Math.round((pcs / s30) * 30) : null };
      }).filter((p) => p.pcs > 0).sort((a, b) => (b.days ?? 9999) - (a.days ?? 9999));
      el.innerHTML = `<p class="sub">Tees with stock that is not moving. "Days of stock" = how long the current stock lasts at the last 30 days' speed.</p>
        <div class="card table-wrap"><table><thead><tr><th>Tee</th><th class="r">In stock</th><th class="r">Sold 30d</th><th class="r">Days of stock</th><th class="r">Money stuck</th></tr></thead><tbody>
        ${prods.map((p) => `<tr><td>${esc(p.product_name)}</td><td class="r">${p.pcs}</td><td class="r">${p.s30}</td><td class="r ${p.days === null || p.days > 90 ? 'neg' : ''}">${p.days === null ? 'not selling' : p.days}</td>
          <td class="r">${esc(inr(p.pcs * Number(p.cost_price || p.price)))}</td></tr>`).join('')}</tbody></table></div>
        <p class="hint">Ideas for slow stock: put it in a combo, give it to an influencer, or run a store-only coupon.</p>`;
    },

    async returns(el) {
      const [orders, svc] = await Promise.all([
        q(sb.from('orders').select('id,status,payment_method,channel,address,total,created_at').gte('created_at', istStart(new Date(Date.now() - 90 * 864e5).toLocaleDateString('en-CA')))),
        q(sb.from('service_board').select('*').order('created_at', { ascending: false }).limit(100)),
      ]);
      const shipped = orders.filter((o) => ['shipped', 'delivered', 'rto', 'returned'].includes(o.status));
      const rto = shipped.filter((o) => o.status === 'rto');
      const rate = (a) => (a.length ? Math.round((a.filter((o) => o.status === 'rto').length / a.length) * 100) : 0);
      const cod = shipped.filter((o) => o.payment_method === 'cod'), pre = shipped.filter((o) => o.payment_method !== 'cod');
      const cities = {};
      rto.forEach((o) => { const c = (o.address && o.address.city) || '—'; cities[c] = (cities[c] || 0) + 1; });
      el.innerHTML = `<p class="sub">Last 90 days of shipped orders.</p>
        <div class="kpis"><div class="kpi"><span>RTO rate</span><b class="${rate(shipped) > 20 ? 'neg' : ''}">${rate(shipped)}%</b><small>${rto.length} of ${shipped.length}</small></div>
          <div class="kpi"><span>COD RTO</span><b>${rate(cod)}%</b></div><div class="kpi"><span>Prepaid RTO</span><b>${rate(pre)}%</b></div>
          <div class="kpi"><span>Exchanges</span><b>${svc.filter((r) => r.kind === 'replacement').length}</b></div><div class="kpi"><span>Returns</span><b>${svc.filter((r) => r.kind === 'return').length}</b></div></div>
        ${Object.keys(cities).length ? `<h2>RTO by city</h2><div class="card">${Object.entries(cities).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<div class="row"><span>${esc(c)}</span><b>${n}</b></div>`).join('')}
          <div class="hint">Cities with many RTOs: block COD for their pincodes in Settings.</div></div>` : ''}
        <h2>Why customers asked for exchange / return</h2><div class="card">${svc.slice(0, 20).map((r) => `<div style="padding:6px 0;border-bottom:1px solid var(--line)">${esc(r.reason)}<div class="muted">${esc(r.order_no)} · ${r.kind === 'replacement' ? 'exchange' : 'return'} · ${esc(r.status)}</div></div>`).join('') || '<div class="muted">None yet.</div>'}</div>`;
    },
    async profit(el) {
      const [prod, drops, fits] = await Promise.all([q(sb.from('product_profit').select('*').order('profit', { ascending: false })), q(sb.from('drop_profit').select('*').order('profit', { ascending: false })), q(sb.from('fit_profit').select('*')).catch(() => [])]);
      const noCost = prod.filter((p) => !Number(p.cost_price) && Number(p.units_sold));
      const tot = prod.reduce((a, p) => ({ rev: a.rev + Number(p.revenue), cost: a.cost + Number(p.cost), profit: a.profit + Number(p.profit), units: a.units + Number(p.units_sold) }), { rev: 0, cost: 0, profit: 0, units: 0 });
      el.innerHTML = `<p class="sub">Paid, not returned orders. Revenue is after every discount; cost is what that tee cost when it was sold.</p>
        <div class="grid"><div class="stat"><div class="k">Gross profit</div><div class="v">${signed(tot.profit)}</div></div><div class="stat"><div class="k">Margin</div><div class="v">${tot.rev ? Math.round((tot.profit / tot.rev) * 100) : 0}%</div></div>
          <div class="stat"><div class="k">Profit per tee</div><div class="v">${esc(inr(tot.units ? Math.round(tot.profit / tot.units) : 0))}</div></div><div class="stat"><div class="k">Tees sold</div><div class="v">${tot.units}</div></div></div>
        ${noCost.length ? `<div class="card warnbox" style="margin-top:12px">${noCost.length} product(s) have no cost price, so their profit looks too high: ${noCost.map((p) => esc(p.name)).join(', ')}. Set it in Stock → Edit.</div>` : ''}
        <h2>By type: Oversized, Regular Fit, Hoodie</h2>${fitCompare(fits)}
        <h2>By drop</h2>${drops.length ? bars(drops, 'profit', (d) => d.drop_name) : '<div class="empty">No sales yet.</div>'}
        <div class="card table-wrap" style="margin-top:10px"><table><thead><tr><th>Drop</th><th class="r">Tees</th><th class="r">Revenue</th><th class="r">Margin</th></tr></thead><tbody>
          ${drops.map((d) => `<tr><td>${esc(d.drop_name)}</td><td class="r">${d.units_sold}</td><td class="r">${esc(inr(d.revenue))}</td><td class="r">${d.margin_pct ?? '—'}%</td></tr>`).join('')}</tbody></table></div>
        <h2>By tee</h2><div class="card table-wrap"><table><thead><tr><th>Tee</th><th class="r">Sold</th><th class="r">Cost/pc</th><th class="r">Profit</th><th class="r">Per tee</th></tr></thead><tbody>
          ${prod.map((p) => `<tr><td>${esc(p.name)}${fitTag(p.fit)}<div class="muted">${esc(inr(p.price))} · ${p.margin_pct ?? '—'}%</div></td><td class="r">${p.units_sold}</td><td class="r">${Number(p.cost_price) ? esc(inr(p.cost_price)) : '<span class="neg">not set</span>'}</td>
            <td class="r">${signed(p.profit)}</td><td class="r">${esc(inr(Number(p.units_sold) ? Math.round(p.profit / p.units_sold) : 0))}</td></tr>`).join('')}</tbody></table></div>`;
    },

    async monthly(el) {
      const [rows, pos] = await Promise.all([q(sb.from('monthly_report').select('*').order('month', { ascending: false })), q(sb.from('partner_positions').select('*'))]);
      if (!rows.length) { el.innerHTML = '<div class="empty">No activity yet.</div>'; return; }
      const m = state.repMonth && rows.find((x) => x.month === state.repMonth) ? state.repMonth : rows[0].month;
      const r = rows.find((x) => x.month === m);
      const end = new Date(`${m}T00:00:00`); end.setMonth(end.getMonth() + 1);
      const [ledger, top] = await Promise.all([
        q(sb.from('ledger').select('kind,amount,category,description').gte('entry_date', m).lt('entry_date', end.toISOString().slice(0, 10))),
        q(sb.from('order_board').select('items,status,created_at').gte('created_at', istStart(m)).lt('created_at', istStart(end.toISOString().slice(0, 10))).neq('status', 'cancelled')),
      ]);
      const byCat = {};
      ledger.filter((x) => x.kind === 'expense').forEach((x) => { const k = x.category || 'other'; byCat[k] = (byCat[k] || 0) - Number(x.amount); });
      const tees = {};
      top.forEach((o) => (o.items || []).forEach((i) => { tees[i.name] = (tees[i.name] || 0) + i.qty; }));
      const topTees = Object.entries(tees).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const net = Number(r.net_result);
      const rule = net >= 0 ? state.settings.profit_rule : state.settings.loss_rule;
      const split = state.settings.custom_split || {};
      const share = (p) => (rule === 'equal' ? 1 / pos.length : rule === 'investment' ? Number(p.investment_share) : Number(split[p.partner_id] || 0) / 100);
      const catName = (k) => (EXP_CAT.find((c) => c[0] === k) || [0, k])[1];
      const html = `
        <h1>${esc(biz().name)} · ${esc(monthName(m))}</h1><p class="muted">Monthly partner report · made ${esc(day(new Date()))}</p>
        <h2>Money</h2><table>
          <tr><td>Sales</td><td class="r">${esc(inr(r.sales))}</td></tr><tr><td>Refunds</td><td class="r">− ${esc(inr(r.refunds))}</td></tr>
          <tr><td>Other income</td><td class="r">${esc(inr(r.other_income))}</td></tr>
          ${Object.entries(byCat).map(([k, v]) => `<tr><td>Expense · ${esc(catName(k))}</td><td class="r">− ${esc(inr(v))}</td></tr>`).join('')}
          <tr><td><b>Net result for the month</b></td><td class="r big">${esc(inr(net))}</td></tr>
          <tr><td class="muted">Cost of the tees sold (for margin, already inside production expenses)</td><td class="r muted">${esc(inr(r.cost_of_goods))}</td></tr></table>
        <h2>Each partner's share of this month (${esc(RULE[rule] || rule)})</h2><table>
          ${pos.map((p) => `<tr><td>${esc(p.name)}</td><td class="r">${(share(p) * 100).toFixed(1)}%</td><td class="r"><b>${esc(inr(Math.round(net * share(p))))}</b></td></tr>`).join('')}</table>
        <h2>Orders & customers</h2><table>
          <tr><td>Orders</td><td class="r">${r.orders}</td></tr><tr><td>Pieces</td><td class="r">${r.pieces}</td></tr><tr><td>Average order</td><td class="r">${esc(inr(r.avg_order_value))}</td></tr>
          <tr><td>New customers</td><td class="r">${r.new_customers}</td></tr><tr><td>Repeat customers</td><td class="r">${r.repeat_customers}</td></tr>
          <tr><td>RTO / returned</td><td class="r">${r.rto_orders} / ${r.returned_orders}${r.orders ? ` (${Math.round(((Number(r.rto_orders) + Number(r.returned_orders)) / r.orders) * 100)}%)` : ''}</td></tr>
          <tr><td>Ad spend</td><td class="r">${esc(inr(r.ad_spend))}${Number(r.ad_spend) && Number(r.new_customers) ? ` · ${esc(inr(Math.round(r.ad_spend / r.new_customers)))} per new customer` : ''}</td></tr></table>
        ${topTees.length ? `<h2>Best sellers</h2><table>${topTees.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="r">${c} pcs</td></tr>`).join('')}</table>` : ''}
        <div class="sig">${pos.map((p) => `<div>${esc(p.name)}</div>`).join('')}</div>`;
      el.innerHTML = `<div class="row" style="align-items:center;margin-bottom:10px"><select id="repM" class="inline-select">${rows.map((x) => `<option value="${x.month}" ${x.month === m ? 'selected' : ''}>${esc(monthName(x.month))}</option>`).join('')}</select>
          <span><button class="btn small outline" id="repPrint">${NATIVE ? 'Share' : 'Print / PDF'}</button> <button class="btn small good" id="repWa">WhatsApp summary</button></span></div>
        <div class="card report">${html}</div>`;
      el.querySelector('#repM').onchange = (e) => { state.repMonth = e.target.value; REPORT_VIEWS.monthly(el); };
      el.querySelector('#repPrint').onclick = () => printDoc(`SINDIICAT ${monthName(m)}`, html);
      el.querySelector('#repWa').onclick = () => openExternal(`https://wa.me/?text=${encodeURIComponent([`*SINDIICAT · ${monthName(m)}*`, `Sales ${inr(r.sales)} · ${r.orders} orders · ${r.pieces} pcs`,
        `Expenses ${inr(r.expenses)} (ads ${inr(r.ad_spend)})`, `*Net ${inr(net)}*`, ...pos.map((p) => `${p.name}: ${inr(Math.round(net * share(p)))}`),
        `New customers ${r.new_customers} · repeat ${r.repeat_customers} · RTO ${r.rto_orders}`].join('\n'))}`);
    },

    async ads(el) {
      const [ads, infl, months] = await Promise.all([q(sb.from('ad_report').select('*').order('spend', { ascending: false })), q(sb.from('influencer_report').select('*')), q(sb.from('monthly_report').select('month,ad_spend,new_customers,sales').order('month'))]);
      const spend = ads.reduce((t, a) => t + Number(a.spend), 0);
      const rev = ads.reduce((t, a) => t + Number(a.revenue), 0);
      const newC = months.reduce((t, m) => t + Number(m.new_customers), 0);
      el.innerHTML = `<p class="sub">Tag every ad expense with a campaign name, and use the same word in the shop link: <code>${esc(shopUrl())}?utm_campaign=diwali</code>. Orders from that link are counted here.</p>
        <div class="grid"><div class="stat"><div class="k">Ad spend</div><div class="v">${esc(inr(spend))}</div></div><div class="stat"><div class="k">Sales from tagged links</div><div class="v">${esc(inr(rev))}</div></div>
          <div class="stat"><div class="k">Return on ads</div><div class="v ${rev >= spend ? 'pos' : 'neg'}">${spend ? `${(rev / spend).toFixed(1)}×` : '—'}</div></div><div class="stat"><div class="k">Cost per new customer</div><div class="v">${newC && spend ? esc(inr(Math.round(spend / newC))) : '—'}</div></div></div>
        <h2>Campaigns</h2>${ads.length ? `<div class="card table-wrap"><table><thead><tr><th>Campaign</th><th class="r">Spend</th><th class="r">Orders</th><th class="r">Sales</th><th class="r">ROAS</th></tr></thead><tbody>
          ${ads.map((a) => `<tr><td>${esc(a.campaign)}</td><td class="r">${esc(inr(a.spend))}</td><td class="r">${a.orders}</td><td class="r">${esc(inr(a.revenue))}</td><td class="r ${Number(a.revenue) >= Number(a.spend) ? 'pos' : 'neg'}">${Number(a.spend) ? (a.revenue / a.spend).toFixed(1) : '—'}×</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No ad expenses yet. Add one in Money entry → Expense → Ads.</div>'}
        <h2>Monthly ad spend</h2>${months.length ? bars(months.slice(-6), 'ad_spend', (m) => shortMonth(m.month)) : ''}
        <h2>Influencers</h2>${infl.length ? `<div class="card table-wrap"><table><thead><tr><th>Name</th><th class="r">Paid</th><th class="r">Gifts</th><th class="r">Sales</th></tr></thead><tbody>
          ${infl.map((i) => `<tr><td>${esc(i.name)}<div class="muted">${esc(i.codes || '')}</div></td><td class="r">${esc(inr(i.paid))}</td><td class="r">${i.gifts}</td><td class="r">${esc(inr(i.revenue))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No influencers yet.</div>'}`;
    },

    async forecast(el) {
      const [sum, months, pend, cod, pay] = await Promise.all([
        q(sb.from('business_summary').select('*').single()),
        q(sb.from('monthly_report').select('*').order('month')),
        q(sb.from('request_board').select('type,amount').eq('status', 'pending')),
        q(sb.from('orders').select('total').eq('payment_method', 'cod').eq('payment_status', 'pending').in('status', ['confirmed', 'packed', 'shipped'])),
        q(sb.from('employee_pay').select('monthly_salary')),
      ]);
      const thisM = monthKey();
      const past = months.filter((m) => m.month < thisM).slice(-3);
      const basis = past.length ? past : months.slice(-1);
      const avg = (k) => (basis.length ? basis.reduce((t, m) => t + Number(m[k] || 0), 0) / basis.length : 0);
      const inflow = avg('sales') - avg('refunds') + avg('other_income');
      const outflow = avg('expenses');
      const netM = inflow - outflow;
      const bal = Number(sum.cash_balance);
      const pendingOut = pend.filter((r) => ['expense', 'partner_payout'].includes(r.type)).reduce((t, r) => t + Number(r.amount || 0), 0);
      const codIn = cod.reduce((t, o) => t + Number(o.total), 0) * 0.7; // ~30% of COD comes back as RTO
      const salary = pay.reduce((t, p) => t + Number(p.monthly_salary), 0);
      const start = bal + codIn - pendingOut;
      const rows = [1, 2, 3].map((i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); return { month: monthKey(d), bal: Math.round(start + netM * i) }; });
      el.innerHTML = `<p class="sub">Based on the average of ${basis.length ? `the last ${basis.length} month(s)` : 'no full month yet'}. A guide, not a promise: drops and big orders change it.</p>
        <div class="grid">
          <div class="stat hero"><div class="k">Money in the business now</div><div class="v">${esc(inr(bal))}</div></div>
          <div class="stat"><div class="k">Avg money in / month</div><div class="v pos">${esc(inr(Math.round(inflow)))}</div></div>
          <div class="stat"><div class="k">Avg money out / month</div><div class="v neg">${esc(inr(Math.round(outflow)))}</div></div>
          <div class="stat"><div class="k">COD on the way (after ~30% RTO)</div><div class="v">${esc(inr(Math.round(codIn)))}</div></div>
          <div class="stat"><div class="k">Waiting for approval to pay</div><div class="v">${esc(inr(pendingOut))}</div></div></div>
        <h2>Next 3 months</h2>${bars(rows, 'bal', (x) => shortMonth(x.month))}
        <div class="card" style="margin-top:12px">${netM >= 0 ? `<b class="pos">Growing about ${esc(inr(Math.round(netM)))} a month.</b>` : `<b class="neg">Spending ${esc(inr(Math.round(-netM)))} more than earning each month.</b>
          ${start > 0 ? ` Money lasts about <b>${Math.max(0, Math.floor(start / -netM))} month(s)</b> at this pace.` : ' Add capital or cut costs.'}`}
          ${salary ? `<div class="muted" style="margin-top:6px">Includes salary of about ${esc(inr(salary))} a month once it is booked as an expense.</div>` : ''}</div>`;
    },

    async investor(el) {
      const [sum, months, prod, cust, pos] = await Promise.all([
        q(sb.from('business_summary').select('*').single()), q(sb.from('monthly_report').select('*').order('month')),
        q(sb.from('product_profit').select('revenue,profit,units_sold')), q(sb.from('customer_board').select('orders,spend,rto')), q(sb.from('partner_positions').select('*')),
      ]);
      const rev = Number(sum.total_sales) - Number(sum.total_refunds);
      const gp = prod.reduce((t, p) => t + Number(p.profit), 0);
      const prodRev = prod.reduce((t, p) => t + Number(p.revenue), 0);
      const orders = months.reduce((t, m) => t + Number(m.orders), 0);
      const rto = months.reduce((t, m) => t + Number(m.rto_orders) + Number(m.returned_orders), 0);
      const ad = months.reduce((t, m) => t + Number(m.ad_spend), 0);
      const newC = months.reduce((t, m) => t + Number(m.new_customers), 0);
      const repeat = cust.length ? cust.filter((c) => Number(c.orders) > 1).length / cust.length : 0;
      const aov = orders ? rev / orders : 0;
      const ordersPerCust = cust.length ? cust.reduce((t, c) => t + Number(c.orders), 0) / cust.length : 0;
      const margin = prodRev ? gp / prodRev : 0;
      const ltv = aov * ordersPerCust * margin;
      const cac = newC ? ad / newC : 0;
      const capital = pos.reduce((t, p) => t + Number(p.capital), 0);
      const last = months.filter((m) => m.month < monthKey()).slice(-2);
      const growth = last.length === 2 && Number(last[0].sales) ? (last[1].sales - last[0].sales) / last[0].sales : null;
      const kpi = (k, v, note = '') => `<div class="kpi"><span>${k}</span><b>${v}</b>${note ? `<small>${note}</small>` : ''}</div>`;
      const html = `<h1>${esc(biz().name)} · key numbers</h1><p class="muted">As of ${esc(day(new Date()))} · from the locked books and order history</p>
        <div class="kpis">
          ${kpi('Net revenue', esc(inr(rev)))}${kpi('Orders', orders)}${kpi('Average order', esc(inr(Math.round(aov))))}
          ${kpi('Gross margin', `${Math.round(margin * 100)}%`, 'after discounts, on tees sold')}${kpi('Repeat customers', `${Math.round(repeat * 100)}%`, `${cust.length} customers`)}${kpi('Returns + RTO', `${orders ? Math.round((rto / orders) * 100) : 0}%`)}
          ${kpi('Cost per new customer', cac ? esc(inr(Math.round(cac))) : '—', 'ad spend ÷ new customers')}${kpi('Customer lifetime profit', esc(inr(Math.round(ltv))))}${kpi('LTV : CAC', cac ? `${(ltv / cac).toFixed(1)}×` : '—', 'above 3× is healthy')}
          ${kpi('Capital invested', esc(inr(capital)))}${kpi('Profit / loss so far', esc(inr(sum.business_result)))}${kpi('Month-on-month sales', growth === null ? '—' : `${growth >= 0 ? '+' : ''}${Math.round(growth * 100)}%`)}
        </div>
        <h2>Monthly net sales</h2>
        <table>${months.slice(-12).map((m) => `<tr><td>${esc(monthName(m.month))}</td><td class="r">${esc(inr(Number(m.sales) - Number(m.refunds)))}</td><td class="r">${m.orders} orders</td><td class="r">${esc(inr(m.net_result))} net</td></tr>`).join('')}</table>
        <h2>Ownership & capital</h2><table>${pos.map((p) => `<tr><td>${esc(p.name)}</td><td class="r">${esc(inr(p.capital))}</td><td class="r">${esc(pct(p.result_share))} of profit</td></tr>`).join('')}</table>
        <p class="muted" style="margin-top:16px">Every rupee is in permanent books: no entry can be edited or deleted, money out needs partner approval, and each month is signed by all partners.</p>`;
      el.innerHTML = `<div class="actions" style="margin:0 0 10px"><button class="btn small outline" id="invPrint">${NATIVE ? 'Share' : 'Print / save PDF'}</button></div>
        <div class="card report investor">${html}</div>
        <h2>Monthly net sales</h2>${months.length ? bars(months.slice(-6).map((m) => ({ ...m, net: Number(m.sales) - Number(m.refunds) })), 'net', (m) => shortMonth(m.month)) : ''}`;
      el.querySelector('#invPrint').onclick = () => printDoc('SINDIICAT key numbers', html);
    },
  };

  // ---------------- COD blocked pincodes (in Shop settings)
  async function codPins(root) {
    const rows = await q(sb.from('cod_blocked_pincodes').select('*').order('created_at', { ascending: false }));
    root.innerHTML = `<h2>No-COD pincodes</h2><p class="sub">Pincodes with too many RTOs. Customers there can only pay online.</p>
      <div class="card">${rows.map((r) => `<div class="row" style="padding:6px 0"><span><b>${esc(r.pincode)}</b> <span class="muted">${esc(r.reason || '')}</span></span><button class="linkish" data-unpin="${esc(r.pincode)}">Allow COD</button></div>`).join('') || '<div class="muted">None yet.</div>'}
        <button class="btn small outline" id="addPin" style="margin-top:10px">+ Block COD for a pincode</button></div>`;
    root.querySelectorAll('[data-unpin]').forEach((b) => { b.onclick = async () => { try { await q(sb.rpc('block_cod_pincode', { p_pincode: b.dataset.unpin, p_reason: null, p_block: false })); codPins(root); } catch (e) { toast(errText(e), true); } }; });
    root.querySelector('#addPin').onclick = async () => {
      const v = await ask({ title: 'Block COD', fields: [{ name: 'pin', label: 'Pincode', required: true }, { name: 'why', label: 'Why?', placeholder: '3 RTOs in a month' }], ok: 'Block COD' });
      if (!v) return;
      try { await q(sb.rpc('block_cod_pincode', { p_pincode: v.pin.trim(), p_reason: v.why || null, p_block: true })); codPins(root); } catch (e) { toast(errText(e), true); }
    };
  }

  // ================================================================ start
  let started = false;
  sb.auth.onAuthStateChange((_event, session) => {
    const prev = state.session && state.session.user.id;
    state.session = session;
    if (!started || prev !== (session && session.user.id)) { started = true; boot(); }
  });
  if (NATIVE) {
    // Android: light glass status bar, and the back button closes panels / goes back before leaving the app
    try { Plug.StatusBar && Plug.StatusBar.setBackgroundColor({ color: '#06080A' }); Plug.StatusBar && Plug.StatusBar.setStyle({ style: 'DARK' }); } catch (_) { /* */ }
    if (Plug.App) {
      Plug.App.addListener('backButton', () => {
        const dlg = document.querySelector('dialog[open]');
        if (dlg) return dlg.close();
        if (document.querySelector('.zs-moment')) return document.querySelector('.zs-moment').remove();
        if (panelEl) return closePanel();
        if (state.tab === 'more' && state.view) return go('more');
        if (state.me && state.tab !== 'home') return go('home');
        Plug.App.exitApp();
      });
      // coming back to the app refreshes alerts and the current screen
      Plug.App.addListener('resume', () => { if (state.me) { loadNotifs().catch(() => {}); if (!panelEl) render(); } });
    }
  } else if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
