import { registerTour } from '../../lib/engine/tourEngine.js';

export function registerProyectosTours() {
  registerTour({
    id: 'proyectos-guia',
    category: '8. Proyectos y Productividad',
    order: 80,
    moduleId: 'proyectos',
    perm: 'proyectos.ver',
    title: 'Cómo organizar Proyectos, Hitos, Tareas y Horas',
    description: 'Creá proyectos, dividilos en hitos, asigná tareas y registrá horas de trabajo desde Mi Día.',
    steps: [
      {
        id: 'pry-list',
        route: '/proyectos',
        target: '[data-tour="page-header"]',
        title: 'Proyectos y Avance',
        whatIsIt: 'Acá agrupás trabajos largos (para un cliente, un lanzamiento o una mejora interna).',
        body: 'Cada proyecto muestra el porcentaje de tareas completadas, las atrasadas y las horas trabajadas frente al presupuesto.',
        tip: 'Tocá cualquier fila para abrir su ficha con hitos, tablero Kanban, cronograma y partes de horas.',
      },
      {
        id: 'pry-midia',
        route: '/mi-dia',
        target: '[data-tour="page-header"]',
        title: 'Mi Día (Foco personal)',
        whatIsIt: 'Tu lista corta con lo que estás haciendo hoy o lo que vence hoy.',
        body: 'Cambiá el estado de una tarea directo en la tabla o usá el botón + para anotar minutos trabajados.',
      },
    ],
  });
}
