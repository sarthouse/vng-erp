import { json, parseBody } from '../../../routes/http.js';
import { LENGUAJES_IMPRESION } from '../../../core/stateMachine.js';
import {
  listEtiquetaPlantillas,
  getEtiquetaPlantillaById,
  saveEtiquetaPlantilla,
  deleteEtiquetaPlantilla,
  generarEtiquetas,
  getDefaultBtwTemplate,
  getPresetLabelTemplates,
} from '../services/labelService.js';

export async function handleLabelRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/etiquetas')) return false;

  const send = (status, data) => {
    json(res, status, data);
    return true;
  };

  try {
    const urlObj = new URL(req.url, 'http://localhost');

    if (pathname === '/api/etiquetas/plantillas' && req.method === 'GET') {
      const entidad = urlObj.searchParams.get('entidad') || null;
      const incluirInactivas = urlObj.searchParams.get('incluir_inactivas') === '1';
      return send(200, {
        plantillas: listEtiquetaPlantillas({ entidad, incluir_inactivas: incluirInactivas }),
        default_btw: getDefaultBtwTemplate(entidad || 'producto'),
        presets: getPresetLabelTemplates(),
      });
    }

    if (pathname === '/api/etiquetas/plantillas' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(201, saveEtiquetaPlantilla(b, user));
    }

    const tplMatch = pathname.match(/^\/api\/etiquetas\/plantillas\/(\d+)$/);
    if (tplMatch) {
      const tplId = Number(tplMatch[1]);
      if (req.method === 'GET') {
        const row = getEtiquetaPlantillaById(tplId);
        if (!row) return send(404, { error: 'Plantilla no encontrada' });
        return send(200, row);
      }
      if (req.method === 'PUT') {
        const b = await parseBody(req);
        return send(200, saveEtiquetaPlantilla({ ...b, id: tplId }, user));
      }
      if (req.method === 'DELETE') {
        return send(200, deleteEtiquetaPlantilla(tplId, user));
      }
    }

    if (pathname === '/api/etiquetas/generar' && req.method === 'POST') {
      const b = await parseBody(req);
      const result = generarEtiquetas(b);
      if (result.lenguaje === LENGUAJES_IMPRESION.PDF) {
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline; filename="etiquetas.pdf"',
          'Content-Length': result.output.length,
          'Cache-Control': 'no-store',
        });
        res.end(result.output);
        return true;
      }
      return send(200, result);
    }

    return send(404, { error: 'Endpoint de etiquetas no encontrado' });
  } catch (err) {
    return send(err.status || 400, { error: err.message });
  }
}
