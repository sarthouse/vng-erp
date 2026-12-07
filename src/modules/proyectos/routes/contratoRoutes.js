import { json, parseBody } from '../../../routes/http.js';
import {
  defaultCarpetaExpedienteService,
  defaultDocumentAssemblerService,
  defaultContratoService,
} from '../services/contratoService.js';
import { defaultFirmaElectronicaService } from '../services/firmaService.js';
import { defaultProyectoInformePdfService } from '../print/proyectoInformePdfService.js';
import { getEmpresaConfig } from '../../base/services/configService.js';

export async function handleContratoRoutes(req, res, pathname, user = null) {
  const prefixes = ['/api/carpetas', '/api/clausulas', '/api/plantillas-doc', '/api/contratos'];
  if (!prefixes.some((p) => pathname.startsWith(p))) return false;
  const qs = new URL(req.url, 'http://localhost').searchParams;
  const carpetas = defaultCarpetaExpedienteService;
  const assembler = defaultDocumentAssemblerService;
  const contratos = defaultContratoService;

  try {
    // ---- Carpetas y Expedientes ----
    if (pathname === '/api/carpetas' && req.method === 'GET') {
      json(res, 200, carpetas.listCarpetas({
        tipo: qs.get('tipo') || '', estado: qs.get('estado') || '',
        proyecto_id: qs.get('proyecto_id') || '', q: qs.get('q') || '',
      }));
      return true;
    }
    if (pathname === '/api/carpetas' && req.method === 'POST') {
      json(res, 201, { id: carpetas.createCarpeta(await parseBody(req), user) });
      return true;
    }
    const carpContM = pathname.match(/^\/api\/carpetas\/(\d+)\/contenido$/);
    if (carpContM && req.method === 'GET') {
      const data = carpetas.getContenido(Number(carpContM[1]));
      if (!data) { json(res, 404, { error: 'Carpeta/expediente no encontrado' }); return true; }
      json(res, 200, data);
      return true;
    }
    const carpM = pathname.match(/^\/api\/carpetas\/(\d+)$/);
    if (carpM && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!carpetas.updateCarpeta(Number(carpM[1]), await parseBody(req), user)) { json(res, 404, { error: 'No encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (carpM && req.method === 'DELETE') {
      if (!carpetas.deleteCarpeta(Number(carpM[1]))) { json(res, 404, { error: 'No encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }

    // ---- Cláusulas ----
    if (pathname === '/api/clausulas' && req.method === 'GET') {
      json(res, 200, assembler.listClausulas({ categoria: qs.get('categoria') || '' }));
      return true;
    }
    if (pathname === '/api/clausulas' && req.method === 'POST') {
      json(res, 201, { id: assembler.createClausula(await parseBody(req), user) });
      return true;
    }
    const clM = pathname.match(/^\/api\/clausulas\/(\d+)$/);
    if (clM && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!assembler.updateClausula(Number(clM[1]), await parseBody(req), user)) { json(res, 404, { error: 'Cláusula no encontrada' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (clM && req.method === 'DELETE') {
      if (!assembler.deleteClausula(Number(clM[1]))) { json(res, 404, { error: 'Cláusula no encontrada' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }

    // ---- Plantillas y Ensamblado ----
    if (pathname === '/api/plantillas-doc' && req.method === 'GET') {
      json(res, 200, assembler.listPlantillas());
      return true;
    }
    if (pathname === '/api/plantillas-doc' && req.method === 'POST') {
      json(res, 201, { id: assembler.createPlantilla(await parseBody(req), user) });
      return true;
    }
    if (pathname === '/api/plantillas-doc/ensamblar' && req.method === 'POST') {
      json(res, 200, { html: assembler.ensamblarHtml(await parseBody(req)) });
      return true;
    }
    const plM = pathname.match(/^\/api\/plantillas-doc\/(\d+)$/);
    if (plM && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!assembler.updatePlantilla(Number(plM[1]), await parseBody(req), user)) { json(res, 404, { error: 'Plantilla no encontrada' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (plM && req.method === 'DELETE') {
      if (!assembler.deletePlantilla(Number(plM[1]))) { json(res, 404, { error: 'Plantilla no encontrada' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }

    // ---- Contratos ----
    if (pathname === '/api/contratos/alertas-vencimiento' && req.method === 'POST') {
      json(res, 200, { alertas: contratos.detectarAlertasVencimiento(user) });
      return true;
    }
    if (pathname === '/api/contratos' && req.method === 'GET') {
      json(res, 200, contratos.listContratos({
        estado: qs.get('estado') || '', tipo: qs.get('tipo') || '',
        carpeta_id: qs.get('carpeta_id') || '', contacto_id: qs.get('contacto_id') || '',
        q: qs.get('q') || '',
      }));
      return true;
    }
    if (pathname === '/api/contratos' && req.method === 'POST') {
      json(res, 201, { id: contratos.createContrato(await parseBody(req), user) });
      return true;
    }
    const ctrPdf = pathname.match(/^\/api\/contratos\/(\d+)\/pdf$/);
    if (ctrPdf && req.method === 'GET') {
      const ctr = contratos.getContrato(Number(ctrPdf[1]));
      if (!ctr) { json(res, 404, { error: 'Contrato no encontrado' }); return true; }
      const firmas = defaultFirmaElectronicaService.listarFirmas('contrato', ctr.id);
      const pdfBuf = defaultProyectoInformePdfService.render({
        titulo: `${ctr.numero} · ${ctr.titulo}`,
        tipo: 'articulo',
        estado: ctr.estado,
        periodo_desde: ctr.fecha_inicio,
        periodo_hasta: ctr.fecha_fin,
        contenido_html: ctr.documento_html,
        firmas,
      }, getEmpresaConfig());
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="contrato-${ctr.numero}.pdf"`,
        'Content-Length': pdfBuf.length,
      });
      res.end(pdfBuf);
      return true;
    }
    const ctrFact = pathname.match(/^\/api\/contratos\/(\d+)\/facturar$/);
    if (ctrFact && req.method === 'POST') {
      json(res, 201, contratos.facturarContrato(Number(ctrFact[1]), await parseBody(req), user));
      return true;
    }
    const ctrM = pathname.match(/^\/api\/contratos\/(\d+)$/);
    if (ctrM && req.method === 'GET') {
      const row = contratos.getContrato(Number(ctrM[1]));
      if (!row) { json(res, 404, { error: 'Contrato no encontrado' }); return true; }
      json(res, 200, row);
      return true;
    }
    if (ctrM && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!contratos.updateContrato(Number(ctrM[1]), await parseBody(req), user)) { json(res, 404, { error: 'Contrato no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (ctrM && req.method === 'DELETE') {
      if (!contratos.deleteContrato(Number(ctrM[1]))) { json(res, 404, { error: 'Contrato no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
  } catch (e) {
    json(res, e.status || 400, { error: e.message });
    return true;
  }
  return false;
}
