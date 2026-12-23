import { api } from './api.js';
import { getToday, parseD, t2m, nowHM, pad } from './helpers.js';

function nowSec() { const n = new Date(); return n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds(); }
function t2sec(s) { if (!s) return 0; const p = s.split(':'); return (+p[0]) * 3600 + (+p[1]) * 60 + (p[2] ? +p[2] : 0); }

export const state = {
  user: null,
  geoConfig: null,
  schedule: null,
  specialDays: {},
  trips: [],
  todayEntries: [],
  cachedEntries: {},

  currentTab: 'fichar',
  calOff: 0,
  calSel: null,
  resMode: 'month',
  weekOff: 0,
  monthOff: 0,
  rFrom: '',
  rTo: '',
  adminTab: 'dashboard',
  adminUsers: [],
  timer: null
};

export async function loadInitialData() {
  const [geo, sched, spArr, today, trips] = await Promise.all([
    api('/geo-config'),
    api('/schedules/mine'),
    api('/special-days/mine'),
    api('/entries/today'),
    api('/trips/mine')
  ]);

  state.geoConfig = geo;
  state.schedule = sched;
  state.specialDays = {};
  spArr.forEach(s => { state.specialDays[s.day_date.slice(0, 10)] = s.type; });
  state.todayEntries = today;
  state.trips = trips;
}

export async function reloadToday() {
  state.todayEntries = await api('/entries/today');
}

export async function loadEntriesRange(from, to) {
  const [entries, spDays] = await Promise.all([
    api('/entries?from=' + from + '&to=' + to),
    api('/special-days/mine?from=' + from + '&to=' + to)
  ]);
  state.cachedEntries = {};
  entries.forEach(e => {
    const d = e.entry_date.slice(0, 10);
    if (!state.cachedEntries[d]) state.cachedEntries[d] = [];
    state.cachedEntries[d].push(e);
  });
  spDays.forEach(s => { state.specialDays[s.day_date.slice(0, 10)] = s.type; });
}

// ─── Entry calculations ───

export function getEntries(date) {
  const src = date === getToday() ? state.todayEntries : (state.cachedEntries[date] || []);
  return src.slice().sort((a, b) => a.time.localeCompare(b.time) || (a.created_at || '').localeCompare(b.created_at || ''));
}

export function calcDay(date, live) {
  const ents = getEntries(date);
  let gross = 0, brk = 0, tray = 0, sS = null, bS = null, tS = null;
  let wk = false, ob = false, onTray = false;

  for (const e of ents) {
    const m = t2m(e.time);
    if (e.type === 'entrada') { sS = m; wk = true; ob = false; }
    else if (e.type === 'pausa' && wk && !ob) { bS = m; ob = true; }
    else if (e.type === 'vuelta' && ob) { brk += m - bS; bS = null; ob = false; }
    else if (e.type === 'salida' && wk) {
      if (ob) { brk += m - bS; bS = null; ob = false; }
      gross += m - sS; sS = null; wk = false;
    }
    else if (e.type === 'trayecto_inicio') { tS = m; onTray = true; }
    else if (e.type === 'trayecto_fin' && onTray) { tray += m - tS; tS = null; onTray = false; }
  }

  if (wk && live) {
    const now = nowSec() / 60;
    if (ob) brk += Math.max(0, now - bS);
    gross += Math.max(0, now - sS);
  }
  if (onTray && live) tray += Math.max(0, nowSec() / 60 - tS);

  return { gross, brk, net: Math.max(0, gross - brk), trayecto: tray, working: wk, onBreak: ob, onTrayecto: onTray, entries: ents };
}

export function getStatus(date) {
  const e = getEntries(date);
  if (!e.length) return 'idle';
  const l = e[e.length - 1];
  if (l.type === 'trayecto_inicio') return 'trayecto';
  if (l.type === 'entrada' || l.type === 'vuelta' || l.type === 'trayecto_fin') return 'working';
  if (l.type === 'pausa') return 'break';
  return 'done';
}

export function expMins(date) {
  if (date > getToday()) return 0;
  const sp = state.specialDays[date];
  if (sp === 'vacaciones' || sp === 'festivo' || sp === 'baja') return 0;
  const dow = parseD(date).getDay();
  if (dow === 0 || dow === 6) return 0;
  if (!state.schedule) return 510;
  return dow === 5 ? state.schedule.fri_minutes : state.schedule.mon_thu_minutes;
}

export function getDayLugar(date) {
  const ents = getEntries(date);
  for (const e of ents) { if (e.type === 'entrada' && e.work_mode) return e.work_mode; }
  return null;
}

export function nextTypes(date) {
  const e = getEntries(date);
  if (!e.length) return ['entrada'];
  const l = e[e.length - 1];
  if (l.type === 'trayecto_inicio') return ['trayecto_fin'];
  if (l.type === 'entrada' || l.type === 'vuelta' || l.type === 'trayecto_fin') return ['pausa', 'salida'];
  if (l.type === 'pausa') return ['vuelta'];
  return ['entrada'];
}
