export const AFIP_MODELS = {
  afip_xml_logs: {
    table: 'afip_xml_logs',
    fields: {
      entorno: { type: 'TEXT', notNull: true, default: 'homologacion' },
      servicio: { type: 'TEXT', notNull: true, default: 'wsfe' },
      operacion: { type: 'TEXT', notNull: true, default: '' },
      entidad_tipo: { type: 'TEXT', default: '' },
      entidad_id: { type: 'INTEGER' },
      referencia: { type: 'TEXT', default: '' },
      resultado: { type: 'TEXT', default: '' },
      cae: { type: 'TEXT', default: '' },
      archivo_req: { type: 'TEXT', default: '' },
      archivo_res: { type: 'TEXT', default: '' },
      request_xml: { type: 'TEXT', default: '' },
      response_xml: { type: 'TEXT', default: '' },
    },
    indexes: [
      { name: 'idx_afip_xml_entidad', columns: ['entidad_tipo', 'entidad_id'] },
      { name: 'idx_afip_xml_entorno', columns: ['entorno', 'servicio'] },
    ],
  },

  padron_alicuotas: {
    table: 'padron_alicuotas',
    fields: {
      cuit: { type: 'TEXT', notNull: true, required: true },
      jurisdiccion_codigo: { type: 'TEXT', notNull: true, default: '902' },
      tipo: { type: 'TEXT', notNull: true, default: 'percepcion', enum: ['percepcion', 'retencion'] },
      alicuota: { type: 'REAL', notNull: true, default: 0 },
      vigencia_desde: { type: 'TEXT', default: '' },
      vigencia_hasta: { type: 'TEXT', default: '' },
      origen: { type: 'TEXT', default: 'manual' },
    },
    indexes: [
      { name: 'idx_padron_cuit_jur', columns: ['cuit', 'jurisdiccion_codigo', 'tipo'] },
    ],
  },

  pago_retenciones: {
    table: 'pago_retenciones',
    timestamps: false,
    fields: {
      pago_id: { type: 'INTEGER', notNull: true, references: 'pagos(id)', onDelete: 'CASCADE' },
      impuesto_id: { type: 'INTEGER', references: 'impuestos_config(id)', onDelete: 'SET NULL' },
      nombre: { type: 'TEXT', notNull: true },
      codigo_regimen: { type: 'TEXT', default: '' },
      jurisdiccion_codigo: { type: 'TEXT', default: '' },
      numero_certificado: { type: 'TEXT', default: '' },
      base_imponible: { type: 'REAL', notNull: true, default: 0 },
      alicuota: { type: 'REAL', notNull: true, default: 0 },
      monto: { type: 'REAL', notNull: true, default: 0 },
      plan_cuenta_id: { type: 'INTEGER', references: 'plan_cuentas(id)', onDelete: 'SET NULL' },
    },
    indexes: [{ name: 'idx_pago_ret_pago', columns: ['pago_id'] }],
  },

  cobro_retenciones: {
    table: 'cobro_retenciones',
    timestamps: false,
    fields: {
      cobro_id: { type: 'INTEGER', notNull: true, references: 'cobros(id)', onDelete: 'CASCADE' },
      impuesto_id: { type: 'INTEGER', references: 'impuestos_config(id)', onDelete: 'SET NULL' },
      nombre: { type: 'TEXT', notNull: true },
      codigo_regimen: { type: 'TEXT', default: '' },
      jurisdiccion_codigo: { type: 'TEXT', default: '' },
      numero_certificado: { type: 'TEXT', default: '' },
      base_imponible: { type: 'REAL', notNull: true, default: 0 },
      alicuota: { type: 'REAL', notNull: true, default: 0 },
      monto: { type: 'REAL', notNull: true, default: 0 },
      plan_cuenta_id: { type: 'INTEGER', references: 'plan_cuentas(id)', onDelete: 'SET NULL' },
    },
    indexes: [{ name: 'idx_cobro_ret_cobro', columns: ['cobro_id'] }],
  },
};
