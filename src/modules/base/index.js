export { BASE_MODELS } from './models.js';
export * as authSvc from './services/authService.js';
export * as configSvc from './services/configService.js';
export * as customFieldSvc from './services/customFieldService.js';
export * as dbManagerSvc from './services/dbManagerService.js';
export * as demoSandboxSvc from './services/demoSandboxService.js';
export * as importSvc from '../exchange/services/importService.js';
export * as jsonExchangeSvc from '../exchange/services/jsonExchangeService.js';
export * as metaSvc from './services/metaService.js';
export * as smtpSvc from './services/smtpService.js';
export * as tareaSvc from './services/tareaService.js';
export * as uploadSvc from './services/uploadService.js';
export { handleDbRoutes } from './routes/dbRoutes.js';
export { handlePublicAuthRoutes, handleAdminAuthRoutes } from './routes/authRoutes.js';

import { handleAdminAuthRoutes } from './routes/authRoutes.js';
import { handleMetaRoutes } from './routes/metaRoutes.js';
import { handleConfigRoutes } from './routes/configRoutes.js';
import { handleTareaRoutes } from './routes/tareaRoutes.js';

export const routeHandlers = [
  handleAdminAuthRoutes,
  handleMetaRoutes,
  handleConfigRoutes,
  handleTareaRoutes,
];
