import { ReciboTesoreriaPdf } from '../../../core/print/basePrintDocument.js';

export class CuentaCorrientePdfService extends ReciboTesoreriaPdf {
  constructor(deps = {}) {
    super(deps);
  }

  drawSectionMovs(ctx, titulo, subtitulo, movs, saldoLabel, saldoVal) {
    const { doc, m, w, borderCol, mutedCol } = ctx;
    ctx.ensureSpace(18);

    doc.text(titulo, m + 3, ctx.y, { size: 9.5, bold: true });
    doc.text(`${saldoLabel}: ${this.fmtMoney(saldoVal)}`, m + w - 3, ctx.y, { size: 9.2, bold: true, align: 'right' });
    ctx.y += 4.2;
    if (subtitulo) {
      doc.text(subtitulo, m + 3, ctx.y, { size: 7.4, color: mutedCol });
      ctx.y += 4.2;
    }

    const cols = [
      { label: 'Fecha', w: 22 },
      { label: 'Comprobante', w: 46 },
      { label: 'Número', w: 38 },
      { label: 'Debe', w: 26, align: 'right' },
      { label: 'Haber', w: 26, align: 'right' },
      { label: 'Saldo', w: w - 7 - 22 - 46 - 38 - 26 - 26, align: 'right' },
    ];

    ctx.drawTableHeaders(cols);

    if (!movs || movs.length === 0) {
      doc.text('Sin movimientos confirmados.', m + 4, ctx.y + 2, { size: 7.8, color: mutedCol });
      ctx.y += 8;
      return;
    }

    const rows = movs.map(mv => [
      this.fmtDate(mv.fecha || ''),
      mv.tipo || '-',
      mv.numero || '-',
      mv.debe > 0 ? this.fmtMoney(mv.debe) : '-',
      mv.haber > 0 ? this.fmtMoney(mv.haber) : '-',
      this.fmtMoney(mv.saldo || 0),
    ]);
    ctx.drawRows(cols, rows, { fontSize: 7.4, boldCols: [5] });

    ctx.y += 4;
    doc.line(m + 2, ctx.y - 2, m + w - 2, ctx.y - 2, { color: borderCol, lineWidth: 0.4 });
  }

  render(payload = {}, emp = {}) {
    const contacto = payload.contacto || {};
    const movsCliente = Array.isArray(payload.movsCliente) ? payload.movsCliente : [];
    const movsProveedor = Array.isArray(payload.movsProveedor) ? payload.movsProveedor : [];
    const saldoCliente = Number(payload.saldoCliente ?? contacto.saldo_cliente ?? 0);
    const saldoProveedor = Number(payload.saldoProveedor ?? contacto.saldo_proveedor ?? 0);

    const ctx = this.createReportSession('EXTRACTO DE CUENTA CORRIENTE', emp);
    const { doc, m, w, fillHeader, borderCol, mutedCol } = ctx;

    const boxH = 14;
    doc.rect(m + 2, ctx.y, w - 4, boxH, { fill: fillHeader, stroke: borderCol, lineWidth: 0.45 });
    doc.text('CONTACTO', m + 4, ctx.y + 1.8, { size: 6.8, bold: true, color: mutedCol });
    doc.text(contacto.razon_social || contacto.nombre || '-', m + 4, ctx.y + 5.2, { size: 9.2, bold: true, maxWidth: w / 2 - 6 });
    const fiscalTxt = [
      contacto.cuit ? `${contacto.tipo_documento || 'CUIT'}: ${contacto.cuit}` : '',
      contacto.condicion_iva || '',
    ].filter(Boolean).join(' · ');
    if (fiscalTxt) doc.text(fiscalTxt, m + 4, ctx.y + 9.6, { size: 7.4, color: mutedCol, maxWidth: w / 2 - 6 });

    const rightX = m + w / 2 + 2;
    doc.text('DOMICILIO / CONTACTO', rightX, ctx.y + 1.8, { size: 6.8, bold: true, color: mutedCol });
    const dirTxt = [contacto.direccion || contacto.direccion_fiscal || '', contacto.localidad || '', contacto.provincia || ''].filter(Boolean).join(', ') || '-';
    doc.text(dirTxt, rightX, ctx.y + 5.2, { size: 8, maxWidth: w / 2 - 6 });
    const telMail = [contacto.telefono || '', contacto.email || ''].filter(Boolean).join(' · ');
    if (telMail) doc.text(telMail, rightX, ctx.y + 9.6, { size: 7.4, color: mutedCol, maxWidth: w / 2 - 6 });

    ctx.y += boxH + 5;

    const mostrarCli = Boolean(contacto.es_cliente) || movsCliente.length > 0;
    const mostrarProv = Boolean(contacto.es_proveedor) || Boolean(contacto.es_taller) || movsProveedor.length > 0;

    if (mostrarCli) {
      this.drawSectionMovs(ctx, 'Cuenta Corriente Cliente', 'Ventas confirmadas (+) vs. Cobros y Notas de Crédito (-)', movsCliente, 'Saldo a Cobrar', saldoCliente);
    }
    if (mostrarProv) {
      this.drawSectionMovs(ctx, 'Cuenta Corriente Proveedor', 'Compras confirmadas (+) vs. Pagos y Notas de Crédito (-)', movsProveedor, 'Saldo a Pagar', saldoProveedor);
    }
    if (!mostrarCli && !mostrarProv) {
      doc.text('Este contacto no registra movimientos de cuenta corriente.', m + 4, ctx.y + 4, { size: 8, color: mutedCol });
    }

    return ctx.finish();
  }
}

export const defaultCuentaCorrientePdfService = new CuentaCorrientePdfService();

export function generateCuentaCorrientePdf(payload = {}, emp = {}) {
  return defaultCuentaCorrientePdfService.render(payload, emp);
}
