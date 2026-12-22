let toastTimer = null;

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export function confirmDlg(msg, okLabel = 'Eliminar', okClass = 'dlg-danger') {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `
      <div class="dialog">
        <p>${msg}</p>
        <div class="dialog-btns">
          <button class="dlg-cancel">Cancelar</button>
          <button class="${okClass}">${okLabel}</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    ov.querySelector('.dlg-cancel').onclick = () => { ov.remove(); resolve(false); };
    ov.querySelectorAll('.dialog-btns button')[1].onclick = () => { ov.remove(); resolve(true); };
    ov.addEventListener('click', ev => { if (ev.target === ov) { ov.remove(); resolve(false); } });
  });
}

export function showLugarDialog(isNear) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'overlay lugar-dialog';
    let h = '<div class="dialog"><p>📍 ¿Desde dónde trabajas hoy?</p><div class="lugar-opt">';
    if (isNear) h += '<button class="opt-volpak" data-l="oficina">🏢 Volpak</button>';
    h += '<button class="opt-tele" data-l="teletrabajo">🏠 Teletrabajo</button>';
    h += '<button class="opt-viaje" data-l="viaje">✈️ Viaje</button>';
    h += '</div><button class="dlg-cancel" style="width:100%;padding:11px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-alt);color:var(--text);font-size:14px;font-weight:700;cursor:pointer">Cancelar</button></div>';
    ov.innerHTML = h;
    document.body.appendChild(ov);
    ov.querySelectorAll('[data-l]').forEach(btn => {
      btn.onclick = () => { ov.remove(); resolve(btn.dataset.l); };
    });
    ov.querySelector('.dlg-cancel').onclick = () => { ov.remove(); resolve(null); };
    ov.addEventListener('click', ev => { if (ev.target === ov) { ov.remove(); resolve(null); } });
  });
}
