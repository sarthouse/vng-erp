import { openPdfFromEndpoint } from '../../../lib/printClient.js';

export async function printRemito(payload = {}, { download = false } = {}) {
  const safeName = String(payload.numero || 'remito').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return openPdfFromEndpoint('/api/print/remito-pdf', payload, `Remito_${safeName}.pdf`, { download });
}
