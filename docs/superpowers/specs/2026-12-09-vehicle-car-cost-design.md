# Vehicle Cost Tracker: what this car really costs (piece 2 of 3)

Date: 2026-12-09 · App: `personal/vehicle/` (Web alpha 0.9.1; this ships as 0.10.0) · Status: draft for approval

Piece 1 (car payments, schedules, payday warnings) shipped as 0.9.0. Piece 3 (comparing a car you're thinking of buying) builds on this piece's projection.

## Why

People living paycheck to paycheck plan a week ahead, so Home stays about this week and this paycheck. But two questions come up often enough to deserve answers in the app:

- **What does this car really cost me?** In their own unit: per week, per month, per mile, broken down into payment, insurance, gas and upkeep.
- **What will it cost from here?** The next 5 years, and to the end of the car's life (about 200,000–250,000 mi), shown as an average with a range, because real costs vary. The answer also feeds piece 3.

Simulated reviews (a 246,000 mi car, a new car, and a 2025 CR-V driven a year with real 2025 gas prices) showed the app's per-item math is right. But three Home numbers are skewed by which bills and fill-ups happened to land inside the last 8 weeks. Those numbers feed this piece, so they are fixed here too.

## Goals

1. **A "Car cost" screen**, opened from Home, showing:
   - the weekly breakdown
   - cost per mile
   - the actual monthly average since logging began
   - the 5-year and life-span projections
2. **The 5-year projection:** a total with a low–high range and a year-by-year line.
3. **The life-span projection:** the total and cost per mile at a low and a high life (default 200,000 and 250,000 mi, which the owner can change).
4. **The loan:** the 60-month total (payments, interest when known, all-in with the down payment), the date payments end, and the weekly cost after that the date payments end, and the weekly cost after that ("from Jan 2030: about $105 a week").
5. **Fix the review findings:**
   - Avg actual weekly is skewed by the 8-week window.
   - Fuel (avg) follows when gas was bought, not how far the car was driven.
   - Miles per week is skewed by old "last done" readings.

## Non-goals

- Comparing cars (piece 3).
- Adding high-mileage repairs (water pump, shocks and struts, mounts, alternator) to the recommended list. The range widens past 150,000 mi instead, and a note names them.
- Resale value, depreciation, financing advice.

## Anti-goals

- Long-range numbers crowding Home. Home keeps one button to the Car cost screen.
- A single projected figure presented as certain. Every projection shows a range and says what drives it.
- Wording that tells people to spend less or earn more (the tone rule from piece 1). Plain numbers and what drives them.

## Approaches considered

- **A. Count each future event (chosen).** Walk forward week by week over the horizon:
  - gas at miles per week ÷ MPG × price
  - each bill on its schedule, with car payments stopping when the loan ends
  - each service each time it comes due by miles or months
  
  This is exact for the inputs, gives a natural year-by-year line, and knows the payoff date. The CR-V hand check: $45,175 for 5 years.
- **B. Weekly rate × weeks.** Today's suggested weekly × 260. It's simple, but it keeps car payments going after the loan ends and smooths over when big services land. The CR-V would come out at $48,800 against a real $45,175. Rejected as the main figure. It stays as the Home weekly set-aside, which is a saving rate, not a forecast.

## Design

### 1. Fixes to the weekly numbers (`calc.js`)

- **Miles per week** (`milesPerWeek`): use odometer readings from the **last 13 weeks** (fuel and maintenance entries), needing at least 2 readings at least 14 days apart. Otherwise fall back to all readings, as today. Trip miles stay the last resort.
  - Test: an old "last done" reading at 196,000 mi with a guessed date doesn't move the rate when recent fill-ups exist.
- **Fuel (avg):** once MPG is known (at least 3 full fill-ups) and miles per week is known, fuel per week = miles per week ÷ MPG × latest price per gallon. Until then, the gas spending over the last 8 weeks, as today.
  - Test: same driving, fill-ups bunched or spread, gives the same figure.
- **Avg actual weekly:** gas, maintenance and one-off spending in the last 8 weeks ÷ 8, **plus each recurring bill at its weekly share** (`billWeekly`).
  - The windowed part leaves out bill payments: entries with a `billId`, plus entries whose kind matches a live recurring bill's kind (`carpayment`, `insurance`; the insurance form logs without a `billId`). This stops them being counted twice.
  - A bill adds its share only if a payment for it (by `billId` or kind) is dated within the last 2 of its cycles. A bill nobody has paid isn't counted as spent.
  - Test: the CR-V on Dec 31, 2025 reads about $165, not $113.
- The Last 8 weeks bars stay as they are: they show when money actually went out.

### 2. Car cost screen (`js/costscreen.js`)

Opened from a **"What this car costs →"** button under Projections on Home. *Claude's call:* a sheet, not a 7th nav tab. The nav bar is already full on phones.

Sections, top to bottom:

1. **Per week now:** "About $186 a week: payment $80.77 · insurance $34.62 · gas $43.38 · upkeep $26.54 · other $0.77". Also per month (× 52 ÷ 12) and per mile (weekly ÷ miles per week).
2. **What you've actually spent:** the total since the first entry, the monthly average (total ÷ months since the first entry), and per mile (total ÷ miles logged).
3. **The loan, start to finish** (only when a car payment exists):
   - "60 payments × $350 = $21,000 · paid so far $3,850 (11) · left $17,150 (49) · last payment Jan 1, 2030".
   - When the price, down payment and APR are known: "Borrowed about $16,861 · interest about $4,139 · with $3,000 down, the car costs $24,000 in all."
   - The amount borrowed is the present value of the payments at the APR (the inverse of `paymentFor`), so it works even when the price typed in doesn't match. Without `termMonths`, the line reads "Add the loan length to see the loan total."
   - New pure function `loanTotals(bill, car) -> { payments, total, paid, paidCount, left, leftCount, lastDate, borrowed?, interest?, allIn? }`. Test with the CR-V: total 21,000, interest 4,139.32 (± 0.01), all-in 24,000.
4. **Next 5 years:** total, range, and one line per year, e.g. "2026 · $9,240 · 21,900 mi". If the loan ends inside the window: "Car payments end Jan 1, 2030. After that, about $105 a week."
5. **Life of the car:** "To 200,000 mi (about Feb 2034): $61,750 · 34.7¢ a mile", and the same line for 250,000 mi. Small text: "Past 150,000 mi, most cars also need repairs like a water pump, shocks and struts or an alternator. The high end of the range allows for that."
6. **What could move these numbers:** one line each for gas price, miles driven, and repair costs, with the range each one contributes.

### 3. Projection (`calc.js`: `project(car, today, { years?, toMiles? }) -> { low, mid, high, years: [{ year, miles, gas, bills, upkeep, total }], payoff: { date, weeklyAfter } | null, endDate }`)

- **Horizon:** 5 years from today, or until the odometer reaches `toMiles`.
- **Middle figure** (simulated week by week from the current odometer):
  - **Gas:** miles per week ÷ MPG × the average price over the last 12 months (all fill-ups if fewer). No MPG yet: the weekly fuel average carried forward. *On purpose:* "per week now" uses the latest price, because it's about this week; the forecast uses the 12-month average, so one cheap or expensive week doesn't swing 5 years.
  - **Bills:** each live bill on its schedule from `nextDue`, using `nextDueAfter`. One-time bills count once.
  - **Car payments:** the number left = `loan.termMonths` − full car payments logged against the bill. Payments stop after that many; that date is `payoff`. With no `termMonths`, payments run the whole horizon and the screen says "Add the loan length to see when payments end."
  - **Services:** each live, included service from its last-done odometer and date (or from now if there's no history). Each time it comes due by miles (using miles per week) or months, whichever is first, add its estimate (`serviceEstimate`), then restart its interval from that point.
  - **Open deferred repairs:** their estimates, once, at their target date or within 12 weeks.
- **Range:**
  - **Gas price:** the lowest and highest price per gallon paid in the last 12 months. Fewer than 8 fill-ups: ±10% of the latest price.
  - **Miles:** the lowest and highest 4-week average of miles per week over the last 26 weeks. Less than 8 weeks of readings: ±10%.
  - **Repair costs:** if at least 3 logged services have an estimate to compare against, use the lowest and highest ratio of actual ÷ estimate. Otherwise ±20%.
  - **Past 150,000 mi:** the high end of upkeep +50% for those weeks (the high-mileage repairs not on the list).
  - **Fixed bills** (payment, insurance, inspection) carry no range: they're known amounts. The screen says insurance is assumed to stay at today's amount.
  - **Low** = low price × low miles × low repair ratio. **High** = all highs. Gas and upkeep both scale with miles.
- **Life span:** `car.lifeMiles = { low, high }`, defaulting to `{ 200000, 250000 }` for every engine type and editable in Car settings ("Expected life (miles)"). A car already past `low` shows only the `high` line. Past both, the section reads "This car is past its expected life: every year from here is a bonus" plus the 5-year figure.

### 4. Wording

All sentences on the Car cost screen live in `costscreen.js` and follow the tone rule. Numbers are rounded to whole dollars in projections and to cents per week. The `tips.js` tone test is extended to this screen's fixed sentences.

## Constraints

- No build step or dependencies; user data only through `h()`; old data loads unchanged (`lifeMiles` absent means the defaults).
- Every calculation is a pure function in `calc.js` with tests. `version.js` gets a 0.10.0 entry. Push `main` only.
- Web alpha: no compatibility owed to older alpha builds.

## Left to the builder

- Layout of the Car cost sheet (reuse the existing box, row-line and small styles).
- Test cases, at least:
  - the CR-V hand check: 22,040 mi on 2025-12-31, 420 mi/wk, 30 mpg, $3.10 average gas, $350 × 49 payments left (`termMonths` 60, 11 logged), $150 insurance, $40 inspection, every recommended gas item including the timing belt. Expected: 5 years ≈ $45,175 mid (± $50), payoff Jan 1, 2030.
  - payments stop at `termMonths`
  - no `termMonths` means payments for the full horizon
  - a service that's due by months only (wipers) lands yearly
  - the +50% high end past 150,000 mi
  - range collapses to fixed bills when there's no gas or service history
  - the three weekly fixes listed in §1
