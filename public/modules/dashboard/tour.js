import { registerTour } from '../../lib/engine/tourEngine.js';

export function registerDashboardTours() {
  registerTour({
    id: 'dashboard-guia',
    category: '1. Primeros Pasos',
    order: 2,
    title: 'Cómo leer el Dashboard (Tablero Principal)',
    description: 'Entendé los indicadores del día, ventas fiscales vs internas y accesos rápidos.',
    steps: [
      {
        id: 'dash-kpis',
        route: '/',
        target: '[data-tour="page-header"]',
        title: 'Resumen del Negocio en tiempo real',
        whatIsIt: 'Te muestra de un vistazo cuánto vendiste, cobraste y pagaste en el período elegido.',
        body: 'Usá el filtro de fechas para comparar el día de hoy, la semana o el mes completo, diferenciando ventas fiscales de internas.',
        tip: 'Si ves diferencias entre lo vendido y lo cobrado, recordá que vender a cuenta corriente no ingresa dinero hasta que cargás el Cobro en Tesorería.',
      },
    ],
  });
}
