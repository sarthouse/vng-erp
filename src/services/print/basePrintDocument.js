import { PdfDocument, PAGE_SIZES_MM, fmtDateAr, fmtNumAr } from './pdfBuilder.js';
import {
  drawEmpresaBlock,
  stampUnifiedFooter,
  drawFiscalSheetHeader,
  drawTicketHeader,
} from './printLayout.js';
import { PdfTheme, fmtMoneyAr, resolveCopyLabels, resolvePrintFormat } from './pdfTheme.js';

/**
 * Clase base abstracta (Template Method) para generadores PDF nativos sobre PdfDocument.
 * Garantiza SSOT visual (PdfTheme), DI sin acceso a repositorios y ciclo de renderizado uniforme.
 */
export class BasePrintDocument {
  constructor(deps = {}) {
    this.PdfDocumentClass = deps.PdfDocumentClass || PdfDocument;
    this.themeProvider = deps.themeProvider || PdfTheme;
  }

  createDocument() {
    return new this.PdfDocumentClass();
  }

  resolveTheme(emp = {}) {
    return this.themeProvider.resolve(emp);
  }

  fmtMoney(n) {
    return fmtMoneyAr(n);
  }

  fmtDate(val) {
    return fmtDateAr(val);
  }

  fmtNum(n, dec = 2) {
    return fmtNumAr(n, dec);
  }

  /**
   * Inicializa una página estándar (A4 / A5) con marco exterior opcional y métricas calculadas.
   */
  createPageContext(doc, emp = {}, fmt = 'A4', { drawFrame = true, lineWidth = 0.85 } = {}) {
    const spec = this.themeProvider.getPageSpec(fmt);
    const theme = this.resolveTheme(emp);
    const typo = this.themeProvider.getTypography(fmt);
    doc.addPage(spec.w, spec.h);

    const m = spec.margin;
    const w = spec.w - m * 2;
    const yTop = m;
    const yBottom = spec.h - m;
    const midX = m + w / 2;

    if (drawFrame) {
      doc.rect(m, yTop, w, yBottom - yTop, { stroke: theme.borderCol, lineWidth });
    }

    return {
      doc,
      spec,
      theme,
      typo,
      m,
      w,
      yTop,
      yBottom,
      midX,
      isA5: fmt === 'A5',
      baseSz: typo.base,
      fillHeader: theme.fillHeader,
      borderCol: theme.borderCol,
      mutedCol: theme.mutedCol,
      fillTotal: theme.fillTotal,
      totalTextCol: theme.totalTextCol,
    };
  }

  /**
   * Crea un contexto multipágina para listados y reportes tabulares.
   */
  createReportSession(title, emp = {}, { subtitle = '', fmt = 'A4' } = {}) {
    const doc = this.createDocument();
    const spec = this.themeProvider.getPageSpec(fmt);
    const theme = this.resolveTheme(emp);
    const m = spec.margin;
    const w = spec.w - m * 2;
    const yBottom = spec.h - m;

    const ctx = {
      doc,
      spec,
      theme,
      m,
      w,
      yBottom,
      fillHeader: theme.fillHeader,
      borderCol: theme.borderCol,
      mutedCol: theme.mutedCol,
      y: m,
      pageNum: 0,
    };

    const startPage = (isFirst = false) => {
      doc.addPage(spec.w, spec.h);
      ctx.pageNum += 1;
      doc.rect(m, m, w, yBottom - m, { stroke: theme.borderCol, lineWidth: 0.75 });

      const topBarH = 6.5;
      doc.rect(m, m, w, topBarH, { stroke: theme.borderCol, fill: theme.fillHeader, lineWidth: 0.55 });
      doc.text(title, m + w / 2, m + 1.6, { size: 8.5, bold: true, align: 'center' });

      if (isFirst) {
        const endLeftY = drawEmpresaBlock(doc, emp, {
          x: m + 3,
          y: m + topBarH + 2,
          maxW: w - 62,
          isCompact: true,
        });
        const hoy = this.fmtDate(new Date().toISOString().slice(0, 10));
        doc.text(`Emitido: ${hoy}`, m + w - 3, m + topBarH + 2.8, { size: 7.5, align: 'right', color: theme.mutedCol });
        if (subtitle) {
          doc.textBlock(subtitle, m + w - 58, m + topBarH + 7, 55, { size: 7.5, align: 'right', color: theme.mutedCol });
        }
        const hdrBottom = Math.max(m + topBarH + 13, endLeftY + 2);
        doc.line(m, hdrBottom, m + w, hdrBottom, { color: theme.borderCol, lineWidth: 0.6 });
        ctx.y = hdrBottom + 3;
      } else {
        ctx.y = m + topBarH + 3;
      }
    };

    ctx.ensureSpace = (neededMm, onNewPage) => {
      if (ctx.y + neededMm > yBottom - 4) {
        startPage(false);
        if (typeof onNewPage === 'function') onNewPage();
      }
    };

    ctx.drawTableHeaders = (cols) => {
      const thH = 6.5;
      ctx.ensureSpace(thH + 6);
      doc.rect(m, ctx.y, w, thH, { stroke: theme.borderCol, fill: theme.fillHeader, lineWidth: 0.55 });
      let cx = m + 3;
      for (const col of cols) {
        const tx = col.align === 'right' ? cx + col.w - 2 : cx;
        doc.text(col.label, tx, ctx.y + 1.7, { size: 7.5, bold: true, align: col.align || 'left' });
        cx += col.w;
      }
      ctx.y += thH;
    };

    ctx.drawRows = (cols, rows, { fontSize = 7.3, boldCols = [] } = {}) => {
      const boldSet = new Set(boldCols);
      for (const vals of rows) {
        ctx.ensureSpace(6, () => ctx.drawTableHeaders(cols));
        let x = m + 3.5;
        const rowY = ctx.y + 1.2;
        vals.forEach((val, idx) => {
          const c = cols[idx];
          const tx = c.align === 'right' ? x + c.w - 2 : x;
          doc.text(String(val ?? ''), tx, rowY, {
            size: fontSize,
            bold: boldSet.has(idx),
            align: c.align || 'left',
            maxWidth: c.w - 2,
          });
          x += c.w;
        });
        ctx.y += 5;
        doc.line(m + 2, ctx.y, m + w - 2, ctx.y, { color: theme.rowDividerCol, lineWidth: 0.25 });
      }
    };

    ctx.finish = (extraText = '') => {
      this.stampFooter(doc, emp, { margin: m, extraText });
      return doc.toBuffer();
    };

    startPage(true);
    return ctx;
  }

  drawTopBand(doc, ctx, title, { h = 6.5, fontSize = 8.5 } = {}) {
    doc.rect(ctx.m, ctx.yTop, ctx.w, h, { stroke: ctx.borderCol, fill: ctx.fillHeader, lineWidth: 0.6 });
    doc.text(title, ctx.midX, ctx.yTop + (h > 6 ? 1.6 : 1.3), {
      size: fontSize,
      bold: true,
      align: 'center',
    });
    return ctx.yTop + h;
  }

  drawFiscalHeader(doc, ctx, emp, opts) {
    return drawFiscalSheetHeader(doc, {
      m: ctx.m,
      w: ctx.w,
      yTop: ctx.yTop,
      isA5: ctx.isA5,
      emp,
      ...opts,
    });
  }

  drawTicketHeader(doc, emp, opts) {
    return drawTicketHeader(doc, emp, opts);
  }

  drawEmpresa(doc, emp, opts) {
    return drawEmpresaBlock(doc, emp, opts);
  }

  drawSignatureLine(doc, ctx, { x, y, width = 58, label = 'Firma y Sello' }) {
    doc.line(x, y, x + width, y, { color: ctx.borderCol, lineWidth: 0.5 });
    doc.text(label, x + width / 2, y + 3, { size: 7.5, color: ctx.mutedCol, align: 'center' });
  }

  stampFooter(doc, emp = {}, opts = {}) {
    stampUnifiedFooter(doc, emp, opts);
  }

  /**
   * Template Method principal: subclase implementa buildDocument(doc, data, emp, options).
   */
  render(data = {}, emp = {}, options = {}) {
    const doc = this.createDocument();
    this.buildDocument(doc, data, emp, options);
    return doc.toBuffer();
  }

  buildDocument() {
    throw new Error(`${this.constructor.name} debe implementar buildDocument(doc, data, emp, options)`);
  }
}

/**
 * Familia: Comprobantes Fiscales y Comerciales (Ventas, NC/ND).
 */
export class ComprobanteFiscalPdf extends BasePrintDocument {
  resolveCopiesAndFormat(data = {}, emp = {}, allowed = ['A4', 'A5', 'ticket80', 'ticket58']) {
    const fmt = resolvePrintFormat(data.formato, emp.print_formato_comprobante, allowed);
    const copies = resolveCopyLabels(data.copias, emp.print_copias_defecto);
    return { fmt, copies, isTicket: fmt === 'ticket80' || fmt === 'ticket58' };
  }
}

/**
 * Familia: Documentos Logísticos y Técnicos (Remitos, Órdenes de Producción, Presupuestos, Recetas).
 */
export class DocumentoLogisticoPdf extends BasePrintDocument {
  resolveCopiesAndFormat(data = {}, emp = {}, allowed = ['A4', 'A5']) {
    const fmt = resolvePrintFormat(data.formato, emp.print_formato_comprobante, allowed);
    const copies = resolveCopyLabels(data.copias, emp.print_copias_defecto);
    return { fmt, copies };
  }
}

/**
 * Familia: Tesorería, Retenciones, Cuenta Corriente y Reportes de Inventario.
 */
export class ReciboTesoreriaPdf extends BasePrintDocument {}

/**
 * Familia: Nómina y Recibos de Sueldo.
 */
export class ReciboNominaPdf extends BasePrintDocument {}
