import { api, toast } from '../../lib/api.js';
import { exportRowsToCSV } from '../../lib/format.js';
import { mountFileDropzone } from '../../lib/avatarUploader.js';
import { mountViewSchema, showConfirmModal } from '../../lib/engine/index.js';

let activeImportTab = 'csv';

function parseCsvText(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = [];
  let row = [];
  let val = '';
  let inQ = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQ) {
      if (ch === '"' && clean[i + 1] === '"') { val += '"'; i++; }
      else if (ch === '"') inQ = false;
      else val += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',' || ch === ';') {
      row.push(val.trim());
      val = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(val.trim());
      if (row.some(c => c !== '')) lines.push(row);
      row = [];
      val = '';
    } else {
      val += ch;
    }
  }
  row.push(val.trim());
  if (row.some(c => c !== '')) lines.push(row);
  if (lines.length < 2) return [];
  const headers = lines[0].map(h => h.trim().toLowerCase());
  return lines.slice(1).map(cols => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] ?? ''; });
    return obj;
  });
}

export async function renderImportacionView() {
  const root = document.getElementById('app-view');
  let csvRows = [];
  let csvEntity = 'contactos';
  let jsonPayload = null;
  let jsonEntity = 'plan_cuentas';

  mountViewSchema(root, {
    entity: 'importacion',
    title: 'Importación y Exportación',
    subtitle: 'Carga masiva atómica de catálogos mediante CSV y respaldo/intercambio completo mediante Motor JSON.',
    statusbar: {
      actions: [
        {
          label: 'Plantilla Contactos CSV',
          onClick: () => exportRowsToCSV(
            ['nombre', 'razon_social', 'tipo_documento', 'cuit', 'condicion_iva', 'jurisdiccion_codigo', 'es_cliente', 'es_proveedor', 'es_taller', 'telefono', 'email', 'direccion', 'localidad', 'provincia', 'codigo_postal'],
            [['Zapatería Centro', 'Zapatería Centro SRL', 'CUIT', '30-12345678-9', 'Responsable Inscripto', '901', '1', '0', '0', '11-4455-6677', 'compras@ejemplo.com', 'Av. Principal 123', 'CABA', 'Ciudad Autónoma de Buenos Aires', '1000']],
            'plantilla_contactos.csv'
          ),
        },
        {
          label: 'Plantilla Productos CSV',
          onClick: () => exportRowsToCSV(
            ['codigo', 'nombre', 'tipo', 'categoria', 'se_fabrica', 'se_compra', 'se_vende', 'requiere_lote', 'costo', 'precio', 'alicuota_iva', 'udm', 'stock'],
            [['MOD-01', 'Bota Urbana Clásica', 'almacenable', 'Calzado', '1', '0', '1', '1', '22000', '48000', '21', 'pares', '0']],
            'plantilla_productos.csv'
          ),
        },
      ],
    },
    kpis: [],
    defaultTab: activeImportTab,
    sheet: {
      tabs: [
        {
          id: 'csv',
          label: 'Importación CSV',
          onMount: (panelEl) => {
            panelEl.innerHTML = `
              <div class="ve-doc-sheet mb-md">
                <h2 class="ve-doc-sheet-title">Importador Masivo CSV (Atómico)</h2>
                <div class="ve-doc-fields-grid">
                  <div class="ve-doc-field">
                    <label class="ve-doc-field-label" for="imp-csv-entity">Entidad Destino</label>
                    <div class="ve-doc-field-ctrl">
                      <select id="imp-csv-entity">
                        <option value="contactos">Contactos (Clientes / Proveedores / Talleres)</option>
                        <option value="productos">Productos y Variantes</option>
                      </select>
                    </div>
                  </div>
                  <div class="ve-doc-field">
                    <span class="ve-doc-field-label">Registros detectados</span>
                    <div class="ve-doc-field-ctrl"><input type="text" id="imp-csv-count" value="0 filas" readonly /></div>
                  </div>
                  <div class="ve-doc-field ve-doc-field-full">
                    <span class="ve-doc-field-label">Archivo CSV</span>
                    <div class="ve-doc-field-ctrl">
                      <div id="imp-csv-dropzone"></div>
                      <div class="mt-sm flex gap-sm">
                        <button type="button" class="btn btn-sm" id="btn-csv-dryrun" disabled>Simular (Dry-Run)</button>
                        <button type="button" class="btn btn-primary btn-sm" id="btn-csv-run" disabled>Importar Definitivo</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div id="imp-csv-result" class="card hidden"></div>
            `;

            const countInp = panelEl.querySelector('#imp-csv-count');
            const dryBtn = panelEl.querySelector('#btn-csv-dryrun');
            const runBtn = panelEl.querySelector('#btn-csv-run');
            const resBox = panelEl.querySelector('#imp-csv-result');

            panelEl.querySelector('#imp-csv-entity')?.addEventListener('change', (e) => { csvEntity = e.target.value; });

            mountFileDropzone(panelEl.querySelector('#imp-csv-dropzone'), {
              label: 'Arrastrá un archivo .csv o hacé click para seleccionar',
              hint: 'Codificación UTF-8, separado por coma o punto y coma',
              accept: '.csv,text/csv',
              readAsText: true,
              onFileSelected: ({ text }) => {
                csvRows = parseCsvText(text);
                if (countInp) countInp.value = `${csvRows.length} filas`;
                const ok = csvRows.length > 0;
                if (dryBtn) dryBtn.disabled = !ok;
                if (runBtn) runBtn.disabled = !ok;
                if (!ok) toast('El archivo CSV no contiene filas válidas.', true);
              },
              onClear: () => {
                csvRows = [];
                if (countInp) countInp.value = '0 filas';
                if (dryBtn) dryBtn.disabled = true;
                if (runBtn) runBtn.disabled = true;
                resBox?.classList.add('hidden');
              },
            });

            const execCsv = async (dryRun) => {
              if (!csvRows.length) return;
              if (!dryRun && !(await showConfirmModal(`¿Confirmar importación de ${csvRows.length} filas en ${csvEntity}?`))) return;
              try {
                const res = await api(`/api/importar/${csvEntity}`, {
                  method: 'POST',
                  body: JSON.stringify({ rows: csvRows, dry_run: dryRun }),
                });
                toast(dryRun ? 'Simulación completada sin errores' : `Importación completada: ${res?.creados ?? 0} creados`);
                if (resBox) {
                  resBox.classList.remove('hidden');
                  resBox.innerHTML = `<div class="card-body"><pre class="text-xs">${JSON.stringify(res, null, 2)}</pre></div>`;
                }
              } catch (err) { toast(err.message, true); }
            };

            dryBtn?.addEventListener('click', () => execCsv(true));
            runBtn?.addEventListener('click', () => execCsv(false));
          },
        },
        {
          id: 'json',
          label: 'Motor JSON',
          onMount: (panelEl) => {
            panelEl.innerHTML = `
              <div class="ve-doc-sheet mb-md">
                <h2 class="ve-doc-sheet-title">Exportación e Importación JSON</h2>
                <div class="ve-doc-fields-grid">
                  <div class="ve-doc-field">
                    <label class="ve-doc-field-label" for="imp-json-entity">Entidad</label>
                    <div class="ve-doc-field-ctrl">
                      <select id="imp-json-entity">
                        <option value="plan_cuentas">Plan de Cuentas</option>
                        <option value="contactos">Contactos</option>
                        <option value="productos">Productos y Plantillas</option>
                      </select>
                    </div>
                  </div>
                  <div class="ve-doc-field">
                    <span class="ve-doc-field-label">Exportar Respaldo</span>
                    <div class="ve-doc-field-ctrl">
                      <button type="button" class="btn btn-sm" id="btn-json-export">Descargar JSON</button>
                    </div>
                  </div>
                  <div class="ve-doc-field ve-doc-field-full">
                    <span class="ve-doc-field-label">Importar Archivo JSON</span>
                    <div class="ve-doc-field-ctrl">
                      <div id="imp-json-dropzone"></div>
                      <div class="mt-sm">
                        <button type="button" class="btn btn-primary btn-sm" id="btn-json-import" disabled>Importar JSON</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            `;

            panelEl.querySelector('#imp-json-entity')?.addEventListener('change', (e) => { jsonEntity = e.target.value; });
            panelEl.querySelector('#btn-json-export')?.addEventListener('click', () => {
              window.location.href = `/api/json-exchange/${jsonEntity}/export`;
            });

            const impBtn = panelEl.querySelector('#btn-json-import');
            mountFileDropzone(panelEl.querySelector('#imp-json-dropzone'), {
              label: 'Arrastrá un archivo .json o hacé click para seleccionar',
              hint: 'Exportación generada por el Motor JSON de Vanguard',
              accept: '.json,application/json',
              readAsText: true,
              onFileSelected: ({ text }) => {
                try {
                  jsonPayload = JSON.parse(text);
                  if (impBtn) impBtn.disabled = false;
                  toast('JSON validado y listo para importar');
                } catch {
                  jsonPayload = null;
                  if (impBtn) impBtn.disabled = true;
                  toast('El archivo no contiene JSON válido.', true);
                }
              },
              onClear: () => {
                jsonPayload = null;
                if (impBtn) impBtn.disabled = true;
              },
            });

            impBtn?.addEventListener('click', async () => {
              if (!jsonPayload) return;
              if (!(await showConfirmModal(`¿Importar JSON en ${jsonEntity}?`))) return;
              try {
                const res = await api(`/api/json-exchange/${jsonEntity}/import`, {
                  method: 'POST',
                  body: JSON.stringify(jsonPayload),
                });
                toast(`Importación JSON completada (${res?.creados ?? 0} nuevos, ${res?.actualizados ?? 0} actualizados)`);
              } catch (err) { toast(err.message, true); }
            });
          },
        },
      ],
    },
    onTabChange: (tabId) => { activeImportTab = tabId; },
  });
}
