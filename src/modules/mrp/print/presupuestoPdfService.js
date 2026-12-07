import { wrapTextMm } from '../../../core/print/pdfBuilder.js';
import { DocumentoLogisticoPdf } from '../../../core/print/basePrintDocument.js';

export class PresupuestoPdfService extends DocumentoLogisticoPdf {
  constructor(deps = {}) {
    super(deps);
  }

  buildDocument(doc, presupuesto = {}, emp = {}) {
    const ctx = this.createPageContext(doc, emp, 'A4');
    const { m, w, yBottom, midX, fillHeader, borderCol, mutedCol, theme, baseSz } = ctx;

    const headerTop = this.drawTopBand(doc, ctx, 'PRESUPUESTO DE PRODUCCIÓN / SNAPSHOT DE INSUMOS');
    const headerH = 34;
    const letterW = 17;
    const letterH = 15;
    const letterX = midX - letterW / 2;

    doc.line(m, headerTop + headerH, m + w, headerTop + headerH, { color: borderCol, lineWidth: 0.8 });
    doc.line(midX, headerTop + letterH + 3, midX, headerTop + headerH, { color: borderCol, lineWidth: 0.6 });

    doc.rect(letterX, headerTop, letterW, letterH, { stroke: borderCol, fill: '#FFFFFF', lineWidth: 0.9 });
    doc.text('P', midX, headerTop + 2.2, { size: 19, bold: true, align: 'center' });
    doc.text('INTERNO', midX, headerTop + letterH - 4.2, { size: 6, bold: true, align: 'center' });

    this.drawEmpresa(doc, emp, { x: m + 3, y: headerTop + 2.5, maxW: letterX - m - 5, isCompact: true });

    const rightX = letterX + letterW + 4;
    const rightMaxW = (m + w) - rightX - 3;
    let ry = headerTop + 3;
    doc.text('PRESUPUESTO TÉCNICO', rightX, ry, { size: 11.5, bold: true, color: borderCol });
    ry += 5.8;
    ry = doc.textBlock(`Número: #${presupuesto.id || '-'}`, rightX, ry, rightMaxW, { size: baseSz + 0.5, bold: true });
    ry = doc.textBlock(`Fecha: ${this.fmtDate(presupuesto.fecha) || '-'}`, rightX, ry + 0.6, rightMaxW, { size: baseSz });
    doc.textBlock(`Total Pares / Unid.: ${this.fmtNum(presupuesto.total_pares || 0)}`, rightX, ry + 0.6, rightMaxW, { size: baseSz, bold: true });

    let curY = headerTop + headerH;
    const metaH = 14;
    doc.rect(m, curY, w, metaH, { stroke: borderCol, fill: theme.eco ? '#FFFFFF' : '#F8FAFC', lineWidth: 0.6 });
    doc.textBlock(`Título / Referencia: ${presupuesto.titulo || '-'}`, m + 3, curY + 2.5, w - 6, { size: baseSz + 0.5, bold: true });
    if (presupuesto.observaciones) {
      doc.textBlock(`Observaciones: ${presupuesto.observaciones}`, m + 3, curY + 7.5, w - 6, { size: baseSz - 0.3, color: mutedCol });
    }
    curY += metaH;

    const items = Array.isArray(presupuesto.items) ? presupuesto.items : [];
    const summaryH = 10;
    const footerTop = yBottom - summaryH;
    doc.rect(m, footerTop, w, summaryH, { stroke: borderCol, fill: fillHeader, lineWidth: 0.7 });
    doc.text(`Total de Insumos: ${items.length} ítem(s) · Pares calculados: ${this.fmtNum(presupuesto.total_pares || 0)}`, m + 3, footerTop + 3, { size: baseSz + 0.3, bold: true });
    doc.text(`TOTAL PRESUPUESTO: ${this.fmtMoney(presupuesto.total_monto || 0)}`, m + w - 3, footerTop + 3, { size: 10, bold: true, align: 'right' });

    const thH = 7;
    const cProdW = 62;
    const cCatW = 28;
    const cProvW = 30;
    const cPreW = 22;
    const cCantW = 22;
    const cSubW = w - cProdW - cCatW - cProvW - cPreW - cCantW;
    const xProd = m;
    const xCat = xProd + cProdW;
    const xProv = xCat + cCatW;
    const xPre = xProv + cProvW;
    const xCant = xPre + cPreW;
    const xSub = xCant + cCantW;

    const drawItemsHead = () => {
      doc.rect(m, curY, w, thH, { stroke: borderCol, fill: fillHeader, lineWidth: 0.6 });
      doc.text('Insumo / Producto', xProd + 2, curY + 2, { size: baseSz, bold: true });
      doc.text('Categoría', xCat + 2, curY + 2, { size: baseSz, bold: true });
      doc.text('Proveedor', xProv + 2, curY + 2, { size: baseSz, bold: true });
      doc.text('Precio Unit.', xPre + cPreW - 2, curY + 2, { size: baseSz, bold: true, align: 'right' });
      doc.text('A Comprar', xCant + cCantW - 2, curY + 2, { size: baseSz, bold: true, align: 'right' });
      doc.text('Subtotal', xSub + cSubW - 2, curY + 2, { size: baseSz, bold: true, align: 'right' });
      curY += thH;
    };
    drawItemsHead();

    for (const it of items) {
      const rowH = 6.2;
      if (curY + rowH > footerTop - 2) {
        const contCtx = this.createPageContext(doc, emp, 'A4');
        curY = this.drawTopBand(doc, contCtx, 'PRESUPUESTO DE PRODUCCIÓN · CONTINUACIÓN') + 2;
        drawItemsHead();
      }
      const nomLines = wrapTextMm(it.nombre || '-', cProdW - 3, baseSz - 0.4, true);
      doc.text(nomLines[0] || '-', xProd + 2, curY + 1.5, { size: baseSz - 0.4, bold: true });
      doc.text(String(it.categoria || '-').slice(0, 18), xCat + 2, curY + 1.5, { size: baseSz - 0.5, color: mutedCol });
      doc.text(String(it.proveedor_nombre || '-').slice(0, 18), xProv + 2, curY + 1.5, { size: baseSz - 0.5, color: mutedCol });
      doc.text(this.fmtMoney(it.precio_unitario), xPre + cPreW - 2, curY + 1.5, { size: baseSz - 0.4, align: 'right' });
      doc.text(`${this.fmtNum(it.a_comprar ?? it.cantidad, 3)} ${it.udm || ''}`, xCant + cCantW - 2, curY + 1.5, { size: baseSz - 0.4, align: 'right' });
      doc.text(this.fmtMoney(it.subtotal), xSub + cSubW - 2, curY + 1.5, { size: baseSz - 0.4, bold: true, align: 'right' });
      curY += rowH;
      doc.line(m, curY, m + w, curY, { color: '#E2E8F0', lineWidth: 0.35 });
    }

    this.stampFooter(doc, emp, { margin: m });
  }
}

export const defaultPresupuestoPdfService = new PresupuestoPdfService();

export function generatePresupuestoPdf(presupuesto = {}, emp = {}) {
  return defaultPresupuestoPdfService.render(presupuesto, emp);
}
