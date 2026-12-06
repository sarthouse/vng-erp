import { api, toast } from '../../lib/api.js';
import { esc, fmtMoney, fmtNum } from '../../lib/format.js';
import { mountPageView, renderKpiStrip, renderDataTable, createModal } from '../../lib/engine/index.js';

function estadoBadge(estado) {
  const s = String(estado || '').toLowerCase();
  if (s === 'paid' || s === 'sincronizado' || s === 'ok' || s === 'active') return `<span class="badge badge-ok">${esc(estado)}</span>`;
  if (s === 'error' || s === 'cancelled') return `<span class="badge badge-danger">${esc(estado)}</span>`;
  if (s === 'warning' || s === 'pendiente' || s === 'paused') return `<span class="badge badge-parcial">${esc(estado)}</span>`;
  return `<span class="badge badge-muted">${esc(estado || '-')}</span>`;
}

export async function renderMeliView() {
  const root = document.getElementById('app-view');
  let activeTab = 'ordenes';

  const loadAll = async () => {
    const [config, ordenes, publicaciones, logs, diarios, cuentas, metodosPago, listasPrecios, ubicaciones, productos] = await Promise.all([
      api('/api/meli/config').catch(() => ({})),
      api('/api/meli/ordenes').catch(() => []),
      api('/api/meli/publicaciones').catch(() => []),
      api('/api/meli/logs').catch(() => []),
      api('/api/tesoreria/diarios').catch(() => []),
      api('/api/tesoreria/cuentas').catch(() => []),
      api('/api/metodos-pago').catch(() => []),
      api('/api/listas-precios').catch(() => []),
      api('/api/ubicaciones').catch(() => []),
      api('/api/productos').catch(() => []),
    ]);
    return { config, ordenes, publicaciones, logs, diarios, cuentas, metodosPago, listasPrecios, ubicaciones, productos };
  };

  let state = await loadAll();

  const draw = () => {
    const { config, ordenes, publicaciones, logs, diarios, cuentas, metodosPago, listasPrecios, ubicaciones, productos } = state;

    const kpiHtml = renderKpiStrip([
      { label: 'Estado', value: Number(config.activo) ? 'Activo' : 'Inactivo', tone: Number(config.activo) ? 'ok' : 'muted' },
      { label: 'OAuth / Seller', value: config.seller_id ? `#${config.seller_id}` : 'Sin vincular', tone: config.has_oauth_tokens ? 'ok' : 'warn' },
      { label: 'Órdenes MeLi', value: String(ordenes.length), tone: 'info' },
      { label: 'Publicaciones', value: String(publicaciones.length), tone: 'info' },
    ]);

    const ordenesTabHtml = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Órdenes de Mercado Libre</h2>
            <span class="muted text-sm">Ventas sincronizadas desde Mercado Libre, vinculadas a Ventas y Cobros.</span>
          </div>
          <div class="actions">
            <button type="button" class="btn btn-secondary" id="meli-btn-polling">Sincronizar Ventas Ahora</button>
          </div>
        </div>
        <div id="meli-ordenes-table"></div>
      </div>
    `;

    const pubsTabHtml = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Publicaciones y Variaciones</h2>
            <span class="muted text-sm">Publicaciones de Mercado Libre vinculadas por SKU o variación con tu stock y listas de precios.</span>
          </div>
          <div class="actions">
            <button type="button" class="btn btn-secondary" id="meli-btn-imp-pubs">Importar Publicaciones</button>
            <button type="button" class="btn btn-primary" id="meli-btn-sync-stock">Sincronizar Stock</button>
            <button type="button" class="btn" id="meli-btn-sync-precios">Sincronizar Precios</button>
          </div>
        </div>
        <div id="meli-pubs-table"></div>
      </div>
    `;

    const logsTabHtml = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Logs de Sincronización</h2>
            <span class="muted text-sm">Últimos 200 eventos de sincronización y conexión con Mercado Libre.</span>
          </div>
        </div>
        <div id="meli-logs-table"></div>
      </div>
    `;

    const configTabHtml = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Conexión y Sincronización</h2>
            <span class="muted text-sm">Conectá tu cuenta de Mercado Libre y configurá cómo se sincronizan ventas, stock y precios.</span>
          </div>
          <div class="actions">
            <button type="button" class="btn" id="meli-btn-devcenter">Crear App en MeLi</button>
            <button type="button" class="btn btn-secondary" id="meli-btn-oauth-connect">Conectar con Mercado Libre</button>
            <button type="button" class="btn" id="meli-btn-test">Probar Conexión</button>
          </div>
        </div>
        <form id="meli-config-form" class="form-grid">
          <label>App ID (client_id)
            <input type="text" name="app_id" value="${esc(config.app_id || '')}" placeholder="123456789012345" />
          </label>
          <label>Client Secret
            <input type="password" name="client_secret" value="${esc(config.client_secret || '')}" placeholder="Secret Key" autocomplete="off" />
          </label>
          <label>Redirect URI
            <input type="text" name="redirect_uri" value="${esc(config.redirect_uri || `${window.location.origin}/api/meli/oauth/callback`)}" />
          </label>
          <label>Seller ID
            <input type="number" name="seller_id" value="${esc(config.seller_id ? String(config.seller_id) : '')}" placeholder="Se completa al conectar" />
          </label>
          <label>Frecuencia de consulta (min)
            <input type="number" min="1" name="polling_intervalo_min" value="${esc(String(config.polling_intervalo_min || 5))}" />
          </label>
          <label>Depósito Stock
            <select name="ubicacion_stock_id">
              <option value="">-- Todos los depósitos --</option>
              ${(ubicaciones || []).filter(u => u.tipo === 'interna' || !u.tipo).map(u => `<option value="${u.id}" ${Number(config.ubicacion_stock_id) === Number(u.id) ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}
            </select>
          </label>
          <label>Lista de Precios
            <select name="lista_precio_id">
              <option value="">-- Precio Base --</option>
              ${(listasPrecios || []).map(l => `<option value="${l.id}" ${Number(config.lista_precio_id) === Number(l.id) ? 'selected' : ''}>${esc(l.nombre)}</option>`).join('')}
            </select>
          </label>
          <label>Diario de Venta
            <select name="diario_venta_id">
              <option value="">-- Interno por defecto --</option>
              ${(diarios || []).filter(d => d.tipo === 'ventas').map(d => `<option value="${d.id}" ${Number(config.diario_venta_id) === Number(d.id) ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}
            </select>
          </label>
          <label>Cuenta de Cobro (MercadoPago / Banco)
            <select name="cuenta_cobro_id">
              <option value="">-- Automático --</option>
              ${(cuentas || []).map(c => `<option value="${c.id}" ${Number(config.cuenta_cobro_id) === Number(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
            </select>
          </label>
          <label>Método de Pago
            <select name="metodo_pago_id">
              <option value="">-- Por defecto --</option>
              ${(metodosPago || []).map(m => `<option value="${m.id}" ${Number(config.metodo_pago_id) === Number(m.id) ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}
            </select>
          </label>
          <label class="checkbox-label"><input type="checkbox" name="activo" ${Number(config.activo) ? 'checked' : ''} /> Integración Activa</label>
          <label class="checkbox-label"><input type="checkbox" name="polling_activo" ${Number(config.polling_activo) ? 'checked' : ''} /> Sincronización Automática</label>
          <label class="checkbox-label"><input type="checkbox" name="auto_confirmar_ventas" ${Number(config.auto_confirmar_ventas) ? 'checked' : ''} /> Confirmar Ventas Pagas</label>
          <label class="checkbox-label"><input type="checkbox" name="auto_crear_cobros" ${Number(config.auto_crear_cobros) ? 'checked' : ''} /> Registrar Cobro Automático</label>
          <label class="checkbox-label"><input type="checkbox" name="sync_stock_auto" ${Number(config.sync_stock_auto) ? 'checked' : ''} /> Actualizar stock al vender</label>
          <div class="full modal-footer">
            <button type="submit" class="btn btn-primary">Guardar Configuración</button>
          </div>
        </form>
        <div class="form-grid mt-md">
          <label class="full">Intercambiar Código OAuth Manual (si no usás callback automático)
            <div class="actions">
              <input type="text" id="meli-manual-code" placeholder="Pegá el parámetro code=TG-..." />
              <button type="button" class="btn btn-secondary" id="meli-btn-exchange-code">Vincular Código</button>
            </div>
          </label>
        </div>
      </div>
    `;

    mountPageView(root, {
      title: 'Mercado Libre (MLA)',
      subtitle: 'Sincronización automática de ventas, envíos, publicaciones y stock con Mercado Libre.',
      kpiHtml,
      activeTab,
      onTabChange: (tabId) => { activeTab = tabId; },
      tabs: [
        { id: 'ordenes', label: `Órdenes (${ordenes.length})`, html: ordenesTabHtml },
        { id: 'publicaciones', label: `Publicaciones (${publicaciones.length})`, html: pubsTabHtml },
        { id: 'logs', label: `Logs (${logs.length})`, html: logsTabHtml },
        { id: 'config', label: 'Configuración', html: configTabHtml },
      ],
      onAfterMount: () => {
        const ordHost = root.querySelector('#meli-ordenes-table');
        if (ordHost) {
          renderDataTable(ordHost, {
            rows: ordenes,
            emptyText: 'No hay órdenes sincronizadas de Mercado Libre.',
            columns: [
              { label: 'Orden MeLi', render: r => `<code>#${esc(r.meli_order_id)}</code>` },
              { label: 'Fecha', render: r => esc(String(r.date_created || '').slice(0, 10) || '-') },
              { label: 'Estado MeLi', render: r => estadoBadge(r.status) },
              { label: 'Envío', render: r => estadoBadge(r.shipping_status || '-') },
              { label: 'Total', align: 'right', render: r => fmtMoney(r.total_amount || 0) },
              { label: 'Venta ERP', render: r => r.venta_id ? `<a href="/ventas/${r.venta_id}" data-link class="link-primary">${esc(r.venta_numero || `#${r.venta_id}`)}</a>` : '<span class="muted">-</span>' },
              { label: 'Cobro', render: r => r.cobro_numero ? esc(r.cobro_numero) : '<span class="muted">-</span>' },
              { label: 'Sync', render: r => estadoBadge(r.sync_estado) },
            ],
          });
        }

        const pubHost = root.querySelector('#meli-pubs-table');
        if (pubHost) {
          renderDataTable(pubHost, {
            rows: publicaciones,
            emptyText: 'No hay publicaciones importadas.',
            columns: [
              { label: 'Ítem MeLi', render: r => `<code>${esc(r.meli_item_id)}</code>` },
              { label: 'Título', render: r => esc(r.titulo || '-') },
              { label: 'SKU', render: r => `<code>${esc(r.sku || r.local_sku || '-')}</code>` },
              { label: 'Tipo', render: r => `<span class="badge badge-muted">${esc(r.tipo)}</span>` },
              { label: 'Precio', align: 'right', render: r => fmtMoney(r.precio || 0) },
              { label: 'Stock MeLi', align: 'right', render: r => fmtNum(r.available_quantity || 0) },
              { label: 'Estado', render: r => estadoBadge(r.status) },
              {
                label: 'Producto ERP',
                render: r => {
                  const label = r.producto_id
                    ? `<a href="/plantillas/${r.plantilla_id || ''}" data-link class="link-primary">${esc(r.local_nombre || r.plantilla_nombre || `#${r.producto_id}`)}</a>`
                    : '<span class="muted">Sin vincular</span>';
                  return `<div class="actions">${label} <button type="button" class="btn btn-sm" data-vincular-pub="${r.id}">${r.producto_id ? 'Cambiar' : 'Vincular'}</button></div>`;
                },
              },
            ],
          });

          pubHost.querySelectorAll('[data-vincular-pub]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const pub = publicaciones.find(p => Number(p.id) === Number(btn.dataset.vincularPub));
              if (!pub) return;
              const renderOptions = (filter = '') => {
                const q = filter.trim().toLowerCase();
                return (productos || [])
                  .filter(p => !q || `${p.sku || ''} ${p.nombre || ''}`.toLowerCase().includes(q))
                  .slice(0, 200)
                  .map(p => `<option value="${p.id}" ${Number(pub.producto_id) === Number(p.id) ? 'selected' : ''}>${esc((p.sku ? `${p.sku} · ` : '') + p.nombre)}</option>`)
                  .join('');
              };
              const modal = createModal({
                title: `Vincular publicación ${esc(pub.meli_item_id)}`,
                bodyHtml: `
                  <p class="muted text-sm mb-2">${esc(pub.titulo || '')}${pub.sku ? ` · SKU MeLi: <code>${esc(pub.sku)}</code>` : ''}</p>
                  <div class="form-grid">
                    <label class="full">Buscar producto ERP
                      <input type="text" id="meli-vinc-filter" placeholder="Filtrar por nombre o SKU..." />
                    </label>
                    <label class="full">Producto ERP
                      <select id="meli-vinc-select" size="8" class="full">
                        ${renderOptions()}
                      </select>
                    </label>
                  </div>
                `,
                footerHtml: `
                  <button type="button" class="btn" data-modal-close>Cancelar</button>
                  <button type="button" class="btn btn-primary" id="meli-vinc-save">Guardar vínculo</button>
                `,
                onMount: (el) => {
                  el.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', () => modal.close()));
                  const filterEl = el.querySelector('#meli-vinc-filter');
                  const selectEl = el.querySelector('#meli-vinc-select');
                  filterEl?.addEventListener('input', () => {
                    selectEl.innerHTML = renderOptions(filterEl.value) || '<option value="">Sin coincidencias</option>';
                  });
                  el.querySelector('#meli-vinc-save')?.addEventListener('click', async () => {
                    const producto_id = Number(selectEl?.value || 0);
                    if (!producto_id) {
                      toast('Seleccioná un producto del ERP.', true);
                      return;
                    }
                    try {
                      await api(`/api/meli/publicaciones/${pub.id}/vincular`, {
                        method: 'PUT',
                        body: JSON.stringify({ producto_id }),
                      });
                      toast('Publicación vinculada correctamente');
                      modal.close();
                      state = await loadAll();
                      draw();
                    } catch (err) {
                      toast(err.message, true);
                    }
                  });
                },
              });
            });
          });
        }

        const logHost = root.querySelector('#meli-logs-table');
        if (logHost) {
          renderDataTable(logHost, {
            rows: logs,
            emptyText: 'Sin logs registrados.',
            columns: [
              { label: 'Fecha', render: r => esc(r.created_at || '-') },
              { label: 'Dirección', render: r => `<span class="badge badge-muted">${esc(r.direccion)}</span>` },
              { label: 'Entidad', render: r => esc(r.entidad || '-') },
              { label: 'Estado', render: r => estadoBadge(r.estado) },
              { label: 'Mensaje', render: r => esc(r.mensaje || '-') },
            ],
          });
        }

        const runAction = (sel, url, body, okMsg) => {
          root.querySelector(sel)?.addEventListener('click', async () => {
            try {
              const res = await api(url, { method: 'POST', body: JSON.stringify(body || {}) });
              if (res?.skipped && res.reason === 'inactive') {
                toast('Activá "Integración Activa" y "Sincronización Automática" en Configuración para sincronizar.', true);
                return;
              }
              const msg = typeof okMsg === 'function' ? okMsg(res) : okMsg;
              toast(msg);
              state = await loadAll();
              draw();
            } catch (err) {
              toast(err.message, true);
            }
          });
        };

        runAction('#meli-btn-polling', '/api/meli/sync/ordenes', { polling: true }, (res) => (
          typeof res?.created === 'number'
            ? `Sincronización completa: ${res.count || 0} órdenes revisadas, ${res.created} ventas nuevas`
            : 'Ventas sincronizadas desde Mercado Libre'
        ));
        runAction('#meli-btn-imp-pubs', '/api/meli/sync/publicaciones', {}, 'Publicaciones importadas');
        runAction('#meli-btn-sync-stock', '/api/meli/sync/stock', {}, 'Stock sincronizado con Mercado Libre');
        runAction('#meli-btn-sync-precios', '/api/meli/sync/precios', {}, 'Precios sincronizados con Mercado Libre');

        root.querySelector('#meli-btn-test')?.addEventListener('click', async () => {
          try {
            const res = await api('/api/meli/config/test', { method: 'POST', body: '{}' });
            toast(`Conectado como ${res.nickname || res.seller_id} (${res.site_id})`);
          } catch (err) { toast(err.message, true); }
        });

        root.querySelector('#meli-btn-devcenter')?.addEventListener('click', () => {
          window.open('https://developers.mercadolibre.com.ar/devcenter', '_blank', 'noopener,noreferrer');
        });

        root.querySelector('#meli-btn-oauth-connect')?.addEventListener('click', async () => {
          try {
            const res = await api('/api/meli/oauth/url');
            if (res?.url) window.open(res.url, '_blank');
          } catch (err) { toast(err.message, true); }
        });

        root.querySelector('#meli-btn-exchange-code')?.addEventListener('click', async () => {
          const code = root.querySelector('#meli-manual-code')?.value?.trim();
          if (!code) { toast('Ingresá el código de autorización', true); return; }
          try {
            await api('/api/meli/oauth/exchange', { method: 'POST', body: JSON.stringify({ code }) });
            toast('Cuenta de Mercado Libre vinculada');
            state = await loadAll();
            draw();
          } catch (err) { toast(err.message, true); }
        });

        root.querySelector('#meli-config-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const form = e.target;
          try {
            await api('/api/meli/config', {
              method: 'PUT',
              body: JSON.stringify({
                app_id: fd.get('app_id'),
                client_secret: fd.get('client_secret'),
                redirect_uri: fd.get('redirect_uri'),
                seller_id: fd.get('seller_id') ? Number(fd.get('seller_id')) : null,
                polling_intervalo_min: Number(fd.get('polling_intervalo_min') || 5),
                ubicacion_stock_id: fd.get('ubicacion_stock_id') ? Number(fd.get('ubicacion_stock_id')) : null,
                lista_precio_id: fd.get('lista_precio_id') ? Number(fd.get('lista_precio_id')) : null,
                diario_venta_id: fd.get('diario_venta_id') ? Number(fd.get('diario_venta_id')) : null,
                cuenta_cobro_id: fd.get('cuenta_cobro_id') ? Number(fd.get('cuenta_cobro_id')) : null,
                metodo_pago_id: fd.get('metodo_pago_id') ? Number(fd.get('metodo_pago_id')) : null,
                activo: form.querySelector('[name="activo"]').checked ? 1 : 0,
                polling_activo: form.querySelector('[name="polling_activo"]').checked ? 1 : 0,
                auto_confirmar_ventas: form.querySelector('[name="auto_confirmar_ventas"]').checked ? 1 : 0,
                auto_crear_cobros: form.querySelector('[name="auto_crear_cobros"]').checked ? 1 : 0,
                sync_stock_auto: form.querySelector('[name="sync_stock_auto"]').checked ? 1 : 0,
              }),
            });
            toast('Configuración de Mercado Libre guardada');
            state = await loadAll();
            draw();
          } catch (err) { toast(err.message, true); }
        });
      },
    });
  };

  draw();
}
