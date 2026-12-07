import { json, parseBody } from '../../../routes/http.js';
import {
  listImpresoras,
  saveImpresora,
  deleteImpresora,
  detectarImpresorasSistema,
  listPrintJobs,
  reintentarPrintJob,
  cancelarPrintJob,
  imprimirEtiquetasSpool,
  imprimirTicketVentaSpool,
  testImpresoraSpool,
} from '../services/printSpoolService.js';

export async function handleSpoolRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/spool')) return false;

  const send = (status, data) => {
    json(res, status, data);
    return true;
  };

  try {
    const urlObj = new URL(req.url, 'http://localhost');

    if (pathname === '/api/spool/impresoras/sistema' && req.method === 'GET') {
      return send(200, await detectarImpresorasSistema());
    }

    if (pathname === '/api/spool/impresoras' && req.method === 'GET') {
      const rol = urlObj.searchParams.get('rol') || null;
      const incluirInactivas = urlObj.searchParams.get('incluir_inactivas') === '1';
      return send(200, listImpresoras({ rol, incluir_inactivas: incluirInactivas }));
    }

    if (pathname === '/api/spool/impresoras' && req.method === 'POST') {
      const b = await parseBody(req);
      return send(201, saveImpresora(b, user));
    }

    const impMatch = pathname.match(/^\/api\/spool\/impresoras\/(\d+)$/);
    if (impMatch) {
      const id = Number(impMatch[1]);
      if (req.method === 'PUT') {
        const b = await parseBody(req);
        return send(200, saveImpresora({ ...b, id }, user));
      }
      if (req.method === 'DELETE') {
        return send(200, deleteImpresora(id, user));
      }
    }

    const testMatch = pathname.match(/^\/api\/spool\/impresoras\/(\d+)\/test$/);
    if (testMatch && req.method === 'POST') {
      return send(200, await testImpresoraSpool(Number(testMatch[1]), user));
    }

    if (pathname === '/api/spool/jobs' && req.method === 'GET') {
      return send(200, listPrintJobs({
        estado: urlObj.searchParams.get('estado') || null,
        impresora_id: Number(urlObj.searchParams.get('impresora_id')) || null,
        limit: Number(urlObj.searchParams.get('limit')) || 50,
      }));
    }

    const retryMatch = pathname.match(/^\/api\/spool\/jobs\/(\d+)\/reintentar$/);
    if (retryMatch && req.method === 'POST') {
      return send(200, await reintentarPrintJob(Number(retryMatch[1]), user));
    }

    const cancelMatch = pathname.match(/^\/api\/spool\/jobs\/(\d+)\/cancelar$/);
    if (cancelMatch && req.method === 'POST') {
      return send(200, cancelarPrintJob(Number(cancelMatch[1]), user));
    }

    if (pathname === '/api/spool/imprimir-etiquetas' && req.method === 'POST') {
      const b = await parseBody(req);
      const resSpool = await imprimirEtiquetasSpool(b, user);
      if (resSpool.pdf_buffer) {
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline; filename="etiquetas.pdf"',
          'Content-Length': resSpool.pdf_buffer.length,
          'Cache-Control': 'no-store',
        });
        res.end(resSpool.pdf_buffer);
        return true;
      }
      return send(200, resSpool);
    }

    const ticketMatch = pathname.match(/^\/api\/spool\/imprimir-ticket\/(\d+)$/);
    if (ticketMatch && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      const resSpool = await imprimirTicketVentaSpool(Number(ticketMatch[1]), b, user);
      if (resSpool.pdf_buffer && (!resSpool.transport || resSpool.transport.mode === 'browser')) {
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="ticket_${ticketMatch[1]}.pdf"`,
          'Content-Length': resSpool.pdf_buffer.length,
          'Cache-Control': 'no-store',
        });
        res.end(resSpool.pdf_buffer);
        return true;
      }
      return send(200, { ...resSpool, pdf_buffer: undefined });
    }

    return send(404, { error: 'Endpoint de spool no encontrado' });
  } catch (err) {
    return send(err.status || 400, { error: err.message });
  }
}
