/**
 * Modelos del módulo Proyectos y Productividad.
 * `tareas` vive acá (migrada desde base) y se extiende con proyecto, hito, subtareas, horas y dependencias.
 */
export const PROYECTOS_MODELS = {
  proyectos: {
    table: 'proyectos',
    defaultOrder: 'id DESC',
    audit: true,
    constraints: ['UNIQUE(empresa_id, codigo)'],
    fields: {
      codigo: { type: 'TEXT', notNull: true, required: true, label: 'Código' },
      nombre: { type: 'TEXT', notNull: true, required: true, label: 'Nombre' },
      descripcion: { type: 'TEXT', default: '' },
      tipo: {
        type: 'TEXT',
        notNull: true,
        default: 'interno',
        enum: ['interno', 'cliente', 'lanzamiento', 'mejora'],
      },
      estado: {
        type: 'TEXT',
        notNull: true,
        default: 'Planificado',
        enum: ['Planificado', 'En Curso', 'En Pausa', 'Completado', 'Cancelado'],
      },
      responsable_id: { type: 'INTEGER', references: 'usuarios(id)', onDelete: 'SET NULL' },
      contacto_id: { type: 'INTEGER', references: 'contactos(id)', onDelete: 'SET NULL' },
      fecha_inicio: { type: 'TEXT', default: '' },
      fecha_fin_estimada: { type: 'TEXT', default: '' },
      fecha_fin_real: { type: 'TEXT', default: '' },
      presupuesto_horas: { type: 'REAL', notNull: true, default: 0 },
      presupuesto_monto: { type: 'REAL', notNull: true, default: 0 },
      color: { type: 'TEXT', default: '' },
    },
    indexes: [
      { name: 'idx_proyectos_estado', columns: ['empresa_id', 'estado', 'id'] },
      { name: 'idx_proyectos_resp', columns: ['responsable_id'] },
    ],
  },

  proyecto_hitos: {
    table: 'proyecto_hitos',
    defaultOrder: 'orden ASC, fecha_objetivo ASC, id ASC',
    audit: true,
    fields: {
      proyecto_id: { type: 'INTEGER', notNull: true, required: true, references: 'proyectos(id)', onDelete: 'CASCADE' },
      nombre: { type: 'TEXT', notNull: true, required: true, label: 'Nombre' },
      descripcion: { type: 'TEXT', default: '' },
      fecha_objetivo: { type: 'TEXT', default: '' },
      estado: { type: 'TEXT', notNull: true, default: 'Pendiente', enum: ['Pendiente', 'Completado'] },
      orden: { type: 'INTEGER', notNull: true, default: 0 },
    },
    indexes: [{ name: 'idx_hitos_proyecto', columns: ['proyecto_id', 'orden'] }],
  },

  tareas: {
    table: 'tareas',
    defaultOrder: 'orden ASC, id DESC',
    audit: true,
    fields: {
      titulo: { type: 'TEXT', notNull: true, required: true, label: 'Título' },
      descripcion: { type: 'TEXT', default: '' },
      estado: {
        type: 'TEXT',
        notNull: true,
        default: 'Pendiente',
        enum: ['Pendiente', 'En Proceso', 'En Revisión', 'Completada', 'Cancelada'],
      },
      prioridad: {
        type: 'TEXT',
        notNull: true,
        default: 'Media',
        enum: ['Baja', 'Media', 'Alta', 'Urgente'],
      },
      fecha_inicio: { type: 'TEXT', default: '' },
      fecha_vencimiento: { type: 'TEXT', default: '' },
      responsable_id: { type: 'INTEGER', references: 'usuarios(id)', onDelete: 'SET NULL' },
      contacto_id: { type: 'INTEGER', references: 'contactos(id)', onDelete: 'SET NULL' },
      referencia_tipo: { type: 'TEXT', default: '' },
      referencia_id: { type: 'INTEGER' },
      orden: { type: 'INTEGER', notNull: true, default: 0 },
      completada_en: { type: 'TEXT' },
      // Proyectos
      proyecto_id: { type: 'INTEGER', references: 'proyectos(id)', onDelete: 'SET NULL' },
      hito_id: { type: 'INTEGER', references: 'proyecto_hitos(id)', onDelete: 'SET NULL' },
      parent_tarea_id: { type: 'INTEGER', references: 'tareas(id)', onDelete: 'SET NULL' },
      bloqueada_por_id: { type: 'INTEGER', references: 'tareas(id)', onDelete: 'SET NULL' },
      horas_estimadas: { type: 'REAL', notNull: true, default: 0 },
      horas_reales: { type: 'REAL', notNull: true, default: 0 },
    },
    indexes: [
      { name: 'idx_tareas_estado_resp', columns: ['estado', 'responsable_id', 'fecha_vencimiento'] },
      { name: 'idx_tareas_proyecto', columns: ['proyecto_id', 'estado'] },
      { name: 'idx_tareas_parent', columns: ['parent_tarea_id'] },
    ],
  },

  tarea_tiempos: {
    table: 'tarea_tiempos',
    defaultOrder: 'fecha DESC, id DESC',
    audit: true,
    fields: {
      tarea_id: { type: 'INTEGER', notNull: true, required: true, references: 'tareas(id)', onDelete: 'CASCADE' },
      proyecto_id: { type: 'INTEGER', references: 'proyectos(id)', onDelete: 'SET NULL' },
      usuario_id: { type: 'INTEGER', references: 'usuarios(id)', onDelete: 'SET NULL' },
      fecha: { type: 'TEXT', notNull: true, required: true },
      minutos: { type: 'INTEGER', notNull: true, required: true },
      facturable: { type: 'INTEGER', notNull: true, default: 0 },
      descripcion: { type: 'TEXT', default: '' },
    },
    indexes: [
      { name: 'idx_tiempos_tarea', columns: ['tarea_id'] },
      { name: 'idx_tiempos_proyecto_fecha', columns: ['proyecto_id', 'fecha'] },
      { name: 'idx_tiempos_usuario_fecha', columns: ['usuario_id', 'fecha'] },
    ],
  },

  proyecto_eventos: {
    table: 'proyecto_eventos',
    defaultOrder: 'fecha_inicio ASC, id ASC',
    audit: true,
    fields: {
      proyecto_id: { type: 'INTEGER', references: 'proyectos(id)', onDelete: 'CASCADE' },
      titulo: { type: 'TEXT', notNull: true, required: true, label: 'Título' },
      descripcion: { type: 'TEXT', default: '' },
      tipo: {
        type: 'TEXT',
        notNull: true,
        default: 'reunion',
        enum: ['reunion', 'entrega', 'recordatorio'],
      },
      fecha_inicio: { type: 'TEXT', notNull: true, required: true },
      fecha_fin: { type: 'TEXT', default: '' },
      todo_el_dia: { type: 'INTEGER', notNull: true, default: 1 },
      responsable_id: { type: 'INTEGER', references: 'usuarios(id)', onDelete: 'SET NULL' },
    },
    indexes: [
      { name: 'idx_eventos_proyecto_fecha', columns: ['proyecto_id', 'fecha_inicio'] },
      { name: 'idx_eventos_resp_fecha', columns: ['responsable_id', 'fecha_inicio'] },
    ],
  },

  proyecto_documentos: {
    table: 'proyecto_documentos',
    defaultOrder: 'id DESC',
    audit: true,
    fields: {
      proyecto_id: { type: 'INTEGER', references: 'proyectos(id)', onDelete: 'CASCADE' },
      parent_id: { type: 'INTEGER', references: 'proyecto_documentos(id)', onDelete: 'SET NULL' },
      tipo: {
        type: 'TEXT',
        notNull: true,
        default: 'articulo',
        enum: ['informe', 'articulo', 'minuta', 'guia'],
      },
      titulo: { type: 'TEXT', notNull: true, required: true, label: 'Título' },
      contenido_html: { type: 'TEXT', default: '' },
      metricas_json: { type: 'TEXT', default: '{}' },
      periodo_desde: { type: 'TEXT', default: '' },
      periodo_hasta: { type: 'TEXT', default: '' },
      estado: {
        type: 'TEXT',
        notNull: true,
        default: 'Borrador',
        enum: ['Borrador', 'Publicado'],
      },
    },
    indexes: [
      { name: 'idx_doc_pry_tipo', columns: ['proyecto_id', 'tipo', 'estado'] },
      { name: 'idx_doc_parent', columns: ['parent_id'] },
    ],
  },

  proyecto_hojas: {
    table: 'proyecto_hojas',
    defaultOrder: 'orden ASC, id DESC',
    audit: true,
    fields: {
      proyecto_id: { type: 'INTEGER', references: 'proyectos(id)', onDelete: 'CASCADE' },
      nombre: { type: 'TEXT', notNull: true, required: true, label: 'Nombre' },
      descripcion: { type: 'TEXT', default: '' },
      columnas_json: { type: 'TEXT', notNull: true, default: '[]' },
      filas_json: { type: 'TEXT', notNull: true, default: '[]' },
      orden: { type: 'INTEGER', notNull: true, default: 0 },
    },
    indexes: [{ name: 'idx_hojas_proyecto', columns: ['proyecto_id', 'orden'] }],
  },

  proyecto_tableros: {
    table: 'proyecto_tableros',
    defaultOrder: 'es_default DESC, id DESC',
    audit: true,
    fields: {
      proyecto_id: { type: 'INTEGER', references: 'proyectos(id)', onDelete: 'CASCADE' },
      usuario_id: { type: 'INTEGER', references: 'usuarios(id)', onDelete: 'SET NULL' },
      nombre: { type: 'TEXT', notNull: true, required: true, label: 'Nombre' },
      es_default: { type: 'INTEGER', notNull: true, default: 0 },
      widgets_json: { type: 'TEXT', notNull: true, default: '[]' },
    },
    indexes: [{ name: 'idx_tableros_pry_usr', columns: ['proyecto_id', 'usuario_id'] }],
  },
};
