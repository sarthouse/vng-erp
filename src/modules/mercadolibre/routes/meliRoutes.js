import { json, parseBody } from '../../../routes/http.js';
import { requirePasswordConfirmation } from '../../../middlewares/security.js';
import {
  getMeliConfig,
  saveMeliConfig,
  listMeliTiendas,
  deleteMeliTienda,
  getMeliOAuthUrl,
  exchangeMeliOAuthCode,
  testMeliConnection,
  importarPublicacionesMeli,
  importarOrdenesMeli,
  runMeliPollingCycleForCurrentDb,
  syncStockPreciosMeli,
  listMeliOrdenes,
  listMeliPublicaciones,
  vincularPublicacionMeli,
  desvincularPublicacionMeli,
  simularCargoVentaMeli,
  listMeliSyncLogs,
} from '../services/meliService.js';

export async function handleMeliRoutes(req, res, pathname, user) {
  if (!pathname.startsWith('/api/meli')) return false;

  const send = (status, data) => {
    json(res, status, data);
    return true;
  };

  try {
    const urlObj = new URL(req.url, 'http://localhost');
    if (pathname === '/api/meli/tiendas' && req.method === 'GET') {
      return send(200, listMeliTiendas());
    }
    if (pathname === '/api/meli/tiendas' && req.method === 'POST') {
      return send(201, saveMeliConfig({ ...(await parseBody(req)), crear_tienda: true }, user));
    }
    if (pathname.startsWith('/api/meli/tiendas/') && req.method === 'DELETE') {
      const tiendaId = Number(pathname.split('/').pop());
      return send(200, deleteMeliTienda(tiendaId, user));
    }
    if (pathname === '/api/meli/config' && req.method === 'GET') {
      const tiendaId = Number(urlObj.searchParams.get('tienda_id')) || null;
      return send(200, getMeliConfig({ unmask: false, tienda_id: tiendaId }));
    }
    if (pathname === '/api/meli/config' && req.method === 'PUT') {
      const b = await parseBody(req);
      if (requirePasswordConfirmation(req, res, user, b, { actionLabel: 'guardar credenciales de Mercado Libre' })) return true;
      return send(200, saveMeliConfig(b, user));
    }
    if (pathname === '/api/meli/config/test' && req.method === 'POST') {
      return send(200, await testMeliConnection());
    }
    if (pathname === '/api/meli/oauth/url' && req.method === 'GET') {
      return send(200, { url: getMeliOAuthUrl() });
    }
    if (pathname === '/api/meli/oauth/exchange' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, await exchangeMeliOAuthCode(b.code, user));
    }
    if (pathname === '/api/meli/oauth/callback' && req.method === 'GET') {
      const qs = new URL(req.url, 'http://localhost').searchParams;
      const code = qs.get('code');
      if (!code) return send(400, { error: 'Falta parámetro code de Mercado Libre' });
      await exchangeMeliOAuthCode(code, user);
      res.writeHead(302, { Location: '/mercadolibre?oauth=ok' });
      res.end();
      return true;
    }

    if (pathname === '/api/meli/ordenes' && req.method === 'GET') {
      return send(200, listMeliOrdenes());
    }
    if (pathname === '/api/meli/publicaciones' && req.method === 'GET') {
      return send(200, listMeliPublicaciones());
    }
    const vincMatch = pathname.match(/^\/api\/meli\/publicaciones\/(\d+)\/vincular$/);
    if (vincMatch && req.method === 'PUT') {
      const b = await parseBody(req);
      return send(200, vincularPublicacionMeli(Number(vincMatch[1]), b.producto_id, user));
    }
    if (vincMatch && req.method === 'DELETE') {
      return send(200, desvincularPublicacionMeli(Number(vincMatch[1]), user));
    }
    const cargoMatch = pathname.match(/^\/api\/meli\/publicaciones\/(\d+)\/cargo$/);
    if (cargoMatch && req.method === 'GET') {
      const price = urlObj.searchParams.get('price');
      return send(200, await simularCargoVentaMeli(Number(cargoMatch[1]), price ? Number(price) : null));
    }
    if (pathname === '/api/meli/logs' && req.method === 'GET') {
      return send(200, listMeliSyncLogs());
    }

    if (pathname === '/api/meli/sync/publicaciones' && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      return send(200, await importarPublicacionesMeli(b, user));
    }
    if (pathname === '/api/meli/sync/ordenes' && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      if (b.polling) {
        return send(200, await runMeliPollingCycleForCurrentDb({ force: true }));
      }
      return send(200, await importarOrdenesMeli(b, user));
    }
    if (pathname === '/api/meli/sync/stock' && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      return send(200, await syncStockPreciosMeli(b.producto_ids || null, { syncStock: true, syncPrice: false }, user));
    }
    if (pathname === '/api/meli/sync/precios' && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      return send(200, await syncStockPreciosMeli(b.producto_ids || null, { syncStock: false, syncPrice: true }, user));
    }

    return send(404, { error: 'Endpoint Mercado Libre no encontrado' });
  } catch (err) {
    return send(err.status || 400, { error: err.message });
  }
}
