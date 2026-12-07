import zlib from 'node:zlib';

/**
 * Motor nativo de manipulación PDF en Node.js puro (cero dependencias externas).
 * Soporta PDFs estándar (xref clásico, sin cifrado ni ObjStm comprimido):
 *  - inspectPdf(buf): cuenta páginas y lista campos AcroForm (/T, /FT, /V)
 *  - mergePdfs(buffers): fusiona múltiples PDFs en uno
 *  - splitPdf(buf, pages1Based): extrae un subconjunto de páginas (1-based)
 *  - annotatePdf(buf, annotations): estampa texto, cajas/resaltados o sellos en coordenadas mm
 *  - fillPdfForm(buf, valuesMap): completa campos AcroForm (/V) y activa /NeedAppearances
 */

const MM_TO_PT = 72 / 25.4;

function escPdfStr(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function pdfError(msg) {
  const err = new Error(msg);
  err.status = 400;
  return err;
}

/** Parsea los objetos indirectos `N G obj ... endobj` de un PDF con xref clásico. */
function parsePdfObjects(buf) {
  if (!Buffer.isBuffer(buf) || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw pdfError('El archivo no es un PDF válido.');
  }
  const raw = buf.toString('latin1');
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s+<</.test(raw)) {
    throw pdfError('El PDF está protegido con contraseña/cifrado y no puede editarse.');
  }
  if (/\/Type\s*\/ObjStm\b/.test(raw)) {
    throw pdfError('El PDF usa flujos de objetos comprimidos (PDF 1.5+ ObjStm) no soportados por el motor nativo.');
  }

  const objects = new Map();
  const objRe = /(?:^|[\r\n])\s*(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj/g;
  let m;
  while ((m = objRe.exec(raw)) !== null) {
    objects.set(Number(m[1]), { id: Number(m[1]), gen: Number(m[2]), body: m[3].trim() });
  }

  // Root / Catalog
  const rootMatch = raw.match(/\/Root\s+(\d+)\s+\d+\s+R/);
  if (!rootMatch) throw pdfError('No se encontró el catálogo raíz (/Root) del PDF.');
  const rootId = Number(rootMatch[1]);

  return { raw, objects, rootId };
}

function resolveRef(objects, str) {
  const m = String(str || '').match(/(\d+)\s+\d+\s+R/);
  return m ? Number(m[1]) : null;
}

/** Recorre el árbol /Pages y devuelve los IDs de las páginas hoja en orden. */
function collectPageIds(objects, rootId) {
  const root = objects.get(rootId);
  if (!root) throw pdfError('Catálogo /Root inexistente.');
  const pagesId = resolveRef(objects, root.body.match(/\/Pages\s+\d+\s+\d+\s+R/)?.[0]);
  if (!pagesId) throw pdfError('No se encontró el árbol /Pages.');

  const pages = [];
  const seen = new Set();
  const walk = (nodeId) => {
    if (seen.has(nodeId)) return;
    seen.add(nodeId);
    const node = objects.get(nodeId);
    if (!node) return;
    const kidsMatch = node.body.match(/\/Kids\s*\[([\s\S]*?)\]/);
    if (kidsMatch && /\/Type\s*\/Pages\b/.test(node.body)) {
      const refs = [...kidsMatch[1].matchAll(/(\d+)\s+\d+\s+R/g)].map((r) => Number(r[1]));
      for (const kidId of refs) walk(kidId);
    } else if (/\/Type\s*\/Page\b/.test(node.body)) {
      pages.push(nodeId);
    }
  };
  walk(pagesId);
  return { pagesId, pageIds: pages };
}

/** Reescribe todas las referencias `N G R` dentro de un cuerpo de objeto usando un mapa de IDs. */
function remapRefs(body, idMap) {
  const streamIdx = body.indexOf('stream');
  const head = streamIdx >= 0 ? body.slice(0, streamIdx) : body;
  const tail = streamIdx >= 0 ? body.slice(streamIdx) : '';
  const mappedHead = head.replace(/\b(\d+)\s+0\s+R\b/g, (_, oldId) => {
    const next = idMap.get(Number(oldId));
    return next ? `${next} 0 R` : `${oldId} 0 R`;
  });
  return mappedHead + tail;
}

/** Ensambla un PDF válido a partir de un Map<id, bodyString> y el ID de /Root. */
function serializePdf(objectsMap, rootId) {
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const chunks = [Buffer.from(header, 'latin1')];
  let offset = chunks[0].length;
  const ids = [...objectsMap.keys()].sort((a, b) => a - b);
  const maxId = ids.length ? ids[ids.length - 1] : 0;
  const offsets = new Map();

  for (const id of ids) {
    offsets.set(id, offset);
    const chunk = Buffer.from(`${id} 0 obj\n${objectsMap.get(id)}\nendobj\n`, 'latin1');
    chunks.push(chunk);
    offset += chunk.length;
  }

  const xrefStart = offset;
  const xrefLines = ['xref', `0 ${maxId + 1}`, '0000000000 65535 f '];
  for (let i = 1; i <= maxId; i++) {
    const off = offsets.get(i);
    xrefLines.push(off !== undefined ? `${String(off).padStart(10, '0')} 00000 n ` : '0000000000 65535 f ');
  }
  const trailer = `${xrefLines.join('\n')}\ntrailer\n<< /Size ${maxId + 1} /Root ${rootId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(trailer, 'latin1'));
  return Buffer.concat(chunks);
}

/** Inspecciona un PDF: cantidad de páginas y campos de formulario AcroForm. */
export function inspectPdf(buf) {
  const { objects, rootId } = parsePdfObjects(buf);
  const { pageIds } = collectPageIds(objects, rootId);
  const fields = [];
  for (const [id, obj] of objects.entries()) {
    if (!/\/T\s*\(([^)]*)\)/.test(obj.body)) continue;
    if (!/\/FT\s*\/(Tx|Btn|Ch|Sig)|\/Subtype\s*\/Widget/.test(obj.body)) continue;
    const name = obj.body.match(/\/T\s*\(([^)]*)\)/)?.[1] || '';
    const ft = obj.body.match(/\/FT\s*\/(Tx|Btn|Ch|Sig)/)?.[1] || 'Tx';
    const valStr = obj.body.match(/\/V\s*\(([^)]*)\)/)?.[1];
    const valName = obj.body.match(/\/V\s*\/([^\s/>]+)/)?.[1];
    fields.push({
      id,
      name,
      type: ft === 'Btn' ? 'checkbox' : 'text',
      value: valStr !== undefined ? valStr : (valName || ''),
    });
  }
  return { pageCount: pageIds.length, fields };
}

/** Extrae un subconjunto de páginas (1-based) de un PDF y devuelve un nuevo Buffer PDF. */
export function splitPdf(buf, pages1Based = []) {
  const { objects, rootId } = parsePdfObjects(buf);
  const { pageIds } = collectPageIds(objects, rootId);
  const wanted = [...new Set(pages1Based.map(Number).filter((n) => n >= 1 && n <= pageIds.length))];
  if (!wanted.length) throw pdfError(`Indicá al menos una página válida entre 1 y ${pageIds.length}.`);

  const selectedPageIds = wanted.map((n) => pageIds[n - 1]);
  const rootObj = objects.get(rootId);
  const origPagesId = resolveRef(objects, rootObj.body.match(/\/Pages\s+\d+\s+\d+\s+R/)?.[0]);

  // Recolecta solo los objetos referenciados por las páginas elegidas
  const needed = new Set();
  const queue = [...selectedPageIds];
  while (queue.length) {
    const id = queue.shift();
    if (needed.has(id) || id === origPagesId) continue;
    needed.add(id);
    const obj = objects.get(id);
    if (!obj) continue;
    const head = obj.body.indexOf('stream') >= 0 ? obj.body.slice(0, obj.body.indexOf('stream')) : obj.body;
    for (const ref of head.matchAll(/\b(\d+)\s+0\s+R\b/g)) {
      const refId = Number(ref[1]);
      if (refId !== origPagesId && !needed.has(refId)) queue.push(refId);
    }
  }

  const outMap = new Map();
  const idMap = new Map();
  let nextId = 1;
  const newRootId = nextId++;
  const newPagesId = nextId++;
  for (const oldId of needed) idMap.set(oldId, nextId++);

  for (const oldId of needed) {
    let body = remapRefs(objects.get(oldId).body, idMap);
    if (selectedPageIds.includes(oldId)) {
      body = body.replace(/\/Parent\s+\d+\s+\d+\s+R/, `/Parent ${newPagesId} 0 R`);
    }
    outMap.set(idMap.get(oldId), body);
  }

  const kidsStr = selectedPageIds.map((p) => `${idMap.get(p)} 0 R`).join(' ');
  outMap.set(newPagesId, `<< /Type /Pages /Count ${selectedPageIds.length} /Kids [ ${kidsStr} ] >>`);
  outMap.set(newRootId, `<< /Type /Catalog /Pages ${newPagesId} 0 R >>`);
  return serializePdf(outMap, newRootId);
}

/** Fusiona múltiples PDFs en orden y devuelve el Buffer resultante. */
export function mergePdfs(buffers = []) {
  if (!Array.isArray(buffers) || buffers.length < 2) {
    throw pdfError('Seleccioná al menos 2 PDFs para fusionar.');
  }
  const outMap = new Map();
  let nextId = 1;
  const newRootId = nextId++;
  const newPagesId = nextId++;
  const allNewPageIds = [];

  for (const buf of buffers) {
    const { objects, rootId } = parsePdfObjects(buf);
    const { pagesId, pageIds } = collectPageIds(objects, rootId);
    const idMap = new Map();
    for (const oldId of objects.keys()) {
      if (oldId === rootId || oldId === pagesId) continue;
      idMap.set(oldId, nextId++);
    }
    for (const [oldId, obj] of objects.entries()) {
      if (oldId === rootId || oldId === pagesId) continue;
      let body = remapRefs(obj.body, idMap);
      if (pageIds.includes(oldId)) {
        body = body.replace(/\/Parent\s+\d+\s+\d+\s+R/, `/Parent ${newPagesId} 0 R`);
        allNewPageIds.push(idMap.get(oldId));
      }
      outMap.set(idMap.get(oldId), body);
    }
  }

  if (!allNewPageIds.length) throw pdfError('No se encontraron páginas para fusionar.');
  const kidsStr = allNewPageIds.map((p) => `${p} 0 R`).join(' ');
  outMap.set(newPagesId, `<< /Type /Pages /Count ${allNewPageIds.length} /Kids [ ${kidsStr} ] >>`);
  outMap.set(newRootId, `<< /Type /Catalog /Pages ${newPagesId} 0 R >>`);
  return serializePdf(outMap, newRootId);
}

/**
 * Estampa anotaciones (texto, nota destacada, sello) sobre un PDF existente.
 * @param {Buffer} buf
 * @param {Array<{ page?: number, type?: 'text'|'highlight'|'stamp', text?: string, xMm?: number, yMm?: number, wMm?: number, hMm?: number, size?: number }>} annotations
 */
export function annotatePdf(buf, annotations = []) {
  if (!Array.isArray(annotations) || !annotations.length) {
    throw pdfError('Agregá al menos una anotación.');
  }
  const { objects, rootId } = parsePdfObjects(buf);
  const { pageIds } = collectPageIds(objects, rootId);
  const outMap = new Map();
  let maxId = 0;
  for (const [id, obj] of objects.entries()) {
    outMap.set(id, obj.body);
    if (id > maxId) maxId = id;
  }

  // Fuente Helvetica básica para anotaciones
  const fontId = ++maxId;
  outMap.set(fontId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  const byPage = new Map();
  for (const a of annotations) {
    const pNum = Math.min(Math.max(Number(a.page || 1), 1), pageIds.length);
    if (!byPage.has(pNum)) byPage.set(pNum, []);
    byPage.get(pNum).push(a);
  }

  for (const [pNum, list] of byPage.entries()) {
    const pageId = pageIds[pNum - 1];
    let pageBody = outMap.get(pageId);
    const mediaMatch = pageBody.match(/\/MediaBox\s*\[\s*([\d.\s-]+)\]/);
    const mb = mediaMatch ? mediaMatch[1].trim().split(/\s+/).map(Number) : [0, 0, 595.28, 841.89];
    const pageH = mb[3] || 841.89;

    const ops = ['q'];
    for (const a of list) {
      const xPt = (Number(a.xMm ?? 20)) * MM_TO_PT;
      const yPt = pageH - (Number(a.yMm ?? 30)) * MM_TO_PT;
      const sz = Number(a.size || 10);
      if (a.type === 'highlight') {
        const wPt = (Number(a.wMm || 60)) * MM_TO_PT;
        const hPt = (Number(a.hMm || 8)) * MM_TO_PT;
        ops.push(`1 0.95 0.6 rg ${xPt.toFixed(2)} ${(yPt - hPt).toFixed(2)} ${wPt.toFixed(2)} ${hPt.toFixed(2)} re f`);
      }
      if (a.type === 'stamp') {
        const txt = escPdfStr(a.text || 'REVISADO');
        const wPt = Math.max(80, txt.length * 6.5 + 14);
        ops.push(`0.11 0.37 0.66 RG 1.4 w ${xPt.toFixed(2)} ${(yPt - 16).toFixed(2)} ${wPt.toFixed(2)} 20 re S`);
        ops.push(`BT /VngAnnF1 10 Tf 0.11 0.37 0.66 rg ${(xPt + 7).toFixed(2)} ${(yPt - 10).toFixed(2)} Td (${txt}) Tj ET`);
      } else if (a.text) {
        ops.push(`BT /VngAnnF1 ${sz} Tf 0.1 0.12 0.17 rg ${xPt.toFixed(2)} ${yPt.toFixed(2)} Td (${escPdfStr(a.text)}) Tj ET`);
      }
    }
    ops.push('Q');
    const streamData = Buffer.from(ops.join('\n'), 'latin1');
    const compressed = zlib.deflateSync(streamData);
    const streamId = ++maxId;
    outMap.set(streamId, `<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n${compressed.toString('latin1')}\nendstream`);

    // Asegura /Resources /Font /VngAnnF1
    if (/\/Font\s*<</.test(pageBody)) {
      pageBody = pageBody.replace(/\/Font\s*<</, `/Font << /VngAnnF1 ${fontId} 0 R `);
    } else if (/\/Resources\s*<</.test(pageBody)) {
      pageBody = pageBody.replace(/\/Resources\s*<</, `/Resources << /Font << /VngAnnF1 ${fontId} 0 R >> `);
    } else {
      pageBody = pageBody.replace(/>>\s*$/, ` /Resources << /Font << /VngAnnF1 ${fontId} 0 R >> >> >>`);
    }

    // Agrega streamId a /Contents
    const contentsArr = pageBody.match(/\/Contents\s*\[([^\]]*)\]/);
    const contentsSingle = pageBody.match(/\/Contents\s+(\d+\s+\d+\s+R)/);
    if (contentsArr) {
      pageBody = pageBody.replace(/\/Contents\s*\[([^\]]*)\]/, `/Contents [${contentsArr[1]} ${streamId} 0 R]`);
    } else if (contentsSingle) {
      pageBody = pageBody.replace(/\/Contents\s+\d+\s+\d+\s+R/, `/Contents [${contentsSingle[1]} ${streamId} 0 R]`);
    } else {
      pageBody = pageBody.replace(/>>\s*$/, ` /Contents ${streamId} 0 R >>`);
    }
    outMap.set(pageId, pageBody);
  }

  return serializePdf(outMap, rootId);
}

/** Completa campos AcroForm (/T /V) de un PDF por nombre de campo. */
export function fillPdfForm(buf, valuesMap = {}) {
  const { objects, rootId } = parsePdfObjects(buf);
  const outMap = new Map();
  let updated = 0;

  for (const [id, obj] of objects.entries()) {
    let body = obj.body;
    const nameMatch = body.match(/\/T\s*\(([^)]*)\)/);
    if (nameMatch && Object.prototype.hasOwnProperty.call(valuesMap, nameMatch[1])) {
      const val = valuesMap[nameMatch[1]];
      const isBtn = /\/FT\s*\/Btn\b/.test(body);
      const nextValToken = isBtn
        ? (val ? '/Yes' : '/Off')
        : `(${escPdfStr(val)})`;
      if (/\/V\s*(\([^)]*\)|\/[^\s/>]+)/.test(body)) {
        body = body.replace(/\/V\s*(\([^)]*\)|\/[^\s/>]+)/, `/V ${nextValToken}`);
      } else {
        body = body.replace(/>>\s*$/, ` /V ${nextValToken} >>`);
      }
      updated++;
    }
    if (id === rootId && /\/AcroForm/.test(body) && !/\/NeedAppearances/.test(body)) {
      // Marca NeedAppearances para que el visor regenere la apariencia visual del campo
      body = body.replace(/\/AcroForm\s*<</, '/AcroForm << /NeedAppearances true ');
    }
    outMap.set(id, body);
  }

  if (!updated) throw pdfError('Ninguno de los campos enviados coincide con el formulario del PDF.');
  return serializePdf(outMap, rootId);
}
