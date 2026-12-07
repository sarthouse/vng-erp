import { api, toast } from '../../../lib/api.js';
import { esc } from '../../../lib/format.js';
import { bindSignatureCanvas } from '../components/firmaModal.js';

/**
 * Portal público acotado (`/firmar/:token`) para que clientes o firmantes externos
 * aprueben documentos con sus datos identificatorios y trazo en pantalla sin crear usuario.
 */
export async function renderFirmarPublicView(container, token) {
  const host = container || document.getElementById('app-view') || document.body;
  try {
    const info = await api(`/api/firmas/public/${encodeURIComponent(token)}`);
    host.innerHTML = `
      <div class="container">
        <div class="card">
          <div class="card-header">
            <div>
              <h1>Firma de Documento</h1>
              <p class="subtitle">${esc(info.documento_titulo)} · Código de verificación: <code>${esc(String(info.documento_hash_sha256).slice(0, 12))}…</code></p>
            </div>
          </div>
          <form id="form-public-firma" class="form-grid">
            <label class="full">
              <span>Nombre completo / Razón Social *</span>
              <input type="text" name="firmante_nombre" required value="${esc(info.firmante_nombre || '')}" />
            </label>
            <label>
              <span>Tipo Documento</span>
              <select name="firmante_tipo_doc">
                ${['DNI', 'CUIT', 'CUIL', 'Pasaporte', 'Otro'].map(d => `<option value="${d}" ${(info.firmante_tipo_doc || 'DNI') === d ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </label>
            <label>
              <span>N° Documento / CUIT *</span>
              <input type="text" name="firmante_dni" required value="${esc(info.firmante_dni || '')}" placeholder="Sin guiones" />
            </label>
            <label>
              <span>Email</span>
              <input type="email" name="firmante_email" value="${esc(info.firmante_email || '')}" />
            </label>
            <label>
              <span>Dirección</span>
              <input type="text" name="firmante_direccion" value="${esc(info.firmante_direccion || '')}" />
            </label>
            <div class="full">
              <div class="card-header">
                <span class="field-title">Trazo de firma (opcional)</span>
                <button type="button" class="btn btn-sm" id="btn-pub-firma-clear">Limpiar</button>
              </div>
              <canvas id="pub-firma-canvas" class="firma-canvas" width="520" height="140"></canvas>
            </div>
            <div class="full actions">
              <button type="submit" class="btn btn-primary">Confirmar y Firmar</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const getSvgPath = bindSignatureCanvas(host.querySelector('#pub-firma-canvas'), host.querySelector('#btn-pub-firma-clear'));
    host.querySelector('#form-public-firma')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/firmas/public/${encodeURIComponent(token)}`, {
          method: 'POST',
          body: JSON.stringify({
            firmante_nombre: fd.get('firmante_nombre'),
            firmante_tipo_doc: fd.get('firmante_tipo_doc'),
            firmante_dni: fd.get('firmante_dni'),
            firmante_email: fd.get('firmante_email'),
            firmante_direccion: fd.get('firmante_direccion'),
            trazo_svg_data: getSvgPath(),
          }),
        });
        host.innerHTML = `
          <div class="container">
            <div class="card">
              <h2>Documento firmado correctamente</h2>
              <p>Firmante: <strong>${esc(res.firmante_nombre)}</strong> (${esc(res.firmante_tipo_doc)} ${esc(res.firmante_dni)})</p>
              <p class="muted">Código de verificación: <code>${esc(String(res.documento_hash_sha256).slice(0, 12))}…</code></p>
            </div>
          </div>
        `;
      } catch (err) {
        toast(err.message, true);
      }
    });
  } catch (err) {
    host.innerHTML = `<div class="container"><div class="card"><h2>Enlace no disponible</h2><p class="muted">${esc(err.message)}</p></div></div>`;
  }
}
