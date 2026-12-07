import { createRouter, sendPdf } from '../../../routes/http.js';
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

const router = createRouter();

router.get('/api/spool/impresoras/sistema', () => detectarImpresorasSistema());
router.get('/api/spool/impresoras', ({ query }) => listImpresoras({
  rol: query.get('rol') || null,
  incluir_inactivas: query.get('incluir_inactivas') === '1',
}));
router.post('/api/spool/impresoras', ({ body, user }) => saveImpresora(body, user));
router.put('/api/spool/impresoras/:id', ({ params, body, user }) => saveImpresora({ ...body, id: Number(params.id) }, user));
router.del('/api/spool/impresoras/:id', ({ params, user }) => deleteImpresora(Number(params.id), user));
router.post('/api/spool/impresoras/:id/test', ({ params, user }) => testImpresoraSpool(Number(params.id), user), { status: 200 });

router.get('/api/spool/jobs', ({ query }) => listPrintJobs({
  estado: query.get('estado') || null,
  impresora_id: Number(query.get('impresora_id')) || null,
  limit: Number(query.get('limit')) || 50,
}));
router.post('/api/spool/jobs/:id/reintentar', ({ params, user }) => reintentarPrintJob(Number(params.id), user), { status: 200 });
router.post('/api/spool/jobs/:id/cancelar', ({ params, user }) => cancelarPrintJob(Number(params.id), user), { status: 200 });

router.post('/api/spool/imprimir-etiquetas', async ({ body, user, res }) => {
  const resSpool = await imprimirEtiquetasSpool(body, user);
  if (resSpool.pdf_buffer) { sendPdf(res, resSpool.pdf_buffer, 'etiquetas.pdf'); return; }
  return resSpool;
}, { status: 200 });

router.post('/api/spool/imprimir-ticket/:id', async ({ params, body, user, res }) => {
  const resSpool = await imprimirTicketVentaSpool(Number(params.id), body || {}, user);
  if (resSpool.pdf_buffer && (!resSpool.transport || resSpool.transport.mode === 'browser')) {
    sendPdf(res, resSpool.pdf_buffer, `ticket_${params.id}.pdf`);
    return;
  }
  return { ...resSpool, pdf_buffer: undefined };
}, { status: 200 });

export const handleSpoolRoutes = router.handler();
