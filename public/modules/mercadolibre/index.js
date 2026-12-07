import { createModuleGuard } from '../../lib/moduleRegistry.js';
import { renderMeliView } from './views/meliView.js';
import { registerMeliTours } from './tour.js';

export function registerMercadolibreFrontend(registry, addRoute) {
  registry.register({ id: 'mercadolibre', label: 'Mercado Libre', kind: 'app' });
  registerMeliTours();
  const guard = createModuleGuard(registry, 'mercadolibre', 'Mercado Libre');

  addRoute('/mercadolibre', guard(() => renderMeliView()), 'comercial.ver');
}
