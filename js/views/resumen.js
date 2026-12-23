import { state, calcDay, expMins, getDayLugar, loadEntriesRange } from '../state.js';
import { DIAS, getToday, parseD, fmtD, fmtDS, m2sh, fmtBal, balC, monthInfo, weekDates, rangeDates } from '../helpers.js';

export async function renderRes() {
  const el = document.getElementById('v-resumen');
  let dates, lbl;

  if (state.resMode === 'week') {
    dates = weekDates(state.weekOff);
    lbl = fmtDS(dates[0]) + ' – ' + fmtDS(dates[6]);
  } else if (state.resMode === 'range') {
    if (!state.rFrom) {
      const n = new Date();
      state.rFrom = fmtD(new Date(n.getFullYear(), n.getMonth(), 1));
      state.rTo = getToday();
    }
    dates = rangeDates(state.rFrom, state.rTo);
    lbl = fmtDS(state.rFrom) + ' – ' + fmtDS(state.rTo);
  } else {
    const info = monthInfo(state.monthOff);
    dates = info.dates;
    lbl = info.label;
  }

  if (dates.length) {
    try { await loadEntriesRange(dates[0], dates[dates.length - 1]); } catch (e) { /* no-op */ }
  }

  // Period tabs
  const rm = state.resMode;
  let h = `<div class="period-tabs">
    <button ${rm === 'month' ? 'class="active"' : ''} data-rm="month">Mes</button>
    <button ${rm === 'week' ? 'class="active"' : ''} data-rm="week">Semana</button>
    <button ${rm === 'range' ? 'class="active"' : ''} data-rm="range">Rango</button>
  </div>`;

  // Navigation
  if (rm === 'range') {
    h += `<div class="range-pickers"><div class="fg"><label>Desde</label><input type="date" id="res-from" value="${state.rFrom}"></div><div class="fg"><label>Hasta</label><input type="date" id="res-to" value="${state.rTo}"></div></div>`;
  } else {
    h += `<div class="period-nav"><button class="arrow" data-nav="-1">‹</button><span class="plabel">${lbl}</span><button class="arrow" data-nav="1">›</button></div>`;
  }

  // Calculations
  const td = getToday();
  let exp = 0, act = 0, wd = 0, totalTray = 0, vc = 0, ft = 0;
  const lc = { oficina: 0, teletrabajo: 0, viaje: 0 };

  for (const d of dates) {
    const sp = state.specialDays[d];
    if (sp === 'vacaciones') vc++;
    if (sp === 'festivo') ft++;
    exp += expMins(d);
    const s = calcDay(d, d === td);
    act += s.net;
    totalTray += s.trayecto;
    if (s.net > 0) wd++;
    const dl = getDayLugar(d);
    if (dl) lc[dl]++;
  }

  const diff = act - exp, avg = wd > 0 ? Math.round(act / wd) : 0;

  h += `<div class="res-desktop"><div class="res-top">
    <div class="balance-card"><div class="bv ${balC(diff)}">${fmtBal(diff)}</div><div class="bl">Balance del período</div></div>
    <div class="sum-stats" style="margin-bottom:0">
      <div class="st"><div class="sv">${m2sh(act)}</div><div class="sl">Trabajadas</div></div>
      <div class="st"><div class="sv">${m2sh(exp)}</div><div class="sl">Objetivo</div></div>
      <div class="st"><div class="sv">${wd}</div><div class="sl">Días</div></div>
      <div class="st"><div class="sv">${m2sh(avg)}</div><div class="sl">Media</div></div>
    </div>
  </div></div>`;
  h += '<div class="res-desktop">';

  if (totalTray > 0) {
    h += `<div class="sum-stats">
      <div class="st"><div class="sv">${m2sh(totalTray)}</div><div class="sl">Trayecto total</div></div>
      <div class="st"><div class="sv">${m2sh(act - totalTray)}</div><div class="sl">Trabajo efectivo</div></div>
    </div>`;
  }

  const tags = [];
  if (vc > 0) tags.push('🏖 ' + vc);
  if (ft > 0) tags.push('🎉 ' + ft);
  if (lc.oficina > 0) tags.push('🏢 ' + lc.oficina);
  if (lc.teletrabajo > 0) tags.push('🏠 ' + lc.teletrabajo);
  if (lc.viaje > 0) tags.push('✈️ ' + lc.viaje);
  if (tags.length) h += `<div style="text-align:center;font-size:12px;color:var(--text-dim);margin-bottom:14px">${tags.join(' · ')}</div>`;

  // Chart
  const rows = dates.map(date => {
    const s = calcDay(date, date === td), d = parseD(date), di = d.getDay(), eM = expMins(date);
    return { date, lbl: DIAS[di] + ' ' + d.getDate(), h: s.net / 60, net: s.net, exp: eM, eH: eM / 60, isT: date === td };
  }).filter(r => rm === 'week' || r.net > 0 || r.exp > 0);

  let maxH = 0, maxE = 0;
  for (const r of rows) { if (r.h > maxH) maxH = r.h; if (r.eH > maxE) maxE = r.eH; }
  const sc = Math.max(maxH, maxE, 8);

  h += '<div class="chart">' + rows.map(r => {
    const pct = r.h > 0 ? Math.max(2, (r.h / sc) * 100) : 0;
    const tPct = r.eH > 0 ? (r.eH / sc) * 100 : 0;
    const bc = r.net >= r.exp && r.net > 0 ? 'met' : 'under';
    const cls = r.isT ? 'today' : (r.net === 0 && r.exp > 0 ? 'missed' : '');
    const vt = r.net > 0 ? m2sh(r.net) : '--';
    const tl = tPct > 0 ? `<div class="chart-target" style="left:${tPct}%"></div>` : '';
    return `<div class="chart-row ${cls}"><span class="chart-label">${r.lbl}</span><div class="chart-bar-wrap">${tl}<div class="chart-bar ${bc}" style="width:${pct}%"></div></div><span class="chart-val">${vt}</span></div>`;
  }).join('') + '</div></div>';

  el.innerHTML = h;

  // Bind events
  el.querySelectorAll('[data-rm]').forEach(btn => {
    btn.onclick = () => { state.resMode = btn.dataset.rm; state.weekOff = 0; state.monthOff = 0; renderRes(); };
  });
  el.querySelectorAll('[data-nav]').forEach(btn => {
    btn.onclick = () => {
      if (state.resMode === 'week') state.weekOff += parseInt(btn.dataset.nav);
      else state.monthOff += parseInt(btn.dataset.nav);
      renderRes();
    };
  });

  const fromInput = el.querySelector('#res-from');
  const toInput = el.querySelector('#res-to');
  if (fromInput) fromInput.onchange = () => { state.rFrom = fromInput.value; renderRes(); };
  if (toInput) toInput.onchange = () => { state.rTo = toInput.value; renderRes(); };
}
