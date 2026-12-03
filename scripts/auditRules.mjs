import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();

async function walkFiles(dir, exts = ['.js', '.mjs'], acc = []) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    await Promise.all(entries.map(async (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walkFiles(full, exts, acc);
      } else if (entry.isFile() && exts.some(e => entry.name.endsWith(e))) {
        acc.push(full);
      }
    }));
  } catch { /* ignore missing dir */ }
  return acc;
}

function rel(filePath) {
  return path.relative(ROOT, filePath).replaceAll('\\', '/');
}

function stripComments(line) {
  const idx = line.indexOf('//');
  return idx >= 0 ? line.slice(0, idx) : line;
}

const errors = [];
const warnings = [];
const infos = [];

async function main() {
  const t0 = Date.now();
  const [
    srcServiceFiles,
    srcRouteFiles,
    srcPrintFiles,
    srcAllFiles,
    publicJsFiles,
    publicViewFiles,
    publicEngineFiles,
    cssFiles,
    docFiles,
  ] = await Promise.all([
    walkFiles(path.join(ROOT, 'src/services')),
    walkFiles(path.join(ROOT, 'src/routes')),
    walkFiles(path.join(ROOT, 'src/services/print')),
    walkFiles(path.join(ROOT, 'src')),
    walkFiles(path.join(ROOT, 'public')),
    walkFiles(path.join(ROOT, 'public/views')),
    walkFiles(path.join(ROOT, 'public/lib/engine')),
    walkFiles(path.join(ROOT, 'public/styles'), ['.css']),
    walkFiles(path.join(ROOT, 'docs'), ['.md']),
  ]);

  const fileContents = new Map();
  const allToRead = new Set([
    ...srcServiceFiles,
    ...srcRouteFiles,
    ...srcPrintFiles,
    ...srcAllFiles,
    ...publicJsFiles,
    ...cssFiles,
    ...docFiles,
    path.join(ROOT, 'DEVELOPMENT_RULES.md'),
    path.join(ROOT, 'tsconfig.json'),
  ]);
  await Promise.all(Array.from(allToRead).map(async (f) => {
    try {
      fileContents.set(f, await fs.readFile(f, 'utf8'));
    } catch { /* ignore */ }
  }));

  // 1. ORM: Prohibido db.prepare / db.exec fuera de src/core/, src/db/ y src/db.js
  for (const file of [...srcServiceFiles, ...srcRouteFiles]) {
    const lines = (fileContents.get(file) || '').split('\n');
    lines.forEach((line, i) => {
      const code = stripComments(line);
      if (/\bdb\.(prepare|exec)\s*\(/.test(code)) {
        errors.push(`[Regla 1 - ORM] Uso prohibido de db.prepare/exec en ${rel(file)}:${i + 1}`);
      }
    });
  }

  // 2. SRP en src/services/print/: Prohibido BaseRepository o MODELS
  for (const file of srcPrintFiles) {
    const content = fileContents.get(file) || '';
    if (/\b(BaseRepository|MODELS)\b/.test(content)) {
      errors.push(`[Regla 2 - SRP Print] Referencia a BaseRepository/MODELS en ${rel(file)}`);
    }
  }

  // 3 & 4. Frontend UI: Prohibido alert/confirm/prompt y about:blank en public/
  for (const file of publicJsFiles) {
    const r = rel(file);
    const lines = (fileContents.get(file) || '').split('\n');
    lines.forEach((line, i) => {
      const code = stripComments(line);
      if (!r.endsWith('modalEngine.js') && /(?<![.\w$])(alert|confirm|prompt)\s*\(/.test(code)) {
        errors.push(`[Regla 3 - UI Modales] Llamada nativa a alert/confirm/prompt en ${r}:${i + 1}`);
      }
      if (/about:blank/.test(code)) {
        errors.push(`[Regla 4 - Impresión] Uso prohibido de about:blank en ${r}:${i + 1}`);
      }
    });
  }

  // 5. POO & Stateless en *Service.js (excluyendo print/)
  let oopCount = 0;
  let proceduralCount = 0;
  for (const file of srcServiceFiles) {
    const r = rel(file);
    if (!r.endsWith('Service.js') || r.startsWith('src/services/print/')) continue;
    const content = fileContents.get(file) || '';
    if (/export\s+class\s+\w+/.test(content)) {
      oopCount++;
      if (!/constructor\s*\(/.test(content)) {
        warnings.push(`[Regla 5 - DI] Clase sin constructor explícito en ${r}`);
      }
    } else {
      proceduralCount++;
      errors.push(`[Regla 5 - POO] Servicio procedural sin clase POO+DI en ${r}`);
    }
    content.split('\n').forEach((line, i) => {
      const code = stripComments(line);
      if (/\bthis\.(currentUser|tx|user)\s*=/.test(code)) {
        errors.push(`[Regla 5 - Stateless] Posible estado mutable por request en singleton (${r}:${i + 1})`);
      }
    });
  }
  infos.push(`[Regla 5 - POO] Servicios con clase POO+DI: ${oopCount} | Pendientes procedurales: ${proceduralCount}`);

  // 6. Documentación (numeración en DEVELOPMENT_RULES.md) y tsconfig.json (checkJs)
  const rulesPath = path.join(ROOT, 'DEVELOPMENT_RULES.md');
  const rulesRaw = fileContents.get(rulesPath);
  if (rulesRaw) {
    const headings = rulesRaw.split('\n').map(l => l.match(/^##\s+(\d+)\./)?.[1]).filter(Boolean);
    const seen = new Set();
    for (const num of headings) {
      if (seen.has(num)) errors.push(`[Regla 6 - Docs] Numeración duplicada "## ${num}." en DEVELOPMENT_RULES.md`);
      seen.add(num);
    }
  } else {
    errors.push('[Regla 6 - Docs] No se encontró DEVELOPMENT_RULES.md');
  }

  const tsconfigRaw = fileContents.get(path.join(ROOT, 'tsconfig.json'));
  if (!tsconfigRaw) {
    errors.push('[Regla 6 - checkJs] Falta tsconfig.json en la raíz');
  } else {
    try {
      const ts = JSON.parse(tsconfigRaw);
      if (!ts.compilerOptions?.checkJs || !ts.compilerOptions?.noEmit) {
        errors.push('[Regla 6 - checkJs] tsconfig.json debe tener compilerOptions.checkJs=true y noEmit=true');
      }
    } catch (err) {
      errors.push(`[Regla 6 - checkJs] tsconfig.json inválido: ${err.message}`);
    }
  }

  // 7. Literales de estado en src/services/
  let stateLiteralHits = 0;
  for (const file of srcServiceFiles) {
    const content = fileContents.get(file) || '';
    const matches = content.match(/\.estado\s*[!=]==?\s*['"][A-Za-zÁÉÍÓÚáéíóú ]+['"]/g);
    if (matches) stateLiteralHits += matches.length;
  }
  if (stateLiteralHits > 0) {
    warnings.push(`[Regla 7 - Literales de estado] ${stateLiteralHits} comparaciones con string literal de .estado en src/services/`);
  }

  // 8. Frontend, Motores UI y Higiene (views + engines)
  for (const file of [...publicViewFiles, ...publicEngineFiles]) {
    const r = rel(file);
    const isView = r.startsWith('public/views/');
    const raw = fileContents.get(file) || '';
    const lines = raw.split('\n');
    const usesDataTable = /renderDataTable\s*\(/.test(raw);
    const hasTabs = /\btabs\s*[:=]/.test(raw) && !/\btabs\s*:\s*\[\s*\]/.test(raw);
    const hasDetailMetaSidebar = /onMountSidebar\s*:[\s\S]*?renderMetaPanel\s*\(/.test(raw) || /sidebarPosition\s*:\s*['"]bottom['"]/.test(raw);

    if (isView && hasTabs && hasDetailMetaSidebar) {
      errors.push(`[Regla 8 - Meta Tab] ${r} usa renderMetaPanel() suelto junto a tabs (usar opción meta en mountDetailView/mountViewSchema)`);
    }

    lines.forEach((line, i) => {
      const code = stripComments(line);
      if (/(?<![.\w$])fetch\s*\(/.test(code)) {
        errors.push(`[Regla 8 - Frontend HTTP] Uso directo de fetch() en ${r}:${i + 1} (usar public/lib/api.js)`);
      }
      if (isView && /\.toLocale(Date|Time)?String\s*\(/.test(code)) {
        warnings.push(`[Regla 8 - Frontend Formato] Uso directo de toLocale*String() en ${r}:${i + 1} (usar public/lib/format.js)`);
      }
      if (/\bstyle\s*=\s*["']/.test(code) && !/\.style\./.test(code)) {
        warnings.push(`[Regla 8 - CSS Modular] Atributo inline style="..." en ${r}:${i + 1}`);
      }
      if (isView && /<table\b/i.test(code)) {
        errors.push(`[Regla 8 - Tablas] Etiqueta <table> manual en ${r}:${i + 1} (usar renderDataTable / renderSpreadsheetTable)`);
      }
      if (isView && usesDataTable && /id=["']btn-export-/.test(code)) {
        warnings.push(`[Regla 8 - Frontend Higiene] Botón manual #btn-export-* junto a renderDataTable() en ${r}:${i + 1} (tableEngine ya provee Exportar CSV)`);
      }
      if (isView && /<svg\b/.test(code) && !/aria-hidden=/.test(code)) {
        warnings.push(`[Regla 8 - Frontend Íconos] <svg> sin aria-hidden en ${r}:${i + 1} (usar public/lib/icons.js)`);
      }
      if (isView && /btn-icon/.test(code) && !/aria-label=/.test(code) && !/renderActionBtn\s*\(/.test(code)) {
        warnings.push(`[Regla 8 - Frontend Íconos] Botón .btn-icon sin aria-label en ${r}:${i + 1}`);
      }
    });

    if (isView) {
      const actionBlocks = raw.match(/<div\s+class="actions[^"]*">[\s\S]*?<\/div>/g) || [];
      for (const blk of actionBlocks) {
        if (/class="[^"]*\bbtn-sm\b[^"]*"/.test(blk) && !/renderActionBtn\s*\(/.test(blk) && !/<svg\b/.test(blk)) {
          warnings.push(`[Regla 8 - Frontend Íconos] Bloque .actions con botones .btn-sm de texto plano en ${r} (usar renderActionBtn)`);
          break;
        }
      }
    }
  }

  // 8b. CSS: tamaño de módulos <= 950 líneas, .ve-doc-fields-grid responsive y estilo subrayado
  const selectorSources = new Map();
  let cssTotalLines = 0;
  for (const file of cssFiles) {
    const r = rel(file);
    const raw = fileContents.get(file) || '';
    const lineCount = raw.split('\n').length;
    cssTotalLines += lineCount;
    if (lineCount > 950) {
      warnings.push(`[Regla 8 - CSS Modular] ${r} tiene ${lineCount} líneas (máximo recomendado: 950)`);
    }
    // Detectar selectores top-level duplicados exactos entre archivos CSS distintos
    const matches = raw.matchAll(/^([.#a-zA-Z][^\r\n{,@]{2,60})\s*\{/gm);
    for (const m of matches) {
      const sel = m[1].replace(/\s+/g, ' ').trim();
      if (!selectorSources.has(sel)) selectorSources.set(sel, new Set());
      selectorSources.get(sel).add(r);
    }
  }
  for (const [sel, filesSet] of selectorSources.entries()) {
    if (filesSet.size > 1) {
      warnings.push(`[Regla 8 - CSS Duplicado] Selector "${sel}" definido en múltiples archivos: ${Array.from(filesSet).join(', ')}`);
    }
  }
  const enginesCss = (fileContents.get(path.join(ROOT, 'public/styles/engines.css')) || '') + '\n' + (fileContents.get(path.join(ROOT, 'public/styles/engines-doc.css')) || '');
  const respCss = fileContents.get(path.join(ROOT, 'public/styles/responsive.css')) || '';
  if (!/\.ve-doc-fields-grid[\s\S]*?minmax\(0,\s*1fr\)/.test(enginesCss)) {
    errors.push('[Regla 8 - CSS Responsive] .ve-doc-fields-grid debe usar minmax(0, 1fr) en engines.css');
  }
  if (!/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.ve-doc-fields-grid/.test(respCss)) {
    errors.push('[Regla 8 - CSS Responsive] Falta colapso @media (max-width: 1100px) para .ve-doc-fields-grid en responsive.css');
  }
  infos.push(`[Regla 8 - CSS] Módulos CSS: ${cssFiles.length} | Total líneas: ${cssTotalLines}`);

  // 9. Motores de Importación y Exchange (*Import*.js / *Exchange*.js en src/)
  for (const file of srcAllFiles) {
    const r = rel(file);
    if (!/(Import|Exchange|import|exchange).*\.js$/i.test(path.basename(file))) continue;
    const content = fileContents.get(file) || '';
    const lines = content.split('\n');

    if (!/\.transaction\s*\(/.test(content)) {
      errors.push(`[Regla 9 - Import/Exchange] Falta uso de repo.transaction(...) en ${r}`);
    }
    if (/(stock_quants|movimientos_stock)/.test(content)) {
      errors.push(`[Regla 9 - Import/Exchange] Referencia directa a stock_quants/movimientos_stock en ${r} (usar OperacionStockService)`);
    }
    lines.forEach((line, i) => {
      const code = stripComments(line);
      if (/\.(create|update)\s*\([^)]*\b(stock|saldo|saldo_actual)\s*:/.test(code)) {
        errors.push(`[Regla 9 - Import/Exchange] Escritura directa de stock/saldo en ${r}:${i + 1}`);
      }
    });

    let loopDepth = 0;
    let braceBalance = 0;
    const loopEntryDepths = [];
    lines.forEach((line, i) => {
      const code = stripComments(line);
      if (/\b(for\s*\(|\.(forEach|map)\s*\()/.test(code)) {
        loopDepth++;
        loopEntryDepths.push(braceBalance);
      }
      braceBalance += (code.match(/\{/g) || []).length - (code.match(/\}/g) || []).length;
      while (loopEntryDepths.length > 0 && braceBalance <= loopEntryDepths[loopEntryDepths.length - 1]) {
        loopEntryDepths.pop();
        loopDepth = loopEntryDepths.length;
      }
      if (loopDepth > 0 && /\.(findAll|findBy|first|findWhere|query)\s*\(/.test(code)) {
        warnings.push(`[Regla 9 - Posible N+1] Query dentro de bucle en ${r}:${i + 1}`);
      }
    });

    if (/JSON\.parse\s*\(/.test(content) && !/(__proto__|constructor|prototype)/.test(content)) {
      warnings.push(`[Regla 9 - Seguridad JSON] JSON.parse sin filtrado de __proto__/constructor/prototype en ${r}`);
    }
    if (/import.*(Contactos|Productos)/i.test(r) && !/sanitizeCsv/i.test(content) && !/[=+@]/.test(content)) {
      warnings.push(`[Regla 9 - Seguridad CSV] Sin protección explícita contra CSV Formula Injection en ${r}`);
    }
  }

  // 10. SSOT Territorial: prohibido arrays literales de provincias fuera de jurisdicciones.js y seed.js
  for (const file of [...srcAllFiles, ...publicJsFiles]) {
    const r = rel(file);
    if (r === 'public/lib/jurisdicciones.js' || r === 'src/db/seed.js' || r === 'src/core/jurisdicciones.js') continue;
    const raw = fileContents.get(file) || '';
    const arrayMatches = raw.match(/\[[^\[\]]{10,800}\]/g) || [];
    for (const arr of arrayMatches) {
      const hits = ['Buenos Aires', 'Córdoba', 'Santa Fe', 'CABA', 'Mendoza', 'Tucumán'].filter(p => new RegExp(`['"]${p}['"]`).test(arr));
      if (hits.length >= 3) {
        errors.push(`[Regla 1 - SSOT Provincias] Array literal de provincias (${hits.join(', ')}) fuera de jurisdicciones.js/seed.js en ${r}`);
        break;
      }
    }
  }

  // 11. Higiene Documental: cero menciones a ERPs externos
  for (const file of [...srcAllFiles, ...publicJsFiles, ...cssFiles, ...docFiles, rulesPath]) {
    const r = rel(file);
    const raw = fileContents.get(file) || '';
    if (/\b(Odoo|ERPNext|Dolibarr|Tryton|SAP)\b/.test(raw)) {
      warnings.push(`[Regla 6 - Terminología] Mención a ERP externo en ${r}`);
    }
  }

  console.log(`=== Auditoría de Reglas (vng-prod) [${Date.now() - t0} ms] ===`);
  for (const info of infos) console.log(`INFO: ${info}`);
  for (const warn of warnings) console.log(`WARN: ${warn}`);
  for (const err of errors) console.error(`ERROR: ${err}`);

  if (errors.length === 0) {
    console.log('OK: Todas las reglas críticas se cumplen (0 errores).');
    process.exit(0);
  } else {
    console.error(`FALLO: Se encontraron ${errors.length} violaciones críticas.`);
    process.exit(1);
  }
}

main();
