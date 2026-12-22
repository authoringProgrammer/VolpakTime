import { login } from '../api.js';
import { state } from '../state.js';

export function renderLogin(onSuccess) {
  document.getElementById('app').innerHTML = `
    <div class="login-wrap"><div class="login-card">
      <img src="img/volpak-logo.svg" alt="Volpak" class="login-logo">
      <div class="sub">Control horario</div>
      <div class="fg"><label>Email</label><input type="email" id="login-email" autocomplete="email"></div>
      <div class="fg"><label>Contraseña</label><input type="password" id="login-pass" autocomplete="current-password"></div>
      <button class="login-btn" id="login-btn">Iniciar sesión</button>
      <div class="login-error" id="login-error"></div>
    </div></div>`;

  const btn = document.getElementById('login-btn');
  const passInput = document.getElementById('login-pass');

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
