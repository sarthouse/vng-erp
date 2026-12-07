import * as nominaSvc from '../services/nominaService.js';
import * as lsdSvc from '../services/libroSueldosDigitalService.js';
import { generateNominaPdf } from '../print/nominaPdfService.js';
import { generateRecibosSueldoPdf } from '../print/reciboSueldoPdfService.js';
import { getConfig } from '../../base/services/configService.js';
import { sendPdf, createRouter, orNotFound } from '../../../routes/http.js';

function sendTxtAttachment(res, txt, filename) {
  const buf = Buffer.from(txt, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': buf.length,
  });
  res.end(buf);
}

const recibosPdfHandler = ({ res, params, query, body }) => {
  const det = orNotFound(nominaSvc.getLiquidacionById(Number(params.id)), 'Liquidación no encontrada');
  const emp = getConfig()?.empresa || {};
  const p = nominaSvc.getParametrosPrevisionales();
  const reciboId = query.get('recibo_id') || body?.recibo_id || null;
  sendPdf(res, generateRecibosSueldoPdf(det, emp, { reciboId, params: p }), `Recibos_Sueldo_${det.liquidacion.periodo || params.id}.pdf`);
};

const nominaPdfHandler = ({ res, params }) => {
  const det = orNotFound(nominaSvc.getLiquidacionById(Number(params.id)), 'Liquidación no encontrada');
  const emp = getConfig()?.empresa || {};
  sendPdf(res, generateNominaPdf({ ...det, items: det.recibos }, emp), `Liquidacion_Sueldos_${det.liquidacion.periodo || params.id}.pdf`);
};

const router = createRouter()
  .get('/api/nomina/parametros', () => nominaSvc.getParametrosPrevisionales())
  .put('/api/nomina/parametros', ({ body }) => nominaSvc.updateParametrosPrevisionales(body))

  .get('/api/nomina/conceptos', ({ query }) => nominaSvc.listConceptos({ soloActivos: query.get('activos') === '1' }))
  .post('/api/nomina/conceptos', ({ body, user }) => ({ id: nominaSvc.createConcepto(body, user) }))
  .put('/api/nomina/conceptos/:id', ({ params, body, user }) => { orNotFound(nominaSvc.updateConcepto(Number(params.id), body, user), 'Concepto no encontrado'); return { ok: true }; })
  .del('/api/nomina/conceptos/:id', ({ params }) => { orNotFound(nominaSvc.deleteConcepto(Number(params.id)), 'Concepto no encontrado'); return { ok: true }; })

  .get('/api/nomina/lsd/conceptos.txt', ({ res }) => { sendTxtAttachment(res, lsdSvc.exportarConceptosLsdTxt(), 'ARCA_LSD_Conceptos.txt'); })

  .get('/api/nomina/empleados', ({ query }) => nominaSvc.listEmpleados({ soloActivos: query.get('activos') === '1' }))
  .post('/api/nomina/empleados', ({ body, user }) => ({ id: nominaSvc.createEmpleado(body, user) }))
  .get('/api/nomina/empleados/:id', ({ params }) => orNotFound(nominaSvc.getEmpleadoDetalle(Number(params.id)), 'Empleado no encontrado'))
  .put('/api/nomina/empleados/:id', ({ params, body, user }) => { orNotFound(nominaSvc.updateEmpleado(Number(params.id), body, user), 'Empleado no encontrado'); return { ok: true }; })
  .del('/api/nomina/empleados/:id', ({ params }) => { orNotFound(nominaSvc.deleteEmpleado(Number(params.id)), 'Empleado no encontrado'); return { ok: true }; })

  .post('/api/nomina/licencias/:id/estado', ({ params, body, user }) => {
    orNotFound(nominaSvc.cambiarEstadoLicencia(Number(params.id), body.estado, user), 'Licencia no encontrada');
    return { ok: true };
  }, { status: 200 })
  .put('/api/nomina/licencias/:id', ({ params, body, user }) => { orNotFound(nominaSvc.updateLicencia(Number(params.id), body, user), 'Licencia no encontrada'); return { ok: true }; })
  .del('/api/nomina/licencias/:id', ({ params }) => { orNotFound(nominaSvc.deleteLicencia(Number(params.id)), 'Licencia no encontrada'); return { ok: true }; })
  .get('/api/nomina/licencias', ({ query }) => nominaSvc.listLicencias({
    empleado_id: query.get('empleado_id') ? Number(query.get('empleado_id')) : undefined,
    periodo: query.get('periodo') || undefined,
    tipo: query.get('tipo') || undefined,
    estado: query.get('estado') || undefined,
  }))
  .post('/api/nomina/licencias', ({ body, user }) => ({ id: nominaSvc.createLicencia(body, user) }))
  .get('/api/nomina/calendario-ausencias', ({ query }) => nominaSvc.getCalendarioAusencias({ mes: query.get('mes') || undefined }))

  .post('/api/nomina/contratos/:id/estado', ({ params, body, user }) => nominaSvc.cambiarEstadoContrato(Number(params.id), body.estado, user), { status: 200 })
  .get('/api/nomina/contratos', ({ query }) => nominaSvc.listContratos({
    empleado_id: query.get('empleado_id') ? Number(query.get('empleado_id')) : undefined,
    estado: query.get('estado') || undefined,
  }))
  .post('/api/nomina/contratos', ({ body, user }) => nominaSvc.createContrato(body, user))

  .get('/api/nomina/feriados', ({ query }) => nominaSvc.listFeriados({
    anio: query.get('anio') ? Number(query.get('anio')) : undefined,
    soloActivos: query.get('activos') === '1',
  }))
  .post('/api/nomina/feriados', ({ body, user }) => nominaSvc.createFeriado(body, user))
  .del('/api/nomina/feriados/:id', ({ params }) => { orNotFound(nominaSvc.deleteFeriado(Number(params.id)), 'Feriado no encontrado'); return { ok: true }; })

  .post('/api/nomina/asignaciones-licencia/generar-vacaciones', ({ body, user }) =>
    nominaSvc.generarAsignacionesVacacionesAnuales(body?.anio || new Date().getFullYear(), user), { status: 200 })
  .get('/api/nomina/asignaciones-licencia', ({ query }) => nominaSvc.listAsignacionesLicencia({
    empleado_id: query.get('empleado_id') ? Number(query.get('empleado_id')) : undefined,
    anio: query.get('anio') ? Number(query.get('anio')) : undefined,
  }))
  .post('/api/nomina/asignaciones-licencia', ({ body, user }) => nominaSvc.saveAsignacionLicencia(body, user))

  .get('/api/nomina/entradas-trabajo', ({ query }) => nominaSvc.listEntradasTrabajo({
    empleado_id: query.get('empleado_id') ? Number(query.get('empleado_id')) : undefined,
    periodo: query.get('periodo') || undefined,
    estado: query.get('estado') || undefined,
  }))
  .post('/api/nomina/entradas-trabajo', ({ body, user }) => nominaSvc.createEntradaTrabajo(body, user))
  .del('/api/nomina/entradas-trabajo/:id', ({ params }) => { orNotFound(nominaSvc.deleteEntradaTrabajo(Number(params.id)), 'Entrada de trabajo no encontrada'); return { ok: true }; })

  .post('/api/nomina/recibos/:id/novedades', async ({ params, body, user }) => {
    await nominaSvc.addReciboNovedad(Number(params.id), body, user);
    return { ok: true };
  })
  .put('/api/nomina/recibos/:id', ({ params, body, user }) => { orNotFound(nominaSvc.updateRecibo(Number(params.id), body, user), 'Recibo no encontrado'); return { ok: true }; })
  .put('/api/nomina/recibo-lineas/:id', ({ params, body, user }) => { orNotFound(nominaSvc.updateReciboLinea(Number(params.id), body, user), 'Línea no encontrada'); return { ok: true }; })
  .del('/api/nomina/recibo-lineas/:id', ({ params, user }) => { orNotFound(nominaSvc.deleteReciboLinea(Number(params.id), user), 'Línea no encontrada'); return { ok: true }; })

  .get('/api/nomina/liquidaciones/:id/lsd.txt', ({ res, params }) => {
    sendTxtAttachment(res, lsdSvc.exportarLiquidacionLsdTxt(Number(params.id)), `ARCA_LSD_Liq_${params.id}.txt`);
  })
  .get('/api/nomina/liquidaciones/:id/f931', ({ params }) => {
    try { return lsdSvc.getPapelTrabajoF931(Number(params.id)); }
    catch (e) { e.status = 404; throw e; }
  })
  .get('/api/nomina/liquidaciones/:id/recibos-pdf', recibosPdfHandler)
  .post('/api/nomina/liquidaciones/:id/recibos-pdf', recibosPdfHandler)
  .get('/api/nomina/liquidaciones/:id/pdf', nominaPdfHandler)
  .post('/api/nomina/liquidaciones/:id/pdf', nominaPdfHandler)
  .post('/api/nomina/liquidaciones/:id/confirmar', ({ params, user }) => { orNotFound(nominaSvc.confirmarLiquidacion(Number(params.id), user), 'Liquidación no encontrada'); return { ok: true }; }, { status: 200 })
  .post('/api/nomina/liquidaciones/:id/anular', ({ params, user }) => { orNotFound(nominaSvc.anularLiquidacion(Number(params.id), user), 'Liquidación no encontrada'); return { ok: true }; }, { status: 200 })
  .get('/api/nomina/liquidaciones/:id', ({ params }) => orNotFound(nominaSvc.getLiquidacionById(Number(params.id)), 'Liquidación no encontrada'))
  .del('/api/nomina/liquidaciones/:id', ({ params }) => { orNotFound(nominaSvc.deleteLiquidacion(Number(params.id)), 'Liquidación no encontrada'); return { ok: true }; })
  .get('/api/nomina/liquidaciones', () => nominaSvc.listLiquidaciones())
  .post('/api/nomina/liquidaciones', ({ body, user }) => ({ id: nominaSvc.createLiquidacion(body, user) }));

export const handleNominaRoutes = router.handler();
