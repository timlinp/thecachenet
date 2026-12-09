// Draws a car code as an SVG QR image, using the vendored qrcode-generator (MIT, local file, no network).
import qrcode from '../vendor/qrcode-generator.js';

export function renderQr(text) {
  const qr = qrcode(0, 'M'); // 0 = smallest version that fits
  qr.addData(text);
  qr.make();
  const markup = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.tagName.toLowerCase() !== 'svg' || svg.querySelector('script, foreignObject')) throw new Error('Unexpected QR output');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'QR code for this car');
  return document.importNode(svg, true);
}
