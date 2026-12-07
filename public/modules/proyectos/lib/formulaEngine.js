/**
 * Evaluador seguro de fórmulas tipo hoja de cálculo en JS puro (sin eval ni Function).
 * Soporta:
 *  - Referencias A1..ZZ999 y rangos A1:C10
 *  - Aritmética (+, -, *, /), paréntesis y unarios
 *  - Comparaciones (=, <>, !=, <, <=, >, >=) para condiciones
 *  - Funciones: SUMA/SUM, PROMEDIO/AVG/AVERAGE, MIN, MAX, CONTAR/COUNT, SI/IF
 */

function colLettersToIndex(letters) {
  let idx = 0;
  for (const ch of letters.toUpperCase()) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx - 1;
}

export function indexToColLetters(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function parseCellRef(ref) {
  const m = String(ref || '').trim().toUpperCase().match(/^([A-Z]{1,3})(\d{1,5})$/);
  if (!m) return null;
  return { col: colLettersToIndex(m[1]), row: Number(m[2]) - 1 };
}

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  const s = String(expr || '');
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < s.length && s[i] !== quote) {
        str += s[i++];
      }
      i++;
      tokens.push({ type: 'STR', val: str });
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(s[i + 1] || ''))) {
      let num = '';
      while (i < s.length && /[\d.]/.test(s[i])) num += s[i++];
      tokens.push({ type: 'NUM', val: Number(num) });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) id += s[i++];
      tokens.push({ type: 'ID', val: id.toUpperCase() });
      continue;
    }
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '<>', '!='].includes(two)) {
      tokens.push({ type: 'OP', val: two });
      i += 2;
      continue;
    }
    if ('+-*/()=:;,<>'.includes(ch)) {
      tokens.push({ type: 'SYM', val: ch });
      i++;
      continue;
    }
    throw new Error(`Carácter no soportado: ${ch}`);
  }
  return tokens;
}

const toNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const isNumericLike = (v) => {
  if (typeof v === 'number') return Number.isFinite(v);
  const s = String(v ?? '').trim();
  return s !== '' && Number.isFinite(Number(s.replace(',', '.')));
};

const FUNC_HANDLERS = {
  SUMA: (args) => args.flat().reduce((a, v) => a + toNum(v), 0),
  SUM: (args) => FUNC_HANDLERS.SUMA(args),
  PROMEDIO: (args) => {
    const nums = args.flat().filter(isNumericLike).map(toNum);
    return nums.length ? nums.reduce((a, v) => a + v, 0) / nums.length : 0;
  },
  AVG: (args) => FUNC_HANDLERS.PROMEDIO(args),
  AVERAGE: (args) => FUNC_HANDLERS.PROMEDIO(args),
  MIN: (args) => {
    const nums = args.flat().filter(isNumericLike).map(toNum);
    return nums.length ? Math.min(...nums) : 0;
  },
  MAX: (args) => {
    const nums = args.flat().filter(isNumericLike).map(toNum);
    return nums.length ? Math.max(...nums) : 0;
  },
  CONTAR: (args) => args.flat().filter((v) => v !== '' && v !== null && v !== undefined).length,
  COUNT: (args) => FUNC_HANDLERS.CONTAR(args),
  SI: (args) => {
    const [cond, whenTrue = '', whenFalse = ''] = args;
    return cond ? whenTrue : whenFalse;
  },
  IF: (args) => FUNC_HANDLERS.SI(args),
};

/**
 * Evalúa una matriz de filas/celdas (strings, números, booleanos o fórmulas `=...`).
 * Devuelve una nueva matriz con los valores evaluados (preservando `raw` aparte si el caller lo necesita).
 * @param {Array<Array<any>>} grid
 * @returns {Array<Array<any>>}
 */
export function evaluateGrid(grid = []) {
  const cache = new Map();
  const visiting = new Set();

  const evalCell = (r, c) => {
    const key = `${r}:${c}`;
    if (cache.has(key)) return cache.get(key);
    if (visiting.has(key)) return '#CICLO!';
    const raw = grid[r]?.[c];
    if (typeof raw !== 'string' || !raw.trim().startsWith('=')) {
      cache.set(key, raw ?? '');
      return raw ?? '';
    }
    visiting.add(key);
    let val;
    try {
      const tokens = tokenize(raw.trim().slice(1));
      val = evaluateTokens(tokens);
    } catch (e) {
      val = e.message === '#DIV/0!' ? '#DIV/0!' : (e.message === '#CICLO!' ? '#CICLO!' : '#ERROR!');
    } finally {
      visiting.delete(key);
    }
    cache.set(key, val);
    return val;
  };

  const expandRange = (fromRef, toRef) => {
    const a = parseCellRef(fromRef);
    const b = parseCellRef(toRef);
    if (!a || !b) throw new Error('Rango inválido');
    const r1 = Math.min(a.row, b.row);
    const r2 = Math.max(a.row, b.row);
    const c1 = Math.min(a.col, b.col);
    const c2 = Math.max(a.col, b.col);
    const out = [];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const v = evalCell(r, c);
        if (v === '#CICLO!') throw new Error('#CICLO!');
        if (v === '#DIV/0!') throw new Error('#DIV/0!');
        out.push(v);
      }
    }
    return out;
  };

  function evaluateTokens(tokens) {
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const isSym = (t, v) => t && (t.type === 'SYM' || t.type === 'OP') && t.val === v;

    function parseComparison() {
      let left = parseAddSub();
      while (peek() && ['=', '<>', '!=', '<', '<=', '>', '>='].includes(peek().val)) {
        const op = next().val;
        const right = parseAddSub();
        if (op === '=') left = left == right; // eslint-disable-line eqeqeq
        else if (op === '<>' || op === '!=') left = left != right; // eslint-disable-line eqeqeq
        else if (op === '<') left = toNum(left) < toNum(right);
        else if (op === '<=') left = toNum(left) <= toNum(right);
        else if (op === '>') left = toNum(left) > toNum(right);
        else if (op === '>=') left = toNum(left) >= toNum(right);
      }
      return left;
    }

    function parseAddSub() {
      let left = parseMulDiv();
      while (isSym(peek(), '+') || isSym(peek(), '-')) {
        const op = next().val;
        const right = parseMulDiv();
        left = op === '+' ? toNum(left) + toNum(right) : toNum(left) - toNum(right);
      }
      return left;
    }

    function parseMulDiv() {
      let left = parseUnary();
      while (isSym(peek(), '*') || isSym(peek(), '/')) {
        const op = next().val;
        const right = parseUnary();
        if (op === '*') left = toNum(left) * toNum(right);
        else {
          const den = toNum(right);
          if (den === 0) throw new Error('#DIV/0!');
          left = toNum(left) / den;
        }
      }
      return left;
    }

    function parseUnary() {
      if (isSym(peek(), '-')) { next(); return -toNum(parseUnary()); }
      if (isSym(peek(), '+')) { next(); return toNum(parseUnary()); }
      return parsePrimary();
    }

    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('Expresión incompleta');
      if (t.type === 'NUM' || t.type === 'STR') { next(); return t.val; }
      if (isSym(t, '(')) {
        next();
        const v = parseComparison();
        if (!isSym(next(), ')')) throw new Error('Falta paréntesis de cierre');
        return v;
      }
      if (t.type === 'ID') {
        next();
        if (isSym(peek(), '(')) {
          next();
          const args = [];
          if (!isSym(peek(), ')')) {
            args.push(parseArg());
            while (isSym(peek(), ';') || isSym(peek(), ',')) {
              next();
              args.push(parseArg());
            }
          }
          if (!isSym(next(), ')')) throw new Error('Falta paréntesis de cierre');
          const fn = FUNC_HANDLERS[t.val];
          if (!fn) throw new Error(`Función desconocida: ${t.val}`);
          return fn(args);
        }
        if (isSym(peek(), ':')) {
          next();
          const endTok = next();
          if (!endTok || endTok.type !== 'ID') throw new Error('Rango inválido');
          return expandRange(t.val, endTok.val);
        }
        const cell = parseCellRef(t.val);
        if (cell) {
          const v = evalCell(cell.row, cell.col);
          if (v === '#CICLO!') throw new Error('#CICLO!');
          if (v === '#DIV/0!') throw new Error('#DIV/0!');
          return v;
        }
        if (t.val === 'VERDADERO' || t.val === 'TRUE') return true;
        if (t.val === 'FALSO' || t.val === 'FALSE') return false;
        throw new Error(`Identificador inválido: ${t.val}`);
      }
      throw new Error('Token inesperado');
    }

    function parseArg() {
      if (peek()?.type === 'ID' && isSym(tokens[pos + 1], ':')) {
        const start = next().val;
        next(); // :
        const end = next();
        if (!end || end.type !== 'ID') throw new Error('Rango inválido');
        return expandRange(start, end.val);
      }
      return parseComparison();
    }

    const res = parseComparison();
    if (pos < tokens.length) throw new Error('Tokens sobrantes');
    return res;
  }

  return grid.map((row, r) => (Array.isArray(row) ? row.map((_, c) => evalCell(r, c)) : []));
}
