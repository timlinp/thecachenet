// Tiny browser test harness. Not shipped to users (tests.html is unlinked).
const tests = [];
export function test(name, fn) { tests.push({ name, fn }); }
const show = v => { try { return JSON.stringify(v); } catch { return String(v); } };
export function eq(actual, expected, msg = '') {
  const a = show(actual), e = show(expected);
  if (a !== e) throw new Error(`${msg ? msg + ': ' : ''}expected ${e}, got ${a}`);
}
export function ok(cond, msg = 'expected truthy') { if (!cond) throw new Error(msg); }
export function near(actual, expected, tol = 0.01, msg = '') {
  if (typeof actual !== 'number' || Math.abs(actual - expected) > tol)
    throw new Error(`${msg ? msg + ': ' : ''}expected ≈${expected}, got ${show(actual)}`);
}
export function throws(fn, msg = 'expected an error') {
  let threw = false; try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(msg);
}
export async function run(loadErrors = []) {
  let pass = 0; const fails = loadErrors.map(e => "LOAD ERROR: " + e);
  for (const t of tests) {
    try { await t.fn(); pass++; } catch (e) { fails.push(`${t.name}: ${e.message}`); }
  }
  const sum = document.getElementById('summary');
  sum.textContent = `${pass} passed, ${fails.length} failed`;
  sum.dataset.done = '1';
  const ul = document.getElementById('fails');
  for (const f of fails) { const li = document.createElement('li'); li.textContent = f; ul.append(li); }
  return fails.length;
}
