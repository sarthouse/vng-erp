import { json, parseBody } from '../../../routes/http.js';
import {
  getContextoPos,
  listSesionesPos,
  getResumenSesionPos,
  abrirSesionPos,
  registrarMovimientoCajaPos,
  cerrarSesionPos,
  buscarProductosPos,
  procesarVentaPos,
} from '../services/posService.js';

export async function handlePosRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/pos')) return false;

  const send = (status, data) => {
    json(res, status, data);
    return true;
  };

  try {
    const urlObj = new URL(req.url, 'http://localhost');

    if (pathname === '/api/pos/contexto' && req.method === 'GET') {
      return send(200, getContextoPos(user));
    }

    if (pathname === '/api/pos/productos' && req.method === 'GET') {
      return send(200, buscarProductosPos({
        q: urlObj.searchParams.get('q') || '',
        lista_precio_id: Number(urlObj.searchParams.get('lista_precio_id')) || null,
        ubicacion_id: Number(urlObj.searchParams.get('ubicacion_id')) || null,
        limit: Number(urlObj.searchParams.get('limit')) || 30,
      }));
    }

    if (pathname === '/api/pos/sesiones' && req.method === 'GET') {
      return send(200, listSesionesPos({ limit: Number(urlObj.searchParams.get('limit')) || 30 }));
    }

    if (pathname === '/api/pos/sesiones/abrir' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(201, abrirSesionPos(b, user));
    }

    const sesionMatch = pathname.match(/^\/api\/pos\/sesiones\/(\d+)$/);
    if (sesionMatch && req.method === 'GET') {
      return send(200, getResumenSesionPos(Number(sesionMatch[1])));
    }

    const movMatch = pathname.match(/^\/api\/pos\/sesiones\/(\d+)\/movimientos$/);
    if (movMatch && req.method === 'POST') {
      const b = await parseBody(req);
      return send(201, registrarMovimientoCajaPos(Number(movMatch[1]), b, user));
    }

    const closeMatch = pathname.match(/^\/api\/pos\/sesiones\/(\d+)\/cerrar$/);
    if (closeMatch && req.method === 'POST') {
      const b = await parseBody(req);
      return send(200, cerrarSesionPos(Number(closeMatch[1]), b, user));
    }

    if (pathname === '/api/pos/ventas' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(201, await procesarVentaPos(b, user));
    }

    return send(404, { error: 'Endpoint POS no encontrado' });
  } catch (err) {
    return send(err.status || 400, { error: err.message });
  }
}
