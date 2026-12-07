import { ReciboNominaPdf } from '../../../core/print/basePrintDocument.js';

export class NominaPdfService extends ReciboNominaPdf {
  constructor(deps = {}) {
    super(deps);
  }

  render(det = {}, emp = {}) {
    const liq = det.liquidacion || {};
    const items = Array.isArray(det.items) ? det.items : [];
    const sub = [
      `Período: ${liq.periodo || '-'}`,
      `Fecha: ${liq.fecha || '-'}`,
      `Estado: ${liq.estado || '-'}`,
      liq.asiento_id ? `Asiento #${liq.asiento_id}` : '',
    ].filter(Boolean).join(' · ');

    const ctx = this.createReportSession('LIQUIDACIÓN DE SUELDOS Y CARGAS SOCIALES', emp, { subtitle: sub });
    const { doc, m, w, borderCol, mutedCol } = ctx;

    const cols = [
      { label: 'Legajo', w: 18 },
      { label: 'Empleado', w: 46 },
      { label: 'Sector', w: 24 },
      { label: 'Remun.', w: 23, align: 'right' },
      { label: 'No Rem.', w: 20, align: 'right' },
      { label: 'Retenc.', w: 21, align: 'right' },
      { label: 'Contrib.', w: 21, align: 'right' },
      { label: 'Neto', w: w - 7 - 18 - 46 - 24 - 23 - 20 - 21 - 21, align: 'right' },
    ];

    ctx.drawTableHeaders(cols);

    if (!items.length) {
      doc.text('No hay empleados en esta liquidación.', m + 4, ctx.y + 4, { size: 8, color: mutedCol });
      return ctx.finish();
    }

    const rows = items.map(it => [
      it.legajo || '-',
      it.empleado_nombre || '-',
      it.sector || '-',
      this.fmtMoney(it.remunerativo || 0),
      this.fmtMoney(it.no_remunerativo || 0),
      this.fmtMoney(it.retenciones || 0),
      this.fmtMoney(it.contribuciones || 0),
      this.fmtMoney(it.neto || 0),
    ]);
    ctx.drawRows(cols, rows, { fontSize: 7.1, boldCols: [1, 7] });

    ctx.ensureSpace(12);
    ctx.y += 3;
    doc.line(m + 2, ctx.y, m + w - 2, ctx.y, { color: borderCol, lineWidth: 0.5 });
    ctx.y += 3;
    doc.text(
      `Totales — Remun.: ${this.fmtMoney(liq.total_remunerativo)} · No Rem.: ${this.fmtMoney(liq.total_no_remunerativo)} · Retenc.: ${this.fmtMoney(liq.total_retenciones)} · Contrib.: ${this.fmtMoney(liq.total_contribuciones)}`,
      m + 3.5,
      ctx.y,
      { size: 7.5 },
    );
    doc.text(`Total Neto a Pagar: ${this.fmtMoney(liq.total_neto)}`, m + w - 3.5, ctx.y, {
      size: 8.4,
      bold: true,
      align: 'right',
    });

    return ctx.finish();
  }
}

export const defaultNominaPdfService = new NominaPdfService();

export function generateNominaPdf(det = {}, emp = {}) {
  return defaultNominaPdfService.render(det, emp);
}
