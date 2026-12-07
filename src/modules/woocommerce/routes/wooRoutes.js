import { json, createRouter, orNotFound } from '../../../routes/http.js';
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

const router = createRouter()
  .get('/api/woo/tiendas', () => listWooTiendas())
  .post('/api/woo/tiendas', ({ body, user }) => saveWooConfig({ ...body, crear_tienda: true }, user))
  .del('/api/woo/tiendas/:id', ({ params, user }) => deleteWooTienda(Number(params.id), user))
  .get('/api/woo/config', ({ query }) => getWooConfig({ unmask: false, tienda_id: Number(query.get('tienda_id')) || null }))
  .put('/api/woo/config', ({ body, user }) => saveWooConfig(body, user))
  .post('/api/woo/config/test', () => testWooConnection(), { status: 200 })

  .post('/api/woo/sync/pedidos', ({ body, user }) =>
    body?.polling ? runWooPollingCycleForCurrentDb({ force: true }) : importarPedidos(body || {}, user), { status: 200 })
  .post('/api/woo/sync/clientes', ({ body, user }) => importarClientes(body || {}, user), { status: 200 })
  .post('/api/woo/sync/productos', ({ body, user }) => importarProductos(body || {}, user), { status: 200 })
  .post('/api/woo/sync/stock', ({ body, user }) => syncStockWoo(body?.producto_ids || null, user), { status: 200 })
  .post('/api/woo/sync/precios', ({ body, user }) => syncPreciosWoo(body?.producto_ids || null, user), { status: 200 })
  .post('/api/woo/sync/cupones', ({ body, user }) => importarCupones(body || {}, user), { status: 200 })
  .post('/api/woo/sync/metodos-envio', ({ user }) => importarMetodosEnvio(user), { status: 200 })
  .post('/api/woo/sync/metodos-pago', ({ user }) => importarMetodosPago(user), { status: 200 })

  .post('/api/woo/productos/importar-erp-masivo', ({ body, user }) => importarProductosDesdeWooMasivo(body?.ids || null, user), { status: 200 })
  .post('/api/woo/productos/sincronizar-masivo', ({ body, user }) => sincronizarProductosMasivo(body || {}, user), { status: 200 })
  .post('/api/woo/productos/:id/importar-erp', ({ params, user }) => importarProductoDesdeWoo(Number(params.id), user), { status: 200 })
  .post('/api/woo/productos/:id/sincronizar', ({ params, user }) => sincronizarProductosMasivo({ producto_ids: [Number(params.id)] }, user), { status: 200 })
  .post('/api/woo/productos/:id/exportar', ({ params, user }) => exportarProductoAWoo(Number(params.id), user), { status: 200 })
  .put('/api/woo/productos/:id/vincular', ({ params, body, user }) => vincularProductoWoo(Number(params.id), Number(body?.producto_id), user))
  .del('/api/woo/productos/:id/vincular', ({ params, user }) => desvincularProductoWoo(Number(params.id), user))
  .get('/api/woo/productos/:id', ({ params }) => orNotFound(getWooProductoDetalle(Number(params.id)), 'Producto WooCommerce no encontrado'))
  .get('/api/woo/productos', () => listWooProductos())

  .get('/api/woo/analytics', ({ query }) => getWooAnalytics({
    desde: query.get('desde') || '',
    hasta: query.get('hasta') || '',
    incluir_mock: query.get('incluir_mock') === '1',
  }))

  .post('/api/woo/pedidos/mock/clear', () => limpiarPedidosMock(), { status: 200 })
  .post('/api/woo/pedidos/mock', ({ body, user }) => importarPedidosMock(body?.pedidos || body || [], user), { status: 200 })
  .post('/api/woo/pedidos/reprocesar-errores', ({ user }) => reprocesarPedidosErrorWoo(user), { status: 200 })
  .put('/api/woo/pedidos/:id/estado', ({ params, body, user }) => updateWooPedidoEstado(Number(params.id), body?.status, { sync_woo: Boolean(body?.sync_woo) }, user))
  .get('/api/woo/pedidos/:id/notes', ({ params }) => getWooPedidoNotes(Number(params.id)))
  .post('/api/woo/pedidos/:id/notes', ({ params, body, user }) => addWooPedidoNote(Number(params.id), body || {}, user), { status: 200 })
  .get('/api/woo/pedidos/:id', ({ params }) => orNotFound(getWooPedidoDetalle(Number(params.id)), 'Pedido no encontrado'))
  .get('/api/woo/pedidos', () => listWooPedidos())

  .get('/api/woo/clientes', () => listWooClientes())
  .get('/api/woo/cupones', () => listWooCupones())
  .get('/api/woo/descuentos', () => listWooDescuentos())
  .get('/api/woo/metodos-envio', () => listWooMetodosEnvio())
  .put('/api/woo/metodos-envio/:id', ({ params, body, user }) => updateWooMetodoEnvio(Number(params.id), body, user))
  .get('/api/woo/metodos-pago', () => listWooMetodosPago())
  .put('/api/woo/metodos-pago/:id', ({ params, body, user }) => updateWooMetodoPago(Number(params.id), body, user))
  .get('/api/woo/logs', () => listWooSyncLogs());

const dispatch = router.handler();

export async function handleWooRoutes(req, res, pathname, user) {
  if (!pathname.startsWith('/api/woo')) return false;
  if (await dispatch(req, res, pathname, user)) return true;
  json(res, 404, { error: 'Endpoint WooCommerce no encontrado' });
  return true;
}
