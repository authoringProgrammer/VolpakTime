import { api } from '../api.js';
import { state, getEntries, calcDay, expMins, loadEntriesRange } from '../state.js';
import { fmtDS, fmtDD, parseD, rangeDates, TIPOS, LUGARES, monthInfo, m2sh, fmtBal, balC, getToday, pad } from '../helpers.js';
import { toast, confirmDlg } from '../components/dialogs.js';

let leafletLoaded = false;

function loadLeaflet() {
  if (leafletLoaded) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);

    const mcLink = document.createElement('link');
    mcLink.rel = 'stylesheet';
    mcLink.href = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css';
    document.head.appendChild(mcLink);

    const mcDefaultLink = document.createElement('link');
    mcDefaultLink.rel = 'stylesheet';
    mcDefaultLink.href = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css';
    document.head.appendChild(mcDefaultLink);

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => {
      const mcScript = document.createElement('script');
      mcScript.src = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js';
      mcScript.onload = () => { leafletLoaded = true; resolve(); };
      document.head.appendChild(mcScript);
    };
    document.head.appendChild(script);
  });
}

// Admin state
let viewingUser = null;
let viewMonthOff = 0;

export async function renderAdmin() {
  const el = document.getElementById('v-admin');
  if (!el) return;

  const at = state.adminTab;
  el.innerHTML = `
    <div class="period-tabs" style="margin-bottom:16px">
      <button ${at === 'dashboard' ? 'class="active"' : ''} data-at="dashboard">Panel</button>
      <button ${at === 'users' ? 'class="active"' : ''} data-at="users">Usuarios</button>
      <button ${at === 'calendar' ? 'class="active"' : ''} data-at="calendar">Gestión</button>
      <button ${at === 'trips' ? 'class="active"' : ''} data-at="trips">Viajes</button>
      <button ${at === 'map' ? 'class="active"' : ''} data-at="map">Mapa</button>
      <button ${at === 'import' ? 'class="active"' : ''} data-at="import">Importar</button>
    </div>
    <div id="admin-content"></div>`;

  el.querySelectorAll('[data-at]').forEach(btn => {
    btn.onclick = () => { state.adminTab = btn.dataset.at; renderAdmin(); };
  });

  if (at === 'dashboard') await renderDashboard();
  else if (at === 'users') await renderUsers();
  else if (at === 'calendar') await renderCalendarMgmt();
  else if (at === 'trips') await renderTrips();
  else if (at === 'map') await renderMap();
  else if (at === 'import') await renderImport();
}

// ─── Dashboard ───

async function renderDashboard() {
  const cont = document.getElementById('admin-content');
  try {
    const data = await api('/admin/dashboard');
    let h = '<div class="section-label">Estado de hoy</div><div class="admin-desktop-grid">';
    for (const u of data) {
      const ents = u.today_entries || [];
      let statusTxt = 'Sin fichar', dotColor = 'var(--idle)';
      if (ents.length) {
        const last = ents[ents.length - 1];
        if (last.type === 'entrada' || last.type === 'vuelta') { statusTxt = 'Trabajando'; dotColor = 'var(--working)'; }
        else if (last.type === 'pausa') { statusTxt = 'En pausa'; dotColor = 'var(--on-break)'; }
        else if (last.type === 'trayecto_inicio') { statusTxt = 'En trayecto'; dotColor = 'var(--lugar-viaje)'; }
        else if (last.type === 'salida') { statusTxt = 'Finalizado'; dotColor = 'var(--done)'; }
      }
      h += `<div class="admin-card" data-view-user="${u.id}" style="cursor:pointer;margin-bottom:0">
        <div class="user-row" style="border-bottom:none;padding:4px 0">
          <div class="user-avatar">${u.name.charAt(0).toUpperCase()}</div>
          <div class="user-info"><div class="user-name">${u.name}</div><div class="user-email">${u.email}</div></div>
          <div class="dash-status"><span class="user-status-dot" style="background:${dotColor};display:inline-block;vertical-align:middle;margin-right:4px"></span>${statusTxt}</div>
        </div>
      </div>`;
    }
    cont.innerHTML = h + '</div>';

    cont.querySelectorAll('[data-view-user]').forEach(el => {
      el.onclick = () => {
        const u = data.find(x => x.id === el.dataset.viewUser);
        if (u) { viewingUser = { id: u.id, name: u.name, email: u.email }; viewMonthOff = 0; state.adminTab = 'calendar'; renderAdmin(); }
      };
    });
  } catch (e) { cont.innerHTML = '<div class="log-empty">Error al cargar</div>'; }
}

// ─── Users ───

async function renderUsers() {
  const cont = document.getElementById('admin-content');
  try {
    state.adminUsers = await api('/admin/users');
    let h = `
      <div class="form-card" id="create-user-form" style="display:none">
        <h3>Crear usuario</h3>
        <div class="fg"><label>Nombre</label><input type="text" id="new-name"></div>
        <div class="fg"><label>Email</label><input type="email" id="new-email"></div>
        <div class="fg"><label>Contraseña</label><input type="password" id="new-pass"></div>
        <div class="fg"><label>Rol</label><select id="new-role"><option value="worker">Worker</option><option value="admin">Admin</option></select></div>
        <button class="btn-submit" id="btn-create-user">Crear usuario</button>
      </div>
      <button class="btn-add" style="width:100%;margin-bottom:14px;padding:12px" id="btn-toggle-form">+ Nuevo usuario</button>
      <div class="section-label">Usuarios registrados</div>`;

    for (const u of state.adminUsers) {
      const roleCls = u.role === 'admin' ? 'role-admin' : 'role-worker';
      const toggleIcon = u.active ? '✕' : '✓';
      const toggleColor = u.active ? 'var(--danger)' : 'var(--working)';
      h += `<div class="user-row">
        <div class="user-avatar">${u.name.charAt(0).toUpperCase()}</div>
        <div class="user-info"><div class="user-name">${u.name}</div><div class="user-email">${u.email}</div></div>
        <span class="user-role ${roleCls}">${u.role}</span>
        <button class="log-del" data-toggle="${u.id}" data-active="${u.active}" title="${u.active ? 'Desactivar' : 'Activar'}" style="color:${toggleColor};opacity:.7">${toggleIcon}</button>
        <button class="log-del" data-view-cal="${u.id}" data-name="${u.name}" data-email="${u.email}" title="Ver fichajes" style="color:var(--primary);opacity:.7;font-size:16px">📋</button>
      </div>`;
    }

    cont.innerHTML = h;

    document.getElementById('btn-toggle-form').onclick = () => {
      const form = document.getElementById('create-user-form');
      form.style.display = form.style.display === 'none' ? 'block' : 'none';
    };

    document.getElementById('btn-create-user').onclick = async () => {
      const name = document.getElementById('new-name').value.trim();
      const email = document.getElementById('new-email').value.trim();
      const pass = document.getElementById('new-pass').value;
      const role = document.getElementById('new-role').value;
      if (!name || !email || !pass) { toast('Rellena todos los campos'); return; }
      if (pass.length < 8) { toast('Contraseña mínimo 8 caracteres'); return; }
      try {
        await api('/admin/users', { method: 'POST', body: { name, email, password: pass, role } });
        toast('Usuario creado');
        renderUsers();
      } catch (e) { toast(e.error || 'Error al crear usuario'); }
    };

    cont.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.toggle;
        const active = btn.dataset.active === 'true';
        const msg = active ? '¿Desactivar este usuario?' : '¿Reactivar este usuario?';
        const ok = await confirmDlg(msg, active ? 'Desactivar' : 'Activar', active ? 'dlg-danger' : 'dlg-ok');
        if (!ok) return;
        try {
          await api('/admin/users/' + id, { method: 'PATCH', body: { active: !active } });
          toast(active ? 'Usuario desactivado' : 'Usuario activado');
          renderUsers();
        } catch (e) { toast('Error'); }
      };
    });

    cont.querySelectorAll('[data-view-cal]').forEach(btn => {
      btn.onclick = () => {
        viewingUser = { id: btn.dataset.viewCal, name: btn.dataset.name, email: btn.dataset.email };
        viewMonthOff = 0;
        state.adminTab = 'calendar';
        renderAdmin();
      };
    });
  } catch (e) { cont.innerHTML = '<div class="log-empty">Error al cargar usuarios</div>'; }
}

// ─── Calendar Management (view user + special days) ───

async function renderCalendarMgmt() {
  const cont = document.getElementById('admin-content');

  if (!state.adminUsers.length) {
    try { state.adminUsers = await api('/admin/users'); } catch(e) {}
  }

  const userOpts = state.adminUsers.filter(u => u.active).map(u =>
    `<option value="${u.id}" ${viewingUser && viewingUser.id === u.id ? 'selected' : ''}>${u.name} (${u.email})</option>`
  ).join('');

  let bannerH = '';
  if (viewingUser) {
    bannerH = `<div class="admin-banner">
      <span>👁 Viendo datos de <strong>${viewingUser.name}</strong> (${viewingUser.email})</span>
      <button id="clear-view-user" style="background:none;border:none;color:var(--primary);font-weight:700;cursor:pointer;font-size:13px">✕ Cerrar</button>
    </div>`;
  }

  cont.innerHTML = `
    ${bannerH}
    <div class="form-card" style="margin-bottom:14px">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
        <div class="fg" style="flex:1;min-width:200px">
          <label>Seleccionar usuario</label>
          <select id="cal-user-select" style="width:100%;padding:9px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:14px;background:var(--surface-alt);color:var(--text)">${userOpts}</select>
        </div>
        <button class="btn-add" id="cal-load-user" style="padding:10px 16px">Ver</button>
      </div>
    </div>
    <div id="cal-mgmt-content"></div>`;

  document.getElementById('cal-load-user').onclick = () => {
    const sel = document.getElementById('cal-user-select');
    const u = state.adminUsers.find(x => x.id === sel.value);
    if (u) { viewingUser = { id: u.id, name: u.name, email: u.email }; viewMonthOff = 0; renderCalendarMgmt(); }
  };

  if (bannerH) {
    document.getElementById('clear-view-user').onclick = () => { viewingUser = null; renderCalendarMgmt(); };
  }

  if (viewingUser) {
    await renderUserCalendar();
  } else {
    document.getElementById('cal-mgmt-content').innerHTML = '<div class="log-empty">Selecciona un usuario para ver y gestionar sus datos</div>';
  }
}

async function renderUserCalendar() {
  const cont = document.getElementById('cal-mgmt-content');
  if (!viewingUser) return;

  const mi = monthInfo(viewMonthOff);
  const from = mi.dates[0];
  const to = mi.dates[mi.dates.length - 1];

  let entries, specialDays, schedule;
  try {
    [entries, specialDays, schedule] = await Promise.all([
      api(`/admin/users/${viewingUser.id}/entries?from=${from}&to=${to}`),
      api(`/admin/users/${viewingUser.id}/special-days?from=${from}&to=${to}`),
      api(`/admin/users/${viewingUser.id}/schedule`)
    ]);
  } catch (e) { cont.innerHTML = '<div class="log-empty">Error al cargar datos</div>'; return; }

  const spMap = {};
  specialDays.forEach(s => { spMap[s.day_date.slice(0, 10)] = s; });

  const entMap = {};
  entries.forEach(e => {
    const d = e.entry_date.slice(0, 10);
    if (!entMap[d]) entMap[d] = [];
    entMap[d].push(e);
  });

  // Calendar grid
  const td = getToday();
  const firstDow = parseD(mi.dates[0]).getDay();
  const startPad = firstDow === 0 ? 6 : firstDow - 1;

  let calH = '<div class="admin-cal-desktop"><div class="admin-cal-left">';
  calH += `
    <div class="cal-nav">
      <button class="arrow" id="cal-prev">‹</button>
      <span class="plabel">${mi.label}</span>
      <button class="arrow" id="cal-next">›</button>
    </div>
    <div class="cal-card"><div class="cal-head"><div>Lu</div><div>Ma</div><div>Mi</div><div>Ju</div><div>Vi</div><div>Sa</div><div>Do</div></div>
    <div class="cal-grid" id="admin-cal-grid">`;

  for (let i = 0; i < startPad; i++) calH += '<div class="cal-cell empty"></div>';

  for (const date of mi.dates) {
    const d = parseD(date);
    const dow = d.getDay();
    const isToday = date === td;
    const sp = spMap[date];
    const dayEnts = entMap[date] || [];
    const isWE = dow === 0 || dow === 6;

    let cls = 'cal-cell';
    if (isToday) cls += ' today';
    if (sp) {
      const t = sp.type;
      if (t === 'vacaciones') cls += ' vac';
      else if (t === 'festivo') cls += ' fest';
      else if (t === 'viaje') cls += ' viaje-day';
      else if (t === 'baja') cls += ' baja';
    }
    if (isWE && !sp) cls += ' wknd';

    const dotH = dayEnts.length ? '<span class="cal-dot"></span>' : '';
    calH += `<div class="${cls}" data-cal-date="${date}"><span class="dn">${d.getDate()}</span>${dotH}</div>`;
  }

  calH += '</div></div>';

  calH += '</div><div class="admin-cal-right">';

  // Special days management
  calH += `
    <div class="form-card" style="margin-top:14px">
      <h3 style="font-size:14px;margin-bottom:10px">Marcar días especiales</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
        <div class="fg"><label>Desde</label><input type="date" id="sp-from"></div>
        <div class="fg"><label>Hasta</label><input type="date" id="sp-to"></div>
        <div class="fg"><label>Tipo</label>
          <select id="sp-type" style="padding:9px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:14px;background:var(--surface-alt);color:var(--text)">
            <option value="vacaciones">🏖 Vacaciones</option>
            <option value="festivo">🎉 Festivo</option>
            <option value="viaje">✈️ Viaje</option>
            <option value="baja">🏥 Baja</option>
          </select>
        </div>
        <button class="btn-add" id="sp-apply" style="padding:10px 16px">Aplicar</button>
      </div>
      <div style="margin-top:8px">
        <button class="btn-add" id="sp-remove" style="padding:8px 14px;font-size:12px;background:var(--danger);color:#fff">Eliminar días especiales del rango</button>
      </div>
    </div>`;

  // Day detail panel
  calH += '<div id="admin-day-detail"></div>';
  calH += '</div></div>';

  cont.innerHTML = calH;

  // Bind calendar nav
  document.getElementById('cal-prev').onclick = () => { viewMonthOff--; renderUserCalendar(); };
  document.getElementById('cal-next').onclick = () => { viewMonthOff++; renderUserCalendar(); };

  // Bind calendar cells via event delegation
  const calGrid = document.getElementById('admin-cal-grid');
  calGrid.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-cal-date]');
    if (!cell) return;
    calGrid.querySelectorAll('.cal-cell.sel').forEach(c => c.classList.remove('sel'));
    cell.classList.add('sel');
    renderDayDetail(cell.dataset.calDate, entMap, spMap);
  });

  // Bind special days actions
  document.getElementById('sp-apply').onclick = async () => {
    const from = document.getElementById('sp-from').value;
    const to = document.getElementById('sp-to').value;
    const type = document.getElementById('sp-type').value;
    if (!from || !to) { toast('Selecciona fechas'); return; }
    const dates = rangeDates(from, to);
    const weekdayDates = dates.filter(d => { const dow = parseD(d).getDay(); return dow !== 0 && dow !== 6; });
    if (!weekdayDates.length) { toast('No hay días laborables en el rango'); return; }
    try {
      await api('/special-days/bulk', { method: 'POST', body: { user_ids: [viewingUser.id], dates: weekdayDates, type } });
      toast(`${weekdayDates.length} días marcados como ${type}`);
      renderUserCalendar();
    } catch (e) { toast('Error: ' + (e.error || e)); }
  };

  document.getElementById('sp-remove').onclick = async () => {
    const from = document.getElementById('sp-from').value;
    const to = document.getElementById('sp-to').value;
    if (!from || !to) { toast('Selecciona fechas'); return; }
    const ok = await confirmDlg(`¿Eliminar todos los días especiales de ${viewingUser.name} entre ${from} y ${to}?`);
    if (!ok) return;
    const dates = rangeDates(from, to);
    let deleted = 0;
    for (const d of dates) {
      const sp = spMap[d];
      if (sp) {
        try { await api('/special-days/' + sp.id, { method: 'DELETE' }); deleted++; } catch(e) {}
      }
    }
    toast(`${deleted} días especiales eliminados`);
    renderUserCalendar();
  };
}

function renderDayDetail(date, entMap, spMap) {
  const detailDiv = document.getElementById('admin-day-detail');
  if (!detailDiv) return;
  const dayEnts = (entMap[date] || []).slice().sort((a, b) => {
    const ta = a.time || '', tb = b.time || '';
    return ta.localeCompare(tb) || (a.created_at || '').localeCompare(b.created_at || '');
  });
  const sp = spMap[date];
  const spLabel = sp ? ` — <span class="sp-tag-${sp.type}">${sp.type}</span>` : '';

  let h = `<div class="form-card" style="margin-top:14px">
    <h3 style="font-size:14px;margin-bottom:8px">${fmtDD(date)}${spLabel}</h3>`;

  if (!dayEnts.length) {
    h += '<div class="log-empty" style="padding:8px 0">Sin fichajes este día</div>';
  } else {
    const colorMap = { entrada: '#16a34a', salida: '#6b7280', pausa: '#d97706', vuelta: '#2563eb', trayecto_inicio: '#0284c7', trayecto_fin: '#0284c7' };
    for (const e of dayEnts) {
      const color = colorMap[e.type] || '#999';
      const lugar = e.work_mode && LUGARES[e.work_mode];
      const lugarTag = lugar ? `<span style="font-size:11px;color:var(--text-dim)"> · ${lugar.icon} ${lugar.label}</span>` : '';
      const manualTag = e.is_manual ? ' <span style="color:var(--danger);font-size:10px;font-weight:700">MANUAL</span>' : '';
      const modTag = e.modified_at ? ` <span style="color:var(--text-dim);font-size:10px">· editado ${new Date(e.modified_at).toLocaleString('es-ES')}</span>` : '';
      const lat = e.latitude != null ? Number(e.latitude) : null;
      const lng = e.longitude != null ? Number(e.longitude) : null;
      const geoTag = (lat !== null && lng !== null && !isNaN(lat) && !isNaN(lng)) ? `<span style="font-size:10px;color:var(--text-dim)"> · 📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}</span>` : '';
      const timeStr = (e.time || '--:--').slice(0, 5);
      h += `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px">
        <span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0"></span>
        <span style="font-family:var(--mono);font-weight:600;min-width:40px">${timeStr}</span>
        <span style="flex:1">${TIPOS[e.type] || e.type || '?'}${lugarTag}${manualTag}${modTag}${geoTag}</span>
      </div>`;
    }

    let net = 0, brk = 0, sS = null, bS = null, wk = false, ob = false;
    for (const e of dayEnts) {
      if (!e.time) continue;
      const parts = e.time.split(':');
      const m = parseInt(parts[0] || 0) * 60 + parseInt(parts[1] || 0);
      if (e.type === 'entrada') { sS = m; wk = true; ob = false; }
      else if (e.type === 'pausa' && wk) { bS = m; ob = true; }
      else if (e.type === 'vuelta' && ob) { brk += m - bS; ob = false; }
      else if (e.type === 'salida' && wk) { if (ob) brk += m - bS; net += m - sS; wk = false; ob = false; }
    }
    net = net - brk;
    if (net > 0) {
      h += `<div style="margin-top:8px;font-size:13px;color:var(--text-dim)">Neto: <strong style="color:var(--text)">${m2sh(net)}</strong> · Pausas: <strong style="color:var(--text)">${m2sh(brk)}</strong></div>`;
    }
  }

  h += '</div>';
  detailDiv.innerHTML = h;
  detailDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ─── Trips (multi-user) ───

function renderUserPicker(containerId, users) {
  const container = document.getElementById(containerId);
  const selected = new Set();

  function render() {
    container.innerHTML = `
      <div class="user-picker">
        <div class="user-picker-input-wrap">
          <input type="text" id="${containerId}-search" placeholder="Buscar técnico..." autocomplete="off"
            style="width:100%;padding:9px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:14px;background:var(--surface-alt);color:var(--text)">
        </div>
        <div id="${containerId}-results" style="max-height:150px;overflow-y:auto;display:none"></div>
        <div id="${containerId}-selected" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px"></div>
      </div>`;

    const selDiv = document.getElementById(`${containerId}-selected`);
    for (const uid of selected) {
      const u = users.find(x => x.id === uid);
      if (!u) continue;
      const chip = document.createElement('span');
      chip.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:4px 10px;background:var(--primary-soft);color:var(--primary);border-radius:12px;font-size:12px;font-weight:600';
      chip.innerHTML = `${u.name} <span style="cursor:pointer;opacity:.6" data-remove="${uid}">✕</span>`;
      selDiv.appendChild(chip);
    }

    selDiv.querySelectorAll('[data-remove]').forEach(el => {
      el.onclick = () => { selected.delete(el.dataset.remove); render(); };
    });

    const searchInput = document.getElementById(`${containerId}-search`);
    const resultsDiv = document.getElementById(`${containerId}-results`);

    searchInput.onfocus = () => showResults(searchInput.value);
    searchInput.oninput = () => showResults(searchInput.value);

    function showResults(q) {
      const filtered = users.filter(u =>
        u.active && !selected.has(u.id) &&
        (u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase()))
      );
      if (!filtered.length) { resultsDiv.style.display = 'none'; return; }
      resultsDiv.style.display = 'block';
      resultsDiv.innerHTML = filtered.map(u =>
        `<div data-pick="${u.id}" style="padding:8px 10px;cursor:pointer;border-bottom:1px solid var(--border);font-size:13px">
          <strong>${u.name}</strong> <span style="color:var(--text-dim)">${u.email}</span>
        </div>`
      ).join('');
      resultsDiv.querySelectorAll('[data-pick]').forEach(el => {
        el.onclick = () => {
          selected.add(el.dataset.pick);
          searchInput.value = '';
          resultsDiv.style.display = 'none';
          render();
        };
      });
    }

    document.addEventListener('click', function handler(e) {
      if (!container.contains(e.target)) {
        resultsDiv.style.display = 'none';
        document.removeEventListener('click', handler);
      }
    });
  }

  render();
  return { getSelected: () => [...selected] };
}

async function renderTrips() {
  const cont = document.getElementById('admin-content');
  try {
    if (!state.adminUsers.length) state.adminUsers = await api('/admin/users');
    const trips = await api('/trips');

    let h = `
      <div class="form-card" id="create-trip-form" style="display:none">
        <h3>Crear viaje</h3>
        <div class="fg"><label>Técnicos</label><div id="trip-user-picker"></div></div>
        <div class="fg"><label>Fecha inicio</label><input type="date" id="trip-start"></div>
        <div class="fg"><label>Fecha fin</label><input type="date" id="trip-end"></div>
        <div class="fg"><label>Cliente</label><input type="text" id="trip-client"></div>
        <div class="fg"><label>Destino</label><input type="text" id="trip-dest"></div>
        <div class="fg"><label>Proyecto</label><input type="text" id="trip-project"></div>
        <div class="fg"><label>Máquina</label><input type="text" id="trip-machine"></div>
        <div class="fg"><label>Notas</label><input type="text" id="trip-notes"></div>
        <button class="btn-submit" id="btn-create-trip">Crear viaje</button>
      </div>
      <button class="btn-add" style="width:100%;margin-bottom:14px;padding:12px" id="btn-toggle-trip-form">+ Nuevo viaje</button>
      <div class="section-label">Viajes</div>`;

    if (!trips.length) h += '<div class="log"><div class="log-empty">No hay viajes</div></div>';
    for (const t of trips) {
      const userNames = (t.users || []).map(u => u.name).join(', ') || '—';
      h += `<div class="trip-card">
        <div class="trip-header">
          <div><div class="trip-client">${t.client_name}</div><div class="trip-dest">📍 ${t.destination}</div></div>
          <div class="trip-dates">${fmtDS(t.start_date.slice(0, 10))} – ${fmtDS(t.end_date.slice(0, 10))}</div>
        </div>
        <div class="trip-detail">👤 ${userNames}${t.project ? ' · 📋 ' + t.project : ''}${t.machine ? ' · ⚙️ ' + t.machine : ''}</div>
        ${t.notes ? '<div class="trip-detail" style="margin-top:4px">📝 ' + t.notes + '</div>' : ''}
        <div class="trip-actions"><button data-del-trip="${t.id}">Eliminar</button></div>
      </div>`;
    }

    cont.innerHTML = h;

    let userPicker = null;

    document.getElementById('btn-toggle-trip-form').onclick = () => {
      const form = document.getElementById('create-trip-form');
      const show = form.style.display === 'none';
      form.style.display = show ? 'block' : 'none';
      if (show && !userPicker) {
        userPicker = renderUserPicker('trip-user-picker', state.adminUsers);
      }
    };

    document.getElementById('btn-create-trip').onclick = async () => {
      const userIds = userPicker ? userPicker.getSelected() : [];
      const start = document.getElementById('trip-start').value;
      const end = document.getElementById('trip-end').value;
      const client = document.getElementById('trip-client').value.trim();
      const dest = document.getElementById('trip-dest').value.trim();
      const project = document.getElementById('trip-project').value.trim();
      const machine = document.getElementById('trip-machine').value.trim();
      const notes = document.getElementById('trip-notes').value.trim();
      if (!userIds.length || !start || !end || !client || !dest) { toast('Rellena los campos obligatorios'); return; }

      try {
        await api('/trips', { method: 'POST', body: {
          user_ids: userIds, start_date: start, end_date: end,
          client_name: client, destination: dest,
          project: project || undefined, machine: machine || undefined, notes: notes || undefined
        }});

        const dates = rangeDates(start, end);
        const weekdayDates = dates.filter(d => { const dow = parseD(d).getDay(); return dow !== 0 && dow !== 6; });
        if (weekdayDates.length) {
          await api('/special-days/bulk', { method: 'POST', body: { user_ids: userIds, dates: weekdayDates, type: 'viaje' } });
        }

        toast('Viaje creado');
        renderTrips();
      } catch (e) { toast(e.error || 'Error al crear viaje'); }
    };

    cont.querySelectorAll('[data-del-trip]').forEach(btn => {
      btn.onclick = async () => {
        const ok = await confirmDlg('¿Eliminar este viaje?');
        if (!ok) return;
        try {
          await api('/trips/' + btn.dataset.delTrip, { method: 'DELETE' });
          toast('Viaje eliminado');
          renderTrips();
        } catch (e) { toast('Error al eliminar'); }
      };
    });
  } catch (e) { cont.innerHTML = '<div class="log-empty">Error al cargar viajes</div>'; }
}

// ─── Map ───

async function renderMap() {
  const cont = document.getElementById('admin-content');
  if (!state.adminUsers.length) {
    try { state.adminUsers = await api('/admin/users'); } catch(e) {}
  }

  cont.innerHTML = `
    <div class="form-card" style="margin-bottom:14px">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
        <div class="fg" style="flex:1;min-width:200px"><label>Usuarios</label><div id="map-user-picker"></div></div>
        <div class="fg"><label>Desde</label><input type="date" id="map-from"></div>
        <div class="fg"><label>Hasta</label><input type="date" id="map-to"></div>
        <button class="btn-add" id="map-filter">Filtrar</button>
      </div>
    </div>
    <div id="map-container" style="height:min(400px,50vh);border-radius:var(--radius);overflow:hidden;box-shadow:var(--shadow);margin-bottom:14px;background:var(--surface)"></div>
    <div id="map-summary" class="admin-card" style="margin-bottom:14px"></div>
    <div id="map-entries" class="admin-card"></div>`;

  const mapUserPicker = renderUserPicker('map-user-picker', state.adminUsers);

  await loadLeaflet();

  const map = L.map('map-container').setView([41.5386, 2.1675], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap'
  }).addTo(map);

  let clusterGroup = null;

  const colorMap = {
    entrada: '#16a34a', salida: '#6b7280', pausa: '#d97706',
    vuelta: '#2563eb', trayecto_inicio: '#0284c7', trayecto_fin: '#0284c7'
  };

  function makeIcon(color) {
    return L.divIcon({
      className: 'geo-marker',
      html: `<div style="width:14px;height:14px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3)"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
  }

  async function loadMapData() {
    const selectedUsers = mapUserPicker.getSelected();
    const from = document.getElementById('map-from').value;
    const to = document.getElementById('map-to').value;

    let url = '/admin/geo-entries?';
    if (selectedUsers.length) url += selectedUsers.map(id => `user_id=${id}`).join('&') + '&';
    if (from) url += `from=${from}&`;
    if (to) url += `to=${to}&`;

    try {
      const entries = await api(url);

      if (clusterGroup) { map.removeLayer(clusterGroup); }

      const entriesDiv = document.getElementById('map-entries');
      const summaryDiv = document.getElementById('map-summary');

      if (!entries.length) {
        entriesDiv.innerHTML = '<div class="log-empty">No hay fichajes con geolocalización</div>';
        summaryDiv.innerHTML = '';
        return;
      }

      clusterGroup = L.markerClusterGroup({
        maxClusterRadius: 50,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        iconCreateFunction: function(cluster) {
          const count = cluster.getChildCount();
          const children = cluster.getAllChildMarkers();
          const types = {};
          children.forEach(m => { const t = m.options.entryType || 'entrada'; types[t] = (types[t] || 0) + 1; });
          let dominant = 'entrada', maxCount = 0;
          for (const [t, c] of Object.entries(types)) { if (c > maxCount) { maxCount = c; dominant = t; } }
          const bg = colorMap[dominant] || '#999';
          let size = count < 10 ? 36 : count < 50 ? 42 : 50;
          let fontSize = count < 10 ? 13 : count < 50 ? 14 : 15;
          return L.divIcon({
            html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${fontSize}px;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3);font-family:system-ui">${count}</div>`,
            className: 'geo-cluster', iconSize: [size, size], iconAnchor: [size / 2, size / 2]
          });
        }
      });

      const bounds = [];
      const locationGroups = {};

      for (const e of entries) {
        if (!e.latitude || !e.longitude) continue;
        const color = colorMap[e.type] || '#999';
        const marker = L.marker([e.latitude, e.longitude], { icon: makeIcon(color), entryType: e.type });
        const isManual = e.is_manual ? ' <span style="color:#ff3b30;font-weight:700">[MANUAL]</span>' : '';
        const modified = e.modified_at ? `<br><small>Editado: ${new Date(e.modified_at).toLocaleString('es-ES')}</small>` : '';
        marker.bindPopup(`<div style="font-size:13px;line-height:1.5"><strong>${e.user_name}</strong><br>${fmtDD(e.entry_date.slice(0, 10))} ${e.time.slice(0, 5)}<br>${TIPOS[e.type] || e.type}${isManual}${modified}<br><small style="color:#8e8e93">Precisión: ${Math.round(e.accuracy || 0)}m</small></div>`);
        clusterGroup.addLayer(marker);
        bounds.push([e.latitude, e.longitude]);

        const gridKey = (Math.round(e.latitude / 0.002) * 0.002).toFixed(4) + ',' + (Math.round(e.longitude / 0.002) * 0.002).toFixed(4);
        if (!locationGroups[gridKey]) locationGroups[gridKey] = { lat: e.latitude, lng: e.longitude, entries: [], users: new Set(), dates: new Set() };
        locationGroups[gridKey].entries.push(e);
        locationGroups[gridKey].users.add(e.user_name);
        locationGroups[gridKey].dates.add(e.entry_date.slice(0, 10));
      }

      map.addLayer(clusterGroup);
      if (bounds.length) map.fitBounds(bounds, { padding: [30, 30] });

      const sortedLocations = Object.values(locationGroups).sort((a, b) => b.entries.length - a.entries.length);
      let sumH = `<h3 style="font-size:14px;margin-bottom:10px">Zonas de fichaje (${sortedLocations.length})</h3>`;
      for (const loc of sortedLocations) {
        const typeCounts = {};
        loc.entries.forEach(e => { typeCounts[e.type] = (typeCounts[e.type] || 0) + 1; });
        const typeTags = Object.entries(typeCounts).map(([t, c]) =>
          `<span style="display:inline-block;padding:2px 7px;border-radius:10px;font-size:10px;font-weight:600;background:${colorMap[t]}22;color:${colorMap[t]};margin-right:4px">${TIPOS[t] || t}: ${c}</span>`
        ).join('');
        sumH += `<div style="padding:10px 0;border-bottom:1px solid var(--border)"><div style="display:flex;justify-content:space-between;align-items:baseline"><span style="font-weight:700;font-size:13px">${loc.entries.length} fichajes</span><span style="font-size:11px;color:var(--text-dim)">${loc.dates.size} días · ${loc.users.size} usuario${loc.users.size > 1 ? 's' : ''}</span></div><div style="margin-top:4px">${typeTags}</div><div style="font-size:11px;color:var(--text-dim);margin-top:3px">👤 ${[...loc.users].join(', ')}</div></div>`;
      }
      summaryDiv.innerHTML = sumH;

      const grouped = {};
      for (const e of entries) { const key = e.entry_date.slice(0, 10); if (!grouped[key]) grouped[key] = []; grouped[key].push(e); }
      let listH = `<h3 style="font-size:14px;margin-bottom:10px">Detalle por fecha (${entries.length} fichajes)</h3>`;
      for (const date of Object.keys(grouped).sort((a, b) => b.localeCompare(a))) {
        const dayEntries = grouped[date];
        listH += `<div style="font-size:12px;font-weight:700;color:var(--text-dim);margin-top:10px;margin-bottom:4px">${fmtDD(date)} — ${dayEntries.length} fichaje${dayEntries.length > 1 ? 's' : ''}</div>`;
        for (const e of dayEntries) {
          const isManual = e.is_manual ? ' <span style="color:var(--danger);font-size:10px;font-weight:700">[MANUAL]</span>' : '';
          const modified = e.modified_at ? ` <span style="color:var(--text-dim);font-size:10px">· editado</span>` : '';
          const color = colorMap[e.type] || '#999';
          listH += `<div style="font-size:13px;padding:5px 0;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0"></span><span style="font-family:var(--mono);font-weight:600;min-width:40px">${e.time.slice(0, 5)}</span><span>${TIPOS[e.type] || e.type}</span><span style="color:var(--text-dim);font-size:11px;margin-left:auto">${e.user_name}${isManual}${modified}</span></div>`;
        }
      }
      entriesDiv.innerHTML = listH;
    } catch (e) {
      document.getElementById('map-entries').innerHTML = '<div class="log-empty">Error al cargar datos</div>';
      document.getElementById('map-summary').innerHTML = '';
    }
  }

  document.getElementById('map-filter').onclick = loadMapData;
  loadMapData();
}

// ─── Import ───

async function renderImport() {
  const cont = document.getElementById('admin-content');
  if (!state.adminUsers.length) {
    try { state.adminUsers = await api('/admin/users'); } catch(e) {}
  }

  const userOpts = state.adminUsers.filter(u => u.active).map(u =>
    `<option value="${u.id}">${u.name} (${u.email})</option>`
  ).join('');

  cont.innerHTML = `
    <div class="form-card">
      <h3>Importar datos JSON (formato anterior)</h3>
      <p style="font-size:13px;color:var(--text-dim);margin-bottom:14px;line-height:1.5">
        Selecciona el usuario al que importar los datos y el archivo JSON exportado de la versión anterior de VolpakTime.
      </p>
      <div class="fg"><label>Usuario destino</label><select id="import-user">${userOpts}</select></div>
      <div class="fg" style="margin-top:12px">
        <label>Archivo JSON</label>
        <input type="file" id="import-file" accept=".json" style="padding:9px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-alt);color:var(--text);font-size:14px">
      </div>
      <div id="import-preview" style="margin-top:12px;display:none;font-size:13px;color:var(--text-dim);background:var(--surface-alt);padding:12px;border-radius:var(--radius-sm)"></div>
      <button class="btn-submit" id="btn-import" style="margin-top:14px" disabled>Importar datos</button>
      <div id="import-result" style="margin-top:12px;font-size:13px"></div>
    </div>`;

  let importData = null;

  document.getElementById('import-file').onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        importData = JSON.parse(ev.target.result);
        const entries = importData.entries || {};
        const entryCount = Object.values(entries).reduce((sum, arr) => sum + arr.length, 0);
        const specialCount = Object.keys(importData.special || {}).length;
        const preview = document.getElementById('import-preview');
        preview.style.display = 'block';
        preview.innerHTML = `<strong>Vista previa:</strong><br>
          Fichajes: ${entryCount} registros en ${Object.keys(entries).length} días<br>
          Días especiales: ${specialCount}<br>
          ${importData.schedule ? `Jornada: L-J ${importData.schedule.lj || 510}min, V ${importData.schedule.v || 360}min` : 'Sin datos de jornada'}`;
        document.getElementById('btn-import').disabled = false;
      } catch (err) {
        toast('El archivo no es un JSON válido');
        importData = null;
      }
    };
    reader.readAsText(file);
  };

  document.getElementById('btn-import').onclick = async () => {
    if (!importData) return;
    const userId = document.getElementById('import-user').value;
    if (!userId) { toast('Selecciona un usuario'); return; }

    const btn = document.getElementById('btn-import');
    btn.disabled = true;
    btn.textContent = 'Importando...';

    try {
      const result = await api('/admin/import', {
        method: 'POST',
        body: { user_id: userId, data: importData }
      });
      document.getElementById('import-result').innerHTML =
        `<span style="color:var(--working);font-weight:700">Importación completada:</span> ${result.entries_imported} fichajes, ${result.special_days_imported} días especiales`;
      btn.textContent = 'Importado ✓';
    } catch (e) {
      document.getElementById('import-result').innerHTML =
        `<span style="color:var(--danger);font-weight:700">Error:</span> ${e.error || 'Error al importar'}`;
      btn.disabled = false;
      btn.textContent = 'Importar datos';
    }
  };
}
