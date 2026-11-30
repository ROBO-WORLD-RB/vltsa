const money = cents => '$' + ((cents || 0) / 100).toFixed(2);
const when = ts => ts ? new Date(ts).toLocaleString() : '—';

const loginView = document.getElementById('login-view');
const dashboardView = document.getElementById('dashboard-view');
const loginForm = document.getElementById('admin-login');
const loginError = document.getElementById('login-error');
const adminEmailSlot = document.getElementById('admin-email');
const statsSlot = document.getElementById('stats');
const depositsBody = document.getElementById('deposits-body');
const usersBody = document.getElementById('users-body');
const creditForm = document.getElementById('credit-form');
const creditFeedback = document.getElementById('credit-feedback');
let currentFilter = 'pending';
let depositsCache = [];
let usersCache = [];
let depositQuery = '';
let userQuery = '';

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin'
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

function showView(name) {
  loginView.hidden = name !== 'login';
  dashboardView.hidden = name !== 'dashboard';
}

function statCard(label, value, trend) {
  return `<div class="stat"><p class="label">${label}</p><p class="value">${value}</p>${trend ? `<p class="trend">${trend}</p>` : ''}</div>`;
}

function renderStats(stats) {
  statsSlot.innerHTML = [
    statCard('Users', stats.users, `${stats.newUsersLast24h} new in 24h`),
    statCard('Total balance', money(stats.totalBalanceCents)),
    statCard('Pending deposits', stats.pendingDeposits, money(stats.totalPendingCents)),
    statCard('Credited deposits', stats.creditedDeposits, money(stats.totalCreditedCents)),
    statCard('Rejected deposits', stats.rejectedDeposits)
  ].join('');
}

function pill(status) {
  const cls = status === 'credited' ? 'pill-credited'
    : ['rejected','expired','failed','refunded'].includes(status) ? 'pill-rejected'
    : 'pill-pending';
  return `<span class="pill ${cls}">${status}</span>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function depositGroup(status) {
  if (status === 'credited') return 'credited';
  if (['rejected','expired','failed','refunded'].includes(status)) return 'rejected';
  return 'pending';
}
function matchesQuery(obj, q) {
  if (!q) return true;
  const needle = q.toLowerCase();
  return Object.values(obj).some(v => v != null && String(v).toLowerCase().includes(needle));
}
function renderDeposits() {
  const rows = depositsCache
    .filter(d => currentFilter === 'all' || depositGroup(d.status) === currentFilter)
    .filter(d => matchesQuery(d, depositQuery))
    .map(d => {
      const group = depositGroup(d.status);
      const method = d.method ? d.method + (d.networkName ? ' / ' + d.networkName : '') : '—';
      return `
      <tr>
        <td>${when(d.createdAt)}</td>
        <td>${escapeHtml(d.email)}</td>
        <td>${money(d.amountCents)}</td>
        <td>${pill(d.status)}</td>
        <td>${escapeHtml(method)}</td>
        <td>${escapeHtml(d.ip || '—')}</td>
        <td>${escapeHtml(d.country || '—')}</td>
        <td class="note-cell">${escapeHtml(d.note || '')}</td>
        <td class="actions-cell">
          ${group === 'pending' ? `
            <button class="small" data-confirm="${escapeHtml(d.id)}">Credit</button>
            <button class="small danger" data-reject="${escapeHtml(d.id)}">Reject</button>
          ` : d.resolvedAt ? `<span class="subtle">resolved ${when(d.resolvedAt)}</span>` : ''}
        </td>
      </tr>`;
    }).join('');
  depositsBody.innerHTML = rows || `<tr><td colspan="9" class="subtle">No deposits match.</td></tr>`;
}

function renderUsers() {
  const rows = usersCache.filter(u => matchesQuery(u, userQuery)).map(u => `
    <tr>
      <td>${when(u.joinedAt)}</td>
      <td>${escapeHtml(u.email)}</td>
      <td>${money(u.balanceCents)}</td>
      <td>${when(u.lastSeenAt)}</td>
      <td>${escapeHtml(u.ip || '—')}</td>
      <td>${escapeHtml(u.country || '—')}</td>
    </tr>`).join('');
  usersBody.innerHTML = rows || `<tr><td colspan="6" class="subtle">No users yet.</td></tr>`;
}

async function refresh() {
  const [stats, deposits, users] = await Promise.all([
    api('/api/admin/stats'),
    api('/api/admin/deposits'),
    api('/api/admin/users')
  ]);
  if (!stats.ok || !deposits.ok || !users.ok) {
    const anyUnauth = [stats, deposits, users].some(r => r.status === 401);
    if (anyUnauth) { showView('login'); return; }
    return;
  }
  renderStats(stats.body);
  depositsCache = deposits.body.deposits || [];
  usersCache = users.body.users || [];
  renderDeposits();
  renderUsers();
}

async function bootstrap() {
  const me = await api('/api/admin/me');
  if (me.ok) {
    adminEmailSlot.textContent = me.body.email;
    showView('dashboard');
    await refresh();
  } else {
    showView('login');
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  const data = Object.fromEntries(new FormData(loginForm));
  const { ok, body } = await api('/api/admin/login', { method: 'POST', body: JSON.stringify(data) });
  if (!ok) { loginError.textContent = body.error || 'Sign in failed.'; loginError.hidden = false; return; }
  await bootstrap();
});

document.getElementById('admin-signout')?.addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' });
  showView('login');
});
document.getElementById('refresh')?.addEventListener('click', refresh);

document.querySelectorAll('.chip').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach(b => b.classList.remove('chip-active'));
    button.classList.add('chip-active');
    currentFilter = button.dataset.filter;
    renderDeposits();
  });
});
document.getElementById('deposit-search')?.addEventListener('input', (e) => {
  depositQuery = e.target.value.trim();
  renderDeposits();
});
document.getElementById('user-search')?.addEventListener('input', (e) => {
  userQuery = e.target.value.trim();
  renderUsers();
});

depositsBody.addEventListener('click', async (event) => {
  const confirmId = event.target.closest('[data-confirm]')?.dataset.confirm;
  const rejectId = event.target.closest('[data-reject]')?.dataset.reject;
  if (!confirmId && !rejectId) return;
  const action = confirmId ? 'confirm' : 'reject';
  const id = confirmId || rejectId;
  const { ok, body } = await api(`/api/admin/deposits/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
  if (!ok) { alert(body.error || 'Action failed.'); return; }
  await refresh();
});

creditForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(creditForm));
  const amountCents = Math.round(Number(data.amount) * 100);
  const { ok, body } = await api('/api/admin/credit', {
    method: 'POST',
    body: JSON.stringify({ email: data.email, amountCents, note: data.note })
  });
  creditFeedback.hidden = false;
  if (!ok) {
    creditFeedback.textContent = body.error || 'Could not credit.';
    creditFeedback.classList.remove('ok');
    creditFeedback.classList.add('error');
    return;
  }
  creditFeedback.textContent = `Balance updated to ${money(body.balanceCents)}.`;
  creditFeedback.classList.add('ok');
  creditFeedback.classList.remove('error');
  creditForm.reset();
  await refresh();
});

bootstrap();
