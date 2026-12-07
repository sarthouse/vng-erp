import assert from 'node:assert/strict';

export function assertValidPdf(buf, label = 'PDF') {
  assert.ok(Buffer.isBuffer(buf), `${label} debe devolver Buffer`);
  assert.ok(buf.length > 0, `${label} no debe estar vacío`);
  const head = buf.subarray(0, 8).toString('latin1');
  const tail = buf.subarray(Math.max(0, buf.length - 32)).toString('latin1');
  assert.ok(head.startsWith('%PDF-'), `${label} debe comenzar con %PDF-`);
  assert.ok(tail.includes('%%EOF'), `${label} debe terminar con %%EOF`);
}
