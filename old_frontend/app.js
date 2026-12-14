const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => typeof v === 'number' ? v.toLocaleString('en-IN') : esc(v ?? '');
const monthLabel = iso => new Date(iso + 'T00:00').toLocaleString('en-GB', {month: 'short', year: 'numeric'});

async function api(path, opts = {}) {
  const r = await fetch(path, opts);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.detail || r.statusText);
  return body;
}

// ---------- tabs ----------
document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-selected', String(x === t)));
  document.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== t.dataset.tab);
  if (t.dataset.tab === 'history') loadRuns();
  if (t.dataset.tab === 'sets') loadSets();
});

// ---------- convert ----------
let file = null, current = null, groups = [];
const pick = f => { file = f; $('dropTitle').textContent = f.name; $('goBtn').disabled = false; $('msg').textContent = ''; };
$('drop').onclick = () => $('file').click();
$('drop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
$('file').onchange = e => e.target.files[0] && pick(e.target.files[0]);
['dragenter', 'dragover'].forEach(ev => $('drop').addEventListener(ev, e => { e.preventDefault(); $('drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => $('drop').addEventListener(ev, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
$('drop').addEventListener('drop', e => e.dataTransfer.files[0] && pick(e.dataTransfer.files[0]));

$('goBtn').onclick = async () => {
  const fd = new FormData();
  fd.append('file', file);
  if ($('month').value) fd.append('month', $('month').value);
  fd.append('missing', $('missing').value);
  $('goBtn').disabled = true; $('msg').className = ''; $('msg').textContent = 'Converting…';
  try {
    current = await api('/api/convert', {method: 'POST', body: fd});
    $('msg').textContent = '';
    showRun(current);
  } catch (e) { $('msg').className = 'err'; $('msg').textContent = e.message; }
  finally { $('goBtn').disabled = false; }
};

async function showRun(run) {
  $('done').hidden = false;
  $('doneTitle').textContent = `✓ ${monthLabel(run.month)}: ${run.rows.toLocaleString('en-IN')} rows, ${run.channels} channels`;
  $('dlLink').href = `/api/runs/${run.id}/download`;
  groups = await api('/api/competitor-sets/groups');
  $('unBox').hidden = !run.unmapped.length;
  $('unList').innerHTML = run.unmapped.map(n =>
    `<div>${esc(n)}</div><select data-n="${esc(n)}"><option value="">— choose group —</option>${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select>`).join('');
  const rows = await api(`/api/runs/${run.id}/preview?limit=15`);
  $('prev').innerHTML = rows.map(r => `<tr><td>${esc(r.name)}</td><td class="n">${num(r.data)}</td><td>${esc(r.metric)}</td><td>${esc(r.competitor_set)}</td><td>${esc(r.platform)}</td><td>${monthLabel(r.date.slice(0, 7) + '-01')}</td></tr>`).join('');
}

$('saveUn').onclick = async () => {
  const picks = [...$('unList').querySelectorAll('select')].filter(s => s.value);
  if (!picks.length) return;
  for (const s of picks) await api('/api/competitor-sets', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: s.dataset.n, competitor_set: s.value})});
  current = await api(`/api/runs/${current.id}/refresh-sets`, {method: 'POST'});
  showRun(current);
};

// ---------- history ----------
async function loadRuns() {
  const runs = await api('/api/runs');
  $('runs').innerHTML = runs.length ? runs.map(r => `<tr>
    <td>${monthLabel(r.month)}</td><td>${esc(r.filename)}</td><td class="n">${r.channels}</td><td class="n">${r.rows.toLocaleString('en-IN')}</td><td class="n">${r.unmapped.length}</td>
    <td><a class="link" href="/api/runs/${r.id}/download">Download</a><button class="link" data-refresh="${r.id}">Re-apply groups</button><button class="link" data-del="${r.id}">Delete</button></td></tr>`).join('')
    : '<tr><td colspan="6">Nothing saved yet.</td></tr>';
}
$('runs').onclick = async e => {
  const del = e.target.dataset.del, ref = e.target.dataset.refresh;
  if (del) { e.target.textContent = 'Deleting…'; await api(`/api/runs/${del}`, {method: 'DELETE'}); loadRuns(); }
  if (ref) { e.target.textContent = 'Updating…'; await api(`/api/runs/${ref}/refresh-sets`, {method: 'POST'}); loadRuns(); }
};

// ---------- competitor sets ----------
let sets = [];
async function loadSets() {
  [sets, groups] = await Promise.all([api('/api/competitor-sets'), api('/api/competitor-sets/groups')]);
  $('groups').innerHTML = groups.map(g => `<option value="${esc(g)}">`).join('');
  renderSets();
}
function renderSets() {
  const q = $('setSearch').value.toLowerCase();
  const list = sets.filter(s => !q || s.name.toLowerCase().includes(q) || s.competitor_set.toLowerCase().includes(q));
  $('setRows').innerHTML = list.map(s => `<tr><td>${esc(s.name)}</td>
    <td><input list="groups" value="${esc(s.competitor_set)}" data-n="${esc(s.name)}" aria-label="Group for ${esc(s.name)}"></td>
    <td><button class="link" data-rm="${esc(s.name)}">Remove</button></td></tr>`).join('');
}
const saveSet = async (name, cs) => {
  await api('/api/competitor-sets', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name, competitor_set: cs})});
  $('setMsg').className = ''; $('setMsg').textContent = `Saved: ${name} → ${cs}`;
};
$('setSearch').oninput = renderSets;
$('setRows').onchange = async e => { const n = e.target.dataset.n; if (n && e.target.value.trim()) { await saveSet(n, e.target.value.trim()); const s = sets.find(x => x.name === n); if (s) s.competitor_set = e.target.value.trim(); } };
$('setRows').onclick = async e => { const n = e.target.dataset.rm; if (n) { await api('/api/competitor-sets/' + encodeURIComponent(n), {method: 'DELETE'}); $('setMsg').textContent = `Removed ${n}`; loadSets(); } };
$('addSet').onclick = async () => {
  const n = $('newName').value.trim(), c = $('newSet').value.trim();
  if (!n || !c) { $('setMsg').className = 'err'; $('setMsg').textContent = 'Enter a channel name and a group.'; return; }
  await saveSet(n, c); $('newName').value = $('newSet').value = ''; loadSets();
};
$('setUpload').onclick = () => $('setFile').click();
$('setFile').onchange = async e => {
  const fd = new FormData(); fd.append('file', e.target.files[0]);
  try { const r = await api('/api/competitor-sets/upload', {method: 'POST', body: fd}); $('setMsg').className = ''; $('setMsg').textContent = `Updated ${r.updated} channels.`; loadSets(); }
  catch (err) { $('setMsg').className = 'err'; $('setMsg').textContent = err.message; }
  e.target.value = '';
};
