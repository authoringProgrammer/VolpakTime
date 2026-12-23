import { api } from '../api.js';
import { state, getEntries, calcDay, getStatus, expMins, getDayLugar, nextTypes, reloadToday } from '../state.js';
import { TIPOS, LUGARES, getToday, nowHM, m2s, m2sh, fmtBal, balC, parseD, getLocation, haversine, pad } from '../helpers.js';
import { toast, confirmDlg, showLugarDialog } from '../components/dialogs.js';

export function renderFichar() {
  const el = document.getElementById('v-fichar');
  const td = getToday();
  const status = getStatus(td);
  const stats = calcDay(td, true);
  const ents = stats.entries;
  const sp = state.specialDays[td];
  const dow = parseD(td).getDay();
  const isOff = (sp === 'vacaciones' || sp === 'festivo' || sp === 'baja' || dow === 0 || dow === 6);
  const exp = expMins(td), diff = stats.net - exp;
  const todayLugar = getDayLugar(td);

  const dayLbl = sp === 'vacaciones' ? '🏖 Vacaciones' : sp === 'festivo' ? '🎉 Festivo' : sp === 'baja' ? '🏥 Baja' : isOff ? 'Fin de semana' : (dow === 5 ? 'Viernes' : 'Laboral');

  const sMap = {
    idle: { cls: isOff ? 'st-off' : 'st-idle', label: isOff ? dayLbl : 'Sin fichar', sub: isOff ? 'No hay jornada hoy' : 'Pulsa para empezar' },
    working: { cls: 'st-working', label: 'Trabajando', sub: 'desde ' + (ents.find(e => e.type === 'entrada')?.time?.slice(0, 5) || '--:--') },
    break: { cls: 'st-break', label: 'En pausa', sub: '' },
    done: { cls: 'st-done', label: 'Jornada finalizada', sub: m2s(stats.net) + ' trabajadas' },
    trayecto: { cls: 'st-trayecto', label: 'En trayecto', sub: m2s(stats.trayecto) + ' de viaje' }
  };
  const inf = sMap[status];
  const elapsed = (status === 'idle') ? '--:--:--' : fmtElapsed(stats.net);

  let lugarLine = '';
  if (todayLugar && LUGARES[todayLugar]) {
    const li = LUGARES[todayLugar];
    lugarLine = `<div style="margin-top:6px;font-size:12px;font-weight:700" class="${li.cls}">${li.icon} ${li.label}</div>`;
  }

  let tgtH = '';
  if (exp > 0) {
    if (status === 'idle') tgtH = `<div class="target-line">Objetivo: ${m2s(exp)}</div>`;
    else {
      const rem = exp - stats.net;
      tgtH = `<div class="target-line">Objetivo: ${m2s(exp)} · <span class="${diff >= 0 ? 'tl-pos' : 'tl-neg'}">${rem > 0 ? 'Faltan ' + m2s(rem) : fmtBal(diff)}</span></div>`;
    }
  }

  let btns = '';
  if (status === 'idle') {
    btns = '<button class="btn btn-entrada" id="btn-entrada">▶ Fichar entrada</button>';
  } else if (status === 'working') {
    btns = '<div class="btn-row"><button class="btn btn-pausa" data-tipo="pausa">☕ Pausa</button><button class="btn btn-salida" data-tipo="salida">⏹ Salida</button></div>';
    if (todayLugar === 'viaje') btns += '<button class="btn btn-trayecto" data-tipo="trayecto_inicio">🚗 Inicio trayecto</button>';
  } else if (status === 'break') {
    btns = '<button class="btn btn-vuelta" data-tipo="vuelta">▶ Reanudar</button>';
  } else if (status === 'trayecto') {
    btns = '<button class="btn btn-trayecto" data-tipo="trayecto_fin">🏁 Fin trayecto</button>';
  } else {
    btns = '<button class="btn btn-entrada" id="btn-entrada">▶ Nueva entrada</button>';
  }

  const logH = ents.length
    ? ents.map(e => {
        const lTag = (e.work_mode && LUGARES[e.work_mode]) ? `<span class="log-lugar ${LUGARES[e.work_mode].cls}">${LUGARES[e.work_mode].icon} ${LUGARES[e.work_mode].label}</span>` : '';
        const manualTag = e.is_manual ? '<span class="tag-manual">MANUAL</span>' : '';
        const modTag = (!e.is_manual && e.modified_at) ? '<span class="tag-edited">EDITADO</span>' : '';
        return `<div class="log-row"><span class="log-dot ${e.type}"></span><span class="log-hora">${e.time.slice(0, 5)}</span><span class="log-tipo"><span>${TIPOS[e.type]}</span>${lTag}${manualTag}${modTag}</span><button class="log-del" data-del="${e.id}" aria-label="Eliminar">✕</button></div>`;
      }).join('')
    : '<div class="log-empty">No hay registros hoy</div>';

  let stH = '';
  if (ents.length) {
    stH = `<div class="day-stats"><div class="st"><div class="sv">${m2sh(stats.net)}</div><div class="sl">Neto</div></div><div class="st"><div class="sv">${m2sh(stats.brk)}</div><div class="sl">Pausas</div></div>`;
    if (stats.trayecto > 0) stH += `<div class="st"><div class="sv">${m2sh(stats.trayecto)}</div><div class="sl">Trayecto</div></div>`;
    if (exp > 0) stH += `<div class="st"><div class="sv ${balC(diff)}">${fmtBal(diff)}</div><div class="sl">Balance</div></div>`;
    stH += '</div>';
  }

  // Manual entry section with smart defaults
  const smartType = getSmartType(td);
  const allTypes = [
    ['entrada', 'Entrada'], ['pausa', 'Pausa'], ['vuelta', 'Vuelta'], ['salida', 'Salida'],
    ['trayecto_inicio', 'Ini. Trayecto'], ['trayecto_fin', 'Fin Trayecto']
  ];
  const typeOpts = allTypes.map(([v, l]) => `<option value="${v}"${v === smartType ? ' selected' : ''}>${l}</option>`).join('');

  const manualH = `
    <div style="margin-top:16px">
      <div class="section-label">Fichaje manual</div>
      <div class="add-section">
        <div class="add-row">
          <div class="fg"><label>Fecha</label><input type="date" id="manual-date" value="${td}"></div>
          <div class="fg"><label>Hora</label><input type="time" id="manual-time"></div>
          <div class="fg"><label>Tipo</label>
            <select id="manual-type">${typeOpts}</select>
          </div>
          <button class="btn-add" id="btn-manual">+</button>
        </div>
      </div>
    </div>`;

  el.innerHTML = `<div class="fichar-desktop">
    <div class="fichar-left">
      <div class="status-card ${inf.cls}"><div class="badge"><span class="dot"></span>${inf.label}</div><div class="big-time" id="live-time">${elapsed}</div><div class="sub-time">${inf.sub}</div>${lugarLine}${tgtH}</div>
      <div class="actions">${btns}</div>
      ${stH}
    </div>
    <div class="fichar-right">
      <div class="section-label">Registros de hoy</div>
      <div class="log">${logH}</div>
      ${manualH}
    </div>
  </div>`;

  // Bind events
  const entradaBtn = el.querySelector('#btn-entrada');
  if (entradaBtn) entradaBtn.onclick = ficharEntrada;

  el.querySelectorAll('[data-tipo]').forEach(btn => {
    btn.onclick = () => fichar(btn.dataset.tipo);
  });

  el.querySelectorAll('[data-del]').forEach(btn => {
    btn.onclick = () => delEntry(btn.dataset.del);
  });

  document.getElementById('btn-manual').onclick = manualEntry;
  document.getElementById('manual-date').onchange = updateManualType;

  startTimer(status);
}

async function manualEntry() {
  const date = document.getElementById('manual-date').value;
  const time = document.getElementById('manual-time').value;
  const type = document.getElementById('manual-type').value;

  if (!date || !time || !type) { toast('Rellena fecha, hora y tipo'); return; }

  try {
    await api('/entries', { method: 'POST', body: {
      type, entry_date: date, time, is_manual: true
    }});
    toast(`${TIPOS[type]} manual añadido (${date} ${time})`);
    await reloadToday();
    renderFichar();
  } catch (e) { toast('Error: ' + (e.error || e)); }
}

async function ficharEntrada() {
  const btn = document.getElementById('btn-entrada');
  if (btn) btn.disabled = true;
  try {
    const pos = await getLocation();
    const dist = Math.round(haversine(pos.lat, pos.lng, state.geoConfig.lat, state.geoConfig.lng));
    const near = dist <= state.geoConfig.radius;

    let lugar;
    if (near) {
      lugar = 'oficina';
    } else {
      lugar = await showLugarDialog(false);
      if (!lugar) { renderFichar(); return; }
    }

    await api('/entries', { method: 'POST', body: {
      type: 'entrada', entry_date: getToday(), time: nowHM(),
      work_mode: lugar, latitude: pos.lat, longitude: pos.lng, accuracy: pos.acc
    }});

    const label = lugar === 'oficina' ? 'Volpak' : LUGARES[lugar].label;
    toast(`${lugar === 'oficina' ? '🏢' : LUGARES[lugar].icon} Entrada (${label}) a las ${nowHM()}${near ? ' (' + dist + 'm)' : ''}`);
    await reloadToday();
    renderFichar();
  } catch (e) {
    if (e === 'denied') toast('Geolocalización denegada');
    else toast('Error: ' + (e.error || e));
    renderFichar();
  }
}

async function fichar(tipo) {
  try {
    let pos = null;
    try { pos = await getLocation(); } catch (e) { /* geo unavailable */ }
    const body = { type: tipo, entry_date: getToday(), time: nowHM() };
    if (pos) {
      body.latitude = pos.lat;
      body.longitude = pos.lng;
      body.accuracy = pos.acc;
      const dist = Math.round(haversine(pos.lat, pos.lng, state.geoConfig.lat, state.geoConfig.lng));
      const near = dist <= state.geoConfig.radius;
      body.work_mode = near ? 'oficina' : (getDayLugar(getToday()) || 'teletrabajo');
    } else {
      body.work_mode = getDayLugar(getToday()) || 'oficina';
    }
    await api('/entries', { method: 'POST', body });
    const lugar = body.work_mode === 'oficina' ? 'Volpak' : LUGARES[body.work_mode]?.label || '';
    toast(`${TIPOS[tipo]} · ${lugar} a las ${nowHM()}`);
    await reloadToday();
    renderFichar();
  } catch (e) { toast('Error: ' + (e.error || e)); }
}

async function delEntry(id) {
  const ok = await confirmDlg('¿Eliminar este registro?');
  if (!ok) return;
  try {
    await api('/entries/' + id, { method: 'DELETE' });
    toast('Eliminado');
    await reloadToday();
    renderFichar();
  } catch (e) { toast('Error al eliminar'); }
}

function fmtElapsed(mins) {
  const totalSec = Math.max(0, Math.round(mins * 60));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h + 'h ' + pad(m) + 'm ' + pad(s) + 's';
}

function getSmartType(date) {
  const ents = getEntries(date);
  const sp = state.specialDays[date];
  const isTravel = sp === 'viaje';

  if (!ents.length) return isTravel ? 'entrada' : 'entrada';

  const last = ents[ents.length - 1];

  if (last.type === 'trayecto_inicio') return 'trayecto_fin';
  if (last.type === 'entrada' || last.type === 'vuelta' || last.type === 'trayecto_fin') {
    if (isTravel) return 'trayecto_inicio';
    return 'pausa';
  }
  if (last.type === 'pausa') return 'vuelta';
  if (last.type === 'salida') return 'entrada';

  return 'entrada';
}

function updateManualType() {
  const date = document.getElementById('manual-date').value;
  if (!date) return;
  const sel = document.getElementById('manual-type');
  sel.value = getSmartType(date);
}

function startTimer(st) {
  clearInterval(state.timer);
  state.timer = null;
  if (st === 'working' || st === 'break' || st === 'trayecto') {
    state.timer = setInterval(() => {
      const el = document.getElementById('live-time');
      if (!el) return;
      el.textContent = fmtElapsed(calcDay(getToday(), true).net);
    }, 1000);
  }
}
