// App shell: state, saving, navigation, first run.
import { newCar, upsert } from './model.js';
import { webBackend, createRepo, migrateIfNeeded, pickStorage } from './storage.js';
import { h, toast, openSheet, closeSheet, field, localToday } from './ui.js';
import { renderHome } from './home.js';
import { openEntryForm, payItem, renderLog } from './forms.js';
import { renderHistory } from './history.js';
import { renderServices, engineSelect } from './services.js';
import { renderShare } from './sharescreen.js';
import { renderData } from './datascreen.js';
import { renderAbout } from './about.js';
import { APP_VERSION, APP_DATE } from './version.js';
import { shouldShowTester, openTesterNote, FEEDBACK_URL } from './welcome.js';

const screens = { home: renderHome, log: renderLog, history: renderHistory, services: renderServices, share: renderShare, data: renderData, about: renderAbout };
export function registerScreen(name, render) { screens[name] = render; }

// Use real storage whenever it can be read, even if it's full (save errors are reported per save).
let realLS = null;
try { realLS = globalThis.localStorage; } catch { /* blocked */ }
const storageOk = !!realLS && pickStorage(realLS).ok;
const memory = new Map();
const ls = storageOk ? realLS : {
  get length() { return memory.size; }, key: i => [...memory.keys()][i] ?? null,
  getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k),
};
const repo = createRepo(webBackend(ls));
const state = { cars: [], car: null, device: repo.device.get(), screen: 'home' };

export const ctx = {
  state, repo,
  today: localToday,
  now: () => new Date().toISOString(),
  go, commit, render, setInclude, openAddCar, setDevice,
  openEntryForm: (kind, opts) => openEntryForm(ctx, kind, opts),
  payItem: item => payItem(ctx, item),
};

function setDevice(patch) {
  repo.device.set(patch);
  state.device = repo.device.get();
}

function commit(car) {
  const r = repo.saveCar(car);
  const i = state.cars.findIndex(c => c.carId === car.carId);
  if (i < 0) state.cars.push(car); else state.cars[i] = car;
  state.car = car;
  if (!r.ok) toast(r.error, 9000);
  render();
  return r.ok;
}

function setInclude(item, value) {
  const car = structuredClone(state.car), now = ctx.now();
  if (item.source === 'bill') car.bills = upsert(car.bills, { ...car.bills.find(b => b.id === item.ref), include: value }, now);
  else if (item.source === 'service') car.services = upsert(car.services, { ...car.services.find(s => s.id === item.ref), include: value }, now);
  else car.entries = upsert(car.entries, { ...car.entries.find(e => e.id === item.ref), include: value }, now);
  commit(car);
}

function go(screen) { state.stopCamera?.(); state.stopCamera = null; state.screen = screens[screen] ? screen : 'home'; render(); window.scrollTo(0, 0); }

function selectCar(id) {
  state.car = state.cars.find(c => c.carId === id) || state.cars[0] || null;
  if (state.car) setDevice({ lastCarId: state.car.carId });
}

function openAddCar() {
  const name = h('input', { required: true, maxLength: 60, placeholder: 'Daily driver', autocomplete: 'off' });
  const model = h('input', { maxLength: 60, placeholder: '2014 Civic (optional)', autocomplete: 'off' });
  const engine = engineSelect('gas');
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: e => {
    e.preventDefault();
    if (!name.value.trim()) { err.textContent = 'Give the car a name.'; return; }
    const car = newCar({ name: name.value, model: model.value, powertrain: engine.value, by: state.device.nickname || 'Me', now: ctx.now() });
    closeSheet(); commit(car); selectCar(car.carId); render();
  } }, field('Car name', name), field('Make / model', model), field('Engine', engine, 'Picks which maintenance is recommended.'), err, h('button', { type: 'submit' }, 'Add car'));
  openSheet('Add a car', form);
}

function header() {
  const sel = h('select', { 'aria-label': 'Active car', onchange: e => {
    if (e.target.value === '__add') { e.target.value = state.car?.carId || ''; openAddCar(); return; }
    selectCar(e.target.value); render();
  } }, state.cars.map(c => h('option', { value: c.carId, selected: c.carId === state.car?.carId }, c.name)), h('option', { value: '__add' }, '+ Add car…'));
  return h('header', { class: 'app-top' },
    h('a', { class: 'brand', href: '../../' }, 'THE', h('b', {}, 'CACHE'), h('span', { class: 'cur', 'aria-hidden': 'true' })),
    h('span', { class: 'sep', 'aria-hidden': 'true' }, '·'), sel);
}

const TABS = [['home', 'Home'], ['log', 'Log'], ['history', 'History'], ['services', 'Service'], ['share', 'Share'], ['data', 'Data']];
function nav() {
  return h('nav', { class: 'tabs', 'aria-label': 'App' }, TABS.map(([k, label]) =>
    h('button', { class: 'tab' + (state.screen === k ? ' on' : ''), 'aria-current': state.screen === k ? 'page' : null, onclick: () => go(k) }, label)));
}
const footer = () => h('footer', { class: 'app-foot' },
  h('a', { href: 'https://thecache.net/' }, 'thecache.net'), ' · ',
  h('a', { href: FEEDBACK_URL, target: '_blank', rel: 'noopener' }, 'Report a problem or suggestion'), ' · ',
  h('a', { href: 'https://ko-fi.com/thecachenet', rel: 'noopener' }, 'Support the developer (optional)'), ' · ',
  h('a', { href: '#about', onclick: e => { e.preventDefault(); go('about'); } }, 'About this app'),
  h('div', { class: 'small ver' }, `Web alpha ${APP_VERSION} · updated ${APP_DATE}`),
  h('div', { class: 'small' }, 'No GPS · no accounts · no tracking. Your data stays on this device.'));

function firstRun(root) {
  const nick = h('input', { required: true, maxLength: 30, placeholder: 'e.g. Pat', autocomplete: 'nickname' });
  root.append(h('section', { class: 'box intro' },
    h('h1', {}, 'Vehicle Cost Tracker'),
    h('p', {}, 'What does your car really cost, and what should you set aside each week? Everything stays on this device.'),
    h('form', { class: 'form', onsubmit: e => {
      e.preventDefault();
      if (!nick.value.trim()) return;
      setDevice({ nickname: nick.value.trim() });
      const n = migrateIfNeeded(repo, ls, state.device.nickname, ctx.now());
      migratedToast(n);
      load(); render();
    } }, field('Your nickname', nick, 'Shown on entries you log, so a shared car shows who logged what.'), h('button', { type: 'submit' }, 'Continue')),
    h('p', { class: 'small' }, 'Joining someone else’s car? Pick a nickname, then use Share → Scan.')));
}

function noCars(root) {
  root.append(h('section', { class: 'box' }, h('h2', {}, 'Add your first car'),
    h('p', {}, 'Start with one car. You can add more any time.'), h('button', { onclick: openAddCar }, '+ Add a car')));
}

export function render() {
  const root = document.getElementById('app');
  root.replaceChildren();
  if (!storageOk) root.append(h('p', { class: 'notice' }, 'This browser is blocking storage, so entries last only until you close the page. Download a backup from Data before leaving.'));
  if (!state.device.nickname) { firstRun(root); return; }
  root.append(header());
  const main = h('main', { id: 'main', class: 'app-main' });
  root.append(main, nav(), footer());
  if (shouldShowTester(state.device)) { setDevice({ testerSeen: true }); queueMicrotask(() => openTesterNote(ctx)); }
  if (!state.car && state.screen !== 'share' && state.screen !== 'data') { noCars(main); return; }
  try { screens[state.screen](main, ctx); }
  catch (e) { console.error(e); main.append(h('p', { class: 'err' }, 'Something went wrong drawing this screen: ' + e.message)); }
}

function load() {
  state.cars = repo.loadAll();
  selectCar(state.device.lastCarId);
}

export function start() {
  if (state.device.nickname) {
    const n = migrateIfNeeded(repo, ls, state.device.nickname, ctx.now());
    migratedToast(n);
  }
  load();
  render();
}

function migratedToast(n) {
  if (n > 0) toast(`Brought over ${n} car${n > 1 ? 's' : ''} from the old tracker.`);
  else if (n < 0) toast('Couldn’t bring over data from the old tracker (storage may be full). It’s still there; this will retry next time.', 9000);
}
