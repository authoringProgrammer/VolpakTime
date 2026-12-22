import { state, calcDay, getEntries, expMins, getDayLugar, loadEntriesRange } from '../state.js';
import { TIPOS, LUGARES, DIAS, getToday, parseD, fmtDD, m2sh, fmtBal, balC, monthInfo } from '../helpers.js';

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

  let h = `<div class="cal-nav"><button class="arrow" data-dir="-1">‹</button><span class="plabel">${info.label}</span><button class="arrow" data-dir="1">›</button></div>`;
  h += '<div class="cal-card"><div class="cal-head"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div><div class="cal-grid">';
  for (let i = 0; i < sp; i++) h += '<div class="cal-cell empty"></div>';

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

    h += `<div class="${cls.join(' ')}" data-date="${date}">${lugarDot}<span class="dn">${d.getDate()}</span>${sub ? '<span class="dh">' + sub + '</span>' : ''}</div>`;
  }
  h += '</div></div>';

  h += '<div class="lugar-legend"><span><span class="ldot" style="background:var(--lugar-volpak)"></span>Volpak</span><span><span class="ldot" style="background:var(--lugar-tele)"></span>Teletrabajo</span><span><span class="ldot" style="background:var(--lugar-viaje)"></span>Viaje</span></div>';

  if (_calSel) h += renderDetail(_calSel);
  el.innerHTML = h;

  // Bind events
  el.querySelectorAll('.arrow[data-dir]').forEach(btn => {
    btn.onclick = () => { state.calOff += parseInt(btn.dataset.dir); state.calSel = null; renderCal(); };
  });
  el.querySelectorAll('.cal-cell[data-date]').forEach(cell => {
    cell.onclick = () => {
      state.calSel = state.calSel === cell.dataset.date ? null : cell.dataset.date;
      renderCal();
    };
  });
}

function renderDetail(date) {
  const ents = getEntries(date);
  const isT = date === getToday();
  const st = calcDay(date, isT);
  const sp = state.specialDays[date];
  const exp = expMins(date), diff = st.net - exp;
  const dl = getDayLugar(date);
  const dayLbl = sp === 'vacaciones' ? '🏖 Vacaciones' : sp === 'festivo' ? '🎉 Festivo' : sp === 'baja' ? '🏥 Baja' : sp === 'viaje' ? '✈️ Viaje' : 'Laboral';

  let h = `<div class="day-detail" style="background:var(--surface);border-radius:var(--radius);padding:16px;box-shadow:var(--shadow);margin-bottom:14px"><div style="font-size:15px;font-weight:700;margin-bottom:2px">${fmtDD(date)}</div><div style="font-size:12px;color:var(--text-dim);margin-bottom:12px">${dayLbl}${dl && LUGARES[dl] ? ' · ' + LUGARES[dl].icon + ' ' + LUGARES[dl].label : ''}${exp > 0 ? ' · Objetivo: ' + m2sh(exp) + '' : ''}</div>`;

  if (ents.length) {
    h += '<div class="log">';
    for (const e of ents) {
      const lTag = (e.work_mode && LUGARES[e.work_mode]) ? `<span class="log-lugar ${LUGARES[e.work_mode].cls}">${LUGARES[e.work_mode].icon} ${LUGARES[e.work_mode].label}</span>` : '';
      const manTag = e.is_manual ? '<span class="tag-manual">MANUAL</span>' : '';
      const editTag = (!e.is_manual && e.modified_at) ? '<span class="tag-edited">EDITADO</span>' : '';
      h += `<div class="log-row"><span class="log-dot ${e.type}"></span><span class="log-hora">${e.time.slice(0, 5)}</span><span class="log-tipo"><span>${TIPOS[e.type]}</span>${lTag}${manTag}${editTag}</span></div>`;
    }
    h += '</div>';
    h += `<div class="day-stats"><div class="st"><div class="sv">${m2sh(st.net)}</div><div class="sl">Neto</div></div><div class="st"><div class="sv">${m2sh(st.brk)}</div><div class="sl">Pausas</div></div>`;
    if (st.trayecto > 0) h += `<div class="st"><div class="sv">${m2sh(st.trayecto)}</div><div class="sl">Trayecto</div></div>`;
    if (exp > 0) h += `<div class="st"><div class="sv ${balC(diff)}">${fmtBal(diff)}</div><div class="sl">Balance</div></div>`;
    h += '</div>';
  } else {
    h += '<div class="log"><div class="log-empty">Sin registros</div></div>';
  }
  h += '</div>';
  return h;
}
