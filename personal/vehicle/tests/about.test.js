import { test, eq, ok } from './harness.js';
import { CREDITS, renderAbout } from '../js/about.js';

test('About credits every vendored library with its full license text', async () => {
  const qr = CREDITS.find(c => c.name === 'qrcode-generator');
  ok(qr, 'qrcode-generator listed');
  eq(qr.license, 'MIT');
  ok(qr.copyright.includes('Kazuhiko Arase'), 'copyright holder');
  ok(qr.text.includes('Permission is hereby granted'), 'full MIT text');
  // The license shown in the app must match the license file shipped with the library.
  const file = await (await fetch('vendor/LICENSE-qrcode.txt')).text();
  const norm = s => s.replace(/\s+/g, ' ').trim();
  ok(norm(file).includes(norm(qr.text)), 'matches vendor/LICENSE-qrcode.txt');
});

test('About screen shows each library, its license and the license text', () => {
  const main = document.createElement('main');
  renderAbout(main, { state: {} });
  const t = main.textContent;
  ok(t.includes('qrcode-generator') && t.includes('MIT') && t.includes('Permission is hereby granted'), t.slice(0, 200));
});
