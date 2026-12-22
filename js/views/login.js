import { login, tryWindowsAuth } from '../api.js';
import { state } from '../state.js';

export function renderLogin(onSuccess) {
  document.getElementById('app').innerHTML = `
    <div class="login-wrap"><div class="login-card">
      <img src="img/volpak-logo.svg" alt="Volpak" class="login-logo">
      <div class="sub">Control horario</div>
      <div id="sso-section" style="margin-bottom:16px">
        <button class="login-btn sso-btn" id="sso-btn" style="background:#0078d4;margin-bottom:8px">
          <span style="margin-right:8px">⊞</span> Iniciar sesión con Windows
        </button>
        <div class="sso-status" id="sso-status" style="font-size:12px;color:var(--text-dim);text-align:center;min-height:18px"></div>
      </div>
      <div class="login-divider"><span>o</span></div>
      <div class="fg"><label>Email</label><input type="email" id="login-email" autocomplete="email"></div>
      <div class="fg"><label>Contraseña</label><input type="password" id="login-pass" autocomplete="current-password"></div>
      <button class="login-btn" id="login-btn">Iniciar sesión</button>
      <div class="login-error" id="login-error"></div>
    </div></div>`;

  const btn = document.getElementById('login-btn');
  const passInput = document.getElementById('login-pass');
  const ssoBtn = document.getElementById('sso-btn');
  const ssoStatus = document.getElementById('sso-status');

  // Try Windows auth automatically on load
  autoWindowsAuth();

  async function autoWindowsAuth() {
    ssoStatus.textContent = 'Comprobando credenciales de red...';
    ssoBtn.disabled = true;
    try {
      const user = await tryWindowsAuth();
      state.user = user;
      onSuccess();
    } catch (e) {
      ssoBtn.disabled = false;
      if (e.available === false) {
        ssoStatus.textContent = 'No disponible fuera de la red corporativa';
      } else if (e.email) {
        ssoStatus.textContent = `${e.email} no está registrado en VolpakTime`;
      } else {
        ssoStatus.textContent = 'SSO no disponible';
      }
    }
  }

  ssoBtn.onclick = async () => {
    ssoBtn.disabled = true;
    ssoStatus.textContent = 'Autenticando...';
    try {
      const user = await tryWindowsAuth();
      state.user = user;
      onSuccess();
    } catch (e) {
      ssoBtn.disabled = false;
      if (e.email) {
        ssoStatus.textContent = `${e.email} no está registrado en VolpakTime`;
      } else {
        ssoStatus.textContent = e.error || 'Error de autenticación';
      }
    }
  };

  async function doLogin() {
    const email = document.getElementById('login-email').value.trim();
    const pass = passInput.value;
    const errEl = document.getElementById('login-error');
    if (!email || !pass) { errEl.textContent = 'Introduce email y contraseña'; return; }
    btn.disabled = true; errEl.textContent = '';
    try {
      const user = await login(email, pass);
      state.user = user;
      onSuccess();
    } catch (e) {
      errEl.textContent = e.error || 'Error de conexión';
      btn.disabled = false;
    }
  }

  btn.onclick = doLogin;
  passInput.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
}
