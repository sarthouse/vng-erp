import { apiBlob } from './api.js';

export async function openPdfFromEndpoint(endpoint, payload = {}, downloadName = 'comprobante.pdf', { download = false } = {}) {
  let bodyPayload = payload;
  let finalName = downloadName;
  if (typeof payload === 'string') {
    finalName = payload;
    bodyPayload = {};
  }
  const blob = await apiBlob(endpoint, {
    method: 'POST',
    body: bodyPayload,
  });
  const url = URL.createObjectURL(blob);
  const triggerDownload = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = finalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  if (download) {
    triggerDownload();
  } else {
    const win = window.open(url, '_blank');
    if (!win) triggerDownload();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadPdfFromEndpoint(endpoint, payload = {}, downloadName = 'comprobante.pdf') {
  return openPdfFromEndpoint(endpoint, payload, downloadName, { download: true });
}
