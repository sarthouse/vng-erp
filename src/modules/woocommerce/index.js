export { WOO_MODELS } from './models.js';
export * from './services/wooService.js';

import { handleWooRoutes } from './routes/wooRoutes.js';

export const routeHandlers = [handleWooRoutes];
