/**
 * Máquina de estados declarativa (State Pattern) para documentos del ERP.
 * Centraliza las transiciones válidas (SSOT) y lanza errores 400 claros.
 */
export function createStateMachine(transitions = {}, { label = 'Documento' } = {}) {
  const table = new Map();
  for (const [from, targets] of Object.entries(transitions)) {
    table.set(from, new Set(Array.isArray(targets) ? targets : []));
  }

  const canTransition = (from, to) => {
    const allowed = table.get(from);
    return Boolean(allowed && allowed.has(to));
  };

  const assertTransition = (from, to, { allowSame = false, message = null } = {}) => {
    if (allowSame && from === to) return true;
    if (!canTransition(from, to)) {
      const err = new Error(message || `Transición inválida en ${label}: no se puede pasar de "${from}" a "${to}".`);
      err.status = 400;
      throw err;
    }
    return true;
  };

  const allowedFrom = (from) => Array.from(table.get(from) || []);

  return { canTransition, assertTransition, allowedFrom };
}

export const ESTADOS_VENTA = Object.freeze({
  BORRADOR: 'Borrador',
  PRESUPUESTO: 'Presupuesto',
  CONFIRMADA: 'Confirmada',
  ENTREGADA: 'Entregada',
  ANULADA: 'Anulada',
});

export const ESTADOS_COMPRA = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  ANULADO: 'Anulado',
});

export const ESTADOS_OP_STOCK = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  ANULADO: 'Anulado',
});

export const ESTADOS_ORDEN = Object.freeze({
  BORRADOR: 'Borrador',
  PLANIFICADA: 'Planificada',
  EN_PROCESO: 'En Proceso',
  COMPLETADA: 'Completada',
  CANCELADA: 'Cancelada',
});

export const ESTADOS_ETAPA = Object.freeze({
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En Proceso',
  COMPLETADA: 'Completada',
});

export const ESTADOS_PEDIDO = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  EN_PRODUCCION: 'En Producción',
  ENTREGA_PARCIAL: 'Entrega Parcial',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
});

export const ESTADOS_PRESUPUESTO = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  CANCELADO: 'Cancelado',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
});

export const ESTADOS_PAGO = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  ANULADO: 'Anulado',
});

export const ESTADOS_COBRO = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  ANULADO: 'Anulado',
});

export const ESTADOS_ASIENTO = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADO: 'Confirmado',
  REVERTIDO: 'Revertido',
});

export const ESTADOS_NOMINA = Object.freeze({
  BORRADOR: 'Borrador',
  CONFIRMADA: 'Confirmada',
  ANULADA: 'Anulada',
});

export const ESTADOS_ACTIVO = Object.freeze({
  ACTIVO: 'Activo',
  AMORTIZADO: 'Amortizado',
  DADO_DE_BAJA: 'Dado de Baja',
});

export const ESTADOS_CHEQUE = Object.freeze({
  EN_CARTERA: 'En Cartera',
  DEPOSITADO: 'Depositado',
  ACREDITADO: 'Acreditado',
  ENDOSADO: 'Endosado',
  EMITIDO: 'Emitido',
  DEBITADO: 'Debitado',
  RECHAZADO: 'Rechazado',
  ANULADO: 'Anulado',
});

export const ESTADOS_TAREA = Object.freeze({
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En Proceso',
  EN_REVISION: 'En Revisión',
  EN_PROGRESO: 'En Progreso',
  COMPLETADA: 'Completada',
  CANCELADA: 'Cancelada',
});

export const ESTADOS_OC = Object.freeze({
  BORRADOR: 'Borrador',
  ENVIADA: 'Enviada',
  RECIBIDA_PARCIAL: 'Recibida Parcial',
  FACTURADA: 'Facturada',
  CANCELADA: 'Cancelada',
});

export const CLASES_DOCUMENTO = Object.freeze({
  FACTURA: 'factura',
  NOTA_CREDITO: 'nota_credito',
  NOTA_DEBITO: 'nota_debito',
});

export const MOTIVOS_AJUSTE = Object.freeze({
  DEVOLUCION_MERCADERIA: 'devolucion_mercaderia',
  BONIFICACION_DESCUENTO: 'bonificacion_descuento',
  ERROR_FACTURACION: 'error_facturacion',
  INTERESES_MORA: 'intereses_mora',
  DIFERENCIA_PRECIO: 'diferencia_precio',
  GASTOS_CARGO: 'gastos_cargo',
  CHEQUE_RECHAZADO: 'cheque_rechazado',
});
