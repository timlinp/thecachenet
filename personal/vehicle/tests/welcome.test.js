import { test, eq, ok } from './harness.js';
import { FEEDBACK_URL, TESTER_TEXT, shouldShowTester } from '../js/welcome.js';

test('tester note shows once per device, after the nickname is set', () => {
  eq(shouldShowTester({}), false, 'not before first run');
  eq(shouldShowTester({ nickname: 'Pat' }), true);
  eq(shouldShowTester({ nickname: 'Pat', testerSeen: true }), false);
});

test('tester note points to Ko-fi and asks for problems and suggestions', () => {
  eq(FEEDBACK_URL, 'https://ko-fi.com/thecachenet');
  const all = Object.values(TESTER_TEXT).join(' ');
  for (const w of ['test', 'problem', 'suggestion', 'Ko-fi']) ok(all.includes(w), `mentions ${w}`);
  for (const w of ['earn', 'income', 'job', 'budget']) ok(!all.toLowerCase().includes(w), `no "${w}"`);
});
