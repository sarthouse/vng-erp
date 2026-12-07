import { ENV } from '../config/env.js';

export function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export function parseBody(req, maxBytes = 2e6) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > maxBytes) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

export function parseBinaryBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        const err = new Error('La imagen supera el tamaño máximo permitido de 2 MB.');
        err.status = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function cookieFlags(maxAge) {
  return `HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${ENV.COOKIE_SECURE ? '; Secure' : ''}`;
}

export function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `calc_sid=${encodeURIComponent(token)}; ${cookieFlags(2592000)}`);
}

export async function handlePdfPrint(req, res, generatorFn, getFilename, getEmpresaFn = null) {
  try {
    const body = await parseBody(req);
    const emp = body.empresa || (getEmpresaFn ? getEmpresaFn() : null) || {};
    const pdfBuf = generatorFn(body, emp);
    const safeName = String(getFilename(body) || 'documento').replace(/[^a-zA-Z0-9_.-]+/g, '_');
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${safeName}"`,
      'Content-Length': pdfBuf.length,
      'Cache-Control': 'no-store',
    });
    res.end(pdfBuf);
  } catch (e) {
    json(res, 400, { error: e.message });
  }
}

export function sendPdf(res, pdfBuf, filename = 'documento.pdf') {
  const safeName = String(filename || 'documento.pdf').replace(/[^a-zA-Z0-9_.-]+/g, '_');
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${safeName}"`,
    'Content-Length': pdfBuf.length,
  });
  res.end(pdfBuf);
}

export function sendCsv(res, csvText, filename = 'datos.csv') {
  const safeName = String(filename || 'datos.csv').replace(/[^a-zA-Z0-9_.-]+/g, '_');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${safeName}"`,
  });
  res.end(csvText);
}

export function orNotFound(val, message = 'Recurso no encontrado') {
  if (val === null || val === undefined || val === false) {
    const err = new Error(message);
    err.status = 404;
    throw err;
  }
  return val;
}

function compilePattern(pattern) {
  if (pattern instanceof RegExp) return { regex: pattern, keys: [] };
  const keys = [];
  const escaped = String(pattern).replace(/\/:([a-zA-Z0-9_]+)/g, (_, k) => {
    keys.push(k);
    return '/([^/]+)';
  });
  return { regex: new RegExp(`^${escaped}$`), keys };
}

/**
 * Micro-router declarativo sin dependencias: centraliza params, query, parseBody, 404 y try/catch.
 */
export function createRouter() {
  const routes = [];

  const add = (methods, pattern, fn, opts = {}) => {
    const methodSet = new Set(Array.isArray(methods) ? methods : [methods]);
    const { regex, keys } = compilePattern(pattern);
    routes.push({ methods: methodSet, regex, keys, fn, status: opts.status || 200, maxBytes: opts.maxBytes || 2e6 });
    return router;
  };

  const router = {
    get: (p, fn, opts) => add('GET', p, fn, opts),
    post: (p, fn, opts) => add('POST', p, fn, { status: 201, ...opts }),
    put: (p, fn, opts) => add(['PUT', 'PATCH'], p, fn, opts),
    del: (p, fn, opts) => add('DELETE', p, fn, opts),
    handler() {
      return async (req, res, pathname, user = null) => {
        for (const r of routes) {
          if (!r.methods.has(req.method)) continue;
          const m = pathname.match(r.regex);
          if (!m) continue;
          try {
            const params = {};
            r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
            const query = new URL(req.url, 'http://localhost').searchParams;
            const hasBody = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH';
            const body = hasBody ? await parseBody(req, r.maxBytes) : {};
            const result = await r.fn({ req, res, pathname, user, params, query, body });
            if (result !== undefined && !res.writableEnded) {
              json(res, r.status, result);
            }
          } catch (e) {
            if (!res.writableEnded) json(res, e.status || 400, { error: e.message });
          }
          return true;
        }
        return false;
      };
    },
  };
  return router;
}

/** Registra las 5 rutas CRUD estándar sobre un `createRouter()`. */
export function mountCrud(router, basePath, { list, get, create, update, remove, notFoundMsg = 'No encontrado' }) {
  if (list) router.get(basePath, ({ query, user }) => list(query, user));
  if (create) router.post(basePath, ({ body, user }) => ({ id: create(body, user) }));
  if (get) router.get(`${basePath}/:id`, ({ params }) => orNotFound(get(Number(params.id)), notFoundMsg));
  if (update) {
    router.put(`${basePath}/:id`, ({ params, body, user }) => {
      orNotFound(update(Number(params.id), body, user), notFoundMsg);
      return { ok: true };
    });
  }
  if (remove) {
    router.del(`${basePath}/:id`, ({ params }) => {
      orNotFound(remove(Number(params.id)), notFoundMsg);
      return { ok: true };
    });
  }
}
