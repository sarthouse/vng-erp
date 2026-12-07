import { wrapTextMm } from '../../../core/print/pdfBuilder.js';
import { DocumentoLogisticoPdf } from '../../../core/print/basePrintDocument.js';

export class OrdenPdfService extends DocumentoLogisticoPdf {
  constructor(deps = {}) {
    super(deps);
  }

  buildDocument(doc, detail = {}, emp = {}) {
    const orden = detail.orden || detail || {};
    const lineas = Array.isArray(detail.lineas) ? detail.lineas : [];
    const etapas = Array.isArray(detail.etapas) ? detail.etapas : [];
    const insumos = Array.isArray(detail.insumos) ? detail.insumos : [];

    const ctx = this.createPageContext(doc, emp, 'A4');
    const { m, w, yTop, yBottom, midX, fillHeader, borderCol, mutedCol } = ctx;
    const baseSz = 8.0;

    const headerTop = this.drawTopBand(doc, ctx, 'ORDEN DE PRODUCCIÓN / HOJA DE RUTA DE TALLER');
    const headerH = 34;
    const letterW = 17;
    const letterH = 15;
    const letterX = midX - letterW / 2;

    doc.line(m, headerTop + headerH, m + w, headerTop + headerH, { color: borderCol, lineWidth: 0.8 });
    doc.line(midX, headerTop + letterH + 3, midX, headerTop + headerH, { color: borderCol, lineWidth: 0.6 });

    doc.rect(letterX, headerTop, letterW, letterH, { stroke: borderCol, fill: '#FFFFFF', lineWidth: 0.9 });
    doc.text('OP', midX, headerTop + 2.5, { size: 16, bold: true, align: 'center' });
    doc.text('FÁBRICA', midX, headerTop + letterH - 4.2, { size: 5.8, bold: true, align: 'center' });

    this.drawEmpresa(doc, emp, { x: m + 3, y: headerTop + 2.5, maxW: letterX - m - 5, isCompact: true });

    const rightX = letterX + letterW + 4;
    const rightMaxW = (m + w) - rightX - 3;
    let ry = headerTop + 3;
    doc.text(`ORDEN ${orden.codigo || '#' + (orden.id || '')}`, rightX, ry, { size: 11.5, bold: true, color: borderCol });
    ry += 5.5;
    ry = doc.textBlock(`Modelo: ${orden.plantilla_nombre || '-'}`, rightX, ry, rightMaxW, { size: baseSz + 0.4, bold: true });
    ry = doc.textBlock(`Estado: ${orden.estado || '-'} · Total: ${this.fmtNum(orden.cantidad || 0)} u.`, rightX, ry + 0.5, rightMaxW, { size: baseSz });
    doc.textBlock(`Inicio: ${this.fmtDate(orden.fecha_inicio) || '-'} · Objetivo: ${this.fmtDate(orden.fecha_objetivo) || '-'}`, rightX, ry + 0.5, rightMaxW, { size: baseSz - 0.3, color: mutedCol });

    let curY = headerTop + headerH;

    doc.rect(m, curY, w, 6.2, { stroke: borderCol, fill: fillHeader, lineWidth: 0.6 });
    doc.text('1. CURVA DE VARIANTES / TALLES A PRODUCIR', m + 3, curY + 1.6, { size: baseSz, bold: true });
    curY += 6.2;

    const curvaSummary = lineas.length
      ? lineas.map(l => `${l.combinacion || l.sku || l.producto_nombre}: ${this.fmtNum(l.cantidad)}`).join('   |   ') + `   =>   TOTAL: ${this.fmtNum(orden.cantidad)} u.`
      : `Cantidad total planificada: ${this.fmtNum(orden.cantidad)} u.`;
    const curvaLines = wrapTextMm(curvaSummary, w - 6, baseSz, true);
    const curvaH = Math.max(9, curvaLines.length * 4 + 3);
    doc.rect(m, curY, w, curvaH, { stroke: borderCol, fill: '#FFFFFF', lineWidth: 0.5 });
    doc.textBlock(curvaSummary, m + 3, curY + 2, w - 6, { size: baseSz, bold: true });
    curY += curvaH;

    doc.rect(m, curY, w, 6.2, { stroke: borderCol, fill: fillHeader, lineWidth: 0.6 });
    doc.text('2. HOJA DE RUTA — ETAPAS Y TALLERES ASIGNADOS', m + 3, curY + 1.6, { size: baseSz, bold: true });
    curY += 6.2;

    const thEtH = 6;
    doc.rect(m, curY, w, thEtH, { stroke: borderCol, fill: '#F8FAFC', lineWidth: 0.5 });
    doc.text('# / Etapa', m + 2, curY + 1.4, { size: baseSz - 0.3, bold: true });
    doc.text('Taller / Responsable', m + 52, curY + 1.4, { size: baseSz - 0.3, bold: true });
    doc.text('Fechas Est.', m + 105, curY + 1.4, { size: baseSz - 0.3, bold: true });
    doc.text('Avance', m + 145, curY + 1.4, { size: baseSz - 0.3, bold: true });
    doc.text('Estado', m + w - 2, curY + 1.4, { size: baseSz - 0.3, bold: true, align: 'right' });
    curY += thEtH;

    for (const et of etapas) {
      const rH = 6;
      doc.text(`${et.orden}. ${et.nombre}`, m + 2, curY + 1.4, { size: baseSz - 0.3, bold: true });
      doc.text(String(et.taller_nombre || 'Sin asignar').slice(0, 28), m + 52, curY + 1.4, { size: baseSz - 0.3 });
      doc.text(`${this.fmtDate(et.fecha_inicio_est) || '-'} al ${this.fmtDate(et.fecha_fin_est) || '-'}`, m + 105, curY + 1.4, { size: baseSz - 0.5, color: mutedCol });
      doc.text(`${this.fmtNum(et.cantidad_completada || 0)}/${this.fmtNum(orden.cantidad || 0)}`, m + 145, curY + 1.4, { size: baseSz - 0.3 });
      doc.text(et.estado || 'Pendiente', m + w - 2, curY + 1.4, { size: baseSz - 0.3, bold: true, align: 'right' });
      curY += rH;
      doc.line(m, curY, m + w, curY, { color: '#E2E8F0', lineWidth: 0.35 });
    }

    curY += 2;
    doc.rect(m, curY, w, 6.2, { stroke: borderCol, fill: fillHeader, lineWidth: 0.6 });
    doc.text('3. INSUMOS Y MATERIALES REQUERIDOS POR RECETA', m + 3, curY + 1.6, { size: baseSz, bold: true });
    curY += 6.2;

    const drawInsumosHead = () => {
      doc.rect(m, curY, w, thEtH, { stroke: borderCol, fill: '#F8FAFC', lineWidth: 0.5 });
      doc.text('Etapa', m + 2, curY + 1.4, { size: baseSz - 0.3, bold: true });
      doc.text('Insumo / Material', m + 36, curY + 1.4, { size: baseSz - 0.3, bold: true });
      doc.text('Categoría', m + 115, curY + 1.4, { size: baseSz - 0.3, bold: true });
      doc.text('Cant. Requerida', m + 162, curY + 1.4, { size: baseSz - 0.3, bold: true, align: 'right' });
      doc.text('Stock Act.', m + w - 2, curY + 1.4, { size: baseSz - 0.3, bold: true, align: 'right' });
      curY += thEtH;
    };
    drawInsumosHead();

    const signH = 22;
    const footerTop = yBottom - signH;

    for (const ins of insumos) {
      const rH = 5.8;
      if (curY + rH > footerTop - 2) {
        const contCtx = this.createPageContext(doc, emp, 'A4');
        curY = this.drawTopBand(doc, contCtx, 'ORDEN DE PRODUCCIÓN · INSUMOS (CONTINUACIÓN)') + 2;
        drawInsumosHead();
      }
      doc.text(String(ins.etapa_nombre || 'General').slice(0, 16), m + 2, curY + 1.3, { size: baseSz - 0.5, color: mutedCol });
      doc.text(String(ins.producto_nombre || '-').slice(0, 42), m + 36, curY + 1.3, { size: baseSz - 0.3, bold: true });
      doc.text(String(ins.categoria || '-').slice(0, 18), m + 115, curY + 1.3, { size: baseSz - 0.5, color: mutedCol });
      doc.text(`${this.fmtNum(ins.cantidad_requerida, 2)} ${ins.udm || ''}`, m + 162, curY + 1.3, { size: baseSz - 0.3, bold: true, align: 'right' });
      doc.text(`${this.fmtNum(ins.stock_actual, 2)}`, m + w - 2, curY + 1.3, { size: baseSz - 0.4, color: mutedCol, align: 'right' });
      curY += rH;
      doc.line(m, curY, m + w, curY, { color: '#E2E8F0', lineWidth: 0.35 });
    }

    doc.rect(m, footerTop, w, signH, { stroke: borderCol, fill: '#FFFFFF', lineWidth: 0.6 });
    doc.rect(m, footerTop, w, 5.2, { stroke: borderCol, fill: fillHeader, lineWidth: 0.5 });
    doc.text('CONTROL DE TALLER Y RECEPCIÓN DE ORDEN', m + 3, footerTop + 1.2, { size: baseSz - 0.2, bold: true });
    doc.text(
      `Costo Procesos Est.: ${this.fmtMoney(orden.costo_procesos_est || 0)} · Costo Real: ${this.fmtMoney(orden.costo_procesos_real || 0)}`,
      m + w - 3,
      footerTop + 1.2,
      { size: baseSz - 0.4, align: 'right', color: mutedCol },
    );

    const lineY = footerTop + 15.5;
    doc.text('Responsable Producción:', m + 4, footerTop + 8.5, { size: baseSz - 0.3, bold: true });
    doc.line(m + 42, lineY, midX - 8, lineY, { color: '#334155', lineWidth: 0.5 });
    doc.text('Conformidad Taller / Control:', midX + 4, footerTop + 8.5, { size: baseSz - 0.3, bold: true });
    doc.line(midX + 48, lineY, m + w - 6, lineY, { color: '#334155', lineWidth: 0.5 });

    this.stampFooter(doc, emp, { margin: m });
  }
}

export const defaultOrdenPdfService = new OrdenPdfService();

export function generateOrdenPdf(detail = {}, emp = {}) {
  return defaultOrdenPdfService.render(detail, emp);
}
