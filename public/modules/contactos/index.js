import { renderContactosView, renderContactoFormView } from './views/contactosView.js';
import { registerContactosTours } from './tour.js';

export function registerContactosFrontend(registry, addRoute) {
  registry.register({ id: 'contactos', label: 'Contactos', kind: 'base' });
  registerContactosTours();
  addRoute('/contactos', () => renderContactosView(), 'contactos.ver');
  addRoute('/contactos/nuevo', () => renderContactoFormView(), 'contactos.editar');
  addRoute('/contactos/:id', (_c, params) => renderContactoFormView(params), 'contactos.ver');
}
