const PAGE = location.pathname;
const money = cents => '$' + ((cents || 0) / 100).toFixed(2);
const when = ts => ts ? new Date(ts).toLocaleString() : '—';

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin'
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

function showError(el, message) {
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
  el.classList.remove('ok');
  el.classList.add('error');
}

function showFeedback(el, message, ok = true) {
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  el.classList.toggle('ok', ok);
  el.classList.toggle('error', !ok);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

if (PAGE.endsWith('/signin')) {
  const form = document.getElementById('signin-form');
  const error = document.getElementById('error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(error, '');
    const data = Object.fromEntries(new FormData(form));
    const { ok, body } = await api('/api/auth/signin', { method: 'POST', body: JSON.stringify(data) });
    if (!ok) { showError(error, body.error || 'Sign in failed.'); return; }
    const raw = new URLSearchParams(location.search).get('next') || '/account';
    let safe = '/account';
    if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) {
      try {
        const url = new URL(raw, location.origin);
        if (url.origin === location.origin) safe = url.pathname + url.search + url.hash;
      } catch { /* fall back to /account */ }
    }
    location.href = safe;
  });
} else {
  (async function loadAccount() {
    const me = await api('/api/me');
    if (!me.ok) { location.href = '/account/signin?next=' + encodeURIComponent(PAGE); return; }
    const user = me.body;
    document.getElementById('account-email').textContent = user.email;
    document.getElementById('balance').textContent = money(user.balanceCents);
    const avatar = document.getElementById('avatar');
    avatar.textContent = (user.email || '?').charAt(0).toUpperCase();
    const joined = document.getElementById('joined');
    if (user.joinedAt) joined.textContent = 'Member since ' + new Date(user.joinedAt).toLocaleDateString();
    const countryChip = document.getElementById('country-chip');
    if (user.country) { countryChip.textContent = user.country; countryChip.hidden = false; }

    document.getElementById('profile-email').textContent = user.email;
    document.getElementById('profile-joined').textContent = when(user.joinedAt);
    document.getElementById('profile-last-seen').textContent = when(user.lastSeenAt);
    document.getElementById('profile-country').textContent = user.country || '—';
    document.getElementById('profile-ip').textContent = user.ip || '—';

    document.getElementById('signout').addEventListener('click', async () => {
      await api('/api/auth/signout', { method: 'POST' });
      location.href = '/account/signin';
    });

    // Tabs
    let activePayment = null;
    const initialTab = new URLSearchParams(location.search).get('tab');
    let activeTab = ['deposit','history','profile'].includes(initialTab) ? initialTab : 'deposit';
    const tabs = document.querySelectorAll('#tabs .tab');
    tabs.forEach(t => t.classList.toggle('tab-active', t.dataset.tab === activeTab));
    function applyTab() {
      document.querySelectorAll('.tab-panel').forEach(p => {
        const matches = p.dataset.panel === activeTab;
        if (p.id === 'payment-panel') { p.hidden = !matches || !activePayment; return; }
        if (p.id === 'deposit-form-card') { p.hidden = !matches || !!activePayment; return; }
        p.hidden = !matches;
      });
    }
    tabs.forEach(tab => tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('tab-active'));
      tab.classList.add('tab-active');
      activeTab = tab.dataset.tab;
      applyTab();
      if (activeTab === 'history') loadHistory();
    }));
    applyTab();
    if (activeTab === 'history') setTimeout(() => loadHistory(), 0);

    // History
    let historyLoaded = false;
    async function loadHistory() {
      if (historyLoaded) return;
      const list = document.getElementById('history-list');
      const { ok, body } = await api('/api/me/deposits');
      if (!ok) { list.innerHTML = '<p class="subtle small">Could not load history.</p>'; return; }
      const deposits = body.deposits || [];
      document.getElementById('deposit-count').textContent = deposits.length + ' deposit' + (deposits.length === 1 ? '' : 's');
      if (!deposits.length) { list.innerHTML = '<p class="subtle small">No deposits yet.</p>'; historyLoaded = true; return; }
      list.innerHTML = deposits.map(d => {
        const status = d.status;
        const cls = status === 'credited' ? 'pill-credited'
          : ['rejected','expired','failed','refunded'].includes(status) ? 'pill-rejected' : 'pill-pending';
        const method = d.method ? d.method + (d.networkName ? ' · ' + d.networkName : '') : '—';
        return `<div class="history-item">
          <div>
            <div class="when">${escapeHtml(when(d.createdAt))}</div>
            <div class="meth">${escapeHtml(method)}</div>
          </div>
          <div style="text-align:right">
            <div class="amt">${money(d.amountCents)}</div>
            <span class="pill ${cls}">${escapeHtml(status)}</span>
          </div>
        </div>`;
      }).join('');
      historyLoaded = true;
    }
    // Prime deposit count once
    api('/api/me/deposits').then(r => {
      if (r.ok) {
        const n = (r.body.deposits || []).length;
        document.getElementById('deposit-count').textContent = n + ' deposit' + (n === 1 ? '' : 's');
      }
    });

    // Deposit flow
    const coinSelect = document.getElementById('pay-currency');
    const networkSelect = document.getElementById('pay-network');
    const depositForm = document.getElementById('deposit-form');
    const feedback = document.getElementById('deposit-feedback');
    const paymentPanel = document.getElementById('payment-panel');
    const formCard = document.getElementById('deposit-form-card');
    let methods = [];
    let pollTimer = null;
    let countdownTimer = null;

    function setOptions(select, placeholder, items) {
      select.textContent = '';
      const first = document.createElement('option');
      first.value = ''; first.textContent = placeholder;
      select.appendChild(first);
      for (const item of items) {
        const option = document.createElement('option');
        option.value = item.value;
        option.textContent = item.label;
        select.appendChild(option);
      }
    }
    async function loadMethods() {
      const { ok, body } = await api('/api/payment-methods');
      if (!ok) { setOptions(coinSelect, 'Payment methods unavailable', []); return; }
      methods = body.methods || [];
      setOptions(coinSelect, 'Choose a cryptocurrency', methods.map(m => ({ value: m.symbol, label: m.symbol + ' — ' + m.name })));
    }
    await loadMethods();

    coinSelect.addEventListener('change', () => {
      const method = methods.find(m => m.symbol === coinSelect.value);
      if (!method) { setOptions(networkSelect, 'Select a cryptocurrency first', []); return; }
      setOptions(networkSelect, 'Choose a network', method.networks.map(n => ({ value: n.id, label: n.name })));
    });

    function stopPolling() {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
    }

    function renderPayment(payment, expiresAt) {
      document.getElementById('pay-amount').textContent = payment.amount;
      document.getElementById('pay-currency-label').textContent = payment.currency;
      document.getElementById('pay-network-label').textContent = payment.network + ' only';
      document.getElementById('pay-address').textContent = payment.address;
      const qr = document.getElementById('pay-qr');
      const qrPayload = payment.memo ? payment.address + '?memo=' + encodeURIComponent(payment.memo) : payment.address;
      qr.src = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=8&data=' + encodeURIComponent(qrPayload);
      qr.hidden = false;
      const memoLabel = document.getElementById('pay-memo-label');
      const memoEl = document.getElementById('pay-memo');
      const memoCopy = document.getElementById('pay-memo-copy');
      if (payment.memo) {
        memoEl.textContent = payment.memo; memoEl.hidden = false; memoLabel.hidden = false; memoCopy.hidden = false;
      } else { memoEl.hidden = true; memoLabel.hidden = true; memoCopy.hidden = true; }
      activeTab = 'deposit';
      tabs.forEach(t => t.classList.toggle('tab-active', t.dataset.tab === 'deposit'));
      applyTab();
      const countdown = document.getElementById('pay-countdown');
      function tick() {
        const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
        countdown.textContent = `Address expires in ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
        if (!remaining) { clearInterval(countdownTimer); countdownTimer = null; }
      }
      tick();
      countdownTimer = setInterval(tick, 1000);
    }

    paymentPanel.addEventListener('click', async (event) => {
      const copy = event.target.closest('.copy-btn');
      if (copy && activePayment) {
        try { await navigator.clipboard.writeText(activePayment[copy.dataset.copy] ?? ''); showFeedback(document.getElementById('pay-feedback'), 'Copied to clipboard.', true); }
        catch { showFeedback(document.getElementById('pay-feedback'), 'Select the value and copy manually.', false); }
      }
      if (event.target.id === 'pay-cancel') {
        stopPolling();
        activePayment = null;
        applyTab();
      }
    });

    async function startPolling(depositId) {
      pollTimer = setInterval(async () => {
        const { ok, body } = await api('/api/deposits/' + encodeURIComponent(depositId));
        if (!ok) return;
        const status = body.status;
        const statusEl = document.getElementById('pay-status');
        if (status === 'credited') {
          statusEl.textContent = 'Payment confirmed. Your balance has been updated.';
          stopPolling();
          const refreshed = await api('/api/me');
          if (refreshed.ok) document.getElementById('balance').textContent = money(refreshed.body.balanceCents);
          historyLoaded = false;
        } else if (status === 'paying' || status === 'underpaid') {
          statusEl.textContent = 'Payment detected. Waiting for network confirmations…';
        } else if (status === 'expired' || status === 'failed' || status === 'refunded') {
          statusEl.textContent = 'This payment has expired. Create a new one.';
          stopPolling();
        }
      }, 7000);
    }

    depositForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(depositForm));
      const amountCents = Math.round(Number(data.amount) * 100);
      const { ok, body } = await api('/api/deposits', {
        method: 'POST',
        body: JSON.stringify({ amountCents, payCurrency: data.payCurrency, network: data.network })
      });
      if (!ok) { showFeedback(feedback, body.error || 'Could not create deposit.', false); return; }
      showFeedback(feedback, '', true); feedback.hidden = true;
      activePayment = body.payment;
      renderPayment(body.payment, body.expiresAt);
      startPolling(body.id);
      historyLoaded = false;
    });
  })();
}
