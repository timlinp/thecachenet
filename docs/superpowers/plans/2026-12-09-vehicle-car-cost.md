# Vehicle Car Cost (piece 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the three skewed weekly numbers, then add a "What this car costs" sheet with the weekly breakdown, actual spending, the full loan total, a 5-year projection with a range, and life-span totals.

**Architecture:** All math goes in pure functions in `js/calc.js` (`milesPerDay` window, `weekly` fuel and bill shares, `loanTotals`, `project`). A new `js/costscreen.js` renders the sheet from those results. Home gets one button. `car.lifeMiles` is a new optional car field.

**Tech Stack:** Plain ES modules, no build. Tests: `tests/*.test.js` via `tests.html` in the browser.

**Spec:** `docs/superpowers/specs/2026-12-09-vehicle-car-cost-design.md`

Paths are relative to `personal/vehicle/` unless they start with `docs/`. **Running tests:** open `http://localhost:8772/personal/vehicle/tests.html` (the `vehicle-wt` preview). Passing = `N passed, 0 failed`. Add new suite files to the `suites` array in `tests.html`.

## Global Constraints

- No build step or dependencies. User data only through `h()` / `textContent`. Old data loads unchanged (`lifeMiles` absent means `{ low: 200000, high: 250000 }`).
- Tone rule: plain numbers and what drives them. Never "spend less", "cut back", "budget", "earn", "income" or "job".
- Release: one `CHANGELOG` entry `0.10.0` at the top of `js/version.js`. Push with `git push origin HEAD:main` only.

## Review Focus

1. **A brand-new car with no fill-ups or readings.** The projection must still return finite numbers (bills only, services by months), and the sheet says gas will show once fill-ups are logged. Test in Task 3.
2. **More car payments logged than `termMonths`.** `leftCount` is 0, never negative, and no payments are projected. Test in Task 2.
3. **A car already past its life miles.** Only the lines still ahead show, or the "past its expected life" sentence appears. Test in Task 3.
4. **A service with an estimate of 0, or with neither miles nor months.** It adds $0 and doesn't loop forever (cap at one event per week). Test in Task 3.
5. **A bill paid twice in one window, or never paid.** Avg actual counts its weekly share once, and a never-paid bill counts $0. Test in Task 1.

---

### Task 1: Fix the weekly numbers

**Files:**
- Modify: `js/calc.js` (`milesPerDay`, `weekly`)
- Test: `tests/calc.test.js`

**Interfaces:**
- Produces:
  - `RECENT_DAYS = 91`.
  - `milesPerDay(car)` uses only readings dated within 91 days of the newest reading. If those are fewer than 2, or span under 14 days, it falls back to all readings.
  - `weekly(car, today)` returns the same keys. `fuelAvg` = `milesPerWeek(car) / mpg × pricePerGal` when `fuelStats(car).mpg` comes from at least 3 full fill-ups (add `fullFills` to `fuelStats`'s return) and miles per week is known. Otherwise it's the spending average as today.
  - `avgActual` = (window spending excluding bill payments) ÷ weeks + Σ `billWeekly(b)` over live recurring bills paid within their last 2 cycles.

- [ ] **Step 1: Failing tests:**
  - `an old guessed reading does not skew miles per week`: fill-ups weekly at +420 mi over the last 12 weeks, plus a maintenance reading at 196,000 mi dated 70 weeks earlier, give a rate within 1 of 420.
  - `fuel average comes from miles and mpg, not when gas was bought`: two cars with the same 12 weeks of driving (420 mi/wk, 30 mpg, $3.00), one filling every 5 days and one every 9 days. Both give `fuelAvg` ≈ 42.00 (± 0.05).
  - `fuel average falls back to spending with fewer than 3 full fills`.
  - `avg actual counts monthly bills at their weekly share` (Review Focus 5):
    - car payment $350 + insurance $150 monthly, paid on the 1st through Dec 1, today 2025-12-31, fuel $40/wk ⇒ `avgActual` ≈ 40 + 80.77 + 34.62 (± 0.05).
    - the same bill paid twice in the window still counts once.
    - a bill with no payment in its last 2 cycles adds 0.
- [ ] **Step 2: Run the tests.** Expect these to fail.
- [ ] **Step 3: Implement.** Update any older `weekly`/`summary` test expectations that assumed the windowed bill amounts, and record each one as a ledger ruling.
- [ ] **Step 4: Run the tests.** Expect `0 failed`. Commit `Vehicle app: weekly numbers use recent miles, mpg and bill shares`.

### Task 2: Loan totals, life miles, spending and weekly breakdown

**Files:**
- Modify: `js/calc.js` (`loanTotals`, `spentSoFar`, `weeklyBreakdown`)
- Modify: `js/model.js` (`CAR_FIELDS` + `'lifeMiles'`; `lifeOf(car) -> { low, high }`)
- Modify: `js/services.js` (Car settings: "Expected life (miles)" low and high)
- Test: `tests/calc.test.js`, `tests/model.test.js`

**Interfaces:**
- Consumes: `paymentFor`, `periodsPerYear`, `nextDueAfter` (piece 1).
- Produces:
  - `loanTotals(bill, car) -> { payment, termCount, total, paidCount, paid, leftCount, left, lastDate, borrowed?, interest?, allIn? } | null`. Returns null without `loan.termMonths`.
    - `termCount` = termMonths × periodsPerYear ÷ 12.
    - `paidCount` = full payments logged (entries for the bill without `partial`).
    - `leftCount` = max(0, termCount − paidCount).
    - `lastDate` = `nextDue` advanced (leftCount − 1) times; null when leftCount is 0.
    - `borrowed` = the present value of `payment` over termCount at the APR (when `apr` is known; with apr 0 it's payment × termCount).
    - `interest` = total − borrowed. `allIn` = total + down.
  - `lifeOf(car)` returns `{ low: 200000, high: 250000 }` unless `car.lifeMiles` holds positive numbers.
  - `spentSoFar(car, today) -> { total, since, months, perMonth, miles, perMile }`:
    - total = Σ `paid(car)` amounts
    - since = the first entry date
    - months = days since ÷ (365 / 12), at least 1
    - miles = newest − oldest odometer reading
    - perMile is null when miles is 0
  - `weeklyBreakdown(car, today) -> { payment, insurance, gas, upkeep, other, total, perMonth, perMile }`:
    - built from `summary` (`fuelAvg`) and the included `setAside` items
    - carpayment bills → payment; insurance → insurance; services and deferred → upkeep; other bills → other
    - perMile = total ÷ miles per week, or null

- [ ] **Step 1: Failing tests:**
  - `spent so far for the CR-V year`: today 2025-12-31 with the Task 1 bill car plus fuel ⇒ total equals the sum of entries; perMonth = total ÷ months.
  - `weekly breakdown sums its parts`: payment 80.77, insurance 34.62, and total = the sum of all parts.
  - `loan totals for the CR-V`: bill `{ amount: 350, repeat: 'monthly', nextDue: '2026-01-01', loan: { down: 3000, apr: 9, termMonths: 60 } }` with 11 full payments logged ⇒ total 21000, paidCount 11, paid 3850, leftCount 49, left 17150, lastDate '2030-01-01', borrowed ≈ 16860.68, interest ≈ 4139.32, allIn 24000 (± 0.01).
  - Review Focus 2: `more payments than the term leaves none`: 61 logged ⇒ leftCount 0, left 0, lastDate null.
  - `no loan length means no totals`: null.
  - `lifeOf defaults and custom`.
  - `model.test`: the round-trip key order includes `lifeMiles` (update the CAR_FIELDS expectation if one exists).
- [ ] **Step 2: Run the tests.** Expect these to fail.
- [ ] **Step 3: Implement.** Car settings gets two number inputs, "Expected life (miles): from [200000] to [250000]". Save `lifeMiles` only when both are positive and low ≤ high; otherwise show "Enter two mileages, the first no bigger than the second."
- [ ] **Step 4: Run the tests.** Expect `0 failed`. Browser: set the CR-V sim's life to 180,000–240,000, reopen Car settings, and the values are kept. Commit `Vehicle app: loan totals and expected life`.

### Task 3: Projection

**Files:**
- Modify: `js/calc.js` (`project`)
- Test: create `tests/cost.test.js` (add `'cost'` to `tests.html`)

**Interfaces:**
- Consumes: `milesPerWeek`, `fuelStats`, `nextDueAfter`, `isRecurring`, `serviceStatus`, `serviceEstimate`, `loanTotals`, `lifeOf`.
- Produces: `project(car, today, { years = 5, toMiles = null } = {}) -> { mid, low, high, endDate, endMiles, years: [{ year, miles, gas, bills, upkeep, total }], payoff: { date, weeklyAfter } | null, drivers: { gas: [lo, hi], miles: [lo, hi], repairs: [lo, hi] }, noFuelYet: boolean }`.
  - It steps week by week from `today` until `years` have passed or the odometer reaches `toMiles`, using the spec §3 rules (horizon, gas at the 12-month average price, bills from `nextDue`, car payments capped by `loanTotals.leftCount`, services restarting from each event, open deferred repairs once).
  - Low and high come from the spec §3 range rules, including the +50% upkeep high end for weeks past 150,000 mi.
  - `weeklyAfter` = the weekly cost (gas + bills without the car payment + upkeep rate) after `payoff.date`.
  - Each service adds at most one event per week (Review Focus 4).

- [ ] **Step 1: Failing tests** (helper `crv()` builds the spec's hand-check car):
  - **The car:** 2025-12-31, odometer 22,040; weekly fill-ups through 2025 at +420 mi, 14 gal, $3.10/gal; car payment bill as in Task 2 with 11 payments logged; insurance $150 monthly, nextDue 2026-01-01; inspection $40 yearly, nextDue 2026-01-01.
  - **Its schedule:** every recommended gas item via `addItem` with last done at 120 mi on 2025-01-01, except oil at 20,120 mi on 2025-11-30, tire rotation at 15,240 on 2025-09-09, both air filters at 15,160 on 2025-09-08, and wash & wax on 2025-07-01.
  - `CR-V 5-year projection matches hand math`: mid within $50 of 45,175. Payoff date '2030-01-01'. `years.length` 5. endMiles within 200 of 131,540.
  - `life-span projection to 200,000 mi`: `project(crv(), T, { toMiles: 200000 })`. endDate in 2034-02, and mid within 3% of 62,550. *(Hand figure $61,750 assumed no timing belt; with the belt, add $800.)*
  - Review Focus 1: `brand-new car projects bills and month-based services only`: no fuel entries ⇒ `noFuelYet` true, all figures finite, gas 0.
  - Review Focus 3: `a car past its life miles`: odometer 260,000, `toMiles` 250,000 ⇒ zero weeks and mid 0.
  - Review Focus 4: `a $0 or interval-less service adds nothing and ends`.
  - `range widens past 150,000 mi`: a car at 149,000 mi has high − mid on upkeep larger in year 2 than year 1 by about the +50% rule.
  - `range uses the lowest and highest price paid`: with fills at $2.80 and $3.30, `drivers.gas` is [2.80, 3.30].
- [ ] **Step 2: Run the tests.** Expect these to fail.
- [ ] **Step 3: Implement `project`.**
- [ ] **Step 4: Run the tests.** Expect `0 failed`. Commit `Vehicle app: 5-year and life-span projection`.

### Task 4: Car cost sheet; release 0.10.0

**Files:**
- Create: `js/costscreen.js` (`openCostSheet(ctx)`)
- Modify: `js/home.js` (a "What this car costs →" button at the end of the Projections box)
- Modify: `js/version.js` (0.10.0)
- Modify: `tests/tips.test.js` (the tone test also covers `COST_TEXT`)
- Modify: `app.css` (reuse `.box`/`.row-line`; add `.cost-range` small muted style only if needed)

**Interfaces:**
- Consumes: `weeklyBreakdown`, `spentSoFar`, `loanTotals`, `project`, `lifeOf`.
- Produces: `COST_TEXT` (exported fixed sentences, for the tone test). `openCostSheet(ctx)` opens a sheet with the six sections from spec §2, in order.

- [ ] **Step 1: Failing test:** in `tips.test.js`, `cost screen sentences follow the tone rule`: every string in `COST_TEXT` passes the same banned-word check.
- [ ] **Step 2: Run the tests.** Expect a load failure (no module yet).
- [ ] **Step 3: Implement the sheet.** Use the spec §2 wording, with whole dollars for projections and cents for weekly amounts. Years show as "2026 · $9,240 · 21,900 mi". The range shows as "$42,600 – $47,200". Without a loan length: "Add the loan length to see the loan total." With `noFuelYet`: "Gas shows once you’ve logged a few fill-ups."
- [ ] **Step 4: Version.** Add the 0.10.0 entry:
  - What this car costs: per week, per month, per mile, and what you've actually spent.
  - The full loan total and when payments end.
  - The next 5 years and the car's expected life, with a range.
  - Steadier weekly numbers: monthly bills count at their weekly share, fuel comes from miles and MPG, miles per week comes from recent readings.
- [ ] **Step 5: Run the tests.** Expect `0 failed`. Browser check on the CR-V sim: open the sheet. All six sections render, the loan shows $21,000 / $4,139 / $24,000, and there are no console errors. Commit `Vehicle app 0.10.0: what this car really costs`, then run `git push origin HEAD:main`.
