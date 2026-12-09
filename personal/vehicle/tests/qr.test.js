import { test, eq, ok } from './harness.js';
import { newCar } from '../js/model.js';
import { qrPayload, parseQr } from '../js/share.js';
import { renderQr } from '../js/qr.js';

test('QR payload is pure ASCII so any QR byte encoder keeps it intact', () => {
  const car = newCar({ name: 'Café Ünïcode 🚗', by: 'Zoë', now: '2026-12-09T00:00:00Z' });
  const text = qrPayload(car, 'Zoë');
  ok(/^[\x20-\x7e]*$/.test(text), 'ascii only: ' + text);
  eq(parseQr(text), { id: car.carId, name: 'Café Ünïcode 🚗', by: 'Zoë' });
});

test('renderQr returns an SVG element for a car code', () => {
  const svg = renderQr('{"t":"tc-car","v":1,"id":"abc","n":"Daily Driver","by":"Pat"}');
  eq(svg.tagName.toLowerCase(), 'svg');
  ok(svg.getAttribute('viewBox'), 'scalable viewBox');
  ok(svg.querySelector('path, rect'), 'has modules');
  eq(svg.querySelector('script, foreignObject'), null);
});
