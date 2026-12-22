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
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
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
  document.getElementById('app').innerHTML = `
    <header>
      <img src="img/volpak-header.svg" alt="Volpak" class="header-logo">
      <button class="header-btn logout-btn" id="btn-logout" title="Cerrar sesión">⏻</button>
    </header>
    <main>
      <section id="v-fichar" class="view"></section>
      <section id="v-cal" class="view"></section>
      <section id="v-resumen" class="view"></section>
      ${isAdmin ? '<section id="v-admin" class="view"></section>' : ''}
    </main>
    <nav class="tabs">
      <button data-tab="fichar"><span class="ico">⏱</span>Fichar</button>
      <button data-tab="cal"><span class="ico">📅</span>Calendario</button>
      <button data-tab="resumen"><span class="ico">📊</span>Resumen</button>
      ${isAdmin ? '<button data-tab="admin"><span class="ico">👤</span>Admin</button>' : ''}
    </nav>`;

  document.getElementById('btn-logout').onclick = async () => {
    const ok = await confirmDlg('¿Cerrar sesión?', 'Cerrar sesión', 'dlg-danger');
    if (!ok) return;
    await apiLogout();
    state.user = null;
    init();
  };

  document.querySelectorAll('.tabs button').forEach(b => {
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
