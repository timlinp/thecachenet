// About this app: what it is, its privacy promise, and third-party software with the licenses it is used under.
import { h } from './ui.js';
import { CHANGELOG, APP_VERSION, APP_DATE } from './version.js';

const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

// Add an entry here for every library added under vendor/.
export const CREDITS = [
  {
    name: 'qrcode-generator',
    version: '2.0.4',
    use: 'Draws the car code as a QR image on the Share screen.',
    url: 'https://github.com/kazuhikoarase/qrcode-generator',
    license: 'MIT',
    copyright: 'Copyright (c) 2009 Kazuhiko Arase',
    note: 'The word "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.',
    text: MIT_TEXT,
  },
];

// Join hard-wrapped lines inside a paragraph so the text flows on narrow screens.
const reflow = s => s.split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, ' ')).join('\n\n');

export function renderAbout(main) {
  main.append(h('section', { class: 'box' }, h('h2', {}, 'About this app'),
    h('p', {}, 'Vehicle Cost Tracker by ', h('a', { href: 'https://thecache.net/' }, 'thecache.net'), '. Free to use.'),
    h('p', {}, `Web alpha ${APP_VERSION}, updated ${APP_DATE}.`),
    h('p', { class: 'small' }, 'No GPS, no accounts, no ads, no tracking. Your data stays on this device unless you send it yourself.')));
  main.append(h('section', { class: 'box' }, h('h2', {}, 'What’s new'),
    ...CHANGELOG.map((v, i) => h('details', { class: 'release', open: i === 0 },
      h('summary', {}, h('b', {}, `Version ${v.version}`), h('small', {}, ` · ${v.date}`)),
      h('ul', {}, v.changes.map(c => h('li', {}, c)))))));
  main.append(h('section', { class: 'box' }, h('h2', {}, 'Third-party software'),
    h('p', {}, 'This app includes the following open-source software, used under the licenses shown.'),
    ...CREDITS.map(c => h('div', { class: 'credit' },
      h('h3', {}, `${c.name} ${c.version}`, h('small', {}, ` · ${c.license} License`)),
      h('p', { class: 'small' }, c.use, ' ', h('a', { href: c.url, rel: 'noopener' }, 'Project page')),
      h('details', {}, h('summary', {}, `${c.license} License text`),
        h('pre', { class: 'license' }, `${c.copyright}\n\n${reflow(c.text)}${c.note ? `\n\n${c.note}` : ''}`))))));
}
