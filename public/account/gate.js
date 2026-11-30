// Prompt visitors to sign in on first visit so balances and orders are tied to
// an account. Non-blocking banner, dismissible for this browsing session.
(async function () {
  if (sessionStorage.getItem('vlt_gate_dismissed') === '1') return;
  if (location.pathname.startsWith('/account') || location.pathname.startsWith('/admin')) return;
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin' });
    if (response.ok) return;
  } catch { /* offline — do not block */ return; }

  const banner = document.createElement('div');
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Sign in prompt');
  banner.style.cssText = [
    'position:fixed', 'left:16px', 'right:16px', 'bottom:16px',
    'z-index:99999', 'background:#0c1428', 'color:#e6ecff',
    'border:1px solid #1f2b4a', 'border-radius:12px',
    'padding:14px 16px', 'display:flex', 'gap:12px',
    'align-items:center', 'flex-wrap:wrap', 'justify-content:space-between',
    'box-shadow:0 20px 60px rgba(0,0,0,0.45)',
    'font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
    'font-size:14px'
  ].join(';');
  banner.innerHTML = [
    '<span>Sign in to track orders, balance and deposits.</span>',
    '<span style="display:flex;gap:8px">',
    '  <a href="/account/signin" style="background:#ffcc00;color:#1a1a1a;padding:8px 14px;border-radius:8px;font-weight:700;text-decoration:none">Sign in</a>',
    '  <button type="button" id="vlt_gate_dismiss" style="background:transparent;color:#e6ecff;border:1px solid #1f2b4a;padding:8px 12px;border-radius:8px;cursor:pointer;font:inherit">Later</button>',
    '</span>'
  ].join('');
  document.body.appendChild(banner);
  banner.querySelector('#vlt_gate_dismiss').addEventListener('click', () => {
    sessionStorage.setItem('vlt_gate_dismissed', '1');
    banner.remove();
  });
})();
