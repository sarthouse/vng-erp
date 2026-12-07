import { api, toast } from '../../../lib/api.js';
import { ENTORNOS_AFIP } from '../../../lib/ssotConstants.js';
import { esc } from '../../../lib/format.js';
import { mountFileDropzone } from '../../../lib/avatarUploader.js';
import { mountViewSchema, renderSpreadsheetTable, showConfirmModal } from '../../../lib/engine/index.js';

let activeAfipTab = 'pv';

function renderCaiEstadoBadge(row) {
  if (!row || row.__isNew) return '<span class="badge">Nuevo</span>';
  const vto = String(row.fecha_vencimiento || '').slice(0, 10);
  if (!vto) return '<span class="badge">Sin fecha</span>';
  const today = new Date().toISOString().slice(0, 10);
  if (vto < today) return '<span class="badge badge-danger">Vencido</span>';
  const diffDays = Math.ceil((Date.parse(`${vto}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diffDays <= 30) return '<span class="badge badge-warn">Por vencer</span>';
  return '<span class="badge badge-ok">Vigente</span>';
}

export async function renderAfipConfigView() {
  const root = document.getElementById('app-view');
  const [puntosVenta, afip, ubicaciones, cais, tiposComprobante, empresa] = await Promise.all([
    api('/api/puntos-venta').catch(() => []),
    api('/api/afip/estado').catch(() => ({})),
    api('/api/ubicaciones').catch(() => []),
    api('/api/config/puntos-venta/cais').catch(() => []),
    api('/api/config/tipos-comprobante?activo=1').catch(() => []),
    api('/api/empresa').catch(() => ({})),
  ]);

  const ubicacionesActivas = (ubicaciones || []).filter(u => Number(u.activa ?? u.activo ?? 1) === 1);
  const pvList = puntosVenta || [];
  const pvOptions = pvList.map(p => ({
    value: String(p.id),
    label: `${String(p.numero || 1).padStart(4, '0')} - ${p.nombre || 'Punto de Venta'}`,
  }));
  const defaultPvId = String((pvList.find(p => Number(p.es_default) === 1) || pvList[0])?.id || '');
  const tipoCbteMap = new Map([['REM-R', { value: 'REM-R', label: 'REM-R · 091 Remito R' }]]);
  for (const t of (tiposComprobante || [])) {
    if (!t?.code) continue;
    const cod = t.codigo_afip ? `${t.codigo_afip} ` : '';
    tipoCbteMap.set(t.code, { value: t.code, label: `${t.code} · ${cod}${t.nombre || t.label || t.code}` });
  }
  const tipoCbteOptions = Array.from(tipoCbteMap.values());
  const state = {
    entorno: afip?.entorno || 'homologacion',
    cn: 'vanguard',
    tiene_crt: afip?.tiene_crt ? 'Cargado' : 'Pendiente',
    tiene_key: afip?.tiene_key ? 'Generada (RSA 2048)' : 'No generada',
  };
  let pendingCrtPem = '';

  const empLabel = empresa?.nombre_fantasia || empresa?.razon_social || 'Empresa activa';
  const empCuit = empresa?.cuit ? ` (CUIT ${empresa.cuit})` : '';

  const draw = () => {
    mountViewSchema(root, {
      entity: 'afip_config',
      title: 'Facturación Electrónica (ARCA)',
      subtitle: `${empLabel}${empCuit} · Puntos de venta, autorizaciones CAI, CSR y certificados X.509 para WSFEv1.`,
      badge: {
        text: afip?.tiene_crt ? 'Certificado Activo' : 'Sin Certificado',
        className: afip?.tiene_crt ? 'badge-ok' : 'badge-warn',
      },
      statusbar: {
        actions: [
          {
            label: 'Generar Clave y CSR',
            onClick: async () => {
              if (afip?.tiene_key && !(await showConfirmModal('Ya existe una clave privada guardada. ¿Generar una nueva clave y CSR?'))) return;
              try {
                await api('/api/afip/generar-keys', { method: 'POST', body: JSON.stringify({ cn: state.cn || 'vanguard' }) });
                toast('Clave RSA 2048 y CSR generados correctamente');
                await renderAfipConfigView();
              } catch (err) { toast(err.message, true); }
            },
          },
          ...(afip?.tiene_csr ? [{
            label: 'Descargar CSR',
            onClick: () => { window.location.href = '/api/afip/csr/download'; },
          }] : []),
          {
            label: 'Probar WSFEv1',
            primary: true,
            onClick: async () => {
              try {
                const res = await api('/api/afip/test-wsfe', { method: 'POST', body: '{}' });
                toast(res?.mensaje || 'Conexión WSAA/WSFEv1 exitosa');
              } catch (err) { toast(err.message, true); }
            },
          },
        ],
      },
      kpis: [],
      state,
      defaultTab: activeAfipTab,
      sheet: {
        tabs: [
          {
            id: 'pv',
            label: 'Puntos de Venta',
            badge: (puntosVenta || []).length,
            onMount: (panelEl) => {
              panelEl.innerHTML = `
                <div class="card mb-md">
                  <h3 class="ve-doc-sheet-title mb-sm">Puntos de Venta</h3>
                  <div id="afip-pv-sheet"></div>
                </div>
                <div class="card">
                  <h3 class="ve-doc-sheet-title mb-sm">Autorizaciones CAI por Punto de Venta y Comprobante</h3>
                  <div id="afip-pv-cais-sheet"></div>
                </div>
              `;
              renderSpreadsheetTable(panelEl.querySelector('#afip-pv-sheet'), {
                rows: pvList,
                emptyText: 'No hay puntos de venta configurados.',
                defaultNewRow: () => ({
                  numero: pvList.reduce((m, p) => Math.max(m, Number(p.numero || 0)), 0) + 1,
                  nombre: 'Nuevo Punto de Venta',
                  ubicacion_id: '',
                  es_electronica: 1,
                  es_default: 0,
                  activo: 1,
                }),
                onCreateRow: async (row) => {
                  const res = await api('/api/puntos-venta', {
                    method: 'POST',
                    body: JSON.stringify({
                      numero: Number(row.numero),
                      nombre: row.nombre,
                      ubicacion_id: row.ubicacion_id ? Number(row.ubicacion_id) : null,
                      es_electronica: Boolean(row.es_electronica),
                      es_default: Boolean(row.es_default),
                      activo: row.activo !== undefined ? Boolean(row.activo) : true,
                    }),
                  });
                  row.id = res?.id;
                  toast('Punto de venta creado');
                  await renderAfipConfigView();
                },
                onDeleteRow: async (row) => {
                  const target = row?.row || row;
                  if (!target?.id) return;
                  if (!(await showConfirmModal(`¿Eliminar punto de venta ${String(target.numero).padStart(4, '0')}?`))) return;
                  try {
                    await api(`/api/puntos-venta/${target.id}`, { method: 'DELETE' });
                    toast('Punto de venta eliminado');
                    await renderAfipConfigView();
                  } catch (err) { toast(err.message, true); }
                },
                columns: [
                  { key: 'numero', label: 'Número', type: 'number', width: '90px', min: 1, max: 9999, editable: true },
                  { key: 'nombre', label: 'Nombre', type: 'text', editable: true },
                  {
                    key: 'ubicacion_id',
                    label: 'Depósito Default',
                    type: 'select',
                    width: '200px',
                    editable: true,
                    options: [
                      { value: '', label: '-- Sin asignar --' },
                      ...ubicacionesActivas.map(u => ({ value: String(u.id), label: `${u.codigo} · ${u.nombre}` })),
                    ],
                  },
                  { key: 'es_electronica', label: 'Electrónica', type: 'checkbox', width: '95px', align: 'center', editable: true },
                  { key: 'es_default', label: 'Default', type: 'checkbox', width: '80px', align: 'center', editable: true },
                  { key: 'activo', label: 'Activo', type: 'checkbox', width: '80px', align: 'center', editable: true },
                ],
                onCellChange: async ({ row, key, value }) => {
                  if (!row.id) return;
                  try {
                    const payload = {
                      [key]: (key === 'es_electronica' || key === 'es_default' || key === 'activo')
                        ? Boolean(value)
                        : (key === 'ubicacion_id' ? (value ? Number(value) : null) : (key === 'numero' ? Number(value) : value)),
                    };
                    await api(`/api/puntos-venta/${row.id}`, { method: 'PUT', body: JSON.stringify(payload) });
                    toast('Punto de venta actualizado');
                  } catch (err) {
                    toast(err.message, true);
                    await renderAfipConfigView();
                  }
                },
              });

              const caisRows = (cais || []).map(c => ({
                ...c,
                punto_venta_id: String(c.punto_venta_id || ''),
              }));
              renderSpreadsheetTable(panelEl.querySelector('#afip-pv-cais-sheet'), {
                rows: caisRows,
                emptyText: 'No hay autorizaciones CAI registradas.',
                defaultNewRow: () => ({
                  punto_venta_id: defaultPvId,
                  tipo_comprobante_code: 'REM-R',
                  cai: '',
                  fecha_vencimiento: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
                  numero_desde: 1,
                  numero_hasta: 99999999,
                  activo: 1,
                }),
                onCreateRow: async (row) => {
                  const res = await api('/api/config/puntos-venta/cais', {
                    method: 'POST',
                    body: JSON.stringify({
                      punto_venta_id: Number(row.punto_venta_id),
                      tipo_comprobante_code: row.tipo_comprobante_code || 'REM-R',
                      cai: String(row.cai || '').trim(),
                      fecha_vencimiento: row.fecha_vencimiento,
                      numero_desde: Number(row.numero_desde || 1),
                      numero_hasta: Number(row.numero_hasta || 99999999),
                      activo: row.activo !== undefined ? Boolean(row.activo) : true,
                    }),
                  });
                  row.id = res?.id;
                  toast('CAI registrado');
                  await renderAfipConfigView();
                },
                onDeleteRow: async (row) => {
                  const target = row?.row || row;
                  if (!target?.id) return;
                  if (!(await showConfirmModal(`¿Eliminar CAI ${target.cai} (${target.tipo_comprobante_code})?`))) return;
                  try {
                    await api(`/api/config/puntos-venta/cais/${target.id}`, { method: 'DELETE' });
                    toast('CAI eliminado');
                    await renderAfipConfigView();
                  } catch (err) { toast(err.message, true); }
                },
                columns: [
                  {
                    key: 'punto_venta_id',
                    label: 'Punto de Venta',
                    type: 'select',
                    width: '185px',
                    editable: true,
                    options: pvOptions,
                  },
                  {
                    key: 'tipo_comprobante_code',
                    label: 'Tipo Comprobante',
                    type: 'select',
                    width: '210px',
                    editable: true,
                    options: tipoCbteOptions,
                  },
                  { key: 'cai', label: 'N.º CAI', type: 'text', width: '145px', editable: true },
                  { key: 'fecha_vencimiento', label: 'Vencimiento', type: 'date', width: '130px', editable: true },
                  { key: 'numero_desde', label: 'Desde N.º', type: 'number', width: '95px', min: 1, editable: true },
                  { key: 'numero_hasta', label: 'Hasta N.º', type: 'number', width: '105px', min: 1, editable: true },
                  {
                    key: 'estado',
                    label: 'Estado',
                    width: '105px',
                    align: 'center',
                    editable: false,
                    render: renderCaiEstadoBadge,
                  },
                  { key: 'activo', label: 'Activo', type: 'checkbox', width: '75px', align: 'center', editable: true },
                ],
                onCellChange: async ({ row, key, value }) => {
                  if (!row.id) return;
                  try {
                    const payload = {
                      [key]: key === 'activo'
                        ? Boolean(value)
                        : (key === 'punto_venta_id' || key === 'numero_desde' || key === 'numero_hasta')
                          ? Number(value)
                          : value,
                    };
                    await api(`/api/config/puntos-venta/cais/${row.id}`, { method: 'PUT', body: JSON.stringify(payload) });
                    toast('CAI actualizado');
                    if (key === 'fecha_vencimiento') await renderAfipConfigView();
                  } catch (err) {
                    toast(err.message, true);
                    await renderAfipConfigView();
                  }
                },
              });
            },
          },
          {
            id: 'certificados',
            label: 'Certificados X.509 / WSFEv1',
            onMount: (panelEl) => {
              panelEl.innerHTML = `
                <div class="ve-doc-sheet mb-md">
                  <h2 class="ve-doc-sheet-title">Certificado Digital y Entorno ARCA</h2>
                  <div class="ve-doc-fields-grid">
                    <div class="ve-doc-field">
                      <label class="ve-doc-field-label" for="afip-entorno-sel">Entorno ARCA</label>
                      <div class="ve-doc-field-ctrl">
                        <select id="afip-entorno-sel">
                          <option value="homologacion" ${state.entorno === ENTORNOS_AFIP.HOMOLOGACION ? 'selected' : ''}>Homologación (Pruebas)</option>
                          <option value="produccion" ${state.entorno === ENTORNOS_AFIP.PRODUCCION ? 'selected' : ''}>Producción</option>
                        </select>
                      </div>
                    </div>
                    <div class="ve-doc-field">
                      <label class="ve-doc-field-label" for="afip-cn-inp">Common Name (CSR)</label>
                      <div class="ve-doc-field-ctrl"><input type="text" id="afip-cn-inp" value="${esc(state.cn)}" /></div>
                    </div>
                    <div class="ve-doc-field">
                      <span class="ve-doc-field-label">Clave Privada</span>
                      <div class="ve-doc-field-ctrl"><input type="text" value="${esc(state.tiene_key)}" readonly /></div>
                    </div>
                    <div class="ve-doc-field">
                      <span class="ve-doc-field-label">Certificado X.509</span>
                      <div class="ve-doc-field-ctrl"><input type="text" value="${esc(state.tiene_crt)}" readonly /></div>
                    </div>
                    <div class="ve-doc-field ve-doc-field-full">
                      <span class="ve-doc-field-label">Subir Certificado (.crt / .pem)</span>
                      <div class="ve-doc-field-ctrl">
                        <div id="afip-crt-dropzone"></div>
                        <div class="mt-sm">
                          <button type="button" class="btn btn-primary btn-sm" id="btn-afip-save-crt" disabled>Guardar Certificado</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              `;

              panelEl.querySelector('#afip-entorno-sel')?.addEventListener('change', async (e) => {
                state.entorno = e.target.value;
                try {
                  await api('/api/afip/entorno', { method: 'PUT', body: JSON.stringify({ entorno: state.entorno }) });
                  toast(`Entorno actualizado a ${state.entorno}`);
                } catch (err) { toast(err.message, true); }
              });
              panelEl.querySelector('#afip-cn-inp')?.addEventListener('input', (e) => { state.cn = e.target.value; });

              const saveBtn = panelEl.querySelector('#btn-afip-save-crt');
              mountFileDropzone(panelEl.querySelector('#afip-crt-dropzone'), {
                label: 'Arrastrá el certificado .crt / .pem / .cer o hacé click',
                hint: 'Formato PEM X.509 válido (máx. 64 KB)',
                accept: '.crt,.pem,.cer',
                readAsText: true,
                onFileSelected: ({ file, text }) => {
                  pendingCrtPem = '';
                  if (saveBtn) saveBtn.disabled = true;
                  if (!/\.(crt|pem|cer)$/i.test(file.name)) {
                    toast(`Extensión inválida (${file.name}). Usá .crt, .pem o .cer.`, true);
                    return;
                  }
                  const pem = String(text || '').trim();
                  if (!/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(pem)) {
                    toast('El archivo no contiene un bloque X.509 PEM válido.', true);
                    return;
                  }
                  pendingCrtPem = pem;
                  if (saveBtn) saveBtn.disabled = false;
                  toast(`Certificado ${file.name} validado y listo para guardar`);
                },
                onClear: () => {
                  pendingCrtPem = '';
                  if (saveBtn) saveBtn.disabled = true;
                },
              });

              saveBtn?.addEventListener('click', async () => {
                if (!pendingCrtPem) return;
                try {
                  await api('/api/afip/subir-crt', { method: 'POST', body: JSON.stringify({ crt: pendingCrtPem }) });
                  toast('Certificado AFIP guardado');
                  activeAfipTab = 'certificados';
                  await renderAfipConfigView();
                } catch (err) { toast(err.message, true); }
              });
            },
          },
        ],
      },
      onTabChange: (tabId) => { activeAfipTab = tabId; },
    });
  };

  draw();
}
