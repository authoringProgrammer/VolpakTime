import { loadTokens, apiLogout } from './api.js';
import { state, loadInitialData } from './state.js';
import { renderLogin } from './views/login.js';
import { renderConsent } from './views/consent.js';
import { renderFichar } from './views/fichar.js';
import { renderCal } from './views/calendario.js';
import { renderRes } from './views/resumen.js';
import { renderAdmin } from './views/admin.js';
import { confirmDlg } from './components/dialogs.js';

// ─── Routing ───

const viewRenderers = {
  fichar: renderFichar,
  cal: renderCal,
  resumen: renderRes,
  admin: renderAdmin
};

function switchTab(tab) {
  state.currentTab = tab;
  document.querySelectorAll('.tabs button[data-tab], .sidebar button[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById('v-' + tab);
  if (el) el.classList.add('active');
  clearInterval(state.timer);
  state.timer = null;
  const renderer = viewRenderers[tab];
  if (renderer) renderer();
}

// ─── App shell ───

function renderAppShell() {
  const isAdmin = state.user?.role === 'admin';
  const userName = state.user?.name || '';
  const userEmail = state.user?.email || '';
  const userInitial = userName.charAt(0).toUpperCase();

  document.getElementById('app').innerHTML = `
    <header>
      <img src="img/volpak-header.svg" alt="Volpak" class="header-logo">
      <button class="header-btn logout-btn" id="btn-logout-mobile" title="Cerrar sesión">⏻</button>
    </header>
    <nav class="sidebar">
      <div class="sidebar-brand">
        <img src="img/volpak-header.svg" alt="Volpak" class="sidebar-logo">
        <span class="sidebar-title">VolpakTime</span>
      </div>
      <div class="sidebar-nav">
        <button data-tab="fichar"><span class="ico">⏱</span><span class="tab-label">Fichar</span></button>
        <button data-tab="cal"><span class="ico">📅</span><span class="tab-label">Calendario</span></button>
        <button data-tab="resumen"><span class="ico">📊</span><span class="tab-label">Resumen</span></button>
        ${isAdmin ? '<button data-tab="admin"><span class="ico">👤</span><span class="tab-label">Admin</span></button>' : ''}
      </div>
      <div class="sidebar-footer">
        <div class="sidebar-user">
          <div class="sidebar-avatar">${userInitial}</div>
          <div class="sidebar-user-info"><div class="sidebar-user-name">${userName}</div><div class="sidebar-user-email">${userEmail}</div></div>
        </div>
        <button class="sidebar-logout-btn" id="btn-logout-desktop">⏻ Cerrar sesión</button>
      </div>
    </nav>
    <nav class="tabs">
      <button data-tab="fichar"><span class="ico">⏱</span><span class="tab-label">Fichar</span></button>
      <button data-tab="cal"><span class="ico">📅</span><span class="tab-label">Calendario</span></button>
      <button data-tab="resumen"><span class="ico">📊</span><span class="tab-label">Resumen</span></button>
      ${isAdmin ? '<button data-tab="admin"><span class="ico">👤</span><span class="tab-label">Admin</span></button>' : ''}
    </nav>
    <main>
      <section id="v-fichar" class="view"></section>
      <section id="v-cal" class="view"></section>
      <section id="v-resumen" class="view"></section>
      ${isAdmin ? '<section id="v-admin" class="view"></section>' : ''}
    </main>`;

  const doLogout = async () => {
    const ok = await confirmDlg('¿Cerrar sesión?', 'Cerrar sesión', 'dlg-danger');
    if (!ok) return;
    await apiLogout();
    state.user = null;
    init();
  };
  document.getElementById('btn-logout-mobile').onclick = doLogout;
  document.getElementById('btn-logout-desktop').onclick = doLogout;

  document.querySelectorAll('.sidebar button[data-tab], .tabs button[data-tab]').forEach(b => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });

  switchTab(state.currentTab);
}

// ─── Geo consent check ───

async function checkGeoConsent() {
  let consented = false;
  try {
    if (navigator.permissions) {
      const perm = await navigator.permissions.query({ name: 'geolocation' });
      consented = perm.state === 'granted';
    }
  } catch (e) { /* no-op */ }

  if (!consented) {
    renderConsent(async () => {
      await loadInitialData();
      renderAppShell();
    });
    return;
  }

  await loadInitialData();
  renderAppShell();
}

// ─── Init ───

async function init() {
  const t = loadTokens();
  if (!t?.user) {
    renderLogin(() => checkGeoConsent());
    return;
  }
  state.user = t.user;
  await checkGeoConsent();
}

init();
