# Vehicle Cost Tracker: car payments, flexible schedules, and "call them" reminders (piece 1 of 3)

Date: 2026-12-09 · App: `personal/vehicle/` (currently 0.8.1; this ships as 0.9.0) · Status: draft for approval

Pieces 2 (what this car really costs: per mile, week, month) and 3 (comparing a car you're thinking of buying) come later and build on this.

## Who it's for, and why

The app is for people living paycheck to paycheck, who plan about a week ahead. They need to know **what to put aside this paycheck and what's due before the next one**. Long-range numbers (loan balance, payoff date, interest over the life of the loan) are noise to them.

The car payment is usually the biggest fixed car cost, and a missed or short payment means late fees. The most useful things the app can do: get the payment into the per-paycheck number, warn before a payment lands ahead of payday, and nudge people to **call the lender or insurer**. People in this situation rarely make that call, but more often than not the company will try to help.

## Goals

1. **Add a car payment with whatever the person knows.** The minimum is the payment amount, how often, and the next due date. Price, down payment, APR and loan length are optional and are only used to work out a payment someone doesn't know.
2. **Flexible schedules for every bill:** weekly, every 2 weeks, monthly, yearly, one time, and custom (every N weeks or every N months).
3. **Logging what was actually paid.** The form is prefilled with the usual amount, and people can type what they really paid:
   - **Paid more:** the payment is settled as normal, plus a tip to call about principal.
   - **Paid less:** the rest stays showing as still due by the same date, plus a tip to call before the due date.
4. **Before-payday warning:** when a mandatory bill is due before the next payday and the money doesn't look like it's there, Home says so, with a "call them" tip.
5. **Tips** that are practical, this-week actions, written like a friend would say them.

## Non-goals

- Loan balance, payoff date, amortization, interest-to-date, extra-payment tracking.
- Cost per mile/week/month and the car comparison (pieces 2 and 3).

## Anti-goals

- **Any tip that says or implies "make more money", "get a better job", "cut back" or "budget better".** Tips are concrete actions doable this week (call the lender, ask to move the due date, ask about a hardship plan). This rule applies to all app wording from now on.
- The car payment requires loan details to be entered.
- A partial payment makes the bill vanish from Home as if it were paid.
- Reminders that nag: each shows once per due date and can be dismissed.

## Approaches considered

- **A. A car payment is a bill (chosen).** A new bill kind `carpayment` (mandatory) with optional loan details attached. It inherits everything bills already do: set-aside, per paycheck, jars (filled first, being mandatory), Due this week, alerts, and the pay-it flow that moves the next due date. Flexible schedules are added to bills generally, so insurance benefits too.
- **B. A separate Loan object with its own screen.** It could hold balance and payoff tracking, but it duplicates the bill machinery and pulls toward the long-range numbers this audience doesn't need. Rejected.

## Design

### 1. Schedules for every bill (`calc.js`, `services.js` bill form)

- `bill.repeat` gains `'weekly'`, `'2weeks'` and `'custom'`, joining `'monthly'`, `'yearly'` and `'none'`. Custom adds `bill.every = { n: 1–52, unit: 'weeks' | 'months' }`.
- `nextDueAfter(bill, paidForDue)`: weekly = +7 days; 2weeks = +14 days; custom weeks = +7n days; custom months = `addMonths(n)`; monthly and yearly unchanged.
- **Weekly set-aside** (`setAside`, bills branch): weekly = amount; 2weeks = amount ÷ 2; custom weeks = amount ÷ n; custom months = amount × 12 ÷ (n × 52); monthly and yearly unchanged; one time = amount ÷ weeks until due (unchanged).
- **The bill form's "Repeats"** select: Weekly, Every 2 weeks, Monthly, Yearly, One time, Custom… Picking Custom shows "Every [n] [weeks|months]". Existing bills keep working unchanged.

### 2. Car payment bill

- **Kind:** `carpayment` is added to `MANDATORY_KINDS` (always included, filled first in jars) and to the bill form's Type list as "Car payment", the first option. It gets its own button, **+ Add car payment**, in the Bills box on the Service tab. The default label is "Car payment".
- **Entry kind:** paying it logs an entry of kind `carpayment` (added to `MONTHLY_KINDS`, `KIND_LABEL` "Car payment"), so History and averages show it as its own line. Its entry form is the simple one used for other paid bills (date, amount, notes). It is not a paperwork kind, so a full payment settles the bill (moves the next due date), as `forms.js` already does for non-paperwork bills.
- **Optional fields on the bill:**
  - `lender` (text, e.g. "Westlake Financial"), used in tips as "Call Westlake Financial…" or, if blank, "Call your lender…".
  - `loan = { price, down, apr, termMonths }`, each optional, stored only to re-show what they typed.
- **Car payment form:**
  - Payment ($), How often (the schedule options from §1, monthly preselected), Next due date (required), Lender (optional).
  - A collapsible **"Don't know the payment? Work it out"** section with price, down payment, APR %, length (months) and a **Work it out** button that fills the payment field.
  - Save needs a payment (typed or worked out) and a due date. Otherwise: "Enter the payment, or price, APR and length so we can work it out."
- **Calculator:** `paymentFor({ price, down = 0, apr = 0, termMonths }, repeat, every) -> number | null` in `calc.js`.
  - principal = price − down; periods per year from the schedule (weekly 52, 2weeks 26, monthly 12, custom weeks 52/n, custom months 12/n); n = termMonths × periodsPerYear ÷ 12; r = apr ÷ 100 ÷ periodsPerYear.
  - payment = principal × r ÷ (1 − (1 + r)^−n), or principal ÷ n when r = 0. Rounded to cents.
  - null when price, length or a valid schedule is missing, or principal ≤ 0.
  - The form shows "Estimate: your contract has the real number."

### 3. Logging a payment: more, less, exact (`forms.js` pay flow)

- Paying a bill (Due this week, Home set-aside, or the bill itself) prefills **what's still due for this due date**: the bill amount minus what's already been paid toward it.
- **Partial payments:** an entry with `billId`, `forDue` and an amount less than what's still due is saved with `partial: true`. The bill's `nextDue` does not move. `billStatus(car, bill)` reports `paidSoFar` and `stillDue` for the current `nextDue`; Home and Due this week show "Car payment · $50 still due · by Dec 15".
  - When later payments bring `paidSoFar` ≥ amount, the bill settles: the next due date moves, exactly as a full payment does today.
- **Merge rule change (`mergeCars`):** today, two payments for the same `billId|forDue` collapse to one, so a bill paid on two phones counts once. That would wipe out legitimate partial payments, so entries with `partial: true` are **excluded from that collapse**. Full payments keep today's rule.
- **After saving**, a tip sheet appears (it stays until "Got it"; toasts vanish too fast for these):
  - **Paid more** on a car payment: "You paid {$extra} more than the {$amount} due. Call {lender|your lender} and ask them to put the extra toward principal. Otherwise it may just count as early payment of next month."
  - **Paid more** on another bill: "You paid {$extra} extra. Check your next statement shows it as a credit, or call {company} to make sure."
  - **Paid less:** "{$stillDue} is still due by {date}. If that's hard to cover, call {lender|your provider} before the due date. Many will move the date or set up a short plan, and calling first usually avoids a late fee."
- **"Show these tips"** is a device setting, on by default, in Pay & saving.

### 4. Before-payday warning (`calc.js` alerts, `home.js`)

- `paydayWarnings(car, today, budget, plan?) -> [{ key, label, amount, dueDate, short, text, tip }]`, for live mandatory bills with `today ≤ nextDue < nextPayday` and `stillDue > 0`.
  - **Steady mode:** always warn. text = "{label} {$stillDue} due {Thu}, before payday {Fri}."
  - **Jar mode:** warn only if the jar balance < stillDue. text adds "Jar has {$balance}, short {$short}."
  - Needs `paydaySet`. Without a payday set, no warnings (the paycheck line already asks for one).
- On Home they show at the top with the existing alerts (mandatory styling), with the tip in smaller text: "Short? Call {lender|them} before {date}. Ask to move the due date or for a short plan." Dismissal works like other alerts, keyed per bill + due date, so the warning comes back for the next due date.

### 5. Tips (`js/tips.js`)

- All tip wording lives in one module, `tips.js`, as small functions that take the numbers and names (`tipOverpaid`, `tipShort`, `tipBeforePayday`), so the tone rule can be reviewed in one place.
- A header comment states the rule from the anti-goals. A test checks that no tip contains "earn", "income", "job", "budget", "cut back" or "spend less".

## Constraints

- Same as before: no build step or dependencies; data only through `h()`; old data loads unchanged (bills with the old repeat values work as they do now); every money calculation is a pure function in `calc.js` with tests; `version.js` gets a 0.9.0 entry; push `main` only.
- **This is a web alpha** (runs in a phone's browser; there is no installed app yet). No compatibility is owed to files from older alpha builds or to older copies; everyone gets the latest build on reload. Real versioned releases and a test app come once the UI, events and history are complete. *Claude's call:* the footer and About read "Web alpha 0.9.0" so testers know what they're on.

## Left to the builder

- Layout and exact spacing of the car payment form and the tip sheet (use the existing sheet and form styles).
- Weekday formatting in the warnings (match the existing `payDay` helper).
- Test coverage, at least: `nextDueAfter` and weekly set-aside for every schedule; `paymentFor` (a known case: $15,000 at 9% for 60 monthly payments ≈ $311.38, zero APR, missing inputs ⇒ null); partial ⇒ still due ⇒ settles when topped up; merge keeps two partials; `paydayWarnings` in steady and jar modes and without a payday; the tone test on tips.
