# Vehicle Car Payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Car payments as a mandatory bill (payment from whatever loan details are known), flexible schedules for every bill, partial and over-payments, a before-payday warning, and practical "call them" tips.

**Architecture:** All money and date math are pure functions in `js/calc.js`; tip wording lives in a new `js/tips.js`; screens (`services.js` bill/car-payment forms, `forms.js` pay flow, `home.js` alerts) render and commit. A car payment is an ordinary bill (`kind: 'carpayment'`) with optional `lender` and `loan` fields, so set-aside, per paycheck, jars and Due this week work unchanged.

**Tech Stack:** Plain ES modules, no build. Tests: `tests/*.test.js` via `tests.html` in the browser.

**Spec:** `docs/superpowers/specs/2026-12-09-vehicle-car-payments-design.md`

Paths are relative to `personal/vehicle/` unless they start with `docs/`. **Running tests:** open `http://localhost:8772/personal/vehicle/tests.html` (`vehicle-wt` preview server). Passing = `N passed, 0 failed`. New suite files go in the `suites` array in `tests.html`.

## Global Constraints

- No build step or dependencies; user data only through `h()` / `textContent`.
- Web alpha: no compatibility owed to older alpha builds' files. Old data must still load (existing `repeat` values `monthly | yearly | none` work unchanged).
- Tone rule for all wording: practical things to do this week. Never "make more money", "get a better job", "budget better", "cut back" or "spend less".
- Every tip shows once per due date, can be dismissed, and is controlled by the device setting `tips` (default on).
- Release: one `CHANGELOG` entry `0.9.0` at the top of `js/version.js`; the footer and About read `Web alpha <version>`; `git push origin HEAD:main` only.

## Review Focus

1. **A weekly, 2-week or custom bill paid in full must roll forward, never be deleted.** Today `settleBill` deletes any bill whose repeat isn't monthly or yearly. Test in Task 1.
2. **Custom schedule with n missing, 0 or above 52** — treat as n = 1 for months / 1 for weeks; weekly set-aside never divides by 0. Test in Task 1.
3. **Two partial payments that add up to exactly the amount, or a third payment after it's settled** — settles exactly once; the next due date moves once. Test in Task 3.
4. **Editing an old partial payment** must not move the due date (same rule as editing any old bill payment today). Test in Task 3.
5. **Payday warnings when the payday is today, or the bill is due today** — due today with payday later today ⇒ warn (due before the money lands); due on payday ⇒ no warning. Test in Task 5.

---

### Task 1: Flexible schedules for every bill

**Files:**
- Modify: `js/calc.js` (`nextDueAfter`, `settleBill`, `setAside` bills branch; new `repeatsOf`, `billWeekly`, `repeatLabel`)
- Modify: `js/services.js` (`editBill` Repeats select + custom fields)
- Test: `tests/calc.test.js`

**Interfaces:**
- Produces: `REPEATS = ['weekly','2weeks','monthly','yearly','none','custom']`; `bill.every = { n, unit: 'weeks' | 'months' }` for custom; `everyOf(bill) -> { n, unit }` (clamps n to 1–52, default 1, unit default 'months'); `isRecurring(bill) -> boolean` (all but `'none'`); `billWeekly(bill, today) -> number`; `repeatLabel(bill) -> string` ("Weekly", "Every 2 weeks", "Monthly", "Yearly", "One time", "Every 3 weeks", "Every 2 months").

- [ ] **Step 1: Failing tests:**
  - `nextDueAfter for every schedule`: weekly 2026-12-09 ⇒ 2026-12-16; 2weeks ⇒ 2026-12-23; custom 3 weeks ⇒ 2026-12-30; custom 2 months ⇒ 2027-02-09; monthly, yearly unchanged.
  - `billWeekly for every schedule`: $100 weekly ⇒ 100; 2weeks ⇒ 50; custom 4 weeks ⇒ 25; custom 2 months ⇒ 100×12/104; monthly ⇒ 100×12/52; yearly ⇒ 100/52; one time due in 4 weeks ⇒ 25.
  - Review Focus 1 — `settleBill rolls weekly, 2-week and custom bills forward`: each still present with nextDue advanced; `'none'` still removed.
  - Review Focus 2 — `custom with a bad n is treated as every 1`: `{repeat:'custom', every:{n:0}}` and `{n:99, unit:'weeks'}` ⇒ `everyOf` gives n 1 and n 52; `billWeekly` finite.
  - `repeatLabel` for each case above.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement**; `setAside` bills use `billWeekly`; `settleBill` uses `isRecurring`.
- [ ] **Step 4: Bill form** — Repeats select lists the six options (labels: Weekly, Every 2 weeks, Monthly, Yearly, One time, Custom…). Custom reveals `Every [n] [weeks|months]` (n: number 1–52; unit select). Save stores `every` only for custom. The Bills list shows `repeatLabel(b)` instead of the raw value.
- [ ] **Step 5: Run tests**, expect `0 failed`. Commit `Vehicle app: weekly, 2-week and custom schedules for bills`.

### Task 2: Car payment bill and payment calculator

**Files:**
- Modify: `js/calc.js` (`MANDATORY_KINDS` + `paymentFor`)
- Modify: `js/model.js` (`MONTHLY_KINDS` + `'carpayment'`)
- Modify: `js/forms.js` (`KIND_LABEL.carpayment = 'Car payment'`; `payItem` maps `carpayment` bills to entry kind `carpayment`)
- Modify: `js/services.js` (new `editCarPayment(ctx, b?)`; "+ Add car payment" button; tapping a `carpayment` bill opens it)
- Test: `tests/calc.test.js`, `tests/model.test.js`

**Interfaces:**
- Consumes: `everyOf`, `REPEATS` (Task 1).
- Produces: `periodsPerYear(repeat, every) -> number | null` (weekly 52, 2weeks 26, monthly 12, yearly 1, custom weeks 52/n, custom months 12/n, none ⇒ null); `paymentFor({ price, down = 0, apr = 0, termMonths }, repeat, every) -> number | null` (cents-rounded, formula in spec §2); bill fields `lender?: string`, `loan?: { price?, down?, apr?, termMonths? }`.

- [ ] **Step 1: Failing tests:**
  - `paymentFor known case`: `{price:15000, apr:9, termMonths:60}` monthly ⇒ `311.38`.
  - `paymentFor other schedules and zero APR`: same loan, 2weeks ⇒ `143.48` (± 0.01; 130 payments at 9%/26); `{price:12000, termMonths:48}` monthly ⇒ `250`; with `down:2000` ⇒ `208.33`.
  - `paymentFor returns null without enough to go on`: no price; no termMonths; `down ≥ price`; repeat `'none'`.
  - `car payment is a mandatory monthly kind`: `MANDATORY_KINDS` includes `'carpayment'`; `MONTHLY_KINDS` ends with `'carpayment'` (update the `kind lists match spec` expectation to `['fuel','insurance','subscription','other','saving','carpayment']`).
  - `a car payment bill is always included in set-aside`: bill `{kind:'carpayment', amount:350, repeat:'monthly', include:false}` ⇒ item `include === true`, `priority === 'mandatory'`, `perWeek ≈ 350×12/52`.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** `periodsPerYear`, `paymentFor` and the kind lists.
- [ ] **Step 4: Car payment form** (`editCarPayment`) — fields per spec §2: Payment ($), How often (Task 1's options, monthly default, custom fields), Next due (required), Lender (optional), and a `<details>` "Don’t know the payment? Work it out" with Price, Down payment, APR %, Length (months), and a **Work it out** button that fills Payment from `paymentFor` (or shows "Need price and length to work it out."), with small text "Estimate: your contract has the real number." Validation copy: "Enter the payment, or price, APR and length so we can work it out." / "Set the next due date." Remove button as for other bills. Saves `{ kind:'carpayment', label: 'Car payment', amount, repeat, every?, nextDue, lender?, loan?, include: true }`.
- [ ] **Step 5: Wire** — Bills box gets **+ Add car payment** before **+ Add bill**; tapping a carpayment bill opens `editCarPayment`; `editBill`'s Type list leaves out `carpayment` (it has its own form).
- [ ] **Step 6: Run tests**, `0 failed`. Browser: add a car payment using only Work it out (15000 / 0 down / 9 / 60) ⇒ Payment 311.38; it appears under Mandatory on Home with ≈ $71.86/wk. Commit `Vehicle app: car payment bill with payment calculator`.

### Task 3: Partial payments and paying more

**Files:**
- Modify: `js/calc.js` (`billStatus`)
- Modify: `js/model.js` (`mergeCars` collapse rule)
- Modify: `js/forms.js` (`payItem` prefill; `save` partial/settle logic)
- Modify: `js/home.js` (Due this week and set-aside rows show "still due")
- Test: `tests/calc.test.js`, `tests/share.test.js`

**Interfaces:**
- Consumes: `isRecurring`, `nextDueAfter`, `settleBill` (Task 1).
- Produces: `billStatus(car, bill) -> { forDue, paidSoFar, stillDue }` — sums live entries with `billId === bill.id && forDue === bill.nextDue`; `stillDue = max(0, amount − paidSoFar)`. Entry flag `partial: true`.

- [ ] **Step 1: Failing tests:**
  - `billStatus sums payments toward the current due date`: amount 350, one $300 entry for the current due ⇒ `{ paidSoFar: 300, stillDue: 50 }`; an entry for an earlier due date doesn't count.
  - Review Focus 3 — `two partial payments that add up settle once`: implement through a pure helper `applyBillPayment(car, billId, forDue, entry, now) -> car` in `calc.js` (adds the entry; marks it `partial` when it leaves money still due; settles the bill exactly when paidSoFar reaches the amount). $300 then $50 ⇒ first `partial: true` and nextDue unchanged, second not partial and nextDue advanced one month; a further $20 with the old `forDue` ⇒ entry saved, nextDue not advanced again.
  - `paying more settles and reports the extra`: $400 on $350 ⇒ settled; helper returns `{ car, extra: 50, stillDue: 0 }` (change the signature to return this object).
  - `merge keeps two partial payments for the same due date` (share.test): two phones each log a $100 partial for the same `billId|forDue` ⇒ after `mergeCars` both entries remain; two full payments still collapse to one.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** `billStatus`, `applyBillPayment` (returns `{ car, extra, stillDue }`), the `mergeCars` change (skip entries with `partial` in the `billId|forDue` collapse).
- [ ] **Step 4: Pay flow** — `payItem` prefills `amount` with `billStatus(...).stillDue` (falls back to `b.amount`). In `save()`, for a new payment with `opts.billId` on a non-paperwork kind, replace `settleBill(...)` with `applyBillPayment(...)` and keep `{ extra, stillDue }` for Task 4's tips.
- [ ] **Step 5: Home** — set-aside and Due this week rows for a bill with `paidSoFar > 0` show `"$50 still due · by <date>"`, and Due this week uses `stillDue` as the amount.
- [ ] **Step 6: Run tests**, `0 failed`. Browser: pay $300 on a $350 car payment ⇒ Home shows "$50 still due"; Review Focus 4: open that $300 payment from History, change it to $310 and save ⇒ the due date doesn't move (`applyBillPayment` runs only for new payments; keep `save()`'s `!e0.id` guard); pay $40 ⇒ the next due date moves. Commit `Vehicle app: partial payments and paying more`.

### Task 4: Tips module and the after-payment tip

**Files:**
- Create: `js/tips.js`
- Modify: `js/forms.js` (open the tip sheet after saving a bill payment)
- Modify: `js/budget.js` (setting "Show tips", default on)
- Test: create `tests/tips.test.js` (add `'tips'` to `tests.html`)

**Interfaces:**
- Consumes: `{ extra, stillDue }` from `applyBillPayment` (Task 3).
- Produces: `tipOverpaid({ kind, extra, amount, lender }) -> string`, `tipShort({ kind, stillDue, dueDate, lender }) -> string`, `tipBeforePayday({ kind, dueDate, lender }) -> string`, `whoToCall(kind, lender) -> string` ("Westlake Financial" / "your lender" for carpayment, "your insurance company" for insurance, "them" otherwise). `showTip(ctx, title, text)` opens a sheet with the text and a **Got it** button (no-op when `device.tips === false`).

- [ ] **Step 1: Failing tests:**
  - `overpaid car payment tip mentions principal and the lender`: `tipOverpaid({kind:'carpayment', extra:50, amount:350, lender:'Westlake Financial'})` contains `$50.00`, `principal`, `Westlake Financial`.
  - `overpaid other bill tip asks to check for a credit`.
  - `short tip names the amount, date and who to call` (no lender ⇒ `your lender`).
  - `before-payday tip suggests calling before the date`.
  - `tips never tell people to earn more or budget better`: for every tip function with sample inputs, lower-cased text contains none of `earn`, `income`, `job`, `budget`, `cut back`, `spend less`.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** `tips.js` with wording from spec §3 and a header comment stating the tone rule.
- [ ] **Step 4: Wire** — after a new bill payment saves, if `extra > 0` show `tipOverpaid`, else if `stillDue > 0` show `tipShort`. Pay & saving gets a checkbox "Show tips after payments and before paydays" bound to `device.tips` (absent ⇒ on).
- [ ] **Step 5: Run tests**, `0 failed`. Browser: $400 on $350 ⇒ tip sheet with principal advice; Got it closes it; turning tips off ⇒ no sheet. Commit `Vehicle app: practical tips after payments`.

### Task 5: Before-payday warning; release 0.9.0

**Files:**
- Modify: `js/calc.js` (`paydayWarnings`)
- Modify: `js/home.js` (warnings at the top with alerts, tip text under each, dismiss per bill + due date)
- Modify: `js/app.js`, `js/about.js` (show `Web alpha <version>`)
- Modify: `js/version.js` (0.9.0)
- Test: `tests/calc.test.js`, `tests/importlog.test.js` (version test still passes)

**Interfaces:**
- Consumes: `budgetOf` (with `paydaySet`), `nextPayday`, `jarPlan` (earlier work); `billStatus` (Task 3); `tipBeforePayday` (Task 4).
- Produces: `paydayWarnings(car, today, budget, plan = null) -> [{ key: 'payday:<billId>|<nextDue>', label, amount, dueDate, short, text }]` for live mandatory bills with `today ≤ nextDue < nextPayday` and `stillDue > 0`; with `plan` (jar mode) only when the jar balance < stillDue, `short = stillDue − balance`. Empty when `!budget.paydaySet`.

- [ ] **Step 1: Failing tests:**
  - `steady mode warns when a bill is due before payday`: payday Fri 2026-12-11, car payment due Thu 2026-12-10, $350 ⇒ one warning, text `Car payment $350.00 due Thu, Dec 10, before payday Fri, Dec 11.`
  - `no warning without a payday set, or when due on/after payday`.
  - Review Focus 5 — `due today with payday later ⇒ warn; due on payday ⇒ no warning`.
  - `jar mode warns only when the jar is short, and says by how much`: jar holds $300 of $350 ⇒ `short: 50` and text contains `short $50.00`; jar holds $350 ⇒ no warning.
  - `a partly paid bill warns for what's still due`: $300 paid of $350 ⇒ amount 50.
- [ ] **Step 2: Run tests**, expect failures.
- [ ] **Step 3: Implement** `paydayWarnings`.
- [ ] **Step 4: Home** — render warnings before the existing alerts, in mandatory styling, with `tipBeforePayday(...)` in small text when `device.tips !== false`; × dismisses via `device.dismissed[key] = dueDate` (comes back for the next due date).
- [ ] **Step 5: Version** — `CHANGELOG` 0.9.0 entry: car payments (only payment, schedule and due date needed; work-it-out calculator); weekly / 2-week / custom schedules for every bill; pay what you actually paid (still-due tracking, extra noted); before-payday warning; tips to call your lender or insurer, which can be turned off. Footer `Web alpha ${APP_VERSION} · updated ${APP_DATE}`; About `Web alpha ${APP_VERSION}, updated …`.
- [ ] **Step 6: Run tests**, `0 failed`. Browser: set a payday two days out and a car payment due tomorrow ⇒ warning with tip at the top of Home; dismiss ⇒ gone; footer reads `Web alpha 0.9.0`. Commit `Vehicle app 0.9.0: car payments, flexible schedules, payday warnings, tips`; `git push origin HEAD:main`.
