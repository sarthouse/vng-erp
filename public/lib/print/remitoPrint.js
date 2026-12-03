import { apiBlob } from '../api.js';

export async function openPdfFromEndpoint(endpoint, payload = {}, downloadName = 'comprobante.pdf') {
  const blob = await apiBlob(endpoint, {
    method: 'POST',
    body: payload,
  });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function printRemito(payload = {}) {
  const safeName = String(payload.numero || 'remito').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return openPdfFromEndpoint('/api/print/remito-pdf', payload, `Remito_${safeName}.pdf`);
}
