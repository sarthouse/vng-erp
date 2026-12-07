export { MELI_MODELS } from './models.js';
export * from './services/meliService.js';

import { handleMeliRoutes } from './routes/meliRoutes.js';

export const routeHandlers = [handleMeliRoutes];
