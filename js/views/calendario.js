import { api } from '../api.js';
import { state, calcDay, getEntries, expMins, getDayLugar, loadEntriesRange, reloadToday } from '../state.js';
import { TIPOS, LUGARES, DIAS, getToday, parseD, fmtDD, m2sh, fmtBal, balC, monthInfo } from '../helpers.js';
import { toast, confirmDlg } from '../components/dialogs.js';

let _calOff, _calSel;

export async function renderCal() {
  _calOff = state.calOff;
  _calSel = state.calSel;

  const el = document.getElementById('v-cal');
  const info = monthInfo(_calOff);
  const td = getToday();

  try {
    await loadEntriesRange(info.dates[0], info.dates[info.dates.length - 1]);
  } catch (e) { console.error(e); }

  const fd = parseD(info.dates[0]).getDay();
  const sp = (fd === 0) ? 6 : fd - 1;

  let calH = `<div class="cal-nav"><button class="arrow" data-dir="-1">‹</button><span class="plabel">${info.label}</span><button class="arrow" data-dir="1">›</button></div>`;
  calH += '<div class="cal-card"><div class="cal-head"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div><div class="cal-grid">';
  for (let i = 0; i < sp; i++) calH += '<div class="cal-cell empty"></div>';

  for (const date of info.dates) {
    const d = parseD(date), dow = d.getDay(), spc = state.specialDays[date];
    const st = calcDay(date, date === td);
    const cls = ['cal-cell'];
    if (date === td) cls.push('today');
    if (dow === 0 || dow === 6) cls.push('wknd');
    if (spc === 'vacaciones') cls.push('vac');
    if (spc === 'festivo') cls.push('fest');
    if (spc === 'baja') cls.push('baja');
    if (spc === 'viaje') cls.push('viaje-day');
    if (date > td) cls.push('future');
    if (_calSel === date) cls.push('sel');

    let sub = '';
    if (spc === 'vacaciones') sub = '🏖';
    else if (spc === 'festivo') sub = '🎉';
    else if (spc === 'baja') sub = '🏥';
    else if (st.net > 0) sub = m2sh(st.net);

    let lugarDot = '';
    const dl = getDayLugar(date);
    if (dl) {
      const colors = { oficina: 'var(--lugar-volpak)', teletrabajo: 'var(--lugar-tele)', viaje: 'var(--lugar-viaje)' };
      lugarDot = `<span class="lugar-dot" style="background:${colors[dl] || ''}"></span>`;
    }

    calH += `<div class="${cls.join(' ')}" data-date="${date}">${lugarDot}<span class="dn">${d.getDate()}</span>${sub ? '<span class="dh">' + sub + '</span>' : ''}</div>`;
  }
  calH += '</div></div>';
  calH += '<div class="lugar-legend"><span><span class="ldot" style="background:var(--lugar-volpak)"></span>Volpak</span><span><span class="ldot" style="background:var(--lugar-tele)"></span>Teletrabajo</span><span><span class="ldot" style="background:var(--lugar-viaje)"></span>Viaje</span></div>';

  const detailH = _calSel ? renderDetail(_calSel) : '<div class="day-detail" style="text-align:center;color:var(--text-muted);padding:40px 16px;font-size:14px">Selecciona un día del calendario</div>';

  el.innerHTML = `<div class="cal-desktop"><div class="cal-left">${calH}</div><div class="cal-right">${detailH}</div></div>`;

  // Bind calendar navigation
  el.querySelectorAll('.arrow[data-dir]').forEach(btn => {
    btn.onclick = () => { state.calOff += parseInt(btn.dataset.dir); state.calSel = null; renderCal(); };
  });
  el.querySelectorAll('.cal-cell[data-date]').forEach(cell => {
    cell.onclick = () => {
      state.calSel = state.calSel === cell.dataset.date ? null : cell.dataset.date;
      renderCal();
    };
  });

  // Bind detail panel events
  if (_calSel) bindDetailEvents(el, _calSel);
}

function renderDetail(date) {
  const ents = getEntries(date);
  const isT = date === getToday();
  const st = calcDay(date, isT);
  const sp = state.specialDays[date];
  const exp = expMins(date), diff = st.net - exp;
  const dl = getDayLugar(date);
  const dayLbl = sp === 'vacaciones' ? '🏖 Vacaciones' : sp === 'festivo' ? '🎉 Festivo' : sp === 'baja' ? '🏥 Baja' : sp === 'viaje' ? '✈️ Viaje' : 'Laboral';
  const isFuture = date > getToday();

  let h = `<div class="day-detail"><div style="font-size:16px;font-weight:700;margin-bottom:3px">${fmtDD(date)}</div><div style="font-size:12px;color:var(--text-dim);margin-bottom:14px;font-weight:500">${dayLbl}${dl && LUGARES[dl] ? ' · ' + LUGARES[dl].icon + ' ' + LUGARES[dl].label : ''}${exp > 0 ? ' · Objetivo: ' + m2sh(exp) : ''}</div>`;

  if (ents.length) {
    h += '<div class="log">';
    for (const e of ents) {
      const lTag = (e.work_mode && LUGARES[e.work_mode]) ? `<span class="log-lugar ${LUGARES[e.work_mode].cls}">${LUGARES[e.work_mode].icon} ${LUGARES[e.work_mode].label}</span>` : '';
      const manTag = e.is_manual ? '<span class="tag-manual">MANUAL</span>' : '';
      const editTag = (!e.is_manual && e.modified_at) ? '<span class="tag-edited">EDITADO</span>' : '';
      h += `<div class="log-row">
        <span class="log-dot ${e.type}"></span>
        <span class="log-hora">${e.time.slice(0, 5)}</span>
        <span class="log-tipo"><span>${TIPOS[e.type]}</span>${lTag}${manTag}${editTag}</span>
        <span class="log-actions">
          <button class="log-edit" data-edit-id="${e.id}" data-edit-time="${e.time.slice(0,5)}" data-edit-type="${e.type}" title="Editar">✎</button>
          <button class="log-del" data-del="${e.id}" title="Eliminar">✕</button>
        </span>
      </div>`;
    }
    h += '</div>';
    h += `<div class="day-stats"><div class="st"><div class="sv">${m2sh(st.net)}</div><div class="sl">Neto</div></div><div class="st"><div class="sv">${m2sh(st.brk)}</div><div class="sl">Pausas</div></div>`;
    if (st.trayecto > 0) h += `<div class="st"><div class="sv">${m2sh(st.trayecto)}</div><div class="sl">Trayecto</div></div>`;
    if (exp > 0) h += `<div class="st"><div class="sv ${balC(diff)}">${fmtBal(diff)}</div><div class="sl">Balance</div></div>`;
    h += '</div>';
  } else {
    h += '<div class="log"><div class="log-empty">Sin registros</div></div>';
  }

  // Add entry form (for past and current days, not future)
  if (!isFuture) {
    h += `<div class="cal-add-section">
      <div class="section-label">Añadir registro</div>
      <div class="add-row">
        <div class="fg"><label>Hora</label><input type="time" id="cal-add-time"></div>
        <div class="fg"><label>Tipo</label>
          <select id="cal-add-type">
            <option value="entrada">Entrada</option>
            <option value="pausa">Pausa</option>
            <option value="vuelta">Vuelta</option>
            <option value="salida">Salida</option>
            <option value="trayecto_inicio">Ini. Trayecto</option>
            <option value="trayecto_fin">Fin Trayecto</option>
          </select>
        </div>
        <button class="btn-add" id="cal-btn-add">+</button>
      </div>
    </div>`;
  }

  // Edit form (hidden, shown when clicking edit)
  h += `<div class="cal-edit-section" id="cal-edit-section" style="display:none">
    <div class="section-label">Editar registro</div>
    <div class="add-row">
      <div class="fg"><label>Hora</label><input type="time" id="cal-edit-time"></div>
      <div class="fg"><label>Tipo</label>
        <select id="cal-edit-type">
          <option value="entrada">Entrada</option>
          <option value="pausa">Pausa</option>
          <option value="vuelta">Vuelta</option>
          <option value="salida">Salida</option>
          <option value="trayecto_inicio">Ini. Trayecto</option>
          <option value="trayecto_fin">Fin Trayecto</option>
        </select>
      </div>
      <button class="btn-add" id="cal-btn-save" style="background:var(--accent)">✓</button>
      <button class="btn-add" id="cal-btn-cancel" style="background:var(--text-dim)">✕</button>
    </div>
    <input type="hidden" id="cal-edit-id">
  </div>`;

  h += '</div>';
  return h;
}

function bindDetailEvents(el, date) {
  // Delete buttons
  el.querySelectorAll('[data-del]').forEach(btn => {
    btn.onclick = async (ev) => {
      ev.stopPropagation();
      const ok = await confirmDlg('¿Eliminar este registro?');
      if (!ok) return;
      try {
        await api('/entries/' + btn.dataset.del, { method: 'DELETE' });
        toast('Eliminado');
        if (date === getToday()) await reloadToday();
        await renderCal();
      } catch (e) { toast('Error al eliminar'); }
    };
  });

  // Edit buttons
  el.querySelectorAll('[data-edit-id]').forEach(btn => {
    btn.onclick = (ev) => {
      ev.stopPropagation();
      const editSection = document.getElementById('cal-edit-section');
      if (!editSection) return;
      editSection.style.display = 'block';
      document.getElementById('cal-edit-id').value = btn.dataset.editId;
      document.getElementById('cal-edit-time').value = btn.dataset.editTime;
      document.getElementById('cal-edit-type').value = btn.dataset.editType;
    };
  });

  // Save edit
  const saveBtn = el.querySelector('#cal-btn-save');
  if (saveBtn) {
    saveBtn.onclick = async (ev) => {
      ev.stopPropagation();
      const id = document.getElementById('cal-edit-id').value;
      const time = document.getElementById('cal-edit-time').value;
      const type = document.getElementById('cal-edit-type').value;
      if (!time) { toast('Pon una hora'); return; }
      try {
        await api('/entries/' + id, { method: 'PATCH', body: { time, type } });
        toast('Registro actualizado');
        if (date === getToday()) await reloadToday();
        await renderCal();
      } catch (e) { toast('Error: ' + (e.error || e)); }
    };
  }

  // Cancel edit
  const cancelBtn = el.querySelector('#cal-btn-cancel');
  if (cancelBtn) {
    cancelBtn.onclick = (ev) => {
      ev.stopPropagation();
      document.getElementById('cal-edit-section').style.display = 'none';
    };
  }

  // Add new entry
  const addBtn = el.querySelector('#cal-btn-add');
  if (addBtn) {
    addBtn.onclick = async (ev) => {
      ev.stopPropagation();
      const time = document.getElementById('cal-add-time').value;
      const type = document.getElementById('cal-add-type').value;
      if (!time) { toast('Pon una hora'); return; }
      try {
        await api('/entries', { method: 'POST', body: {
          type, entry_date: date, time, is_manual: true
        }});
        toast(`${TIPOS[type]} añadido (${time})`);
        if (date === getToday()) await reloadToday();
        await renderCal();
      } catch (e) { toast('Error: ' + (e.error || e)); }
    };
  }
}
