import { api } from '../api.js';
import { getLocation } from '../helpers.js';
import { toast } from '../components/dialogs.js';

export function renderConsent(onAccept) {
  document.getElementById('app').innerHTML = `
    <div class="consent-wrap"><div class="consent-card">
      <h2>📍 Uso de geolocalización</h2>
      <p>De acuerdo con la <span class="imp">LOPDGDD</span> y el <span class="imp">RGPD</span>, te informamos sobre el uso de la geolocalización en esta aplicación:</p>
      <ul>
        <li><span class="imp">Qué datos se recogen:</span> coordenadas GPS, precisión y hora, únicamente en el momento del fichaje.</li>
        <li><span class="imp">Cuándo se activa:</span> solo al fichar entrada o salida. No se realiza seguimiento continuo.</li>
        <li><span class="imp">Finalidad:</span> verificar el lugar de fichaje (oficina, teletrabajo o viaje).</li>
        <li><span class="imp">Quién accede:</span> solo el administrador del sistema y tú mismo/a.</li>
        <li><span class="imp">Conservación:</span> los datos se conservan durante el período legalmente establecido para el registro de jornada.</li>
        <li><span class="imp">Derechos:</span> puedes ejercer tus derechos de acceso, rectificación, supresión y portabilidad contactando al administrador.</li>
      </ul>
      <p>La geolocalización es <span class="imp">necesaria</span> para el funcionamiento de la aplicación. Si no la aceptas, no podrás usar el sistema de fichaje.</p>
      <div class="consent-btns">
        <button class="consent-reject" id="consent-reject">Rechazar</button>
        <button class="consent-accept" id="consent-accept">Aceptar</button>
      </div>
    </div></div>`;

  document.getElementById('consent-accept').onclick = async () => {
    try {
      await getLocation();
      await api('/auth/geo-consent', { method: 'POST', body: { accepted: true } });
      onAccept();
    } catch (e) {
      if (e === 'denied') toast('Debes permitir la geolocalización en los ajustes del navegador');
      else toast('Error al obtener ubicación. Inténtalo de nuevo.');
    }
  };

  document.getElementById('consent-reject').onclick = () => {
    toast('Necesitas aceptar la geolocalización para usar la app');
  };
}
