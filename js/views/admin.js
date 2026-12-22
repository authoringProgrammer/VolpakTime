import { api } from '../api.js';
import { state } from '../state.js';
import { fmtDS, parseD, rangeDates } from '../helpers.js';
import { toast, confirmDlg } from '../components/dialogs.js';

export async function renderAdmin() {
  const el = document.getElementById('v-admin');
  if (!el) return;

  const at = state.adminTab;
  el.innerHTML = `
    <div class="period-tabs" style="margin-bottom:16px">
      <button ${at === 'dashboard' ? 'class="active"' : ''} data-at="dashboard">Panel</button>
      <button ${at === 'users' ? 'class="active"' : ''} data-at="users">Usuarios</button>
      <button ${at === 'trips' ? 'class="active"' : ''} data-at="trips">Viajes</button>
    </div>
    <div id="admin-content"></div>`;

  el.querySelectorAll('[data-at]').forEach(btn => {
    btn.onclick = () => { state.adminTab = btn.dataset.at; renderAdmin(); };
  });

  if (at === 'dashboard') await renderDashboard();
  else if (at === 'users') await renderUsers();
  else if (at === 'trips') await renderTrips();
}

// ─── Dashboard ───

async function renderDashboard() {
  const cont = document.getElementById('admin-content');
  try {
    const data = await api('/admin/dashboard');
    let h = '<div class="section-label">Estado de hoy</div><div class="admin-card">';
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
      h += `<div class="user-row">
        <div class="user-avatar">${u.name.charAt(0).toUpperCase()}</div>
        <div class="user-info"><div class="user-name">${u.name}</div><div class="user-email">${u.email}</div></div>
        <div class="dash-status"><span class="user-status-dot" style="background:${dotColor};display:inline-block;vertical-align:middle;margin-right:4px"></span>${statusTxt}</div>
      </div>`;
    }
    cont.innerHTML = h + '</div>';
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
      </div>`;
    }

    cont.innerHTML = h;

    // Bind events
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
        const id = parseInt(btn.dataset.toggle);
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
  } catch (e) { cont.innerHTML = '<div class="log-empty">Error al cargar usuarios</div>'; }
}

// ─── Trips ───

async function renderTrips() {
  const cont = document.getElementById('admin-content');
  try {
    if (!state.adminUsers.length) state.adminUsers = await api('/admin/users');
    const trips = await api('/trips');
    const userOpts = state.adminUsers.filter(u => u.active).map(u => `<option value="${u.id}">${u.name}</option>`).join('');

    let h = `
      <div class="form-card" id="create-trip-form" style="display:none">
        <h3>Crear viaje</h3>
        <div class="fg"><label>Técnico</label><select id="trip-user">${userOpts}</select></div>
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
      h += `<div class="trip-card">
        <div class="trip-header">
          <div><div class="trip-client">${t.client_name}</div><div class="trip-dest">📍 ${t.destination}</div></div>
          <div class="trip-dates">${fmtDS(t.start_date.slice(0, 10))} – ${fmtDS(t.end_date.slice(0, 10))}</div>
        </div>
        <div class="trip-detail">👤 ${t.user_name || ''}${t.project ? ' · 📋 ' + t.project : ''}${t.machine ? ' · ⚙️ ' + t.machine : ''}</div>
        ${t.notes ? '<div class="trip-detail" style="margin-top:4px">📝 ' + t.notes + '</div>' : ''}
        <div class="trip-actions"><button data-del-trip="${t.id}">Eliminar</button></div>
      </div>`;
    }

    cont.innerHTML = h;

    // Bind events
    document.getElementById('btn-toggle-trip-form').onclick = () => {
      const form = document.getElementById('create-trip-form');
      form.style.display = form.style.display === 'none' ? 'block' : 'none';
    };

    document.getElementById('btn-create-trip').onclick = async () => {
      const userId = document.getElementById('trip-user').value;
      const start = document.getElementById('trip-start').value;
      const end = document.getElementById('trip-end').value;
      const client = document.getElementById('trip-client').value.trim();
      const dest = document.getElementById('trip-dest').value.trim();
      const project = document.getElementById('trip-project').value.trim();
      const machine = document.getElementById('trip-machine').value.trim();
      const notes = document.getElementById('trip-notes').value.trim();
      if (!userId || !start || !end || !client || !dest) { toast('Rellena los campos obligatorios'); return; }

      try {
        await api('/trips', { method: 'POST', body: {
          user_id: parseInt(userId), start_date: start, end_date: end,
          client_name: client, destination: dest,
          project: project || undefined, machine: machine || undefined, notes: notes || undefined
        }});

        const dates = rangeDates(start, end);
        const weekdayDates = dates.filter(d => { const dow = parseD(d).getDay(); return dow !== 0 && dow !== 6; });
        if (weekdayDates.length) {
          await api('/special-days/bulk', { method: 'POST', body: { user_id: parseInt(userId), dates: weekdayDates, type: 'viaje' } });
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
