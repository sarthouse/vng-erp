import { api, toast } from '../../lib/api.js';
import { esc, fmtMoney, fmtNum } from '../../lib/format.js';
import { renderActionBtn } from '../../lib/icons.js';
import {
  mountPageView,
  renderSpreadsheetTable,
  renderKpiStrip,
  createModal,
  showConfirmModal,
} from '../../lib/engine/index.js';

function renderOrderBadges(r) {
  const parts = [];
  if (Number(r.has_backorder) === 1) parts.push('<span class="badge badge-warn">Reserva / Backorder</span>');
  if (Number(r.es_mock) === 1) parts.push('<span class="badge badge-info">MOCK</span>');
  if (Number(r.es_historico) === 1) parts.push('<span class="badge">HISTÓRICO</span>');
  return parts.join(' ');
}

async function openWooPedidoDetalleModal(id, onUpdated) {
  const det = await api(`/api/woo/pedidos/${id}`);
  const billing = det.billing || {};
  const shipping = det.shipping || {};
  const transitions = Array.isArray(det.allowed_transitions) ? det.allowed_transitions : [];
  const allStatuses = [...new Set([det.status, ...transitions].filter(Boolean))];

  const modal = createModal({
    title: `Pedido WooCommerce #${esc(det.order_number || det.woo_id)}`,
    size: 'lg',
    bodyHtml: `
      <div class="detail-badges mb-3">
        <span class="badge">${esc(det.status)}</span>
        <span class="badge">${esc(det.sync_estado)}</span>
        ${renderOrderBadges(det)}
      </div>

      <div class="form-grid mb-3">
        <div>
          <strong>Facturación (Billing)</strong>
          <div class="text-sm muted">${esc([billing.first_name, billing.last_name].filter(Boolean).join(' ') || det.contacto_nombre || '—')}</div>
          <div class="text-sm">${esc(billing.email || '—')} · ${esc(billing.phone || '—')}</div>
          <div class="text-sm">${esc([billing.address_1, billing.address_2, billing.city, billing.state, billing.postcode].filter(Boolean).join(', ') || '—')}</div>
        </div>
        <div>
          <strong>Envío (Shipping)</strong>
          <div class="text-sm muted">${esc([shipping.first_name, shipping.last_name].filter(Boolean).join(' ') || '—')}</div>
          <div class="text-sm">${esc([shipping.address_1, shipping.address_2, shipping.city, shipping.state, shipping.postcode].filter(Boolean).join(', ') || 'Igual a facturación')}</div>
          <div class="text-sm">Método de pago: ${esc(det.payment_method_title || det.payment_method || '—')}</div>
        </div>
      </div>

      ${det.customer_note ? `<div class="card mb-3"><strong>Nota del cliente:</strong> ${esc(det.customer_note)}</div>` : ''}

      <div class="card mb-3">
        <div class="card-header">
          <strong>Máquina de Estados WooCommerce</strong>
        </div>
        <div class="form-inline">
          <select id="woo-det-status" class="input">
            ${allStatuses.map(st => `<option value="${esc(st)}" ${st === det.status ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
          <label class="text-sm"><input type="checkbox" id="woo-det-sync-woo" /> Sincronizar con WooCommerce</label>
          <button type="button" class="btn btn-primary" id="woo-det-save-status">Actualizar Estado</button>
          ${det.venta_id ? `<a href="/ventas/${det.venta_id}" data-link class="btn btn-secondary">Abrir Venta ${esc(det.venta_numero || '')}</a>` : ''}
        </div>
      </div>

      <div class="card mb-3">
        <div class="card-header"><strong>Ítems del Pedido</strong></div>
        <div id="woo-det-items-sheet"></div>
      </div>

      <div class="card mb-3">
        <div class="card-header"><strong>Metadatos Importados (meta_data)</strong></div>
        <div id="woo-det-meta-sheet"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <strong>Notas del Pedido (/orders/${det.woo_id}/notes)</strong>
          <button type="button" class="btn btn-secondary" id="woo-det-load-notes">Consultar Notas en Woo</button>
        </div>
        <div id="woo-det-notes-list" class="text-sm muted mb-2">Presioná "Consultar Notas en Woo" para cargar el historial en vivo.</div>
        <div class="form-inline">
          <input type="text" id="woo-det-note-text" class="input" placeholder="Escribir nota..." />
          <label class="text-sm"><input type="checkbox" id="woo-det-note-customer" /> Enviar al cliente (email)</label>
          <button type="button" class="btn btn-primary" id="woo-det-send-note">Enviar Nota</button>
        </div>
      </div>
    `,
    footerHtml: '<button type="button" class="btn btn-secondary" data-modal-close>Cerrar</button>',
    onMount: (el) => {
      el.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', () => modal.close()));

      renderSpreadsheetTable(el.querySelector('#woo-det-items-sheet'), {
        rows: det.line_items || [],
        compact: true,
        readOnly: true,
        columns: [
          { key: 'sku', label: 'SKU', width: 110 },
          { key: 'name', label: 'Producto Woo', width: 220 },
          {
            key: 'local_producto_id',
            label: 'Vínculo ERP',
            width: 170,
            render: it => it.local_producto_id
              ? `<span class="badge badge-ok">${esc(it.local_nombre || it.local_sku)}</span>`
              : '<span class="badge badge-warn">Sin mapear</span>',
          },
          { key: 'quantity', label: 'Cant.', width: 70, align: 'right', render: it => fmtNum(it.quantity) },
          { key: 'total', label: 'Total', width: 110, align: 'right', render: it => fmtMoney(it.total ?? it.subtotal) },
        ],
      });

      renderSpreadsheetTable(el.querySelector('#woo-det-meta-sheet'), {
        rows: (det.meta_data || []).map(m => ({
          key: m.key,
          value: typeof m.value === 'object' ? JSON.stringify(m.value) : String(m.value ?? ''),
        })),
        compact: true,
        readOnly: true,
        columns: [
          { key: 'key', label: 'Clave', width: 220 },
          { key: 'value', label: 'Valor', width: 420 },
        ],
      });

      el.querySelector('#woo-det-save-status')?.addEventListener('click', async () => {
        const status = el.querySelector('#woo-det-status')?.value;
        const sync_woo = Boolean(el.querySelector('#woo-det-sync-woo')?.checked);
        try {
          await api(`/api/woo/pedidos/${det.id}/estado`, { method: 'PUT', body: { status, sync_woo } });
          toast('Estado actualizado', 'success');
          modal.close();
          if (onUpdated) await onUpdated();
        } catch (err) {
          toast(err.message || 'No se pudo cambiar el estado', 'error');
        }
      });

      el.querySelector('#woo-det-load-notes')?.addEventListener('click', async () => {
        const listEl = el.querySelector('#woo-det-notes-list');
        try {
          const notes = await api(`/api/woo/pedidos/${det.id}/notes`);
          listEl.innerHTML = notes.length
            ? notes.map(n => `<div class="mb-1"><span class="badge">${n.customer_note ? 'Cliente' : 'Interna'}</span> <strong>${esc(String(n.date_created || '').slice(0, 16))}</strong>: ${esc(n.note)}</div>`).join('')
            : '<div class="muted">Sin notas registradas en WooCommerce.</div>';
        } catch (err) {
          toast(err.message || 'Error consultando notas', 'error');
        }
      });

      el.querySelector('#woo-det-send-note')?.addEventListener('click', async () => {
        const note = el.querySelector('#woo-det-note-text')?.value?.trim();
        const customer_note = Boolean(el.querySelector('#woo-det-note-customer')?.checked);
        if (!note) return;
        try {
          await api(`/api/woo/pedidos/${det.id}/notes`, { method: 'POST', body: { note, customer_note } });
          toast('Nota enviada a WooCommerce', 'success');
          el.querySelector('#woo-det-note-text').value = '';
          el.querySelector('#woo-det-load-notes')?.click();
        } catch (err) {
          toast(err.message || 'Error enviando nota', 'error');
        }
      });
    },
  });
}

async function openWooProductoModal(id, localProductos, onDone) {
  const det = await api(`/api/woo/productos/${id}`);
  const raw = det.raw || {};
  const vars = Array.isArray(det.variations) ? det.variations : [];

  const modal = createModal({
    title: `Producto WooCommerce: ${esc(det.name || '#' + det.woo_id)}`,
    size: 'lg',
    bodyHtml: `
      <div class="detail-badges mb-3">
        <span class="badge">${esc(det.tipo)}</span>
        <span class="badge">Woo #${esc(det.woo_id)}</span>
        <span class="badge">${det.producto_id ? `Vinculado ERP: ${esc(det.local_nombre || det.local_sku)}` : 'Sin vincular'}</span>
      </div>
      <div class="form-grid mb-3">
        <div><strong>SKU:</strong> ${esc(det.sku || '—')}</div>
        <div><strong>Precio Normal / Oferta:</strong> ${fmtMoney(det.regular_price)} / ${det.sale_price !== null ? fmtMoney(det.sale_price) : '—'}</div>
        <div><strong>Stock Woo:</strong> ${det.stock_quantity !== null ? fmtNum(det.stock_quantity) : '—'}</div>
        <div><strong>Backorders:</strong> ${esc(det.backorders || 'no')}</div>
      </div>
      <div class="card mb-3">
        <div class="card-header"><strong>Vincular manualmente a producto existente del ERP</strong></div>
        <div class="form-inline">
          <select id="woo-prod-link-select" class="input">
            <option value="">— Seleccionar producto ERP —</option>
            ${(localProductos || []).map(p => `<option value="${p.id}" ${Number(det.producto_id) === Number(p.id) ? 'selected' : ''}>${esc((p.sku ? p.sku + ' · ' : '') + p.nombre)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-primary" id="woo-prod-link-save">Vincular</button>
          ${det.producto_id ? `<button type="button" class="btn btn-secondary" id="woo-prod-unlink">Desvincular</button>` : ''}
          ${!det.producto_id ? `<button type="button" class="btn btn-secondary" id="woo-prod-import-one">Importar producto</button>` : ''}
        </div>
      </div>
      ${vars.length > 0 ? `<div class="card mb-3"><div class="card-header"><strong>Variaciones (${vars.length})</strong></div><div id="woo-prod-vars-sheet"></div></div>` : ''}
      <div class="card">
        <div class="card-header"><strong>Atributos Woo</strong></div>
        <div id="woo-prod-attrs-sheet"></div>
      </div>
    `,
    footerHtml: '<button type="button" class="btn btn-secondary" data-modal-close>Cerrar</button>',
    onMount: (el) => {
      el.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', () => modal.close()));

      if (vars.length > 0) {
        renderSpreadsheetTable(el.querySelector('#woo-prod-vars-sheet'), {
          rows: vars,
          compact: true,
          readOnly: true,
          columns: [
            { key: 'woo_id', label: 'Woo ID', width: 85 },
            { key: 'sku', label: 'SKU', width: 120 },
            { key: 'name', label: 'Variación', width: 220 },
            { key: 'local_nombre', label: 'ERP', width: 180 },
            { key: 'regular_price', label: 'Precio', width: 100, align: 'right', render: v => fmtMoney(v.regular_price) },
          ],
        });
      }

      renderSpreadsheetTable(el.querySelector('#woo-prod-attrs-sheet'), {
        rows: (det.attributes || []).map(a => ({
          name: a.name || a.atributo || '',
          options: Array.isArray(a.options) ? a.options.join(', ') : (a.option || ''),
        })),
        compact: true,
        readOnly: true,
        columns: [
          { key: 'name', label: 'Atributo', width: 180 },
          { key: 'options', label: 'Opciones', width: 420 },
        ],
      });

      el.querySelector('#woo-prod-link-save')?.addEventListener('click', async () => {
        const producto_id = Number(el.querySelector('#woo-prod-link-select')?.value || 0);
        if (!producto_id) {
          toast('Seleccioná un producto del ERP', 'error');
          return;
        }
        try {
          await api(`/api/woo/productos/${det.id}/vincular`, { method: 'PUT', body: { producto_id } });
          toast('Producto vinculado con ERP', 'success');
          modal.close();
          if (onDone) await onDone();
        } catch (err) {
          toast(err.message || 'Error vinculando producto', 'error');
        }
      });

      el.querySelector('#woo-prod-unlink')?.addEventListener('click', async () => {
        try {
          await api(`/api/woo/productos/${det.id}/vincular`, { method: 'DELETE' });
          toast('Producto desvinculado', 'success');
          modal.close();
          if (onDone) await onDone();
        } catch (err) {
          toast(err.message || 'Error desvinculando producto', 'error');
        }
      });

      el.querySelector('#woo-prod-import-one')?.addEventListener('click', async () => {
        try {
          const res = await api(`/api/woo/productos/${det.id}/importar-erp`, { method: 'POST', body: {} });
          toast(`Producto importado al ERP (Plantilla #${res.plantilla_id})`, 'success');
          modal.close();
          if (onDone) await onDone();
        } catch (err) {
          toast(err.message || 'Error importando producto', 'error');
        }
      });
    },
  });
}

async function openMockImportModal(onDone) {
  const modal = createModal({
    title: 'Importación Mock / Testing (Sin afectar stock ni contabilidad)',
    size: 'md',
    bodyHtml: `
      <p class="text-sm muted mb-2">Pegá un JSON con array de pedidos o un objeto <code>{ "pedidos": [...] }</code> (ej. <code>utils/woo_sample_vagner.json</code>).</p>
      <textarea id="woo-mock-json" class="input" rows="10" placeholder='{"pedidos": [...]}'></textarea>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancelar</button>
      <button type="button" class="btn btn-primary" id="woo-mock-submit">Importar Mock</button>
    `,
    onMount: (el) => {
      el.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', () => modal.close()));
      el.querySelector('#woo-mock-submit')?.addEventListener('click', async () => {
        try {
          const raw = JSON.parse(el.querySelector('#woo-mock-json')?.value || '{}');
          const res = await api('/api/woo/pedidos/mock', { method: 'POST', body: raw });
          toast(`Importación Mock completada (${res.count} pedidos)`, 'success');
          modal.close();
          if (onDone) await onDone();
        } catch (err) {
          toast(err.message || 'JSON inválido o error en importación mock', 'error');
        }
      });
    },
  });
}

export async function renderWooView() {
  const root = document.getElementById('app-view');

  const [
    config,
    pedidos,
    analytics,
    productos,
    clientes,
    cupones,
    descuentos,
    metodosEnvio,
    metodosPago,
    logs,
    ubicaciones,
    listas,
    diarios,
    terminos,
    localProductos,
    localMetodosPago,
    cuentas,
  ] = await Promise.all([
    api('/api/woo/config').catch(() => ({})),
    api('/api/woo/pedidos').catch(() => []),
    api('/api/woo/analytics').catch(() => ({ kpis: {}, por_estado: [], top_productos: [], por_envio: [], por_provincia: [], top_cupones: [], alertas: {} })),
    api('/api/woo/productos').catch(() => []),
    api('/api/woo/clientes').catch(() => []),
    api('/api/woo/cupones').catch(() => []),
    api('/api/woo/descuentos').catch(() => []),
    api('/api/woo/metodos-envio').catch(() => []),
    api('/api/woo/metodos-pago').catch(() => []),
    api('/api/woo/logs').catch(() => []),
    api('/api/ubicaciones').catch(() => []),
    api('/api/listas-precios').catch(() => []),
    api('/api/tesoreria/diarios').catch(() => []),
    api('/api/terminos-pago').catch(() => []),
    api('/api/productos').catch(() => []),
    api('/api/metodos-pago').catch(() => []),
    api('/api/tesoreria/cuentas').catch(() => []),
  ]);

  const prodOptions = [{ value: '', label: '— Sin mapear —' }].concat(
    (localProductos || []).map(p => ({ value: String(p.id), label: `${p.sku ? p.sku + ' · ' : ''}${p.nombre}` }))
  );
  const mpOptions = [{ value: '', label: '— Sin mapear —' }].concat(
    (localMetodosPago || []).map(m => ({ value: String(m.id), label: m.nombre }))
  );
  const cuentaOptions = [{ value: '', label: '— Sin mapear —' }].concat(
    (cuentas || []).map(c => ({ value: String(c.id), label: `${c.nombre}${c.tipo ? ' (' + c.tipo + ')' : ''}` }))
  );

  const analiticaHtml = `
    <div id="woo-analytics-kpis" class="mb-3"></div>
    <div class="card mb-3">
      <div class="card-header">
        <div>
          <h2>Alertas Operativas</h2>
          <span class="muted text-sm">Reservas/backorders, errores de sincronización y SKUs sin vínculo en ERP.</span>
        </div>
        <div class="actions">
          <label class="text-sm"><input type="checkbox" id="woo-ana-incluir-mock" /> Incluir pedidos Mock</label>
          <button type="button" class="btn btn-secondary" id="woo-ana-refresh">Actualizar Analítica</button>
        </div>
      </div>
      <div id="woo-analytics-alerts" class="actions">
        <span class="badge badge-warn">Backorder / Reserva: ${analytics.alertas?.backorder_count || 0}</span>
        <span class="badge badge-danger">Errores de sync: ${analytics.alertas?.error_count || 0}</span>
        <span class="badge badge-warn">Sin cobro asociado: ${analytics.alertas?.sin_cobro_count || 0}</span>
        <span class="badge">SKUs sin mapear: ${analytics.alertas?.skus_sin_mapear_count || 0}</span>
      </div>
    </div>
    <div class="form-grid">
      <div class="card">
        <div class="card-header"><h3>Top Productos y Variantes</h3></div>
        <div id="woo-ana-productos-sheet"></div>
      </div>
      <div class="card">
        <div class="card-header"><h3>Envíos, Provincias y Cupones</h3></div>
        <div id="woo-ana-envios-sheet" class="mb-3"></div>
        <div id="woo-ana-provincias-sheet"></div>
      </div>
    </div>
  `;

  const pedidosHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Pedidos WooCommerce</h2>
          <span class="muted text-sm">Espejo de pedidos recibidos por polling saliente e importación manual, vinculados a Ventas y Cobros.</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-secondary" id="woo-btn-mock-import">Importar Mock</button>
          <button type="button" class="btn btn-secondary" id="woo-btn-mock-clear">Limpiar Mock</button>
          <button type="button" class="btn btn-secondary" id="woo-btn-retry-errors">Reprocesar Errores</button>
          <button type="button" class="btn btn-secondary" id="woo-btn-polling">Ejecutar Polling Ahora</button>
          <button type="button" class="btn btn-primary" id="woo-btn-sync-pedidos">Sincronizar Pedidos</button>
        </div>
      </div>
      <div class="actions mb-md" id="woo-ped-pills">
        <button type="button" class="btn btn-sm btn-primary" data-woo-ped-pill="all">Todos (${pedidos.length})</button>
        <button type="button" class="btn btn-sm" data-woo-ped-pill="processing">Procesando (${pedidos.filter(r => r.status === 'processing').length})</button>
        <button type="button" class="btn btn-sm" data-woo-ped-pill="completed">Completados (${pedidos.filter(r => r.status === 'completed').length})</button>
        <button type="button" class="btn btn-sm" data-woo-ped-pill="hold">En espera (${pedidos.filter(r => r.status === 'on-hold' || r.status === 'pending').length})</button>
        <button type="button" class="btn btn-sm" data-woo-ped-pill="cancelled">Cancelados (${pedidos.filter(r => r.status === 'cancelled').length})</button>
        <button type="button" class="btn btn-sm" data-woo-ped-pill="error">Con error (${pedidos.filter(r => r.sync_estado === 'error').length})</button>
      </div>
      <div class="form-grid mb-md">
        <label>Buscar pedido / cliente / venta ERP
          <input type="text" id="woo-ped-search" placeholder="Ej: #1234, nombre, FX 0001..." />
        </label>
      </div>
      <div id="woo-pedidos-sheet"></div>
    </div>
  `;

  const productosHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Catálogo WooCommerce</h2>
          <span class="muted text-sm">Productos simples, variables y variaciones mapeados por woo_id y SKU.</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-secondary" id="woo-btn-importar-erp-masivo">Importar productos (Masivo)</button>
          <button type="button" class="btn btn-secondary" id="woo-btn-sync-masivo">Sincronizar (Masivo)</button>
          <button type="button" class="btn btn-secondary" id="woo-btn-sync-stock">Sincronizar Stock → Woo</button>
          <button type="button" class="btn btn-secondary" id="woo-btn-sync-precios">Sincronizar Precios → Woo</button>
          <button type="button" class="btn btn-primary" id="woo-btn-import-productos">Importar desde Woo</button>
        </div>
      </div>
      <div class="actions mb-md" id="woo-prod-pills">
        <button type="button" class="btn btn-sm btn-primary" data-woo-prod-pill="all">Todos (${productos.length})</button>
        <button type="button" class="btn btn-sm" data-woo-prod-pill="unlinked">Sin vincular (${productos.filter(r => !r.producto_id).length})</button>
        <button type="button" class="btn btn-sm" data-woo-prod-pill="linked">Vinculados (${productos.filter(r => Boolean(r.producto_id)).length})</button>
        <button type="button" class="btn btn-sm" data-woo-prod-pill="sku_diff">SKU distinto (${productos.filter(r => r.producto_id && r.sku && r.local_sku && String(r.sku).trim() !== String(r.local_sku).trim()).length})</button>
        <button type="button" class="btn btn-sm" data-woo-prod-pill="simple">Simples (${productos.filter(r => r.tipo === 'simple').length})</button>
        <button type="button" class="btn btn-sm" data-woo-prod-pill="variable">Variables (${productos.filter(r => r.tipo === 'variable').length})</button>
      </div>
      <div class="form-grid mb-md">
        <label>Buscar producto / SKU / Woo ID
          <input type="text" id="woo-prod-search" placeholder="Ej: 30143, Pantalón, 2259..." />
        </label>
        <label>Tipo
          <select id="woo-prod-tipo">
            <option value="">Todos</option>
            <option value="simple">simple</option>
            <option value="variable">variable</option>
            <option value="variation">variation</option>
          </select>
        </label>
      </div>
      <div id="woo-productos-sheet"></div>
    </div>
  `;

  const clientesHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Clientes WooCommerce</h2>
          <span class="muted text-sm">Solo compradores reales con datos fiscales o pedidos (omite cuentas vacías / afiliados).</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-primary" id="woo-btn-import-clientes">Importar Clientes</button>
        </div>
      </div>
      <div id="woo-clientes-sheet"></div>
    </div>
  `;

  const cuponesHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Cupones WooCommerce</h2>
          <span class="muted text-sm">Cupones sincronizados desde la tienda.</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-primary" id="woo-btn-import-cupones">Importar Cupones</button>
        </div>
      </div>
      <div id="woo-cupones-sheet"></div>
    </div>
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Descuentos Aplicados en Pedidos</h2>
          <span class="muted text-sm">Detalle de cupones y cargos aplicados en ventas originadas en WooCommerce.</span>
        </div>
      </div>
      <div id="woo-descuentos-sheet"></div>
    </div>
  `;

  const mapeoHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Métodos de Envío</h2>
          <span class="muted text-sm">Mapeá cada método de envío de WooCommerce a un producto/servicio del ERP.</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-secondary" id="woo-btn-import-envios">Importar Envíos</button>
        </div>
      </div>
      <div id="woo-envios-sheet"></div>
    </div>
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Pasarelas de Pago</h2>
          <span class="muted text-sm">Mapeá cada gateway de WooCommerce a un método de pago y cuenta contable para cobros automáticos.</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-secondary" id="woo-btn-import-pagos">Importar Pasarelas</button>
        </div>
      </div>
      <div id="woo-pagos-sheet"></div>
    </div>
  `;

  const logsHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Logs de Sincronización</h2>
          <span class="muted text-sm">Últimos 200 eventos de polling saliente, importación y push de stock/precios.</span>
        </div>
      </div>
      <div id="woo-logs-sheet"></div>
    </div>
  `;

  const configHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Configuración WooCommerce (Cero Exposición)</h2>
          <span class="muted text-sm">Comunicación 100% saliente HTTPS hacia la API REST v3 de WooCommerce mediante Polling Incremental.</span>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-secondary" id="woo-btn-test">Probar Conexión</button>
        </div>
      </div>
      <form id="woo-config-form" class="form-grid">
        <label>URL Tienda
          <input type="url" name="store_url" value="${esc(config.store_url || '')}" placeholder="https://mitienda.com" />
        </label>
        <label>Consumer Key
          <input type="text" name="consumer_key" value="${esc(config.consumer_key || '')}" placeholder="ck_..." autocomplete="off" />
        </label>
        <label>Consumer Secret
          <input type="password" name="consumer_secret" value="${esc(config.consumer_secret || '')}" placeholder="cs_..." autocomplete="off" />
        </label>
        <label>Meta Key DNI/CUIT
          <input type="text" name="meta_key_dni" value="${esc(config.meta_key_dni || 'billing_dni')}" />
        </label>
        <label>Intervalo Polling (min)
          <input type="number" min="1" name="polling_intervalo_min" value="${esc(String(config.polling_intervalo_min || 3))}" />
        </label>
        <label>Último Sync Pedidos
          <input type="text" name="ultimo_sync_pedidos_at" value="${esc(config.ultimo_sync_pedidos_at || '')}" readonly />
        </label>
        <label>Fecha Corte Histórico (Go-Live ISO)
          <input type="text" name="fecha_corte_historico" value="${esc(config.fecha_corte_historico || '')}" placeholder="2026-12-01T00:00:00" />
        </label>
        <label>Ubicación Stock Saliente
          <select name="ubicacion_stock_id">
            <option value="">Todas las internas/dedicadas</option>
            ${(ubicaciones || []).map(u => `<option value="${u.id}" ${Number(config.ubicacion_stock_id) === Number(u.id) ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>Lista Precio Normal
          <select name="lista_precio_normal_id">
            <option value="">Precio base producto</option>
            ${(listas || []).map(l => `<option value="${l.id}" ${Number(config.lista_precio_normal_id) === Number(l.id) ? 'selected' : ''}>${esc(l.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>Lista Precio Oferta
          <select name="lista_precio_oferta_id">
            <option value="">Sin lista de oferta</option>
            ${(listas || []).map(l => `<option value="${l.id}" ${Number(config.lista_precio_oferta_id) === Number(l.id) ? 'selected' : ''}>${esc(l.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>Diario Venta por Defecto
          <select name="diario_venta_id">
            <option value="">Automático</option>
            ${(diarios || []).filter(d => d.tipo === 'ventas').map(d => `<option value="${d.id}" ${Number(config.diario_venta_id) === Number(d.id) ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>Término de Pago
          <select name="termino_pago_id">
            <option value="">Por defecto</option>
            ${(terminos || []).map(t => `<option value="${t.id}" ${Number(config.termino_pago_id) === Number(t.id) ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}
          </select>
        </label>
        <div class="checkbox-group">
          <label><input type="checkbox" name="activo" ${Number(config.activo) ? 'checked' : ''} /> Integración Activa</label>
          <label><input type="checkbox" name="polling_activo" ${Number(config.polling_activo) ? 'checked' : ''} /> Polling Automático Activo</label>
          <label><input type="checkbox" name="sync_stock_auto" ${Number(config.sync_stock_auto) ? 'checked' : ''} /> Sync Stock Automático al Confirmar</label>
          <label><input type="checkbox" name="auto_confirmar_venta" ${Number(config.auto_confirmar_venta) ? 'checked' : ''} /> Auto-Confirmar Ventas</label>
          <label><input type="checkbox" name="auto_registrar_cobro" ${Number(config.auto_registrar_cobro) ? 'checked' : ''} /> Auto-Registrar Cobros</label>
          <label><input type="checkbox" name="modo_mock" ${Number(config.modo_mock) ? 'checked' : ''} /> Modo Mock / Testing (No afecta stock ni ventas)</label>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Guardar Configuración</button>
        </div>
      </form>
    </div>
  `;

  mountPageView(root, {
    title: 'WooCommerce',
    subtitle: 'Integración Cero Exposición por Polling Saliente: analítica, pedidos, catálogo bidireccional, stock, precios y pasarelas.',
    tabs: [
      { id: 'analitica', label: 'Analítica', html: analiticaHtml },
      { id: 'pedidos', label: 'Pedidos', badge: pedidos.length, html: pedidosHtml },
      { id: 'productos', label: 'Productos', badge: productos.length, html: productosHtml },
      { id: 'clientes', label: 'Clientes', badge: clientes.length, html: clientesHtml },
      { id: 'cupones', label: 'Cupones y Descuentos', badge: cupones.length, html: cuponesHtml },
      { id: 'mapeo', label: 'Envíos y Pagos', badge: metodosEnvio.length + metodosPago.length, html: mapeoHtml },
      { id: 'logs', label: 'Logs', badge: logs.length, html: logsHtml },
      { id: 'config', label: 'Configuración', html: configHtml },
    ],
    onAfterMount: () => {
      const renderAnalyticsSection = (ana) => {
        const k = ana.kpis || {};
        renderKpiStrip(root.querySelector('#woo-analytics-kpis'), [
          { label: 'Facturación Woo', value: fmtMoney(k.facturacion_total || 0), tone: 'primary' },
          { label: 'Pedidos Totales', value: fmtNum(k.total_pedidos || 0), sub: `${k.pedidos_vigentes || 0} vig. · ${k.pedidos_historicos || 0} hist.` },
          { label: 'Ticket Promedio', value: fmtMoney(k.ticket_promedio || 0) },
          { label: 'Cobrados', value: fmtNum(k.cobrados_count || 0), sub: `Envíos: ${fmtMoney(k.envios_total || 0)}` },
        ]);
        renderSpreadsheetTable(root.querySelector('#woo-ana-productos-sheet'), {
          rows: ana.top_productos || [],
          compact: true,
          readOnly: true,
          columns: [
            { key: 'sku', label: 'SKU', width: 100 },
            { key: 'nombre', label: 'Producto', width: 200 },
            { key: 'cantidad', label: 'Unid.', width: 70, align: 'right' },
            { key: 'importe', label: 'Importe', width: 110, align: 'right', render: r => fmtMoney(r.importe) },
          ],
        });
        renderSpreadsheetTable(root.querySelector('#woo-ana-envios-sheet'), {
          rows: ana.por_envio || [],
          compact: true,
          readOnly: true,
          columns: [
            { key: 'metodo', label: 'Método Envío', width: 200 },
            { key: 'count', label: 'Pedidos', width: 80, align: 'right' },
            { key: 'total', label: 'Total', width: 110, align: 'right', render: r => fmtMoney(r.total) },
          ],
        });
        renderSpreadsheetTable(root.querySelector('#woo-ana-provincias-sheet'), {
          rows: ana.por_provincia || [],
          compact: true,
          readOnly: true,
          columns: [
            { key: 'provincia', label: 'Provincia', width: 200 },
            { key: 'count', label: 'Pedidos', width: 80, align: 'right' },
            { key: 'total', label: 'Total', width: 110, align: 'right', render: r => fmtMoney(r.total) },
          ],
        });
      };

      renderAnalyticsSection(analytics);

      root.querySelector('#woo-ana-refresh')?.addEventListener('click', async () => {
        const incluirMock = root.querySelector('#woo-ana-incluir-mock')?.checked ? '1' : '0';
        const fresh = await api(`/api/woo/analytics?incluir_mock=${incluirMock}`);
        renderAnalyticsSection(fresh);
      });

      let wooPedPill = 'all';
      let wooPedSearch = '';
      const renderWooPedidos = () => {
        const q = wooPedSearch.trim().toLowerCase();
        const rows = pedidos.filter((r) => {
          if (wooPedPill === 'processing' && r.status !== 'processing') return false;
          if (wooPedPill === 'completed' && r.status !== 'completed') return false;
          if (wooPedPill === 'hold' && r.status !== 'on-hold' && r.status !== 'pending') return false;
          if (wooPedPill === 'cancelled' && r.status !== 'cancelled') return false;
          if (wooPedPill === 'error' && r.sync_estado !== 'error') return false;
          if (!q) return true;
          const hay = `${r.woo_id || ''} ${r.order_number || ''} ${r.contacto_nombre || ''} ${r.venta_numero || ''} ${r.status || ''}`.toLowerCase();
          return hay.includes(q);
        });
        renderSpreadsheetTable(root.querySelector('#woo-pedidos-sheet'), {
          rows,
          compact: true,
          readOnly: true,
          columns: [
            { key: 'woo_id', label: 'Woo ID', width: 80 },
            { key: 'order_number', label: 'N° Pedido', width: 95 },
            { key: 'date_created', label: 'Fecha', width: 135, render: r => esc(String(r.date_created || '').slice(0, 16).replace('T', ' ')) },
            { key: 'contacto_nombre', label: 'Cliente', width: 170 },
            { key: 'status', label: 'Estado Woo', width: 105 },
            { key: 'sync_estado', label: 'Sync / Flags', width: 175, render: r => `${esc(r.sync_estado)} ${renderOrderBadges(r)}` },
            { key: 'total', label: 'Total', width: 105, align: 'right', render: r => fmtMoney(r.total) },
            {
              key: 'venta_id',
              label: 'Venta ERP',
              width: 110,
              render: r => r.venta_id ? `<a href="/ventas/${r.venta_id}" data-link class="link-primary">${esc(r.venta_numero || ('#' + r.venta_id))}</a>` : '—',
            },
            {
              key: 'acciones',
              label: 'Detalle',
              width: 90,
              render: r => `<div class="actions">${renderActionBtn({ icon: 'view', title: 'Ver detalle pedido', className: 'woo-btn-ver-pedido', attrs: `data-id="${r.id}"` })}</div>`,
            },
          ],
        });
      };
      renderWooPedidos();
      root.querySelectorAll('[data-woo-ped-pill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          wooPedPill = btn.dataset.wooPedPill;
          root.querySelectorAll('[data-woo-ped-pill]').forEach(b => b.classList.toggle('btn-primary', b.dataset.wooPedPill === wooPedPill));
          renderWooPedidos();
        });
      });
      root.querySelector('#woo-ped-search')?.addEventListener('input', (e) => {
        wooPedSearch = e.target.value;
        renderWooPedidos();
      });

      root.querySelector('#woo-pedidos-sheet')?.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('.woo-btn-ver-pedido');
        if (!btn) return;
        await openWooPedidoDetalleModal(Number(btn.dataset.id), renderWooView);
      });

      let wooProdPill = 'all';
      let wooProdSearch = '';
      let wooProdTipo = '';
      const renderWooProductos = () => {
        const q = wooProdSearch.trim().toLowerCase();
        const rows = productos.filter((r) => {
          const skuDiff = Boolean(r.producto_id && r.sku && r.local_sku && String(r.sku).trim() !== String(r.local_sku).trim());
          if (wooProdPill === 'unlinked' && r.producto_id) return false;
          if (wooProdPill === 'linked' && !r.producto_id) return false;
          if (wooProdPill === 'sku_diff' && !skuDiff) return false;
          if (wooProdPill === 'simple' && r.tipo !== 'simple') return false;
          if (wooProdPill === 'variable' && r.tipo !== 'variable') return false;
          if (wooProdTipo && r.tipo !== wooProdTipo) return false;
          if (!q) return true;
          const hay = `${r.woo_id || ''} ${r.sku || ''} ${r.local_sku || ''} ${r.name || ''} ${r.local_nombre || ''}`.toLowerCase();
          return hay.includes(q);
        });
        renderSpreadsheetTable(root.querySelector('#woo-productos-sheet'), {
          rows,
          compact: true,
          readOnly: true,
          columns: [
            { key: 'woo_id', label: 'Woo ID', width: 80 },
            { key: 'tipo', label: 'Tipo', width: 85 },
            {
              key: 'sku',
              label: 'SKU',
              width: 125,
              render: r => {
                const diff = r.producto_id && r.sku && r.local_sku && String(r.sku).trim() !== String(r.local_sku).trim();
                return `<code>${esc(r.sku || '—')}</code>${diff ? ` <span class="badge badge-parcial" title="ERP: ${esc(r.local_sku)}">≠ ERP</span>` : ''}`;
              },
            },
            { key: 'name', label: 'Nombre Woo', width: 210 },
            {
              key: 'local_nombre',
              label: 'Vínculo ERP',
              width: 195,
              render: r => r.producto_id
                ? `<span class="badge badge-ok">Vinculado</span> ${esc(r.local_nombre || r.local_sku || `#${r.producto_id}`)}`
                : '<span class="badge badge-parcial">Sin vincular</span>',
            },
            { key: 'regular_price', label: 'Precio Normal', width: 105, align: 'right', render: r => fmtMoney(r.regular_price) },
            { key: 'stock_quantity', label: 'Stock Woo', width: 85, align: 'right', render: r => r.stock_quantity !== null && r.stock_quantity !== undefined ? fmtNum(r.stock_quantity) : '—' },
            {
              key: 'acciones',
              label: 'Acción',
              width: 190,
              render: r => !r.producto_id
                ? `<div class="actions">${renderActionBtn({ icon: 'view', title: 'Ver / Vincular', className: 'woo-btn-ver-prod', attrs: `data-id="${r.id}"` })}${renderActionBtn({ icon: 'plus', title: 'Importar producto', label: 'Importar producto', className: 'woo-btn-imp-prod', attrs: `data-id="${r.id}"` })}</div>`
                : `<div class="actions">${renderActionBtn({ icon: 'view', title: 'Ver / Vincular / Desvincular', className: 'woo-btn-ver-prod', attrs: `data-id="${r.id}"` })}${renderActionBtn({ icon: 'sync', title: 'Sincronizar', label: 'Sincronizar', className: 'woo-btn-sync-prod', attrs: `data-prod-id="${r.producto_id}"` })}</div>`,
            },
          ],
        });
      };
      renderWooProductos();
      root.querySelectorAll('[data-woo-prod-pill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          wooProdPill = btn.dataset.wooProdPill;
          root.querySelectorAll('[data-woo-prod-pill]').forEach(b => b.classList.toggle('btn-primary', b.dataset.wooProdPill === wooProdPill));
          renderWooProductos();
        });
      });
      root.querySelector('#woo-prod-search')?.addEventListener('input', (e) => {
        wooProdSearch = e.target.value;
        renderWooProductos();
      });
      root.querySelector('#woo-prod-tipo')?.addEventListener('change', (e) => {
        wooProdTipo = e.target.value;
        renderWooProductos();
      });

      root.querySelector('#woo-productos-sheet')?.addEventListener('click', async (ev) => {
        const verBtn = ev.target.closest('.woo-btn-ver-prod');
        if (verBtn) {
          await openWooProductoModal(Number(verBtn.dataset.id), localProductos, renderWooView);
          return;
        }
        const impBtn = ev.target.closest('.woo-btn-imp-prod');
        if (impBtn) {
          try {
            const res = await api(`/api/woo/productos/${Number(impBtn.dataset.id)}/importar-erp`, { method: 'POST', body: {} });
            toast(`Producto importado al ERP (Plantilla #${res.plantilla_id})`, 'success');
            await renderWooView();
          } catch (err) {
            toast(err.message || 'Error importando producto', 'error');
          }
          return;
        }
        const syncBtn = ev.target.closest('.woo-btn-sync-prod');
        if (syncBtn) {
          try {
            await api(`/api/woo/productos/${Number(syncBtn.dataset.prodId)}/sincronizar`, { method: 'POST', body: {} });
            toast('Producto sincronizado con WooCommerce', 'success');
            await renderWooView();
          } catch (err) {
            toast(err.message || 'Error sincronizando producto', 'error');
          }
        }
      });

      renderSpreadsheetTable(root.querySelector('#woo-clientes-sheet'), {
        rows: clientes,
        compact: true,
        readOnly: true,
        columns: [
          { key: 'woo_id', label: 'Woo ID', width: 80 },
          { key: 'email', label: 'Email', width: 200 },
          { key: 'dni', label: 'DNI/CUIT', width: 120 },
          { key: 'first_name', label: 'Nombre', width: 130 },
          { key: 'last_name', label: 'Apellido', width: 130 },
          { key: 'contacto_nombre', label: 'Contacto ERP', width: 200 },
        ],
      });

      renderSpreadsheetTable(root.querySelector('#woo-cupones-sheet'), {
        rows: cupones,
        compact: true,
        readOnly: true,
        columns: [
          { key: 'woo_id', label: 'Woo ID', width: 80 },
          { key: 'code', label: 'Código', width: 150 },
          { key: 'discount_type', label: 'Tipo', width: 140 },
          { key: 'amount', label: 'Monto / %', width: 110, align: 'right', render: r => fmtNum(r.amount) },
          { key: 'usage_count', label: 'Usos', width: 80, align: 'right' },
          { key: 'date_expires', label: 'Vencimiento', width: 150 },
        ],
      });

      renderSpreadsheetTable(root.querySelector('#woo-descuentos-sheet'), {
        rows: descuentos,
        compact: true,
        readOnly: true,
        columns: [
          { key: 'woo_order_number', label: 'Pedido Woo', width: 110 },
          { key: 'venta_numero', label: 'Venta ERP', width: 120 },
          { key: 'tipo', label: 'Tipo', width: 90 },
          { key: 'codigo', label: 'Código', width: 140 },
          { key: 'descripcion', label: 'Descripción', width: 220 },
          { key: 'monto', label: 'Monto', width: 110, align: 'right', render: r => fmtMoney(r.monto) },
        ],
      });

      renderSpreadsheetTable(root.querySelector('#woo-envios-sheet'), {
        rows: metodosEnvio,
        compact: true,
        columns: [
          { key: 'method_id', label: 'Method ID', width: 160, readOnly: true },
          { key: 'title', label: 'Título Woo', width: 200, readOnly: true },
          { key: 'producto_servicio_id', label: 'Producto / Servicio ERP', width: 260, type: 'select', options: prodOptions },
        ],
        onUpdateRow: async (id, patch) => {
          await api(`/api/woo/metodos-envio/${id}`, { method: 'PUT', body: patch });
          toast('Método de envío actualizado', 'success');
        },
      });

      renderSpreadsheetTable(root.querySelector('#woo-pagos-sheet'), {
        rows: metodosPago,
        compact: true,
        columns: [
          { key: 'gateway_id', label: 'Gateway ID', width: 160, readOnly: true },
          { key: 'title', label: 'Título Woo', width: 200, readOnly: true },
          { key: 'metodo_pago_id', label: 'Método Pago ERP', width: 200, type: 'select', options: mpOptions },
          { key: 'cuenta_id', label: 'Cuenta Contable', width: 240, type: 'select', options: cuentaOptions },
        ],
        onUpdateRow: async (id, patch) => {
          await api(`/api/woo/metodos-pago/${id}`, { method: 'PUT', body: patch });
          toast('Pasarela de pago actualizada', 'success');
        },
      });

      renderSpreadsheetTable(root.querySelector('#woo-logs-sheet'), {
        rows: logs,
        compact: true,
        readOnly: true,
        columns: [
          { key: 'created_at', label: 'Fecha', width: 160 },
          { key: 'direccion', label: 'Dirección', width: 90 },
          { key: 'entidad', label: 'Entidad', width: 100 },
          { key: 'referencia', label: 'Ref', width: 90 },
          { key: 'estado', label: 'Estado', width: 80 },
          { key: 'mensaje', label: 'Mensaje', width: 420 },
        ],
      });

      const runAction = (btnId, endpoint, body = {}, msgOk = 'Sincronización completada', confirmText = '') => {
        const btn = root.querySelector(btnId);
        if (!btn) return;
        btn.addEventListener('click', async () => {
          if (confirmText) {
            const ok = await showConfirmModal(confirmText, { title: 'Confirmar operación sensible', confirmLabel: 'Confirmar' });
            if (!ok) return;
          }
          btn.disabled = true;
          try {
            const res = await api(endpoint, { method: 'POST', body });
            toast(`${msgOk}${res?.count !== undefined ? ` (${res.count})` : ''}`, 'success');
            await renderWooView();
          } catch (err) {
            toast(err.message || 'Error en sincronización', 'error');
          } finally {
            btn.disabled = false;
          }
        });
      };

      root.querySelector('#woo-btn-mock-import')?.addEventListener('click', () => openMockImportModal(renderWooView));
      runAction('#woo-btn-mock-clear', '/api/woo/pedidos/mock/clear', {}, 'Pedidos Mock eliminados', '¿Eliminar todos los pedidos Mock/Testing?');
      runAction('#woo-btn-retry-errors', '/api/woo/pedidos/reprocesar-errores', {}, 'Reproceso de errores finalizado');
      runAction('#woo-btn-polling', '/api/woo/sync/pedidos', { polling: true }, 'Polling ejecutado');
      runAction('#woo-btn-sync-pedidos', '/api/woo/sync/pedidos', {}, 'Pedidos sincronizados');
      runAction('#woo-btn-importar-erp-masivo', '/api/woo/productos/importar-erp-masivo', {}, 'Productos importados al ERP masivamente');
      runAction('#woo-btn-sync-masivo', '/api/woo/productos/sincronizar-masivo', {}, 'Sincronización masiva completada', '¿Sincronizar masivamente stock y precios hacia WooCommerce?');
      runAction('#woo-btn-import-productos', '/api/woo/sync/productos', {}, 'Productos importados');
      runAction('#woo-btn-sync-stock', '/api/woo/sync/stock', {}, 'Stock enviado a WooCommerce', '¿Sobrescribir stock en WooCommerce con el stock disponible del ERP?');
      runAction('#woo-btn-sync-precios', '/api/woo/sync/precios', {}, 'Precios enviados a WooCommerce', '¿Sobrescribir precios en WooCommerce con las listas del ERP?');
      runAction('#woo-btn-import-clientes', '/api/woo/sync/clientes', {}, 'Clientes importados');
      runAction('#woo-btn-import-cupones', '/api/woo/sync/cupones', {}, 'Cupones importados');
      runAction('#woo-btn-import-envios', '/api/woo/sync/metodos-envio', {}, 'Métodos de envío importados');
      runAction('#woo-btn-import-pagos', '/api/woo/sync/metodos-pago', {}, 'Pasarelas importadas');
      runAction('#woo-btn-test', '/api/woo/config/test', {}, 'Conexión exitosa con WooCommerce');

      const form = root.querySelector('#woo-config-form');
      if (form) {
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const fd = new FormData(form);
          const payload = {
            store_url: fd.get('store_url'),
            consumer_key: fd.get('consumer_key'),
            consumer_secret: fd.get('consumer_secret'),
            meta_key_dni: fd.get('meta_key_dni'),
            polling_intervalo_min: Number(fd.get('polling_intervalo_min') || 3),
            fecha_corte_historico: fd.get('fecha_corte_historico') || '',
            ubicacion_stock_id: fd.get('ubicacion_stock_id') || null,
            lista_precio_normal_id: fd.get('lista_precio_normal_id') || null,
            lista_precio_oferta_id: fd.get('lista_precio_oferta_id') || null,
            diario_venta_id: fd.get('diario_venta_id') || null,
            termino_pago_id: fd.get('termino_pago_id') || null,
            activo: form.querySelector('[name="activo"]').checked ? 1 : 0,
            polling_activo: form.querySelector('[name="polling_activo"]').checked ? 1 : 0,
            sync_stock_auto: form.querySelector('[name="sync_stock_auto"]').checked ? 1 : 0,
            auto_confirmar_venta: form.querySelector('[name="auto_confirmar_venta"]').checked ? 1 : 0,
            auto_registrar_cobro: form.querySelector('[name="auto_registrar_cobro"]').checked ? 1 : 0,
            modo_mock: form.querySelector('[name="modo_mock"]').checked ? 1 : 0,
          };
          try {
            await api('/api/woo/config', { method: 'PUT', body: payload });
            toast('Configuración WooCommerce guardada', 'success');
            await renderWooView();
          } catch (err) {
            toast(err.message || 'Error guardando configuración', 'error');
          }
        });
      }
    },
  });
}
