export { RRHH_MODELS } from './models.js';
export * as libroSueldosDigitalSvc from './services/libroSueldosDigitalService.js';
export * as nominaSvc from './services/nominaService.js';
export { generateNominaPdf } from './print/nominaPdfService.js';
export { generateRecibosSueldoPdf } from './print/reciboSueldoPdfService.js';

import { handleNominaRoutes } from './routes/nominaRoutes.js';

export const routeHandlers = [handleNominaRoutes];
