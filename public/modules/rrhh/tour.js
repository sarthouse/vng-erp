import { registerTour } from '../../lib/engine/tourEngine.js';

export function registerRrhhTours() {
  registerTour({
    id: 'rrhh-nomina',
    category: '6. RRHH y Nómina',
    order: 60,
    moduleId: 'rrhh',
    perm: 'rrhh.ver',
    title: 'Empleados, Licencias y Liquidación de Sueldos (LSD / F.931)',
    description: 'Cómo dar de alta legajos, cargar ausencias y liquidar haberes con recibos PDF y TXT ARCA.',
    steps: [
      {
        id: 'rrhh-emp',
        route: '/rrhh/empleados',
        target: '[data-tour="btn-primary-action"]',
        title: 'Paso 1: Legajos de Empleados',
        whatIsIt: 'Guarda los datos laborales de cada trabajador (legajo, CUIL, sueldo básico, tipo de contrato, fecha de ingreso).',
        body: 'Creá el empleado completando sus datos laborales y, si también es vendedor con comisiones, vinculalo con su Usuario/Contacto.',
        tip: 'Cada empresa tiene su propia numeración de legajos sin chocar con otras empresas.',
      },
      {
        id: 'rrhh-conc',
        route: '/rrhh/conceptos',
        target: '[data-tour="page-header"]',
        title: 'Paso 2: Conceptos y Licencias',
        whatIsIt: 'Define los ítems del recibo (Sueldo Básico, Antigüedad, Presentismo, Aportes) y registra vacaciones o ausencias.',
        body: 'Revisá los conceptos configurados con su código AFIP LSD y cargá las licencias o ausencias en /rrhh/licencias.',
        tip: 'Las ausencias injustificadas o sin goce de sueldo se descuentan automáticamente al calcular la liquidación.',
      },
      {
        id: 'rrhh-liq',
        route: '/rrhh/liquidaciones',
        target: '[data-tour="btn-primary-action"]',
        title: 'Paso 3: Liquidación de Sueldos, TXT LSD y Recibos PDF',
        whatIsIt: 'Calcula los haberes del período, aplica topes previsionales y genera la documentación oficial.',
        body: 'Creá una liquidación individual o masiva, revisá los recibos calculados y Confirmá para generar el asiento contable de sueldos. Luego descargá el TXT Libro de Sueldos Digital (ARCA), F.931 y los Recibos Art. 140 PDF.',
        tip: 'Si necesitás corregir una liquidación ya confirmada, podés anularla para generar su contra-asiento contable.',
      },
    ],
  });
}
