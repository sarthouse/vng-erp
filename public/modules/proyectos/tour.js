import { registerTour } from '../../lib/engine/tourEngine.js';

export function registerProyectosTours() {
  registerTour({
    id: 'proyectos-guia',
    category: '8. Proyectos y Productividad',
    order: 80,
    moduleId: 'proyectos',
    perm: 'proyectos.ver',
    title: 'Guía completa: Proyectos, Calendario, Wiki, Hojas y Tableros',
    description: 'Paso a paso para organizar proyectos, tareas, reuniones, documentos PDF, hojas con fórmulas y tu tablero personal.',
    steps: [
      {
        id: 'pry-list',
        route: '/proyectos',
        target: '[data-tour="page-header"]',
        title: '1. Proyectos y Hitos',
        whatIsIt: 'Acá agrupás trabajos largos para un cliente, un lanzamiento o una mejora interna.',
        body: 'Cada proyecto muestra el avance de sus tareas, las atrasadas y las horas cargadas frente al presupuesto. Tocá una fila para abrir su ficha.',
        tip: 'Dentro de un proyecto podés crear Hitos (fechas clave) y dividir las tareas en subtareas o dependencias.',
      },
      {
        id: 'pry-midia',
        route: '/mi-dia',
        target: '[data-tour="page-header"]',
        title: '2. Mi Día (Foco personal)',
        whatIsIt: 'Tu lista corta con lo que estás haciendo hoy o lo que vence hoy.',
        body: 'Cambiá el estado de una tarea directo en la tabla o usá el botón + para anotar minutos trabajados (facturables o internos).',
      },
      {
        id: 'pry-cal',
        route: '/proyectos/calendario',
        target: '[data-tour="page-header"]',
        title: '3. Calendario Unificado',
        whatIsIt: 'Reúne en un solo lugar reuniones, entregas, hitos y vencimientos de tareas.',
        body: 'Alterná entre vista Mes, Semana o Agenda y hacé clic en cualquier día para agendar un nuevo evento.',
      },
      {
        id: 'pry-docs',
        route: '/proyectos/documentos',
        target: '[data-tour="page-header"]',
        title: '4. Artículos (Wiki) e Informes PDF',
        whatIsIt: 'Espacio para redactar manuales, minutas e informes ejecutivos del proyecto.',
        body: 'Usá el botón "Insertar resumen de métricas" en los informes para pegar el avance real del proyecto y exportalo a PDF con 1 clic.',
      },
      {
        id: 'pry-hojas',
        route: '/proyectos/hojas',
        target: '[data-tour="page-header"]',
        title: '5. Tablas y Hojas de Cálculo',
        whatIsIt: 'Planillas dentro del ERP con columnas tipadas y fórmulas.',
        body: 'Podés escribir fórmulas como =SUMA(C1:C5), =PROMEDIO(B1:B4) o =SI(B1>0;100;0) y exportar o importar archivos CSV.',
      },
      {
        id: 'pry-tableros',
        route: '/proyectos/tableros',
        target: '[data-tour="page-header"]',
        title: '6. Tableros Personalizados y Productividad',
        whatIsIt: 'Combiná bloques (KPIs, gráfico de carga, tareas, Kanban, calendario) a tu medida.',
        body: 'En la pestaña "Productividad del Equipo" ves cumplimiento en término y horas facturables vs internas por persona.',
      },
    ],
  });
}
