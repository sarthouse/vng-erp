import { renderAuthView } from './views/authView.js';
import { renderDatabasesView } from './views/databasesView.js';
import { renderConfigView } from './views/configView.js';
import { renderTiposComprobanteView } from './views/tiposComprobanteView.js';
import { renderUsuariosPermisosView } from './views/usuariosPermisosView.js';
import { renderAppsConfigView } from './views/appsView.js';
import { renderImportacionView } from './views/importacionView.js';
import { renderTareasView } from './views/tareasView.js';
import { registerBaseTours } from './tour.js';

export { renderAuthView };

export function registerBaseFrontend(registry, addRoute) {
  registry.register({ id: 'base-auth', label: 'Base Auth', kind: 'base' });
  registry.register({ id: 'base-config', label: 'Configuración', kind: 'base' });
  registry.register({ id: 'base-tareas', label: 'Tareas', kind: 'base' });
  registerBaseTours();

  addRoute('/tareas', renderTareasView);
  addRoute('/configuracion', () => renderConfigView());
  addRoute('/config/comprobantes', () => renderTiposComprobanteView(), 'sistema.config');
  addRoute('/sistema/usuarios', () => renderUsuariosPermisosView(), 'sistema.config');
  addRoute('/sistema/apps', () => renderAppsConfigView(), 'sistema.config');
  addRoute('/sistema/importacion', () => renderImportacionView(), 'sistema.config');
  addRoute('/bases-datos', (c) => renderDatabasesView(c));
  addRoute('/databases', (c) => renderDatabasesView(c));
}
