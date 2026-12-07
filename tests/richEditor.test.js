import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeRichHtml } from '../src/core/sanitize.js';

test('Editor enriquecido: el sanitizer backend conserva H1/H2, tablas, citas, hr, tachado, aviso y alineación por clase', () => {
  const html = '<h1>T</h1><h2>S</h2><blockquote>c</blockquote><hr><s>x</s>'
    + '<table class="rich-table"><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>'
    + '<div class="rich-callout">aviso</div><p class="rich-align-center">m</p><mark class="rich-mark">r</mark>'
    + '<img src="/uploads/imagenes/a.png" class="rich-media-img" />{{contacto.razon_social}}';
  const clean = sanitizeRichHtml(html);
  for (const frag of ['<h1>', '<h2>', '<blockquote>', '<hr>', '<s>', '<table', '<th>', '<td>', 'rich-callout', 'rich-align-center', 'rich-mark', '/uploads/imagenes/a.png', '{{contacto.razon_social}}']) {
    assert.ok(clean.includes(frag), `debe conservar ${frag}`);
  }
});

test('Editor enriquecido: el sanitizer backend elimina script, on*, style inline y URLs peligrosas en tablas y bloques', () => {
  const dirty = '<table onclick="x()"><tr><td style="color:red" onmouseover="y()">c</td></tr></table>'
    + '<div class="rich-callout" onclick="z()">a</div><script>alert(1)</script>'
    + '<a href="javascript:alert(1)">l</a><img src="data:text/html;base64,AAAA" /><iframe src="https://evil.example/x"></iframe>';
  const clean = sanitizeRichHtml(dirty);
  assert.ok(!/<script/i.test(clean));
  assert.ok(!/on\w+\s*=/i.test(clean));
  assert.ok(!/style\s*=/i.test(clean));
  assert.ok(!/javascript:/i.test(clean));
  assert.ok(!/<iframe/i.test(clean));
  assert.ok(!clean.includes('data:text/html'));
});
