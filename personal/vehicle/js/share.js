// Sharing: the small QR payload (car name + nickname only) and the emailable JSON bundle.
import { carToFiles, filesToCars, safeName, FORMAT, VERSION } from './model.js';

export const BUNDLE_FORMAT = 'thecache.vehicle.bundle';

export function qrPayload(car, nickname) {
  return JSON.stringify({ t: 'tc-car', v: 1, id: car.carId, n: car.name, by: nickname || '' });
}

export function parseQr(text) {
  try {
    const o = JSON.parse(String(text).trim());
    if (!o || o.t !== 'tc-car' || o.v !== 1 || typeof o.id !== 'string' || !o.id || typeof o.n !== 'string') return null;
    return { id: o.id, name: o.n.slice(0, 80), by: typeof o.by === 'string' ? o.by.slice(0, 40) : '' };
  } catch { return null; }
}

export function makeBundle(cars, folderOf) {
  const files = {};
  for (const car of cars) Object.assign(files, carToFiles(car, folderOf(car.carId) || safeName(car.name)));
  const filename = cars.length === 1 ? `${safeName(cars[0].name)}.tcvehicle.json` : 'TheCache-vehicles.tcvehicle.json';
  return { filename, text: JSON.stringify({ format: BUNDLE_FORMAT, version: VERSION, files }, null, 2) };
}

const BAD = 'This file isn’t a TheCache vehicle file, or it’s damaged or incomplete. Nothing was changed.';
export function parseImport(text) {
  let o;
  try { o = JSON.parse(text); } catch { return { error: BAD + ' (It isn’t valid JSON — it may have been cut off.)' }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { error: BAD };
  let files;
  if (o.format === BUNDLE_FORMAT) {
    if (!o.files || typeof o.files !== 'object' || Array.isArray(o.files)) return { error: BAD + ' (The bundle has no files in it.)' };
    files = o.files;
  } else if (o.format === FORMAT) files = { single: o };
  else return { error: BAD };
  for (const f of Object.values(files)) {
    if (!f || typeof f !== 'object' || typeof f.carId !== 'string' || (f.entries !== undefined && !Array.isArray(f.entries))) return { error: BAD };
    if (f.version > VERSION) return { error: 'This file was made by a newer version of the app. Update the app, then try again. Nothing was changed.' };
  }
  const cars = filesToCars(files);
  return cars.length ? { cars } : { error: BAD };
}

export const adoptCarId = (car, newId) => ({ ...car, carId: newId });
