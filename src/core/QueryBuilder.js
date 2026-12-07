import { parseCustomFields } from './customFields.js';

const SAFE_IDENT = /^[a-zA-Z_][a-zA-Z0-9_.]*$/;
const ALLOWED_OPS = new Set(['=', '!=', '<>', '<', '<=', '>', '>=', 'LIKE', 'NOT LIKE', 'IS', 'IS NOT']);
const SYSTEM_COLS = new Set(['id', 'created_at', 'updated_at', 'autor_id', 'autor_nombre', 'actualizado_por_id', 'actualizado_por_nombre']);

function safeIdent(id) {
  const s = String(id || '').trim();
  if (!SAFE_IDENT.test(s)) throw new Error(`Identificador inválido en QueryBuilder: "${s}"`);
  return s;
}

export class QueryBuilder {
  constructor(db, table = null, alias = null, model = null, empresaId = null) {
    this.db = db;
    this._table = table ? safeIdent(table) : null;
    this._alias = alias ? safeIdent(alias) : null;
    this._model = model || null;
    this._empresaId = empresaId !== null && empresaId !== undefined ? Number(empresaId) : null;
    const schemaCols = model?.fields || model?.columns;
    this._allowedCols = schemaCols
      ? new Set([...SYSTEM_COLS, ...Object.keys(schemaCols)])
      : null;
    this._selects = ['*'];
    this._joins = [];
    this._wheres = [];
    this._params = [];
    this._groups = [];
    this._orders = [];
    this._limit = null;
    this._offset = null;
  }

  _safeCol(col) {
    const c = safeIdent(col);
    if (!this._allowedCols) return c;
    if (c.includes('.')) {
      const [prefix, field] = c.split('.');
      if (prefix === this._table || (this._alias && prefix === this._alias)) {
        if (!this._allowedCols.has(field)) {
          throw new Error(`Columna no permitida en ${this._table}: "${c}"`);
        }
      }
      return c;
    }
    if (!this._joins.length && !this._allowedCols.has(c)) {
      throw new Error(`Columna no permitida en ${this._table}: "${c}"`);
    }
    return c;
  }

  from(table, alias = null) {
    this._table = safeIdent(table);
    this._alias = alias ? safeIdent(alias) : null;
    return this;
  }

  select(...cols) {
    const flat = cols.flat().filter(Boolean);
    if (flat.length) this._selects = flat;
    return this;
  }

  leftJoin(table, alias, leftCol, rightCol) {
    this._joins.push(`LEFT JOIN ${safeIdent(table)} ${safeIdent(alias)} ON ${safeIdent(leftCol)} = ${safeIdent(rightCol)}`);
    return this;
  }

  innerJoin(table, alias, leftCol, rightCol) {
    this._joins.push(`INNER JOIN ${safeIdent(table)} ${safeIdent(alias)} ON ${safeIdent(leftCol)} = ${safeIdent(rightCol)}`);
    return this;
  }

  _buildCondition(col, opOrVal, maybeVal) {
    const c = this._safeCol(col);
    if (maybeVal === undefined) {
      if (opOrVal === null) {
        return { clause: `${c} IS NULL`, params: [] };
      }
      return { clause: `${c} = ?`, params: [opOrVal] };
    }
    const op = String(opOrVal).toUpperCase().trim();
    if (!ALLOWED_OPS.has(op)) throw new Error(`Operador SQL no permitido: ${op}`);
    if (maybeVal === null && (op === 'IS' || op === 'IS NOT')) {
      return { clause: `${c} ${op} NULL`, params: [] };
    }
    return { clause: `${c} ${op} ?`, params: [maybeVal] };
  }

  where(col, opOrVal, maybeVal) {
    const { clause, params } = this._buildCondition(col, opOrVal, maybeVal);
    this._wheres.push(clause);
    this._params.push(...params);
    return this;
  }

  orWhere(col, opOrVal, maybeVal) {
    const { clause, params } = this._buildCondition(col, opOrVal, maybeVal);
    if (this._wheres.length === 0) {
      this._wheres.push(clause);
    } else {
      const prev = this._wheres.join(' AND ');
      this._wheres = [`(${prev} OR ${clause})`];
    }
    this._params.push(...params);
    return this;
  }

  whereBetween(col, range) {
    const c = this._safeCol(col);
    if (!Array.isArray(range) || range.length !== 2) {
      throw new Error('whereBetween requiere un arreglo [min, max]');
    }
    this._wheres.push(`${c} BETWEEN ? AND ?`);
    this._params.push(range[0], range[1]);
    return this;
  }

  whereJson(jsonCol, key, opOrVal, maybeVal) {
    const c = this._safeCol(jsonCol);
    const k = String(key || '').trim();
    if (!/^[a-z][a-z0-9_]*$/.test(k)) {
      throw new Error(`Clave JSON inválida en QueryBuilder: "${k}"`);
    }
    const path = `$.${k}`;
    if (maybeVal === undefined) {
      if (opOrVal === null) {
        this._wheres.push(`json_extract(${c}, ?) IS NULL`);
        this._params.push(path);
      } else {
        this._wheres.push(`json_extract(${c}, ?) = ?`);
        this._params.push(path, opOrVal);
      }
      return this;
    }
    const op = String(opOrVal).toUpperCase().trim();
    if (!ALLOWED_OPS.has(op)) throw new Error(`Operador SQL no permitido: ${op}`);
    if (maybeVal === null && (op === 'IS' || op === 'IS NOT')) {
      this._wheres.push(`json_extract(${c}, ?) ${op} NULL`);
      this._params.push(path);
    } else {
      this._wheres.push(`json_extract(${c}, ?) ${op} ?`);
      this._params.push(path, maybeVal);
    }
    return this;
  }

  whereIn(col, values = []) {
    const c = this._safeCol(col);
    if (!Array.isArray(values) || values.length === 0) {
      this._wheres.push('1 = 0');
      return this;
    }
    this._wheres.push(`${c} IN (${values.map(() => '?').join(', ')})`);
    this._params.push(...values);
    return this;
  }

  whereNotIn(col, values = []) {
    const c = this._safeCol(col);
    if (!Array.isArray(values) || values.length === 0) return this;
    this._wheres.push(`${c} NOT IN (${values.map(() => '?').join(', ')})`);
    this._params.push(...values);
    return this;
  }

  whereNull(col) {
    this._wheres.push(`${this._safeCol(col)} IS NULL`);
    return this;
  }

  whereNotNull(col) {
    this._wheres.push(`${this._safeCol(col)} IS NOT NULL`);
    return this;
  }

  groupBy(...cols) {
    for (const c of cols.flat()) this._groups.push(this._safeCol(c));
    return this;
  }

  orderBy(col, dir = 'ASC') {
    const d = String(dir).toUpperCase().trim();
    if (d !== 'ASC' && d !== 'DESC') {
      throw new Error(`Dirección de orden inválida en QueryBuilder: "${dir}"`);
    }
    this._orders.push(`${this._safeCol(col)} ${d}`);
    return this;
  }

  searchWhere(cols = [], term = '') {
    const clean = String(term || '').trim();
    if (!clean || !Array.isArray(cols) || !cols.length) return this;
    const like = `%${clean}%`;
    const parts = cols.map(c => `${this._safeCol(c)} LIKE ?`);
    this._wheres.push(`(${parts.join(' OR ')})`);
    for (let i = 0; i < cols.length; i++) this._params.push(like);
    return this;
  }

  limit(n) {
    this._limit = Math.max(0, Number(n) || 0);
    return this;
  }

  offset(n) {
    this._offset = Math.max(0, Number(n) || 0);
    return this;
  }

  _buildEmpresaScope({ includeShared = true } = {}) {
    if (!this._empresaId || !this._model) return null;
    const col = this._joins.length ? `${this._alias || this._table}.empresa_id` : 'empresa_id';
    if (this._model.scopedByEmpresa) {
      return { clause: `${col} = ?`, params: [this._empresaId] };
    }
    if (includeShared && this._model.sharedByEmpresa) {
      return { clause: `(${col} IS NULL OR ${col} = ?)`, params: [this._empresaId] };
    }
    return null;
  }

  toSelectSql() {
    if (!this._table) throw new Error('QueryBuilder requiere tabla (.from)');
    const fromClause = this._alias ? `${this._table} ${this._alias}` : this._table;
    const scope = this._buildEmpresaScope({ includeShared: true });
    const wheres = scope ? [...this._wheres, scope.clause] : this._wheres;
    const params = scope ? [...this._params, ...scope.params] : [...this._params];
    const parts = [
      `SELECT ${this._selects.join(', ')}`,
      `FROM ${fromClause}`,
    ];
    if (this._joins.length) parts.push(this._joins.join(' '));
    if (wheres.length) parts.push(`WHERE ${wheres.join(' AND ')}`);
    if (this._groups.length) parts.push(`GROUP BY ${this._groups.join(', ')}`);
    if (this._orders.length) parts.push(`ORDER BY ${this._orders.join(', ')}`);
    if (this._limit !== null) parts.push(`LIMIT ${this._limit}`);
    if (this._offset !== null) parts.push(`OFFSET ${this._offset}`);
    return { sql: parts.join(' '), params };
  }

  _hydrate(row) {
    if (row && row.custom_fields_json !== undefined && row.custom_fields === undefined) {
      row.custom_fields = parseCustomFields(row.custom_fields_json);
    }
    return row;
  }

  all() {
    const { sql, params } = this.toSelectSql();
    const rows = this.db.prepare(sql).all(...params);
    return rows.map(r => this._hydrate(r));
  }

  get() {
    const { sql, params } = this.toSelectSql();
    const row = this.db.prepare(sql).get(...params) ?? null;
    return this._hydrate(row);
  }

  first() {
    const prevLimit = this._limit;
    this._limit = 1;
    try {
      return this.get();
    } finally {
      this._limit = prevLimit;
    }
  }

  pluck(col) {
    const c = this._safeCol(col);
    const key = c.includes('.') ? c.split('.').pop() : c;
    const prev = this._selects;
    this._selects = [c];
    try {
      return this.all().map(r => r[key]);
    } finally {
      this._selects = prev;
    }
  }

  exists() {
    const prevSelects = this._selects;
    const prevLimit = this._limit;
    this._selects = ['1 as _ok'];
    this._limit = 1;
    try {
      return Boolean(this.get());
    } finally {
      this._selects = prevSelects;
      this._limit = prevLimit;
    }
  }

  count(col = '*') {
    const prevSelects = this._selects;
    const prevOrders = this._orders;
    const prevLimit = this._limit;
    const prevOffset = this._offset;
    this._selects = [`COUNT(${col === '*' ? '*' : safeIdent(col)}) as total`];
    this._orders = [];
    this._limit = null;
    this._offset = null;
    try {
      const row = this.get();
      return Number(row?.total || 0);
    } finally {
      this._selects = prevSelects;
      this._orders = prevOrders;
      this._limit = prevLimit;
      this._offset = prevOffset;
    }
  }

  paginate({ page = 1, pageSize = 50, sortBy = null, sortDir = 'DESC', allowedSortCols = null } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeSize = Math.min(500, Math.max(1, Number(pageSize) || 50));
    const total = this.count();
    if (sortBy && allowedSortCols && allowedSortCols[sortBy]) {
      this._orders = [];
      this.orderBy(allowedSortCols[sortBy], String(sortDir || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC');
    }
    this.limit(safeSize).offset((safePage - 1) * safeSize);
    return { items: this.all(), total, page: safePage, pageSize: safeSize };
  }

  sum(col) {
    const prev = this._selects;
    this._selects = [`COALESCE(SUM(${safeIdent(col)}), 0) as total`];
    const row = this.get();
    this._selects = prev;
    return Number(row?.total || 0);
  }

  insert(data) {
    const keys = Object.keys(data || {}).map(safeIdent);
    if (!keys.length) throw new Error('insert() requiere al menos un campo');
    const sql = `INSERT INTO ${this._table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
    const info = this.db.prepare(sql).run(...keys.map(k => data[k]));
    return Number(info.lastInsertRowid);
  }

  update(data) {
    const keys = Object.keys(data || {}).map(safeIdent);
    if (!keys.length) return 0;
    const setSql = keys.map(k => `${k} = ?`).join(', ');
    const scope = this._buildEmpresaScope({ includeShared: false });
    const wheres = scope ? [...this._wheres, scope.clause] : this._wheres;
    const params = scope ? [...this._params, ...scope.params] : this._params;
    const whereSql = wheres.length ? ` WHERE ${wheres.join(' AND ')}` : '';
    const sql = `UPDATE ${this._table} SET ${setSql}${whereSql}`;
    const info = this.db.prepare(sql).run(...keys.map(k => data[k]), ...params);
    return info.changes;
  }

  delete() {
    const scope = this._buildEmpresaScope({ includeShared: false });
    const wheres = scope ? [...this._wheres, scope.clause] : this._wheres;
    const params = scope ? [...this._params, ...scope.params] : this._params;
    const whereSql = wheres.length ? ` WHERE ${wheres.join(' AND ')}` : '';
    const info = this.db.prepare(`DELETE FROM ${this._table}${whereSql}`).run(...params);
    return info.changes;
  }
}
