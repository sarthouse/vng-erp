import { domainBus } from '../core/eventBus.js';
import { CLASES_DOCUMENTO, MOTIVOS_AJUSTE, TIPOS_OPERACION_STOCK, REFERENCIAS_TIPO, BASES_CALCULO_COMISION } from '../core/stateMachine.js';
import { BaseRepository } from '../core/BaseRepository.js';
import { MODELS } from '../db/models.js';
import { defaultAsientoService } from './finanzas/asientoService.js';
import { operacionStockRepo } from './inventario/operacionStockService.js';
import {
  createVentaOperacion,
  dispararAbastecimientoVenta,
  generarYGuardarAsientoVenta,
  anularEfectosVenta,
  confirmarOperacionesPendientesVenta,
} from './comercial/ventaEfectosHelper.js';
import {
  createCompraOperacion,
  generarYGuardarAsientoCompra,
  anularEfectosCompra,
  syncUltimoCostoProductos,
} from './comercial/compraEfectosHelper.js';
import { generarAsientoNomina } from './rrhh/nominaService.js';
import { getCurrentDbName, runWithDatabase } from '../db.js';
import { getActiveEmpresaId, runWithEmpresa } from '../core/empresaContext.js';
import { syncStockProductosPostCommit } from './comercial/wooService.js';
import { syncStockMeliPostCommit } from './comercial/meliService.js';
import { defaultCrmPipelineService } from './crm/crmPipelineService.js';
import { defaultComisionService } from './comercial/comisionService.js';

const productoEvtRepo = new BaseRepository({ model: MODELS.productos });
const ventaEvtRepo = new BaseRepository({ model: MODELS.ventas });

let registered = false;

/**
 * Registra de forma idempotente los suscriptores de eventos de dominio cross-domain.
 * Todos los listeners se ejecutan síncronamente dentro de la transacción activa del emisor.
 */
export function registerDomainSubscribers() {
  if (registered) return;
  registered = true;

  // ── Ventas ──────────────────────────────────────────────────────────────────
  domainBus.on('venta.confirmada', ({ venta, lineas, impuestos, diarioId, user }) => {
    if (venta.clase_documento === CLASES_DOCUMENTO.NOTA_DEBITO) return;
    const isNC = venta.clase_documento === CLASES_DOCUMENTO.NOTA_CREDITO;
    const revierteStock = venta.revierte_stock !== undefined
      ? (Number(venta.revierte_stock) === 1 || venta.revierte_stock === true)
      : (!venta.motivo_ajuste || venta.motivo_ajuste === MOTIVOS_AJUSTE.DEVOLUCION_MERCADERIA);
    if (isNC && !revierteStock) return;
    createVentaOperacion({
      id: venta.id,
      numero: venta.numero,
      fecha: venta.fecha,
      contacto_id: venta.contacto_id,
      clase_documento: venta.clase_documento,
      ubicacion_id: venta.ubicacion_id,
    }, lineas, isNC, user);
    dispararAbastecimientoVenta({
      id: venta.id,
      numero: venta.numero,
      fecha: venta.fecha,
      clase_documento: venta.clase_documento,
    }, lineas, user);
  }, { id: 'venta.confirmada:stock_y_abastecimiento', priority: 20 });

  domainBus.on('venta.confirmada', ({ venta, user }) => {
    if (!venta?.id) return;
    const planes = defaultComisionService.listPlanes({ soloActivos: true })
      .filter((p) => p.base_calculo === BASES_CALCULO_COMISION.VENTA_CONFIRMADA);
    for (const plan of planes) {
      defaultComisionService.calcularComisionParaVenta(venta.id, { plan_id: plan.id }, user);
    }
  }, { id: 'venta.confirmada:comision', priority: 40 });

  domainBus.on('venta.confirmada', ({ venta, lineas, impuestos, diarioId, user }) => {
    if (!venta.asiento_id && Number(venta.total) > 0) {
      generarYGuardarAsientoVenta({
        id: venta.id,
        numero: venta.numero,
        fecha: venta.fecha,
        claseDocumento: venta.clase_documento,
        diarioId,
        caracter: venta.caracter,
        tipoComprobante: venta.tipo_comprobante,
        contactoId: venta.contacto_id,
        neto: venta.neto,
        ivaMonto: venta.iva_monto,
        total: venta.total,
        moneda: venta.moneda,
        tipoCambio: venta.tipo_cambio,
        impuestos,
        lineas,
        user,
      });
    }
  }, { id: 'venta.confirmada:asiento', priority: 10 });

  domainBus.on('venta.entregada', ({ venta, lineas, crearOperacion = false, confirmarPendientes = false, user }) => {
    if (crearOperacion) {
      createVentaOperacion({
        id: venta.id,
        numero: venta.numero,
        fecha: venta.fecha,
        contacto_id: venta.contacto_id,
        clase_documento: venta.clase_documento,
        ubicacion_id: venta.ubicacion_id,
      }, lineas, true, user);
    } else if (confirmarPendientes) {
      confirmarOperacionesPendientesVenta(venta.id, user);
    }
  }, { id: 'venta.entregada:stock', priority: 20 });

  domainBus.on('venta.entregada', ({ venta, lineas, impuestos, diarioId, user }) => {
    if (!venta.asiento_id && Number(venta.total) > 0) {
      generarYGuardarAsientoVenta({
        id: venta.id,
        numero: venta.numero,
        fecha: venta.fecha,
        claseDocumento: venta.clase_documento,
        diarioId,
        caracter: venta.caracter,
        tipoComprobante: venta.tipo_comprobante,
        contactoId: venta.contacto_id,
        neto: venta.neto,
        ivaMonto: venta.iva_monto,
        total: venta.total,
        moneda: venta.moneda,
        tipoCambio: venta.tipo_cambio,
        impuestos,
        lineas,
        user,
      });
    }
  }, { id: 'venta.entregada:asiento', priority: 10 });

  domainBus.on('venta.anulada', ({ id, asientoId, user }) => {
    anularEfectosVenta({ id, asientoId, user });
  }, { id: 'venta.anulada:reversion', priority: 10 });

  // ── Compras ─────────────────────────────────────────────────────────────────
  domainBus.on('compra.confirmada', ({ compra, lineas, syncCosto = true, user }) => {
    if (compra.clase_documento === CLASES_DOCUMENTO.NOTA_CREDITO || compra.clase_documento === CLASES_DOCUMENTO.NOTA_DEBITO) return;
    if (syncCosto) {
      syncUltimoCostoProductos(lineas, { compraId: Number(compra.id), numero: compra.numero, user });
    }
  }, { id: 'compra.confirmada:historial_costo', priority: 30 });

  domainBus.on('compra.confirmada', ({ compra, lineas, recibirInmediato = false, user }) => {
    if (compra.clase_documento === CLASES_DOCUMENTO.NOTA_DEBITO) return;
    const isNC = compra.clase_documento === CLASES_DOCUMENTO.NOTA_CREDITO;
    const revierteStock = compra.revierte_stock !== undefined
      ? (Number(compra.revierte_stock) === 1 || compra.revierte_stock === true)
      : (!compra.motivo_ajuste || compra.motivo_ajuste === MOTIVOS_AJUSTE.DEVOLUCION_MERCADERIA);
    if (isNC && !revierteStock) return;
    createCompraOperacion({
      id: Number(compra.id),
      numero: compra.numero,
      fecha: compra.fecha,
      contacto_id: compra.contacto_id,
      clase_documento: compra.clase_documento || 'factura',
    }, lineas, Boolean(recibirInmediato), user);
  }, { id: 'compra.confirmada:stock', priority: 20 });

  domainBus.on('compra.confirmada', ({ compra, impuestos, lineas, user }) => {
    generarYGuardarAsientoCompra(compra, impuestos, lineas, user);
  }, { id: 'compra.confirmada:asiento', priority: 10 });

  domainBus.on('compra.anulada', ({ id, asientoId, user }) => {
    anularEfectosCompra({ id, asientoId, user });
  }, { id: 'compra.anulada:reversion', priority: 10 });

  // ── CMV de Entregas de Venta ────────────────────────────────────────────────
  domainBus.on('entrega_venta.confirmada', ({ operacion, lineas, user }) => {
    if (!operacion?.id || operacion.tipo !== TIPOS_OPERACION_STOCK.ENTREGA || operacion.referencia_tipo !== REFERENCIAS_TIPO.VENTA) return;
    let costoTotal = 0;
    for (const l of (lineas || [])) {
      const pid = Number(l.producto_id || 0);
      const qty = Number(l.cantidad || 0);
      if (pid > 0 && qty > 0) {
        const prod = productoEvtRepo.findById(pid);
        costoTotal += qty * Number(prod?.costo || 0);
      }
    }
    costoTotal = Number(costoTotal.toFixed(2));
    if (!(costoTotal > 0)) return;

    const cmvAsientoId = defaultAsientoService.generarAsientoCmvEntrega({
      operacionId: operacion.id,
      ventaId: operacion.referencia_id ? Number(operacion.referencia_id) : null,
      numero: operacion.numero || '',
      fecha: operacion.fecha,
      costoTotal,
    });
    if (cmvAsientoId) {
      operacionStockRepo.update(Number(operacion.id), { cmv_asiento_id: cmvAsientoId }, user);
      if (operacion.referencia_id) {
        const vta = ventaEvtRepo.findById(Number(operacion.referencia_id));
        if (vta && !vta.cmv_asiento_id) {
          ventaEvtRepo.update(vta.id, { cmv_asiento_id: cmvAsientoId }, user);
        }
      }
    }
  }, { id: 'entrega_venta.confirmada:cmv', priority: 10 });

  domainBus.on('entrega_venta.anulada', ({ operacion }) => {
    if (!operacion?.cmv_asiento_id) return;
    try {
      defaultAsientoService.revertirAsiento(operacion.cmv_asiento_id, { motivo: 'Anulación de entrega / venta' });
    } catch { /* si ya fue revertido, continuar */ }
  }, { id: 'entrega_venta.anulada:reversion_cmv', priority: 10 });

  // ── Nómina (Liquidación de Sueldos) ─────────────────────────────────────────
  domainBus.on('nomina.confirmada', ({ liquidacion, recibos, user }) => {
    generarAsientoNomina({ liquidacion, recibos }, user);
  }, { id: 'nomina.confirmada:asiento', priority: 10 });

  domainBus.on('nomina.anulada', ({ liquidacion }) => {
    if (!liquidacion?.asiento_id) return;
    try {
      defaultAsientoService.revertirAsiento(liquidacion.asiento_id, { motivo: 'Anulación de liquidación de sueldos' });
    } catch { /* si ya fue revertido, continuar */ }
  }, { id: 'nomina.anulada:reversion', priority: 10 });

  // ── CRM: Aviso automático de reposición a lista de espera ───────────────────
  domainBus.on('operacion_stock.confirmada', ({ operacion, lineas, user }) => {
    if (![TIPOS_OPERACION_STOCK.RECEPCION, TIPOS_OPERACION_STOCK.PRODUCCION, TIPOS_OPERACION_STOCK.AJUSTE].includes(operacion?.tipo)) {
      return;
    }
    const productIds = [...new Set((lineas || []).filter(l => Number(l.cantidad || 0) > 0).map(l => Number(l.producto_id)).filter(Boolean))];
    if (productIds.length > 0) {
      defaultCrmPipelineService.notificarReposicionStock(productIds, user);
    }
  }, { id: 'operacion_stock.confirmada:crm_waitlist', priority: 30 });

  // ── WooCommerce: Sync de stock post-commit (no bloqueante) ──────────────────
  domainBus.on('operacion_stock.confirmada', ({ lineas }) => {
    const productIds = [...new Set((lineas || []).map(l => Number(l.producto_id)).filter(Boolean))];
    if (productIds.length === 0) return;
    const dbName = getCurrentDbName();
    const empresaId = getActiveEmpresaId() || 1;
    setImmediate(() => {
      runWithDatabase(dbName, () => runWithEmpresa(empresaId, () => syncStockProductosPostCommit(productIds))).catch(() => {});
      runWithDatabase(dbName, () => runWithEmpresa(empresaId, () => syncStockMeliPostCommit(productIds))).catch(() => {});
    });
  }, { id: 'operacion_stock.confirmada:woo_stock_sync', priority: 90 });
}
