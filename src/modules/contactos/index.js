export { CONTACTOS_MODELS } from './models.js';
export * from './services/contactoService.js';

import { handleContactosRoutes } from './routes/contactosRoutes.js';

export const routeHandlers = [handleContactosRoutes];
