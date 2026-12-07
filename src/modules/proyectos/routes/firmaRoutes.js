import { json, parseBody } from '../../../routes/http.js';
import { defaultFirmaElectronicaService } from '../services/firmaService.js';

function getClientMeta(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  const ip = (Array.isArray(fwd) ? fwd[0] : String(fwd || '')).split(',')[0].trim()
    || req.socket?.remoteAddress
    || '';
  const user_agent = String(req.headers?.['user-agent'] || '');
  return { ip, user_agent };
}

/** Portal público de firma por token (`/api/firmas/public/:token`, sin sesión). */
export async function handlePublicFirmaRoutes(req, res, pathname) {
  const m = pathname.match(/^\/api\/firmas\/public\/([a-f0-9]{16,128})$/i);
  if (!m) return false;
  const svc = defaultFirmaElectronicaService;
  try {
    if (req.method === 'GET') {
      json(res, 200, svc.getResumenPorToken(m[1]));
      return true;
    }
    if (req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 201, svc.firmarConToken(m[1], b, getClientMeta(req)));
      return true;
    }
  } catch (e) {
    json(res, e.status || 400, { error: e.message });
    return true;
  }
  return false;
}

/** Rutas autenticadas de firma electrónica (`/api/firmas/*`). */
export async function handleFirmaRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/firmas') || pathname.startsWith('/api/firmas/public/')) return false;
  const svc = defaultFirmaElectronicaService;
  try {
    if (pathname === '/api/firmas/interna' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 201, svc.firmarInterno(b, user, getClientMeta(req)));
      return true;
    }
    if (pathname === '/api/firmas/enlace' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 201, svc.crearEnlaceExterno(b, user));
      return true;
    }
    const listM = pathname.match(/^\/api\/firmas\/([a-z_]+)\/(\d+)$/);
    if (listM && req.method === 'GET') {
      json(res, 200, svc.listarFirmas(listM[1], Number(listM[2])));
      return true;
    }
  } catch (e) {
    json(res, e.status || 400, { error: e.message });
    return true;
  }
  return false;
}
