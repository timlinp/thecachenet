# Vehicle Cost Tracker: Web Prototype (Phase A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the inline Vehicle Cost Tracker demo with a full v1 web app at `personal/vehicle/`. The app keeps per-car JSON files and shows weekly set-aside budgeting, with priorities, a service schedule, QR/email sharing with merge, and a "Your data" screen.

**Architecture:** Plain ES modules, no build step. Pure logic (`model.js`, `calc.js`, `migrate.js`, `share.js`) is unit-tested in a browser test page. `storage.js` is an adapter (web = localStorage, keyed by the spec's file paths) so Phase B can swap in Capacitor Filesystem. The UI (`app.js` plus screen modules) renders from an in-memory `Car` object and saves through the repository after every change.

**Tech Stack:** HTML, CSS (site variables from `css/site.css`), vanilla JS ES modules, a localhost PowerShell static server, one vendored QR-generation library (MIT, local file).

**Spec:** `docs/superpowers/specs/2026-12-09-vehicle-tracker-app-design.md`

## Global Constraints

- No network calls carrying user data. No analytics, ads, CDNs or third-party scripts. Every asset is served from this repo.
- No build tools. The repo stays plain static files deployable as-is.
- File layout: `<Car>/<Car>_Car.json`, `<Car>/<Car>_YYYY-MM.json`, `<Car>/<Car>_Maintenance.json`. Every file has `"format":"thecache.vehicle"`, `"version":2` and `"carId"`.
- Unsafe file name characters `\ / : * ? " < > |` become `-`. Leading and trailing spaces and dots are trimmed.
- Every entry has `id`, `kind`, `date` (YYYY-MM-DD), `by`, `updatedAt` (ISO) and an optional `notes`. Deletes are tombstones `{id, deleted:true, updatedAt}`.
- Monthly kinds: `fuel`, `insurance`, `subscription`, `other`. Maintenance-file kinds: `maintenance`, `registration`, `tags`, `inspection`, `emissions`, `deferred`.
- Priorities: `mandatory` (always included, can't untick), `safety`, `needed`, `comfort` (default excluded). Breakdown order: mandatory → safety → needed → comfort.
- Default services: Oil change every 10,000 mi or 12 mo (needed); Timing belt every 50,000 mi (needed); Brakes every 100,000 mi (safety).
- US units only: `"units":"us"`, `"currency":"USD"` on the car.
- Weeks run Monday to Sunday. Averages use the last 8 complete weeks. "Need more data" shows until the first paid entry is at least 30 days old.
- Alert window: due within 7 days, or a service within 300 mi. Safety alerts first.
- Never delete the old `localStorage['thecache.vehicle.v1']` key.
- Style: navy/amber/cyan, Cascadia Mono, terminal/DOS feel. Mobile-first. Respect `prefers-reduced-motion`.
- Don't download the QR library without the owner's OK (Task 9).

## Review Focus

1. **Two car names that sanitize to the same folder** (e.g. `A/B` and `A-B`): each car still gets its own folder, never overwriting the other. Test in Task 2.
2. **Importing a malformed, foreign or truncated JSON file:** a clear error message, and no local data changes. Test in Task 6.
3. **Messy fuel logs** (first fill not full, odometer typo going backwards, a missed fill): MPG skips invalid spans and is never negative, `Infinity` or `NaN`. Test in Task 3.
4. **Browser storage full or blocked** (private mode): the save failure is shown to the user and the in-memory data stays. Never a silent loss. Test in Task 5.
5. **A bill overdue by several cycles, then paid:** it shows once as overdue at its amount, and paying it rolls `nextDue` to the first due date after the paid one (not past today in one jump). Paid-entry dates in the future are rejected. Test in Task 3.

---

### Task 1: Dev server and browser test harness

**Files:**
- Create: `tools/serve.ps1`, `.claude/launch.json`
- Create: `personal/vehicle/tests.html`, `personal/vehicle/tests/harness.js`, `personal/vehicle/tests/smoke.test.js`

**Interfaces:**
- Produces: `test(name: string, fn: () => void)`, `eq(actual, expected, msg?)` (deep-equal via JSON), `ok(cond, msg?)`, `throws(fn, msg?)` exported from `tests/harness.js`. `tests.html` imports every `tests/*.test.js` module, then calls `run()`, which writes `"<n> passed, <m> failed"` into `#summary` and lists failures.
- Produces: a launch config named `vehicle-dev` on port **8771** (8765 and 8766 are taken).

- [ ] **Step 1:** Write `tools/serve.ps1`: an `HttpListener` on `http://127.0.0.1:8771/` serving the repo root (the script's parent folder). MIME types: `.html text/html`, `.js text/javascript`, `.css text/css`, `.json application/json`, `.svg image/svg+xml`, `.png image/png`. `/` maps to `index.html`. Reject paths that resolve outside the root.
- [ ] **Step 2:** Write `.claude/launch.json` with `{"name":"vehicle-dev","runtimeExecutable":"powershell","runtimeArgs":["-NoProfile","-ExecutionPolicy","Bypass","-File","tools/serve.ps1"],"port":8771}`.
- [ ] **Step 3:** Write the harness, `tests.html`, and `smoke.test.js` with `test('harness works', () => eq(1+1, 2))` and one deliberately failing test.
- [ ] **Step 4:** `preview_start {name:"vehicle-dev"}`, navigate to `http://127.0.0.1:8771/personal/vehicle/tests.html`, `get_page_text`. Expected: `1 passed, 1 failed`.
- [ ] **Step 5:** Remove the failing test and reload. Expected: `1 passed, 0 failed`. The console shows no errors.
- [ ] **Step 6:** Commit: `git add tools .claude/launch.json personal/vehicle/tests.html personal/vehicle/tests && git commit -m "Add local dev server and browser test harness for vehicle app"`

### Task 2: Data model and file mapping (`model.js`)

**Files:**
- Create: `personal/vehicle/js/model.js`
- Test: `personal/vehicle/tests/model.test.js`

**Interfaces:**
- Produces (all exported):
  - `uid(): string` (random, ≥12 chars, `crypto.getRandomValues`)
  - `safeName(name: string): string`
  - `MONTHLY_KINDS`, `MAINT_KINDS`, `PRIORITIES = ['mandatory','safety','needed','comfort']`, `DEFAULT_SERVICES` (array without ids)
  - `newCar({name, model, by, now}): Car`, where `Car = {carId, name, model, nameUpdatedAt, drivers:[], units:'us', currency:'USD', services:[], bills:[], entries:[]}` and services are cloned from `DEFAULT_SERVICES` with fresh ids and `include:true`
  - `newEntry(kind, fields, by, now): Entry` (sets `id`, `kind`, `by`, `updatedAt`; throws on an unknown kind)
  - `upsert(list, item, now): list` (replace by `id`, else append; sets `updatedAt`)
  - `remove(list, id, now): list` (replaces the item with a tombstone)
  - `live(list): list` (drops tombstones)
  - `carToFiles(car, folder?): Record<string, object>` (folder defaults to `safeName(car.name)`)
  - `filesToCars(files: Record<string, object>): Car[]` (groups by `carId`, ignores files whose `format` isn't `thecache.vehicle`)
  - `folderFor(car, takenFolders: Set<string>): string` (returns `safeName(name)`, or `safeName(name)+' ('+carId.slice(0,4)+')'` if taken)

- [ ] **Step 1: Write failing tests**, including:
  - `safeName('My/Car: "1"? ')` → `'My-Car- -1--'` and `safeName('..Truck..')` → `'Truck'`
  - `newCar` has 3 services: Oil change (10000 mi, 12 mo, needed), Timing belt (50000, null, needed), Brakes (100000, null, safety)
  - `carToFiles`: a fuel entry dated 2026-12-03 lands in `'Daily Driver/Daily Driver_2026-12.json'`, a maintenance entry lands in `'Daily Driver/Daily Driver_Maintenance.json'`, and the `_Car.json` file has `format`, `version:2`, `carId`, `services`, `bills` and `drivers`, but no entries
  - round trip: `filesToCars(carToFiles(car))[0]` deep-equals `car` (entries sorted by date, then id), tombstones included
  - **Review Focus 1:** `folderFor(carB, new Set(['A-B']))` for a car named `A/B` → `'A-B (xxxx)'`, which isn't equal to `'A-B'`
  - `newEntry('bogus', …)` throws
- [ ] **Step 2:** Run tests. Expected: the new tests FAIL (the module is missing).
- [ ] **Step 3:** Implement `model.js`. A tombstone goes in the file of the month or maintenance file where the live entry was. Keep `date` on tombstones for this reason.
- [ ] **Step 4:** Run tests. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -m "Vehicle app: data model and file mapping"`

### Task 3: Calculations (`calc.js`)

**Files:**
- Create: `personal/vehicle/js/calc.js`
- Test: `personal/vehicle/tests/calc.test.js`

**Interfaces:**
- Consumes: `live` and `PRIORITIES` from `model.js`.
- Produces (every function takes `today: 'YYYY-MM-DD'`, so none reads the clock):
  - `weekStart(date): 'YYYY-MM-DD'` (the Monday)
  - `paid(car): Entry[]` (live entries except `deferred`)
  - `fuelStats(car): {mpg: number|null, pricePerGal: number|null}`
  - `weekly(car, today): {avgActual, fuelAvg, weeksWithData, enoughData, bars:[{week, amount}]}` (bars = last 8 complete weeks)
  - `latestOdometer(car): number|null`, `milesPerDay(car): number|null` (from the first and latest odometer readings with dates ≥14 days apart)
  - `serviceStatus(car, service, today): null | {lastDate, lastOdo, dueDate, dueMiles, milesLeft, overdue}` (null = never done)
  - `nextDueAfter(bill, paidForDue): 'YYYY-MM-DD'` (advances one cycle from `paidForDue`)
  - `setAside(car, today): Item[]`, where `Item = {key, label, priority, amount, dueDate, perWeek, include, locked, note}`, sorted by priority order then due date
  - `summary(car, today): {avgActual, fuelAvg, saveForUpcoming, suggested, daily, monthly, yearly, actualDaily, actualMonthly, actualYearly, enoughData, items, dueThisWeek}`
  - `alerts(car, today, dismissed: Record<key, dueDate>): {key, text, priority, dueDate}[]`
  - `validateEntry(entry, today): string|null` (error message or null)

Formulas (from spec §7; copy exactly):
- weeks until due = `max(1, ceil(daysUntil / 7))`. Past due → weeks = 1 and `note:'overdue'`.
- Bill perWeek: monthly → `amount*12/52`; yearly → `amount/52`; none → `amount/weeks`.
- Service perWeek = `estimate / weeks` (estimate = `service.estimate`, else the last logged cost of an entry with that `serviceId`). A service with no last-done entry → `include:false`, `note:'when was this last done?'`. No estimate → `note:'add a cost estimate'`, perWeek 0.
- Service dueDate = the earlier of `lastDate + everyMonths` and `today + (dueMiles − latestOdo)/milesPerDay` days (skip each part if its inputs are missing).
- Open deferred perWeek = `estimate / weeks to targetDate`. No targetDate → spread over 12 weeks from today, `note:'set a needed-by date'`.
- `include`: mandatory → always true (`locked:true`). Otherwise the item's stored `include`; defaults by priority: comfort false, others true.
- `saveForUpcoming` = sum of perWeek over included items. `suggested = fuelAvg + saveForUpcoming`. `daily = suggested/7`, `monthly = suggested*52/12`, `yearly = suggested*52`, and the same for `actual*` from `avgActual`.
- `dueThisWeek` = bills and services that are overdue or due within 7 days, plus mandatory paperwork.
- MPG: sort fuel entries by odometer. For each pair of consecutive `full` fills with a higher odometer, add up the distance and the gallons of all fills after the first fill up to and including the second. mpg = total distance / total gallons. Skip pairs with distance ≤ 0 or > 2000.

- [ ] **Step 1: Write failing tests** (fixed `today = '2026-12-09'`, a Wednesday):
  - `weekStart('2026-12-09')` → `'2026-12-07'`; `weekStart('2026-12-07')` → `'2026-12-07'`
  - weekly: $50 fuel in each of the 8 weeks before 2026-12-07 → `fuelAvg 50`, `avgActual 50`. An entry in the current week doesn't count.
  - set-aside: insurance bill $96 monthly → perWeek ≈ 22.15. Registration $85 yearly → ≈ 1.63. AC deferred $1,200, target 2027-07-01, comfort, include true → days = 203, weeks = ceil(203/7) = 29, perWeek ≈ 41.38.
  - comfort deferred with no stored include → `include:false`. A mandatory bill with stored `include:false` still counts (`locked:true`).
  - items are ordered mandatory, safety, needed, comfort
  - service: oil last done at 80,000 mi on 2026-06-01, a fuel entry at 84,500 on 2026-10-29 (= 30 mi/day) → dueMiles 90,000, milesLeft 5,500; the miles-based date (today + 183 days ≈ 2027-06-10) is later than the months-based date, so `dueDate` = `2027-06-01`.
  - **Review Focus 3:** fuel fills [first not full; full at 1000; full at 1300 with 10 gal; typo full at 900; full at 1600 with 10 gal] → mpg is a finite positive number; never `NaN` or `Infinity`; `null` with fewer than 2 full fills
  - **Review Focus 5:** monthly bill nextDue 2026-09-15 → `setAside` shows it once, `note:'overdue'`; `nextDueAfter(bill,'2026-09-15')` → `'2026-10-15'`; `validateEntry({kind:'fuel', date:'2026-12-10',…}, today)` returns an error
  - alerts: a service within 300 mi → alert. A dismissed key with the same dueDate is hidden; with a changed dueDate it shows. A safety alert sorts before a needed one.
  - `enoughData` is false when the first paid entry is 29 days old and true at 30
- [ ] **Step 2:** Run tests. Expected: FAIL.
- [ ] **Step 3:** Implement `calc.js`. Do date math in UTC at noon (`new Date(d+'T12:00:00Z')`) to avoid DST shifts. Round money only for display.
- [ ] **Step 4:** Run tests. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -m "Vehicle app: projections, set-aside and alerts"`

### Task 4: Migration from the old tracker (`migrate.js`)

**Files:**
- Create: `personal/vehicle/js/migrate.js`
- Test: `personal/vehicle/tests/migrate.test.js`

**Interfaces:**
- Consumes: `newCar`, `newEntry`, `uid` from `model.js`.
- Produces: `migrateV1(oldState: {vehicles, active}, by: string, now): Car[]` (pure).

Mapping (spec §8.6): kind `Fuel` → `fuel` (`amount`, `gallons`, `odometer` = old `odo` if > 0, `full:true`); `Insurance` → `insurance` (`amount` = old per-car amount, `policyAmount`, `carsOnPolicy` = `split`); `Maintenance` → `maintenance`, priority `needed`, `item` = notes or `'other'`; `Registration` and `Inspection` → those kinds; `Subscription`/`Other` → lowercase; `Deferred repair` → `deferred`, `estimate` = amount, `status:'open'`, no targetDate. `by` = old `driver` unless it's `'Unassigned'`, else the `by` argument. `rem.reg`/`rem.inspect` → yearly bills (amount 0, `nextDue`). `rem.oilMiles/oilMonths` → the oil service's intervals. `rem.oilLast`+`oilDate` → a maintenance entry "Oil change" with that `serviceId`, `amount 0`.

- [ ] **Step 1: Write failing tests:** one fixture old state with every kind and all `rem` fields. Assert the mappings above, that ids are unique, and that `migrateV1({vehicles:[]})` → `[]`.
- [ ] **Step 2:** Run tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -m "Vehicle app: migrate v1 browser data"`

### Task 5: Storage adapter and repository (`storage.js`)

**Files:**
- Create: `personal/vehicle/js/storage.js`
- Test: `personal/vehicle/tests/storage.test.js`

**Interfaces:**
- Consumes: `carToFiles`, `filesToCars`, `folderFor` (Task 2); `migrateV1` (Task 4).
- Produces:
  - `webBackend(ls = localStorage)`: `{list(): string[], read(path): string|null, write(path, text), remove(path)}`. Keys are `'thecache.vt2:' + path`.
  - `createRepo(backend)`: `{loadAll(): Car[], saveCar(car): {ok: boolean, error?: string}, deleteCar(carId), files(): {path, size, text}[], folderOf(carId): string, device: {get(): Device, set(patch)}}`. `Device = {nickname, lastCarId, dismissed: {}}` is stored under the key `'thecache.vt2.device'`, outside the files.
  - `saveCar` writes every file from `carToFiles(car, folder)` and removes that car's stale files (old month files no longer produced, or the old folder after a rename). The folder is chosen with `folderFor` against the other cars' folders.
  - `migrateIfNeeded(repo, ls, by, now): number`: if `thecache.vehicle.v1` exists and `thecache.vt2.migrated` doesn't, it saves the migrated cars, sets `thecache.vt2.migrated = now` and returns the count. The v1 key is never removed.

- [ ] **Step 1: Write failing tests** with an in-memory fake `ls` (`getItem/setItem/removeItem/key/length`):
  - save then `loadAll` round-trips a car; renaming a car moves its files and leaves no keys under the old folder
  - two cars named `A/B` and `A-B` both survive a save/load cycle (**Review Focus 1**, end to end)
  - **Review Focus 4:** a fake whose `setItem` throws `QuotaExceededError` → `saveCar` returns `{ok:false, error}` with a non-empty message and doesn't throw
  - `migrateIfNeeded` runs once (the second call returns 0) and the v1 key is still present
- [ ] **Step 2:** Run tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -m "Vehicle app: storage adapter, repository, migration hook"`

### Task 6: Sharing and merge (`share.js`, merge in `model.js`)

**Files:**
- Create: `personal/vehicle/js/share.js`
- Modify: `personal/vehicle/js/model.js` (add `mergeCars`)
- Test: `personal/vehicle/tests/share.test.js`

**Interfaces:**
- Produces in `model.js`: `mergeCars(local: Car, incoming: Car): Car`, following spec §8.3. Entries, services and bills are unioned by `id`, and the newer `updatedAt` wins (a tombstone is just a newer item). `name`/`model` come from whichever side has the newer `nameUpdatedAt`. `drivers` = union. Payments with the same `billId`+`forDue` collapse to the newer one, and each bill's `nextDue` = the later of the two. The result keeps `local.carId`.
- Produces in `share.js`:
  - `qrPayload(car, nickname): string` → `JSON.stringify({t:'tc-car',v:1,id,n,by})`
  - `parseQr(text): {id, name, by} | null`
  - `makeBundle(cars, repoFolderOf): {filename, text}` (filename `<Car Name>.tcvehicle.json` for one car, `TheCache-vehicles.tcvehicle.json` for several. Contents: `{format:'thecache.vehicle.bundle', version:2, files:{path: obj}}`)
  - `parseImport(text): {cars: Car[]} | {error: string}` (accepts a bundle or a single car-format file)
  - `adoptCarId(car, newId): Car` (rewrites `carId`; used for QR "Merge with")

- [ ] **Step 1: Write failing tests:**
  - merge is idempotent: `mergeCars(a, a)` deep-equals `a`, and `mergeCars(mergeCars(a,b), b)` equals `mergeCars(a,b)`
  - an edit on B with a newer `updatedAt` beats A; a tombstone on A that's newer than B's live copy keeps it deleted
  - the same insurance payment (`billId` X, `forDue` 2026-12-15) logged on both phones with different ids → one payment in the result; bill `nextDue` = `'2027-01-15'`
  - `parseQr(qrPayload(car,'Pat'))` → `{id: car.carId, name: car.name, by: 'Pat'}`; `parseQr('hello')` → null
  - the bundle round-trips through `parseImport`
  - **Review Focus 2:** `parseImport('{not json')`, `parseImport('{"format":"other"}')` and a truncated bundle each return `{error}` with a readable message
- [ ] **Step 2:** Run tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -m "Vehicle app: merge, QR payload, bundles"`

### Task 7: App shell and home screen

**Files:**
- Create: `personal/vehicle/index.html`, `personal/vehicle/app.css`, `personal/vehicle/js/app.js`, `personal/vehicle/js/ui.js`, `personal/vehicle/js/home.js`

**Interfaces:**
- Consumes: the repo (Task 5), `summary`, `alerts`, `weekly`, `fuelStats` (Task 3), `newCar` (Task 2).
- Produces in `ui.js`: `h(tag, attrs, ...children): Element` (text children are always set via `textContent`, never via innerHTML with user data), `money(n): string`, `toast(msg)`, `openSheet(title, contentEl): Promise<void>` (a bottom sheet modal, closed by Esc or the backdrop).
- Produces in `app.js`: `state = {cars, car, device}`, `commit(car)` (saves via the repo, re-renders, and shows a toast on `{ok:false}`), `go(screen)` where screen ∈ `home | log | history | services | share | data`.

Screens and behavior:
- **First run:** asks for a nickname (or "Scan a code to join", which jumps to Share → Scan) and runs `migrateIfNeeded`. If there are no cars, shows the "Add your first car" form (name, model).
- **Header:** a `THECACHE · <CAR>` title with a car switcher (+ add car) and bottom tabs: Home, Log, History, Service, Share, Data.
- **Home** (top to bottom, per spec §7): the alert bar (dismiss stores `device.dismissed[key]=dueDate`); a big **+ QUICK FUEL** button; avg actual weekly vs suggested weekly; a "Fuel (avg)" row; "Save for upcoming" (expandable, grouped by priority, each item a checkbox, mandatory disabled; toggling saves `include` on the bill/service/entry); a "Due this week" list with checkboxes (ticking opens a prefilled entry sheet from Task 8); daily/monthly/yearly projections next to the actuals (or "need more data"); MPG and $/gal; the 8-week bar chart.
- **Footer:** links to `https://thecache.net/` and `https://ko-fi.com/thecachenet`, labeled "Support the developer (optional)".
- Style: reuse `../../css/site.css` variables. Make the DOS look explicit: monospace UI, box-drawing borders, amber headings, a cyan focus ring, tap targets ≥44px, and the Quick Fuel button visible without scrolling at 375×812.

- [ ] **Step 1:** Build the shell and home screen, with Quick Fuel opening a stub sheet for now.
- [ ] **Step 2:** In preview at 375×812: create the nickname "Pat" and the car "Daily Driver". Expected: the home screen renders, there are no console errors, and the Quick Fuel button is fully in view (check `getBoundingClientRect().bottom < 812`).
- [ ] **Step 3:** In the console, seed 8 weeks of $50 fuel plus a $96 monthly insurance bill via the repo and reload. Expected: Fuel (avg) $50.00, the insurance item at $22.15/wk, suggested = $72.15.
- [ ] **Step 4:** Name a car `<img src=x onerror=alert(1)>`. Expected: it renders as text and nothing runs.
- [ ] **Step 5:** `read_network_requests`. Expected: only `127.0.0.1:8771` requests.
- [ ] **Step 6:** Screenshot, then commit: `git commit -m "Vehicle app: shell and home screen"`

### Task 8: Entry forms, history, service schedule

**Files:**
- Create: `personal/vehicle/js/forms.js`, `personal/vehicle/js/history.js`, `personal/vehicle/js/services.js`
- Modify: `personal/vehicle/js/home.js` (wire Quick Fuel and Due-this-week to the forms)

**Interfaces:**
- Consumes: `newEntry`, `upsert`, `remove` (Task 2); `validateEntry`, `nextDueAfter`, `serviceStatus` (Task 3); `commit`, `openSheet` (Task 7).
- Produces in `forms.js`: `openEntryForm(kind, {entry?, prefill?, billId?, forDue?})`. Fields per kind follow the spec §6 table: fuel (date, odometer, gallons, paid, full ☐, with live $/gal); insurance (policy amount, cars on policy, due day → creates or updates a monthly bill and logs this car's share); maintenance (date, odometer, item from the services list or free text, priority, cost, shop, notes; a chosen service sets `serviceId`); registration, tags, inspection, emissions (date paid, cost, next due → upsert a yearly bill of that kind, priority mandatory); deferred (item, priority, estimate, needed-by with quick picks **3 mo / 6 mo / Before summer (next Jul 1) / Custom**); other and subscription. Errors from `validateEntry` show inline.
- Paying from Due-this-week saves the entry with `billId`+`forDue` and sets the bill's `nextDue = nextDueAfter(bill, forDue)`.
- **History:** all live entries, newest first, filterable by kind. Tap an entry → edit form; Delete → confirm → `remove`. Open deferred repairs have a **Mark done** button that opens the maintenance form prefilled with the estimate, then sets `status:'done'` and `doneEntryId`.
- **Service:** the schedule list (item, interval, priority, estimate, status from `serviceStatus` including "when was this last done?"), editable, with add/delete. **Add past service** opens the maintenance form with past dates allowed and a "Save & add another" button. The bills list (insurance and yearly paperwork) is editable here too.

- [ ] **Step 1:** Build the forms, then verify in preview: log a fuel entry → it appears in History and in the month file (check via the Data screen once Task 9 lands, or `repo.files()` in the console).
- [ ] **Step 2:** Log a deferred "AC" $1,200, comfort, needed-by Before summer. Expected: it shows in Save for upcoming, unticked. Tick it → $41.38/wk is added to suggested.
- [ ] **Step 3:** Add past services: oil change at 80,000 on 2026-06-01, then a fuel entry at 84,210. Expected: the Oil change service shows a due date, and the alert appears when within 300 mi.
- [ ] **Step 4:** Edit an entry, delete an entry, and Mark done the AC. Expected: the totals update; the deleted entry stays gone after reload.
- [ ] **Step 5:** Pay the insurance from Due-this-week. Expected: the item leaves the list, and the bill's `nextDue` moves one month.
- [ ] **Step 6:** Commit: `git commit -m "Vehicle app: entry forms, history, service schedule"`

### Task 9: Share and Your data screens

**Files:**
- Create: `personal/vehicle/js/sharescreen.js`, `personal/vehicle/js/datascreen.js`
- Create: `personal/vehicle/vendor/qrcode.js` (+ `vendor/LICENSE-qrcode.txt`)

**Interfaces:**
- Consumes: `qrPayload`, `parseQr`, `makeBundle`, `parseImport`, `adoptCarId`, `mergeCars` (Task 6); repo (Task 5).

- [ ] **Step 1: Ask the owner** before downloading the QR generator. Proposed: `qrcode-generator` by Kazuhiko Arase (MIT), a single `qrcode.js` file of about 60 KB from its official npm/GitHub release, saved to `vendor/` with its license. Proceed only on a yes.
- [ ] **Step 2: Share screen:**
  - **Show code:** renders the QR of `qrPayload(car, nickname)` as SVG, with "Daily Driver · from Pat" under it.
  - **Scan:** uses `BarcodeDetector` + `getUserMedia({video:{facingMode:'environment'}})` when available, stopping the camera when done or when leaving the screen. Otherwise a "Paste code text" textarea. A scanned result shows "<name> from <by>" with **Merge with [car ▾]** (`adoptCarId` on the chosen local car, then save) and **Keep as my own** (a new empty car named after the code). If the device has no nickname yet, it offers to use one.
  - **Send records by email:** `navigator.share({files:[File]})` when `navigator.canShare` accepts the file; otherwise downloads the bundle and toasts "Downloaded — attach it to an email".
  - **Import file:** `<input type=file accept=".json">` → `parseImport`. A matching `carId` merges; otherwise it asks "Add as new car" or "Merge into [car ▾]". Errors show the message and change nothing.
- [ ] **Step 3: Data screen:** a list from `repo.files()` (path, size). **View raw** shows pretty JSON in a sheet. **Download** downloads one file. **Download everything** downloads an all-cars bundle. **Restore from backup** is an import with "Replace everything" after a confirm. Explanatory text per spec §8.4.
- [ ] **Step 4: Verify:** show the QR, paste its text into Scan in a second browser profile or after Clear (use the paste path), and Merge. Expected: one car with an adopted id. Export a bundle, delete an entry, import the bundle. Expected: the entry stays deleted (tombstone). Import a garbage file. Expected: an error toast and unchanged data.
- [ ] **Step 5:** `read_network_requests` again. Expected: localhost only.
- [ ] **Step 6:** Commit: `git commit -m "Vehicle app: QR share, email bundle, import, Your data"`

### Task 10: Site integration and cleanup

**Files:**
- Modify: `personal/index.html` (card: "Try the app" → `vehicle/`; tag "Concept" → "Prototype"; remove the inline `#vehicle` demo and the `<script src="../js/vehicle.js">`; add a journal entry "December 2026 / App design: per-car JSON files, weekly set-aside budgeting, priorities, QR sharing; Android next")
- Delete: `js/vehicle.js`
- Modify: `css/site.css` only to remove styles used solely by the removed demo (`#weekly .bar`, if unused elsewhere)

- [ ] **Step 1:** Make the edits. Grep that nothing else references `vehicle.js` or `#vehicle`.
- [ ] **Step 2:** Verify: the Personal page loads with no console errors, and the card link opens `personal/vehicle/`. On a profile that had v1 data under `thecache.vehicle.v1`, opening the app migrates it (seed the old key first).
- [ ] **Step 3:** Run `tests.html`. Expected: all pass, 0 failed.
- [ ] **Step 4:** Commit: `git commit -m "Personal page: link new Vehicle Cost Tracker app, retire inline demo"`
