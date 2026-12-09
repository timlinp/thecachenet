# Vehicle Savings Plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Engine-aware recommended schedules with typical costs, a "+ Add item" flow that works with nothing entered, steady 1/52-start saving, a pay schedule, and an optional savings-jar method.

**Architecture:** Pure money math lives in `js/calc.js` (and catalog helpers in `js/schedules.js`), tested in the browser harness; screens (`services.js`, `home.js`, new `budget.js`) only render and call `ctx.commit` / `ctx.setDevice`. Car-level data (powertrain, services, `saving` entries) rides in the existing per-car JSON files; pay schedule and method are device settings.

**Tech Stack:** Plain ES modules, no build, no dependencies. Tests: `tests/*.test.js` run by `tests.html` in a browser.

**Spec:** `docs/superpowers/specs/2026-12-09-vehicle-savings-plan-design.md`

All paths below are relative to `personal/vehicle/` unless they start with `docs/`.

**Running tests:** with the `vehicle-wt` preview server on port 8772, open `http://localhost:8772/personal/vehicle/tests.html`. Passing = the summary reads `N passed, 0 failed`. A new suite file must be added to the `suites` array in `tests.html`.

## Global Constraints

- No build step, no new dependencies; user data only through `h()` / `textContent`, never `innerHTML`.
- Old data must load unchanged: missing `powertrain` ⇒ `'gas'`; services without `addedAt` work; no migration step.
- Bundle import/merge keeps working; new fields ride in existing files.
- Release 0.7.0 = Tasks 1–5; release 0.8.0 = Tasks 6–8. Each release adds a `CHANGELOG` entry at the top of `js/version.js` (date `2026-12-09` or the actual day) and is pushed with `git push origin HEAD:main` (push `main` only, never the `claude/*` branch).
- Pay frequencies: weekly and bi-weekly only. Defaults: weekly, start = today, method steady.
- Fallback cycle when it cannot be worked out: **52 weeks**.
- Catch-up warning window: due within **8 weeks**.
- Typical costs are labelled "typical", never as quotes.

## Review Focus

1. **Car saved by 0.6.0 or earlier** (no `powertrain`, services without `addedAt`, old Brakes/Timing belt items) — must render Home and Service with gas recommendations and non-zero steady amounts where a cost is known. Test in Task 3.
2. **Service with no estimate, no past cost, and a name not in the catalog** — steady amount is 0 with note "add a cost estimate", never `NaN`/`Infinity`. Test in Task 3.
3. **Mileage data that can't give a rate** (one odometer reading, readings < 14 days apart, odometer going backwards, trip miles on one entry only) — `milesPerWeek` returns `null` and the 52-week fallback applies. Test in Task 3.
4. **Pay start date in the future or far in the past** — next payday is the start itself if it's ≥ today, otherwise the next date on the 7/14-day grid. Test in Task 5.
5. **Jar deposit of $0, smaller than the first item's need, or larger than every remaining need** — $0 records nothing; small amounts fill in priority order; surplus lands in `buffer`. Test in Task 7.

---

## Release 0.7.0

### Task 1: Engine type on the car

**Files:**
- Modify: `js/model.js` (`CAR_FIELDS`, `newCar`, `mergeCars`)
- Modify: `js/app.js` (`openAddCar`)
- Modify: `js/services.js` (`editCar`)
- Test: `tests/model.test.js`, `tests/share.test.js`

**Interfaces:**
- Produces: `POWERTRAINS = ['gas','diesel','hybrid','electric']` and `POWERTRAIN_LABEL = { gas:'Gas', diesel:'Diesel', hybrid:'Hybrid', electric:'Electric' }` exported from `model.js`; `newCar({ name, model, by, now, powertrain = 'gas' })`; `car.powertrain` (may be missing on old cars ⇒ treat as `'gas'` via `powertrainOf(car)` exported from `model.js`).

- [ ] **Step 1: Write failing tests** in `tests/model.test.js`:
  - `newCar records the engine type (default gas)`: `newCar({...}).powertrain === 'gas'`; with `powertrain:'electric'` ⇒ `'electric'`; `powertrainOf({})` ⇒ `'gas'`.
  - `powertrain is saved in the car file and merges with the newer rename`: `carToFiles(c)` car file has `powertrain`; `filesToCars` round-trips it; `mergeCars(a, {...b, powertrain:'diesel', nameUpdatedAt: T2})` ⇒ `'diesel'`, and with an older `nameUpdatedAt` ⇒ local value kept.
- [ ] **Step 2: Run tests**, expect the two new tests to fail.
- [ ] **Step 3: Implement** — add `'powertrain'` to `CAR_FIELDS`; `newCar` sets it; in `mergeCars` take `powertrain` from the same side as `name` (the `renamed` branch). Add a "Engine" `<select>` (labels from `POWERTRAIN_LABEL`) to Add car (default Gas) and to Car settings; saving Car settings sets `nameUpdatedAt: ctx.now()` as it already does.
- [ ] **Step 4: Run tests**, expect all passing.
- [ ] **Step 5: Commit** `Vehicle app: engine type per car`.

### Task 2: Engine-aware catalog with typical costs

**Files:**
- Modify: `js/schedules.js`
- Test: `tests/schedules.test.js`

**Interfaces:**
- Consumes: `powertrainOf(car)` (Task 1).
- Produces:
  - `RECOMMENDED`: entries `{ item, priority, everyMiles, everyMonths, cost, for: string[], aka?, why, gas?, diesel?, hybrid?, electric? }` where the engine keys hold overrides (`{ everyMiles?, everyMonths?, cost? }`).
  - `recommendedFor(powertrain) -> ResolvedRec[]` (overrides applied, engine keys stripped, only entries whose `for` includes it).
  - `notOnSchedule(car) -> ResolvedRec[]` (uses `powertrainOf(car)`).
  - `onSchedule(car, rec)` (unchanged behaviour).
  - `typicalCost(itemName, powertrain = 'gas') -> number | null` (matches `item` or `aka`, case-insensitive).
  - `addItem(car, rec, { lastDate = '', lastOdo = null, estimate, today, now, by }) -> car` — adds the service `{ id, item, priority, everyMiles, everyMonths, estimate, include: true, addedAt: today }` (no-op if already on schedule); if `lastDate` or `lastOdo` is given, also pushes `newEntry('maintenance', { date: lastDate || today, item, serviceId, priority, amount: 0, odometer?: lastOdo, notes: 'Last done, entered when added' }, by, now)`. Replaces `addRecommended`.

- [ ] **Step 1: Write failing tests** (replace the 0.6.0 schedule tests that no longer fit):
  - `catalog matches the spec table`: exactly the 18 items of the spec's table; every entry has `cost > 0`, a non-empty `for`, and `everyMiles || everyMonths`.
  - `electric cars get no engine-oil items`: `recommendedFor('electric')` names exclude `Oil change`, `Spark plugs`, `Timing belt`, `Serpentine belt`, `Engine air filter`, `Transmission fluid`, `Fuel filter`, `DEF (diesel exhaust fluid)`; `Tire rotation.everyMiles === 6000`, `Brake pads.everyMiles === 70000`, `Coolant flush` is `120000 mi / 96 mo`.
  - `diesel adds fuel filter and DEF; oil is 7,500 mi / $120`.
  - `gas omits diesel-only items`.
  - `typicalCost`: `typicalCost('brakes') === 250`; `typicalCost('Oil change','diesel') === 120`; `typicalCost('Spaceship') === null`.
  - `addItem with nothing entered adds the service only, with addedAt = today`.
  - `addItem with a date or odometer also logs the last-done entry` (odometer only ⇒ entry date = today; `serviceId` links).
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** the catalog values exactly as the spec table, `recommendedFor`, `typicalCost`, `addItem`; drop `addRecommended`.
- [ ] **Step 4: Run tests**, expect passing.
- [ ] **Step 5: Commit** `Vehicle app: engine-aware recommendations with typical costs`.

### Task 3: Cycle length and steady weekly amounts

**Files:**
- Modify: `js/calc.js` (`setAside` services branch, `alerts`, new helpers)
- Test: `tests/calc.test.js`

**Interfaces:**
- Consumes: `typicalCost` (Task 2), `powertrainOf` (Task 1).
- Produces:
  - `milesPerWeek(car) -> number | null` — `milesPerDay(car) * 7` if available; else from fuel entries with `tripMiles > 0`: needs ≥ 2 such entries whose dates span ≥ 14 days; rate = total trip miles ÷ (span days / 7).
  - `cycleWeeks(service, mpw) -> number` — min of `everyMonths * 52 / 12` and `everyMiles / mpw` over those that are known; `52` if neither.
  - `serviceEstimate(car, service, st) -> number` — `service.estimate` → `st?.lastCost` → `typicalCost(service.item, powertrainOf(car))` → `0`.
  - `setAside` service items gain `cycle` (weeks) and `perWeek = estimate / cycle`; `include = includeFor(priority, s.include)` even with no history; notes: no history ⇒ `'saving from today; add when it was last done for a due date'` (or `'add a cost estimate'` if estimate is 0); catch-up ⇒ `'due soon, may need about $X extra'` with item field `catchUp: X` when `dueDate` ≤ today + 56 days and `perWeek * weeksLeft < estimate`.
  - `alerts` still skips services with no due date (unchanged rule).

- [ ] **Step 1: Write failing tests**:
  - `milesPerWeek from odometer readings` (two readings 30 days apart, 900 mi ⇒ `210`).
  - `milesPerWeek from trip miles when there is no odometer` (entries 2026-11-01 300 mi and 2026-11-29 300 mi ⇒ 600 mi over 4 weeks ⇒ `150`).
  - Review Focus 3 — `milesPerWeek is null without a usable rate`: one reading; two readings 7 days apart; odometer going down; a single trip-miles entry.
  - `cycleWeeks`: `{everyMiles:50000}`, mpw null ⇒ `52`; mpw 250 ⇒ `200`; `{everyMonths:48}` ⇒ `208`; `{everyMiles:5000, everyMonths:6}` mpw 250 ⇒ `20` (miles sooner) and mpw 100 ⇒ `26`.
  - `steady amount starts at 1/52 for a miles-only item with unknown mileage`: car + Brake pads (estimate 250, no history) ⇒ item `perWeek ≈ 4.81`, `include === true`, note starts `'saving from today'`.
  - Replace `service with no history asks when it was last done` with the above; update its old expectation.
  - `steady amount follows mileage once known` (add two odometer readings giving 250 mi/wk ⇒ Brake pads `perWeek ≈ 1.25`).
  - Review Focus 1 — `car saved by 0.6.0 still works`: a car object without `powertrain` whose services lack `addedAt` and include `Brakes` (no estimate) ⇒ Brakes `perWeek ≈ 250/52` via `typicalCost('brakes')`.
  - Review Focus 2 — `unknown item with no cost saves 0 without NaN`: service `{item:'Spaceship', everyMiles: 1000}` ⇒ `perWeek === 0`, note `'add a cost estimate'`.
  - `catch-up note when due soon`: oil change last done so that it's due in 4 weeks, estimate 70, cycle 26 ⇒ `catchUp ≈ 70 - 70/26*4` and note contains `may need about`.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** the helpers and the `setAside` services branch. Keep bills and deferred math unchanged.
- [ ] **Step 4: Run tests**, expect all passing (fix existing tests only where the spec changed behaviour: no-history services now save).
- [ ] **Step 5: Commit** `Vehicle app: steady saving from cycle length (1/52 start)`.

### Task 4: "+ Add item" flow

**Files:**
- Modify: `js/services.js` (schedule box buttons; remove the always-open Recommended box; new `openAddItem(ctx)` exported)
- Modify: `js/home.js` (the "+ Add from recommended schedules" button calls `openAddItem(ctx)` instead of going to Service)
- Modify: `app.css` (list rows in the sheet, only if needed)

**Interfaces:**
- Consumes: `notOnSchedule`, `addItem` (Task 2); `setAside` item `perWeek` (Task 3) for the toast.
- Produces: `openAddItem(ctx)` exported from `services.js`.

- [ ] **Step 1: Implement `openAddItem(ctx)`** — sheet "Add item": scrolling list grouped Safety / Needed / Comfort of `notOnSchedule(car)`; row = item, `every … mi / … mo`, `typical $cost`, `why`. Tapping a row replaces the sheet body with step 2: Last done (date, `max` = today), Odometer then, Cost estimate (prefilled with `cost`), **Confirm** / **Back**. Confirm: `ctx.commit(addItem(structuredClone(car), rec, { lastDate, lastOdo, estimate, today: ctx.today(), now: ctx.now(), by: nickname }))`, close, toast `"<item> added: saving $X/wk to start."` (X from the new item's `setAside` `perWeek`). Empty list ⇒ "Every recommended item for a <Engine> car is on the schedule."
- [ ] **Step 2: Rename buttons** in the Service schedule box to **+ Add item** (opens `openAddItem`) and **+ Add your own** (existing custom form); delete the `#recommended` section.
- [ ] **Step 3: Verify in browser** (port 8772, app page): add Brake pads with all fields blank ⇒ it appears on the schedule and Home shows ≈ $4.81/wk; add Brake fluid with a date ⇒ History has a "Last done, entered when added" entry and Service shows a due date; an electric car's list has no Oil change; the test suite still reads `0 failed`.
- [ ] **Step 4: Commit** `Vehicle app: + Add item flow with optional last-done`.

### Task 5: Pay schedule, Budget settings, per-paycheck line; release 0.7.0

**Files:**
- Create: `js/budget.js` (settings sheet)
- Modify: `js/calc.js` (pay helpers)
- Modify: `js/home.js` (Weekly box)
- Modify: `js/version.js` (0.7.0 entry)
- Test: `tests/calc.test.js`

**Interfaces:**
- Produces:
  - Device settings: `device.pay = { every: 'week' | '2weeks', start: 'YYYY-MM-DD' }`, `device.method = 'steady' | 'jars'`. Read through `budgetOf(device, today) -> { every, start, method }` in `calc.js` (applies defaults: `'week'`, `today`, `'steady'`).
  - `nextPayday(pay, today) -> 'YYYY-MM-DD'`.
  - `paycheckWeeks(pay) -> 1 | 2`.
  - `openBudgetSettings(ctx)` in `budget.js`.

- [ ] **Step 1: Write failing tests**:
  - `budgetOf applies defaults` (`{}` ⇒ `{ every:'week', start: TODAY, method:'steady' }`).
  - Review Focus 4 — `nextPayday`: start = today ⇒ today; start in the future ⇒ start; weekly start 2026-12-05 (Sat) with today 2026-12-09 ⇒ `2026-12-12`; bi-weekly start 2026-11-28 ⇒ `2026-12-12`; start 2025-01-03 bi-weekly ⇒ a date ≥ today and ≡ start mod 14 days.
  - `paycheckWeeks` ⇒ 1 / 2.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** the helpers; `openBudgetSettings` sheet with Pay every (Weekly / Every 2 weeks), First payday (date), Saving method (radio: "Steady — the same amount every paycheck" / "Savings jars — put aside what you can each payday; the app splits it" — the jars option is shown but disabled with "(coming in 0.8.0)" until Task 8), Save ⇒ `ctx.setDevice({ pay, method })`, `ctx.render()`.
- [ ] **Step 4: Home** — in the Weekly box add a row "Per paycheck" = `suggested × paycheckWeeks` with small text `fuel $a + set aside $b · next payday <weekday Mon D>` and a ghost mini button **⚙ Pay & saving** opening `openBudgetSettings`.
- [ ] **Step 5: Version** — add the 0.7.0 `CHANGELOG` entry at the top of `js/version.js`: engine type per car; recommendations by engine with typical costs; + Add item with optional last-done (Confirm works blank); items save from day one starting at 1/52 and adjust with your mileage; pay schedule with per-paycheck amount.
- [ ] **Step 6: Run tests**, expect `0 failed`; verify in browser that the footer reads `Version 0.7.0` and the per-paycheck line doubles when switched to Every 2 weeks.
- [ ] **Step 7: Commit and release** `Vehicle app 0.7.0: engine-aware add item, steady saving, pay schedule`; `git push origin HEAD:main`.

---

## Release 0.8.0

### Task 6: `saving` entry kind, never counted as spending

**Files:**
- Modify: `js/model.js` (`MONTHLY_KINDS`)
- Modify: `js/calc.js` (`paid`)
- Modify: `js/forms.js` (`KIND_LABEL.saving = 'Set aside'`)
- Modify: `js/history.js` (total excludes `saving`; tapping a saving entry opens a read-only sheet listing its split, with Delete)
- Test: `tests/model.test.js`, `tests/calc.test.js`, `tests/share.test.js`

**Interfaces:**
- Produces: entry shape `{ id, kind:'saving', date, amount, alloc: { [itemKey]: number }, by, updatedAt }` (itemKey = `setAside` key or `'buffer'`).

- [ ] **Step 1: Write failing tests**:
  - `kind lists match spec` updated: `MONTHLY_KINDS` = `['fuel','insurance','subscription','other','saving']`.
  - `saving entries are not spending`: a car with fuel $40 and saving $100 in the same week ⇒ `weekly().avgActual === 40`, bars total 40, `paid(car)` has no saving entry.
  - `saving entries survive a bundle round-trip` via `makeBundle` / `parseImport`.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement**; the Log screen gets no "saving" button (deposits come only from Task 8's flow).
- [ ] **Step 4: Run tests**, expect passing.
- [ ] **Step 5: Commit** `Vehicle app: saving entries (set aside), excluded from spending`.

### Task 7: Jar math

**Files:**
- Modify: `js/calc.js`
- Test: `tests/calc.test.js`

**Interfaces:**
- Consumes: `setAside` items (key, priority, dueDate, amount = estimate, cycle, include), `nextPayday`, `paycheckWeeks` (Task 5).
- Produces:
  - `jarBalances(car, items) -> { [itemKey]: number }` — per item: Σ `alloc[key]` over saving entries − Σ payments for that item dated ≥ its first allocation date, floor 0. Payments: maintenance entries with `serviceId` = ref (service), entries with `billId` = ref (bill), the deferred entry's `estimate` once `status === 'done'` (deferred).
  - `jarPlan(car, today, budget) -> { items: [{ key, label, priority, need, balance, perPaycheck, covered }], suggested }` — included items only; `need = max(0, amount − balance)`; paychecks left = `max(1, ceil(daysUntil(dueDate) / (7 × paycheckWeeks)))`, or `cycle / paycheckWeeks` (≥ 1) when there's no due date; `perPaycheck = need / paychecksLeft`; `covered = balance ≥ amount`; `suggested = Σ perPaycheck`.
  - `allocate(amount, plan) -> { [itemKey]: number }` — order: priority rank (mandatory, safety, needed, comfort), then earliest due (no due date last); pass 1 fills each up to `perPaycheck`, pass 2 up to `need`, remainder to `buffer`; values rounded to cents, sum equals `amount`.

- [ ] **Step 1: Write failing tests**:
  - `jar balance = allocations minus payments after the first allocation` (alloc 100 + 50 to Brake pads, then a $120 brake job ⇒ 30; a $200 job before the first allocation doesn't count; never below 0).
  - `jarPlan spreads what is still needed over paychecks until due` (estimate 260, balance 60, due in 10 weekly paychecks ⇒ perPaycheck 20; bi-weekly ⇒ 40).
  - `jarPlan uses the cycle when there is no due date` (Brake pads, unknown mileage ⇒ 52 weeks ⇒ perPaycheck ≈ 250/52 weekly).
  - Review Focus 5 — `allocate`: `allocate(0, plan)` ⇒ `{}`; amount smaller than the first item's perPaycheck ⇒ all of it to the mandatory/earliest item; amount larger than every need ⇒ items capped at `need` and the rest in `buffer`; the sum always equals the amount.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run tests**, expect passing.
- [ ] **Step 5: Commit** `Vehicle app: savings jar balances, plan and allocation`.

### Task 8: Jar mode on Home; release 0.8.0

**Files:**
- Modify: `js/budget.js` (enable the jars option)
- Modify: `js/home.js` (paycheck box and set-aside rows in jar mode)
- Modify: `js/version.js` (0.8.0 entry)

**Interfaces:**
- Consumes: `budgetOf`, `jarPlan`, `allocate` (Tasks 5, 7); entry shape (Task 6).

- [ ] **Step 1: Enable** the Savings jars choice in Budget settings.
- [ ] **Step 2: Home in jar mode** — the per-paycheck row reads "Suggested this paycheck: $X · next payday …" with a **Set aside…** button opening a sheet "How much did you put aside?" (number, prefilled with the rounded suggestion; any amount ≥ 0; date defaults to today). Confirm with an amount > 0 ⇒ `ctx.commit` a `saving` entry with `alloc = allocate(amount, plan)`; toast "Set aside $A: split across N items." Set-aside rows show `jar $balance of $amount` instead of `/wk`, and "covered" when covered.
- [ ] **Step 3: Version** — 0.8.0 `CHANGELOG` entry: Savings jars method in Pay & saving; record what you put aside each payday (any amount); the app splits it by priority and shows each jar; set-aside money isn't counted as spending.
- [ ] **Step 4: Verify in browser**: switch to jars, set aside $20 then $3 ⇒ History shows two "Set aside" entries, Home jars rise in priority order, Avg actual weekly unchanged; switch back to Steady ⇒ steady figures as before, deposits still in History; tests `0 failed`; footer `Version 0.8.0`.
- [ ] **Step 5: Commit and release** `Vehicle app 0.8.0: savings jars`; `git push origin HEAD:main`.
