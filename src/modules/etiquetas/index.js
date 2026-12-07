export { ETIQUETAS_MODELS } from './models.js';
export * as labelSvc from './services/labelService.js';
export * as printSpoolSvc from './services/printSpoolService.js';
export * as labelExporters from './print/labelExporters.js';
export * as printerAdapters from './print/printerAdapters.js';

import { handleLabelRoutes } from './routes/labelRoutes.js';
import { handleSpoolRoutes } from './routes/spoolRoutes.js';

export const routeHandlers = [handleLabelRoutes, handleSpoolRoutes];
