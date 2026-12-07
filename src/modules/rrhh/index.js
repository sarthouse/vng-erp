import { RRHH_MODELS } from './models.js';
import { MODULE_KINDS } from '../../core/moduleRegistry.js';
import { handleNominaRoutes } from '../../routes/nominaRoutes.js';
import { registerRrhhListeners } from './listeners.js';

export { RRHH_MODELS, registerRrhhListeners };

export const rrhhManifest = {
  id: 'rrhh',
  name: 'RRHH y Nómina (LCT)',
  kind: MODULE_KINDS.APP,
  requires: ['base-contactos'],
  models: RRHH_MODELS,
  permissions: ['rrhh.ver', 'rrhh.editar'],
  routePrefixes: ['/api/nomina', '/api/empleados'],
  routes: handleNominaRoutes,
  registerListeners: registerRrhhListeners,
};
