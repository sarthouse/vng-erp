import { defaultVentaService } from './ventaService.js';
import * as afipService from '../../afip/services/afipService.js';
import { resolveLetraFiscal } from '../../afip/services/fiscalRules.js';
import { getEmpresaConfig } from '../../base/services/configService.js';
import { ESTADOS_VENTA, CARACTERES_DOCUMENTO, CLASES_DOCUMENTO } from '../../../core/stateMachine.js';

/**
 * Facturación diferida de tickets internos X (p. ej. POS con AFIP caído o sin configurar).
 * La factura fiscal queda vinculada al ticket y es solo documental: no vuelve a mover
 * stock, asiento ni cobro (esos efectos ya los generó el ticket X).
 */
export class TicketFacturacionService {
  constructor({
    ventaSvc = defaultVentaService,
    afipSvc = afipService,
    resolveLetra = resolveLetraFiscal,
    empresaConfig = getEmpresaConfig,
  } = {}) {
    this.ventaSvc = ventaSvc;
    this.afipSvc = afipSvc;
    this.resolveLetra = resolveLetra;
    this.empresaConfig = empresaConfig;
  }

  listPendientes() {
    return this.ventaSvc.ventaRepo.query()
      .where('pendiente_factura', 1)
      .all()
      .filter(v => !v.facturado_por_id && v.estado !== ESTADOS_VENTA.ANULADA);
  }

  marcarPendiente(ticketId, pendiente = true) {
    this.ventaSvc.ventaRepo.update(Number(ticketId), { pendiente_factura: pendiente ? 1 : 0 });
  }

  async facturarTicket(ticketId, user = null) {
    const det = this.ventaSvc.getVentaById(Number(ticketId));
    if (!det) throw new Error('Ticket no encontrado');
    const tk = det.venta;
    if (tk.caracter !== CARACTERES_DOCUMENTO.INTERNO) throw new Error('Solo se pueden facturar tickets internos X.');
    if (![ESTADOS_VENTA.CONFIRMADA, ESTADOS_VENTA.ENTREGADA].includes(tk.estado)) {
      throw new Error('El ticket debe estar Confirmado o Entregado para facturarse.');
    }
    if (tk.facturado_por_id) throw new Error('Este ticket ya fue facturado.');

    this.afipSvc.assertAfipEntornoConfigurado();

    const emp = this.empresaConfig() || {};
    const cli = this.ventaSvc.contactoRepo.findById(tk.contacto_id) || {};
    const letra = this.resolveLetra(emp.condicion_iva, cli.condicion_iva || 'Consumidor Final') || 'B';
    const alic = Number(emp.alicuota_iva_ventas_defecto ?? emp.alicuota_iva_defecto ?? 21);

    const fiscalId = this.ventaSvc.createVenta({
      contacto_id: tk.contacto_id,
      caracter: CARACTERES_DOCUMENTO.FISCAL,
      clase_documento: CLASES_DOCUMENTO.FACTURA,
      tipo_comprobante: `FA-${letra}`,
      punto_venta: tk.punto_venta || undefined,
      fecha: new Date().toISOString().slice(0, 10),
      estado: ESTADOS_VENTA.BORRADOR,
      ubicacion_id: tk.ubicacion_id || undefined,
      moneda: tk.moneda,
      tipo_cambio: tk.tipo_cambio,
      solo_documental: 1,
      ticket_origen_id: tk.id,
      observaciones: `Factura del ticket ${tk.numero || `#${tk.id}`}`,
      lineas: det.lineas.map(l => ({
        producto_id: l.producto_id,
        tipo_linea: l.tipo_linea || 'producto',
        descripcion: l.descripcion,
        cantidad: l.cantidad,
        udm: l.udm,
        precio_unitario: l.precio_unitario,
        descuento_pct: l.descuento_pct || 0,
        alicuota_iva: alic,
      })),
    }, user);

    let cae;
    try {
      cae = await this.afipSvc.emitirFacturaAfip(fiscalId);
    } catch (err) {
      this.ventaSvc.deleteVenta(fiscalId);
      this.marcarPendiente(tk.id, true);
      throw err;
    }

    this.ventaSvc.ventaRepo.update(fiscalId, { estado: ESTADOS_VENTA.CONFIRMADA });
    this.ventaSvc.ventaRepo.update(tk.id, { facturado_por_id: fiscalId, pendiente_factura: 0 });
    return { ...cae, venta_fiscal_id: fiscalId, ticket_id: tk.id };
  }
}

export const defaultTicketFacturacionService = new TicketFacturacionService();
export const listTicketsPendientesFactura = (...a) => defaultTicketFacturacionService.listPendientes(...a);
export const facturarTicket = (...a) => defaultTicketFacturacionService.facturarTicket(...a);
