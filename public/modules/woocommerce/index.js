import { createModuleGuard } from '../../lib/moduleRegistry.js';
import { renderWooView } from './views/wooView.js';
import { registerWooTours } from './tour.js';

export function registerWoocommerceFrontend(registry, addRoute) {
  registry.register({ id: 'woocommerce', label: 'WooCommerce', kind: 'app' });
  registerWooTours();
  const guard = createModuleGuard(registry, 'woocommerce', 'WooCommerce');

  addRoute('/woo', guard(() => renderWooView()), 'comercial.ver');
}
