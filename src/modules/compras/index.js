export { COMPRAS_MODELS } from './models.js';
export * as compraSvc from './services/compraService.js';
export * as ordenCompraSvc from './services/ordenCompraService.js';

import { handleComprasRoutes } from './routes/comprasRoutes.js';

export const routeHandlers = [handleComprasRoutes];
