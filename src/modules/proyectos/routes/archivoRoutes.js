import { json, parseBody } from '../../../routes/http.js';
import { defaultArchivoGestionService } from '../services/archivoService.js';

export async function handleArchivoRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/archivos')) return false;
  const qs = new URL(req.url, 'http://localhost').searchParams;
  const svc = defaultArchivoGestionService;

  try {
    if (pathname === '/api/archivos' && req.method === 'GET') {
      json(res, 200, svc.listAllAdjuntos({
        categoria: qs.get('categoria') || '',
        entidad_tipo: qs.get('entidad_tipo') || '',
        q: qs.get('q') || '',
      }));
      return true;
    }
    const inspM = pathname.match(/^\/api\/archivos\/(\d+)\/inspect$/);
    if (inspM && req.method === 'GET') {
      json(res, 200, svc.inspectAdjuntoPdf(Number(inspM[1])));
      return true;
    }
    if (pathname === '/api/archivos/pdf/merge' && req.method === 'POST') {
      json(res, 201, svc.mergeAdjuntosPdf(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/archivos/pdf/split' && req.method === 'POST') {
      json(res, 201, svc.splitAdjuntoPdf(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/archivos/pdf/annotate' && req.method === 'POST') {
      json(res, 201, svc.annotateAdjuntoPdf(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/archivos/pdf/fill-form' && req.method === 'POST') {
      json(res, 201, svc.fillAdjuntoPdfForm(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/archivos/pdf/create' && req.method === 'POST') {
      json(res, 201, svc.createPdfFromText(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/archivos/pdf/create-form' && req.method === 'POST') {
      json(res, 201, svc.createAcroFormPdfAdjunto(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/archivos/pdf/convert' && req.method === 'POST') {
      json(res, 201, svc.convertToPdfAdjunto(await parseBody(req, 20e6), user));
      return true;
    }
  } catch (e) {
    json(res, e.status || 400, { error: e.message });
    return true;
  }
  return false;
}
