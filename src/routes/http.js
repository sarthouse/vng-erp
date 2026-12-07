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
