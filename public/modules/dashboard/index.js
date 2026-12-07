import { renderDashboardView } from './views/dashboardView.js';
import { registerDashboardTours } from './tour.js';

export function registerDashboardFrontend(registry, addRoute) {
  registry.register({ id: 'dashboard', label: 'Dashboard', kind: 'base' });
  registerDashboardTours();
  addRoute('/', renderDashboardView);
}
