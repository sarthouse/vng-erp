export { POS_MODELS } from './models.js';
export * from './services/posService.js';

import { handlePosRoutes } from './routes/posRoutes.js';

export const routeHandlers = [handlePosRoutes];
