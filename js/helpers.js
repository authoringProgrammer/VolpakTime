export const TIPOS = {
  entrada: 'Entrada', pausa: 'Pausa', vuelta: 'Vuelta', salida: 'Salida',
  trayecto_inicio: 'Inicio trayecto', trayecto_fin: 'Fin trayecto'
};

export const LUGARES = {
  oficina: { icon: '🏢', label: 'Volpak', cls: 'lugar-volpak' },
  teletrabajo: { icon: '🏠', label: 'Teletrabajo', cls: 'lugar-teletrabajo' },
  viaje: { icon: '✈️', label: 'Viaje', cls: 'lugar-viaje' }
};

export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function pad(n) { return String(n).padStart(2, '0'); }
export function getToday() { return fmtD(new Date()); }
export function fmtD(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function parseD(s) { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
export function nowHM() { const n = new Date(); return pad(n.getHours()) + ':' + pad(n.getMinutes()); }
export function nowHMS() { const n = new Date(); return pad(n.getHours()) + ':' + pad(n.getMinutes()) + ':' + pad(n.getSeconds()); }
export function t2m(s) { if (!s) return 0; const p = s.split(':'); return (+p[0]) * 60 + (+p[1]); }
export function m2s(m) { if (m <= 0) return '0h 00m'; return Math.floor(m / 60) + 'h ' + pad(Math.floor(m) % 60) + 'm'; }
export function m2ss(m) { if (m <= 0) return '0h 00m 00s'; const totalSec = Math.round(m * 60); const h = Math.floor(totalSec / 3600); const min = Math.floor((totalSec % 3600) / 60); const s = totalSec % 60; return h + 'h ' + pad(min) + 'm ' + pad(s) + 's'; }
export function m2sh(m) { m = Math.round(m); if (m <= 0) return '0:00'; return Math.floor(m / 60) + ':' + pad(m % 60); }
export function fmtBal(d) { d = Math.round(d); if (d === 0) return '±0h 00m'; const s = d > 0 ? '+' : '-', a = Math.abs(d); return s + Math.floor(a / 60) + 'h ' + pad(a % 60) + 'm'; }
export function balC(d) { return d > 0 ? 'bal-pos' : d < 0 ? 'bal-neg' : 'bal-zero'; }
export function fmtDD(s) { const d = parseD(s); return DIAS[d.getDay()] + ', ' + d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); }
export function fmtDS(s) { const d = parseD(s); return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); }

export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject('no-geo'); return; }
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }),
      err => reject(err.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });
}

export function monthInfo(off) {
  const n = new Date();
  const dt = new Date(n.getFullYear(), n.getMonth() + off, 1);
  const y = dt.getFullYear(), mo = dt.getMonth();
  const ds = new Date(y, mo + 1, 0).getDate();
  const dates = [];
  for (let i = 1; i <= ds; i++) dates.push(fmtD(new Date(y, mo, i)));
  return { year: y, month: mo, dates, label: MESES[mo] + ' ' + y };
}

export function getMonday(d) {
  const dt = new Date(d);
  const dy = dt.getDay();
  dt.setDate(dt.getDate() - (dy === 0 ? 6 : dy - 1));
  return dt;
}

export function weekDates(off) {
  const m = getMonday(new Date());
  m.setDate(m.getDate() + off * 7);
  const o = [];
  for (let i = 0; i < 7; i++) { const d = new Date(m); d.setDate(m.getDate() + i); o.push(fmtD(d)); }
  return o;
}

export function rangeDates(f, t) {
  const o = []; let d = parseD(f); const e = parseD(t);
  while (d <= e) { o.push(fmtD(new Date(d))); d.setDate(d.getDate() + 1); }
  return o;
}
