export { MRP_MODELS } from './models.js';
export * as curvaSvc from './services/curvaService.js';
export * as pedidoSvc from './services/pedidoService.js';
export * as presupuestoSvc from './services/presupuestoService.js';
export * as produccionSvc from './services/produccionService.js';
export * as recetaSvc from './services/recetaService.js';
export { generateOrdenPdf } from './print/ordenPdfService.js';
export { generatePresupuestoPdf } from './print/presupuestoPdfService.js';
export { buildRecetaFichaPdf } from './print/recetaPdfService.js';

import { handleProduccionRoutes } from './routes/produccionRoutes.js';

export const routeHandlers = [handleProduccionRoutes];
