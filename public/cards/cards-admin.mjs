// Cards admin. Uses the existing /admin session (vlt_admin); the server enforces it on every call.
const TABS = [['products', 'Cards'], ['issuers', 'Issuers'], ['networks', 'Networks'], ['tiers', 'Tiers'], ['families', 'Families'], ['network-tiers', 'Network tiers'], ['media', 'Images'], ['audit', 'Audit log']];
const REF = { card_issuers: 'issuers', card_networks: 'networks', card_tiers: 'tiers', card_products: 'products' };

export async function render(app, { api, esc }) {
  try { await api('/api/admin/me'); } catch {
    return void (app.innerHTML = '<div class="cd-empty"><h3>Admin sign-in required</h3><p>Sign in through the admin console first, then return here.</p><p style="margin-top:14px"><a class="cd-btn" href="/admin">Open admin</a></p></div>');
  }
  const schema = await api('/api/admin/cards/schema');
  const cache = {};
  let tab = 'products', editing, msg = '', filter = '';
  const A = '/api/admin/cards/';
  const reload = async () => { for (const e of ['issuers', 'networks', 'tiers', 'families', 'products']) cache[e] = await api(A + e); };
  await reload();
  app.dataset.admin = '1';
  const nameOf = (e, id) => cache[e]?.find(r => r.id === id)?.name ?? '—';
  const options = (list, sel, blank) => `${blank ? '<option value="">—</option>' : ''}${list.map(r => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}`;

  function field(k, f, row) {
    const v = row?.[k], id = 'f_' + k, lab = `<label class="${f.t === 'json' || (f.t === 'text' && f.max >= 500) ? 'cd-wide' : ''}">${esc(k)}${f.req ? ' *' : ''}`;
    if (f.t === 'enum') return `${lab}<select name="${k}">${f.req ? '' : '<option value="">—</option>'}${f.vals.map(o => `<option ${(v ?? f.def) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (f.t === 'ref') return `${lab}<select name="${k}">${options(cache[REF[f.table]] || [], v, !f.req)}</select></label>`;
    if (f.t === 'bool') return `<label><span>${esc(k)}</span><input type="checkbox" name="${k}" ${v ? 'checked' : ''}></label>`;
    if (f.t === 'json') return `${lab}<textarea name="${k}" spellcheck="false">${v == null ? '' : esc(JSON.stringify(v, null, 2))}</textarea></label>`;
    if (f.t === 'text' && f.max >= 500) return `${lab}<textarea name="${k}" style="font-family:inherit;font-size:14px">${esc(v ?? '')}</textarea></label>`;
    const type = f.t === 'date' ? 'date' : f.t === 'int' || f.t === 'real' ? 'number' : 'text';
    return `${lab}<input type="${type}" id="${id}" name="${k}" value="${esc(v ?? '')}" ${f.t === 'real' ? 'step="any"' : ''} ${f.max ? `maxlength="${f.max}"` : ''} ${f.t === 'url' ? 'placeholder="https://…"' : ''}></label>`;
  }
  function formHtml(entity) {
    const spec = schema.entities[entity], row = editing?.row;
    return `<form class="cd-form" id="cd-aform" data-entity="${entity}">${Object.entries(spec.fields).map(([k, f]) => field(k, f, row)).join('')}
      ${spec.familyLinked ? `<fieldset class="cd-wide"><legend class="cd-muted">Card families</legend><div class="cd-row">${cache.families.map(f => `<label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" name="family_ids" value="${f.id}" ${row?.family_ids?.includes(f.id) ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}</div></fieldset>` : ''}
      ${entity === 'products' ? '<p class="cd-muted cd-wide">A tier is accepted only when it is linked to the chosen network (and country/family) under “Network tiers”. Leave fees, rates and benefits blank unless you have a recorded source.</p>' : ''}
      <div class="cd-wide cd-row"><button class="cd-btn">${row ? 'Save changes' : 'Create (unpublished)'}</button><button class="cd-btn cd-btn-quiet" type="button" data-a="cancel">Cancel</button></div></form>`;
  }
  function listHtml(entity) {
    const rows = (cache[entity] || []).filter(r => !filter || (r.name || '').toLowerCase().includes(filter));
    const act = (r, a, t) => `<button class="cd-btn cd-btn-quiet" type="button" data-a="state" data-id="${r.id}" data-act2="${a}">${t}</button>`;
    return `<div class="cd-row" style="margin-bottom:12px"><button class="cd-btn" type="button" data-a="new">New</button><input type="search" id="cd-afilter" placeholder="Filter by name" value="${esc(filter)}" style="width:220px"></div>
      <div style="overflow-x:auto"><table><thead><tr><th>ID</th><th>Name</th><th>State</th><th>Verification</th><th>Actions</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.id}</td><td>${esc(r.name)}${r.is_demo ? ' <span class="cd-chip cd-chip-warn">demo</span>' : ''}</td><td>${esc(r.state)}</td><td>${esc(r.verification ?? '—')}</td>
      <td class="cd-row"><button class="cd-btn cd-btn-quiet" type="button" data-a="edit" data-id="${r.id}">Edit</button>${r.state === 'published' ? act(r, 'unpublish', 'Unpublish') : r.state === 'archived' ? act(r, 'restore', 'Restore') : act(r, 'publish', 'Publish')}${r.state !== 'archived' ? act(r, 'archive', 'Archive') : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="cd-muted">Nothing here yet.</td></tr>'}</tbody></table></div>`;
  }
  async function body() {
    if (tab === 'audit') {
      const logs = await api(A + 'audit');
      return `<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>Actor</th><th>Entity</th><th>Action</th><th>Detail</th></tr></thead><tbody>${logs.map(l => `<tr><td>${new Date(l.at).toLocaleString()}</td><td>${esc(l.actor)}</td><td>${esc(l.entity)} #${l.entity_id ?? ''}</td><td>${esc(l.action)}</td><td class="cd-muted">${esc(JSON.stringify(l.detail ?? {}).slice(0, 160))}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (tab === 'network-tiers') {
      const links = await api(A + 'network-tiers');
      return `<form class="cd-form" id="cd-ntform"><label>Network<select name="network_id">${options(cache.networks, 0)}</select></label><label>Tier<select name="tier_id">${options(cache.tiers, 0)}</select></label>
        <label>Family (optional)<select name="family_id"><option value="0">All families</option>${options(cache.families, 0)}</select></label><label>Country (* = all)<input name="country" value="*" maxlength="2"></label>
        <label>Order<input type="number" name="sort" value="0"></label><div class="cd-row" style="align-items:end"><button class="cd-btn">Link tier</button></div></form>
        <div style="overflow-x:auto;margin-top:18px"><table><thead><tr><th>Network</th><th>Tier</th><th>Family</th><th>Country</th><th></th></tr></thead><tbody>${links.map(l => `<tr><td>${esc(l.network_name)}</td><td>${esc(l.tier_name)}</td><td>${l.family_id ? esc(nameOf('families', l.family_id)) : 'All'}</td><td>${esc(l.country)}</td>
        <td><button class="cd-btn cd-btn-danger" type="button" data-a="unlink" data-link='${esc(JSON.stringify({ network_id: l.network_id, tier_id: l.tier_id, family_id: l.family_id, country: l.country }))}'>Unlink</button></td></tr>`).join('')}</tbody></table></div>`;
    }
    if (tab === 'media') {
      const media = await api(A + 'media');
      return `<form class="cd-form" id="cd-mform"><label class="cd-wide">Image (PNG, JPEG or WebP, max 512 KB)<input type="file" name="file" accept="image/png,image/jpeg,image/webp" required></label>
        <label>Kind<select name="kind"><option value="network_logo">Network logo</option><option value="tier_artwork">Tier artwork</option><option value="product_image">Product image</option></select></label>
        <label>Network<select name="network_id">${options(cache.networks, 0, true)}</select></label><label>Tier<select name="tier_id">${options(cache.tiers, 0, true)}</select></label>
        <label>Card<select name="product_id">${options(cache.products, 0, true)}</select></label><label>Issuer<select name="issuer_id">${options(cache.issuers, 0, true)}</select></label>
        <label>Country<input name="country" maxlength="2"></label><label>Source<input name="source" maxlength="500"></label><label>Usage rights / permission<input name="rights" maxlength="500"></label>
        <label>Verification<select name="verification">${schema.verification.map(v => `<option ${v === 'Unverified' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label><span>Official artwork</span><input type="checkbox" name="official"></label><div class="cd-wide cd-row"><button class="cd-btn">Upload</button></div></form><p id="cd-murl" class="cd-muted"></p>
        <div style="overflow-x:auto"><table><thead><tr><th>ID</th><th>Kind</th><th>URL</th><th>Source</th><th>Rights</th><th>Official</th><th>State</th></tr></thead><tbody>${media.map(m => `<tr><td>${m.id}</td><td>${esc(m.kind)}</td><td>${esc(m.url)}</td><td>${esc(m.source ?? '')}</td><td>${esc(m.rights ?? '')}</td><td>${m.official ? 'Yes' : 'No'}</td><td>${esc(m.state)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    return editing ? formHtml(tab) : listHtml(tab);
  }
  async function paint() {
    app.innerHTML = `<div class="cd-admin"><h1>Cards administration</h1><div class="cd-row" role="tablist" style="margin:14px 0">${TABS.map(([k, t]) => `<button class="cd-btn ${k === tab ? '' : 'cd-btn-quiet'}" type="button" data-a="tab" data-tab="${k}" role="tab" aria-selected="${k === tab}">${t}</button>`).join('')}</div>
      ${msg ? `<p role="status" class="${msg.startsWith('Error') ? 'cd-error' : 'cd-chip cd-chip-ok'}" style="margin-bottom:12px">${esc(msg)}</p>` : ''}${await body()}</div>`;
    msg = '';
  }
  const fail = e => { msg = 'Error: ' + e.message; return paint(); };

  app.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b || !app.dataset.admin) return;
    const a = b.dataset.a;
    try {
      if (a === 'tab') { tab = b.dataset.tab; editing = null; filter = ''; return paint(); }
      if (a === 'new') { editing = { row: null }; return paint(); }
      if (a === 'edit') { editing = { row: cache[tab].find(r => String(r.id) === b.dataset.id) }; return paint(); }
      if (a === 'cancel') { editing = null; return paint(); }
      if (a === 'state') { await api(`${A}${tab}/${b.dataset.id}/${b.dataset.act2}`, { method: 'POST' }); await reload(); msg = 'Updated.'; return paint(); }
      if (a === 'unlink') { await api(A + 'network-tiers', { method: 'DELETE', body: b.dataset.link }); msg = 'Tier unlinked.'; return paint(); }
    } catch (err) { return fail(err); }
  };
  app.oninput = e => { if (e.target.id === 'cd-afilter') { filter = e.target.value.toLowerCase(); const pos = e.target.selectionStart; paint().then(() => { const i = app.querySelector('#cd-afilter'); i?.focus(); i?.setSelectionRange(pos, pos); }); } };
  app.onsubmit = async e => {
    if (!app.dataset.admin) return;
    e.preventDefault();
    const f = e.target, fd = new FormData(f);
    try {
      if (f.id === 'cd-aform') {
        const entity = f.dataset.entity, spec = schema.entities[entity], data = {};
        for (const [k, def] of Object.entries(spec.fields)) data[k] = def.t === 'bool' ? fd.has(k) : fd.get(k);
        if (spec.familyLinked) data.family_ids = fd.getAll('family_ids').map(Number);
        const row = editing.row;
        await api(row ? `${A}${entity}/${row.id}` : A + entity, { method: row ? 'PUT' : 'POST', body: JSON.stringify(data) });
        editing = null; await reload(); msg = row ? 'Saved.' : 'Created as unpublished. Publish it when it is ready.';
        return paint();
      }
      if (f.id === 'cd-ntform') { await api(A + 'network-tiers', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) }); msg = 'Tier linked.'; return paint(); }
      if (f.id === 'cd-mform') {
        const file = fd.get('file'), q = new URLSearchParams();
        for (const [k, v] of fd) if (k !== 'file' && v !== '') q.set(k, v === 'on' ? 'true' : v);
        const r = await fetch(A + 'media/upload?' + q, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file });
        const out = await r.json(); if (!r.ok) throw new Error(out.error || 'Upload failed.');
        msg = `Uploaded. Use this URL in an image or logo field: ${out.url}`; return paint();
      }
    } catch (err) { return fail(err); }
  };
  await paint();
}
