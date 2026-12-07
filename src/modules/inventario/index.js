export { INVENTARIO_MODELS } from './models.js';
export * as inventarioSvc from './services/inventarioService.js';
export * as operacionStockSvc from './services/operacionStockService.js';
export * as productoSvc from './services/productoService.js';
export { generateExistenciasPdf } from './print/existenciasPdfService.js';
export { generateRemitoPdf } from './print/remitoPdfService.js';

import { handleInventarioRoutes } from './routes/inventarioRoutes.js';

export const routeHandlers = [handleInventarioRoutes];
