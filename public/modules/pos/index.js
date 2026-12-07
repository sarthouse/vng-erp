import { createModuleGuard } from '../../lib/moduleRegistry.js';
import { renderPosView } from './views/posView.js';
import { registerPosTours } from './tour.js';

export function registerPosFrontend(registry, addRoute) {
  registry.register({ id: 'pos', label: 'Punto de Venta (POS)', kind: 'app' });
  registerPosTours();
  const guard = createModuleGuard(registry, 'pos', 'Punto de Venta (POS)');

  addRoute('/pos', guard(() => renderPosView()), 'comercial.ver');
}
