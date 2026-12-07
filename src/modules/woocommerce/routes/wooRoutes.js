import { json, parseBody } from '../../../routes/http.js';
import {
  getWooConfig,
  saveWooConfig,
  listWooTiendas,
  deleteWooTienda,
  testWooConnection,
  importarPedidos,
  importarClientes,
  importarProductos,
  importarCupones,
  importarMetodosEnvio,
  importarMetodosPago,
  exportarProductoAWoo,
  syncStockWoo,
  syncPreciosWoo,
  runWooPollingCycleForCurrentDb,
  listWooPedidos,
  listWooProductos,
  listWooClientes,
  listWooCupones,
  listWooDescuentos,
  listWooMetodosEnvio,
  updateWooMetodoEnvio,
  listWooMetodosPago,
  updateWooMetodoPago,
  listWooSyncLogs,
  importarPedidosMock,
  limpiarPedidosMock,
  reprocesarPedidosErrorWoo,
  getWooAnalytics,
  getWooPedidoDetalle,
  updateWooPedidoEstado,
  getWooPedidoNotes,
  addWooPedidoNote,
  importarProductoDesdeWoo,
  importarProductosDesdeWooMasivo,
  sincronizarProductosMasivo,
  getWooProductoDetalle,
  vincularProductoWoo,
  desvincularProductoWoo,
} from '../services/wooService.js';

export async function handleWooRoutes(req, res, pathname, user) {
  if (!pathname.startsWith('/api/woo')) return false;

  const send = (status, data) => {
    json(res, status, data);
    return true;
  };

  try {
    const urlObj = new URL(req.url, 'http://localhost');
    if (pathname === '/api/woo/tiendas' && req.method === 'GET') {
      return send(200, listWooTiendas());
    }
    if (pathname === '/api/woo/tiendas' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(201, saveWooConfig({ ...b, crear_tienda: true }, user));
    }
    if (pathname.startsWith('/api/woo/tiendas/') && req.method === 'DELETE') {
      const tiendaId = Number(pathname.split('/').pop());
      return send(200, deleteWooTienda(tiendaId, user));
    }
    if (pathname === '/api/woo/config' && req.method === 'GET') {
      const tiendaId = Number(urlObj.searchParams.get('tienda_id')) || null;
      return send(200, getWooConfig({ unmask: false, tienda_id: tiendaId }));
    }
    if (pathname === '/api/woo/config' && req.method === 'PUT') {
      const b = await parseBody(req);
      return send(200, saveWooConfig(b, user));
    }
    if (pathname === '/api/woo/config/test' && req.method === 'POST') {
      return send(200, await testWooConnection());
    }

    if (pathname === '/api/woo/sync/pedidos' && req.method === 'POST') {
      const b = await parseBody(req);
      if (b?.polling) {
        return send(200, await runWooPollingCycleForCurrentDb({ force: true }));
      }
      return send(200, await importarPedidos(b || {}, user));
    }
    if (pathname === '/api/woo/sync/clientes' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await importarClientes(b || {}, user));
    }
    if (pathname === '/api/woo/sync/productos' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await importarProductos(b || {}, user));
    }
    if (pathname === '/api/woo/sync/stock' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await syncStockWoo(b?.producto_ids || null, user));
    }
    if (pathname === '/api/woo/sync/precios' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await syncPreciosWoo(b?.producto_ids || null, user));
    }
    if (pathname === '/api/woo/sync/cupones' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await importarCupones(b || {}, user));
    }
    if (pathname === '/api/woo/sync/metodos-envio' && req.method === 'POST') {
      return send(200, await importarMetodosEnvio(user));
    }
    if (pathname === '/api/woo/sync/metodos-pago' && req.method === 'POST') {
      return send(200, await importarMetodosPago(user));
    }

    if (pathname === '/api/woo/productos/importar-erp-masivo' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, importarProductosDesdeWooMasivo(b?.ids || null, user));
    }
    if (pathname === '/api/woo/productos/sincronizar-masivo' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await sincronizarProductosMasivo(b || {}, user));
    }
    const impErpMatch = pathname.match(/^\/api\/woo\/productos\/(\d+)\/importar-erp$/);
    if (impErpMatch && req.method === 'POST') {
      return send(200, importarProductoDesdeWoo(Number(impErpMatch[1]), user));
    }
    const syncIndMatch = pathname.match(/^\/api\/woo\/productos\/(\d+)\/sincronizar$/);
    if (syncIndMatch && req.method === 'POST') {
      return send(200, await sincronizarProductosMasivo({ producto_ids: [Number(syncIndMatch[1])] }, user));
    }
    const expMatch = pathname.match(/^\/api\/woo\/productos\/(\d+)\/exportar$/);
    if (expMatch && req.method === 'POST') {
      return send(200, await exportarProductoAWoo(Number(expMatch[1]), user));
    }
    const prodDetMatch = pathname.match(/^\/api\/woo\/productos\/(\d+)$/);
    if (prodDetMatch && req.method === 'GET') {
      const det = getWooProductoDetalle(Number(prodDetMatch[1]));
      return det ? send(200, det) : send(404, { error: 'Producto WooCommerce no encontrado' });
    }
    const prodVincMatch = pathname.match(/^\/api\/woo\/productos\/(\d+)\/vincular$/);
    if (prodVincMatch && req.method === 'PUT') {
      const b = await parseBody(req);
      return send(200, vincularProductoWoo(Number(prodVincMatch[1]), Number(b?.producto_id), user));
    }
    if (prodVincMatch && req.method === 'DELETE') {
      return send(200, desvincularProductoWoo(Number(prodVincMatch[1]), user));
    }

    if (pathname === '/api/woo/analytics' && req.method === 'GET') {
      const urlObj = new URL(req.url, 'http://localhost');
      return send(200, getWooAnalytics({
        desde: urlObj.searchParams.get('desde') || '',
        hasta: urlObj.searchParams.get('hasta') || '',
        incluir_mock: urlObj.searchParams.get('incluir_mock') === '1',
      }));
    }

    if (pathname === '/api/woo/pedidos' && req.method === 'GET') {
      return send(200, listWooPedidos());
    }
    const pedDetMatch = pathname.match(/^\/api\/woo\/pedidos\/(\d+)$/);
    if (pedDetMatch && req.method === 'GET') {
      const det = getWooPedidoDetalle(Number(pedDetMatch[1]));
      return det ? send(200, det) : send(404, { error: 'Pedido no encontrado' });
    }
    const pedEstMatch = pathname.match(/^\/api\/woo\/pedidos\/(\d+)\/estado$/);
    if (pedEstMatch && req.method === 'PUT') {
      const b = await parseBody(req);
      return send(200, await updateWooPedidoEstado(Number(pedEstMatch[1]), b?.status, { sync_woo: Boolean(b?.sync_woo) }, user));
    }
    const pedNotesMatch = pathname.match(/^\/api\/woo\/pedidos\/(\d+)\/notes$/);
    if (pedNotesMatch && req.method === 'GET') {
      return send(200, await getWooPedidoNotes(Number(pedNotesMatch[1])));
    }
    if (pedNotesMatch && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await addWooPedidoNote(Number(pedNotesMatch[1]), b || {}, user));
    }
    if (pathname === '/api/woo/pedidos/mock' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, importarPedidosMock(b?.pedidos || b || [], user));
    }
    if (pathname === '/api/woo/pedidos/mock/clear' && req.method === 'POST') {
      return send(200, limpiarPedidosMock());
    }
    if (pathname === '/api/woo/pedidos/reprocesar-errores' && req.method === 'POST') {
      return send(200, reprocesarPedidosErrorWoo(user));
    }
    if (pathname === '/api/woo/productos' && req.method === 'GET') {
      return send(200, listWooProductos());
    }
    if (pathname === '/api/woo/clientes' && req.method === 'GET') {
      return send(200, listWooClientes());
    }
    if (pathname === '/api/woo/cupones' && req.method === 'GET') {
      return send(200, listWooCupones());
    }
    if (pathname === '/api/woo/descuentos' && req.method === 'GET') {
      return send(200, listWooDescuentos());
    }

    if (pathname === '/api/woo/metodos-envio' && req.method === 'GET') {
      return send(200, listWooMetodosEnvio());
    }
    const envioMatch = pathname.match(/^\/api\/woo\/metodos-envio\/(\d+)$/);
    if (envioMatch && req.method === 'PUT') {
      const b = await parseBody(req);
      return send(200, updateWooMetodoEnvio(Number(envioMatch[1]), b, user));
    }

    if (pathname === '/api/woo/metodos-pago' && req.method === 'GET') {
      return send(200, listWooMetodosPago());
    }
    const pagoMatch = pathname.match(/^\/api\/woo\/metodos-pago\/(\d+)$/);
    if (pagoMatch && req.method === 'PUT') {
      const b = await parseBody(req);
      return send(200, updateWooMetodoPago(Number(pagoMatch[1]), b, user));
    }

    if (pathname === '/api/woo/logs' && req.method === 'GET') {
      return send(200, listWooSyncLogs());
    }

    return send(404, { error: 'Endpoint WooCommerce no encontrado' });
  } catch (err) {
    return send(400, { error: err.message || 'Error en operación WooCommerce' });
  }
}
