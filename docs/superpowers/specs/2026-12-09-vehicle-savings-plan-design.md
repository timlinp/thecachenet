# Vehicle Cost Tracker: engine-aware recommendations, add-item flow, pay schedule and saving methods

Date: 2026-12-09 · App: `personal/vehicle/` (currently 0.6.0) · Status: draft for approval

## Why

The app's job is to answer "what do I need to set aside, every week or every paycheck, so car costs never surprise me?" Today a schedule item with no history saves **$0** and is switched off ("when was this last done?"), so the plan is empty until the user does data entry the app could have guessed. Recommendations are the same for every car, though gas, diesel, hybrid and electric cars need different upkeep. And people budget by paycheck, not by week, and some have paychecks that change from one to the next.

Success: a new user adds a car, picks its engine type, taps a few recommended items without entering anything, and immediately sees a sensible per-paycheck amount that sharpens on its own as fuel and odometer entries come in.

## Goals

1. **Engine type per car** (gas, diesel, hybrid, electric). The recommended list shows only the items that apply, each with a typical cost.
2. **"+ Add item"** opens a scrolling list of recommendations. Picking one asks (optionally) when it was last done, by date and/or odometer, with the typical cost prefilled. **Confirm works with every field blank.**
3. **Items with unknown history still save money**: they start at **1/52 of the cost per week** (the user's rule) and recalculate once the car's mileage is known.
4. **Pay schedule**: weekly or bi-weekly, with a start date. Home shows the amount per paycheck and the next payday.
5. **Two saving methods, chosen in settings**:
   - **Steady** (default): a fixed amount per week or paycheck, worked out from each item's cost and cycle length.
   - **Savings jars**: for tight or uneven paychecks. The user records what they actually set aside each payday (it can be $20 one time and $3 the next). The app spreads it across items by priority and tracks what each jar holds.

## Non-goals

- Bank links, real money movement, or reminders sent off the device.
- Model-specific schedules (by make or year). The list stays generic, and the owner's manual still wins.
- Changing how bills, insurance or fuel averages are calculated, beyond what is listed here.

## Anti-goals (a failure even if it works)

- The user is forced to enter mileage or dates before getting a number.
- Steady mode silently saves $0 for something the user added.
- Jar mode needs deposits split by hand across items.
- Old cars' data or the shared-car merge breaks.
- Jar deposits are counted as spending in the "Avg actual weekly" figure.

## Approaches considered

- **A. Steady rate per item.** Each item saves cost ÷ cycle length in weeks. Stateless, nothing to log, adjusts by itself. It doesn't track money actually set aside, so an item added shortly before it's due needs a catch-up warning.
- **B. Savings jars.** The user logs what they set aside each payday; each item has a balance; the suggestion is (cost − balance) ÷ paychecks left. More accurate and flexible, but needs a log entry every payday.
- **Chosen: both, as a setting.** Steady is the default because it needs no logging. Jars suit tight or uneven paychecks (the user's point). Both share the same item list, costs, cycle lengths and pay schedule; only the money math and Home's paycheck box differ.
- **Ship order (builder's call, recommended):** 0.7.0 delivers goals 1–4 with Steady. 0.8.0 adds Savings jars. Each release is usable on its own.

## Design

### 1. Engine type

- New car field `powertrain`: `'gas' | 'diesel' | 'hybrid' | 'electric'`. Missing means `'gas'` (existing and imported cars).
- Set in **Add car** (a select under Make/model, default Gas) and in **Car settings** (rename/delete sheet).
- Add `powertrain` to `CAR_FIELDS` in `model.js` so it is saved in `<Car>_Car.json`, travels in bundles, and merges like name and model. It changes with `nameUpdatedAt` (the field's edit time); there is no separate timestamp. *Builder's call: reuse `nameUpdatedAt`.*
- Changing the engine type never removes services already on the car. It only changes what is offered.

### 2. Recommendation catalog (`js/schedules.js`)

Each entry gets `for` (the engine types it applies to) and `cost` (a typical US cost in dollars, rough and editable). Starting catalog (*builder's/Claude's call on figures; shown to the user as "typical", never as quotes*):

| Item | Priority | Every | Typical cost | For |
|---|---|---|---|---|
| Brake pads (aka Brakes) | safety | 50,000 mi | $250 | all (EV/hybrid: 70,000 mi, regenerative braking) |
| Brake fluid | safety | 30,000 mi / 24 mo | $120 | all |
| Tire rotation | safety | 7,500 mi / 6 mo (EV: 6,000 mi) | $30 | all |
| Tires | safety | 50,000 mi / 72 mo (EV: 40,000 mi) | $700 | all |
| Wiper blades | safety | 12 mo | $40 | all |
| Battery (12-volt) | safety | 48 mo | $200 | all |
| Oil change | needed | 5,000 mi / 6 mo (diesel 7,500 mi) | $70 (diesel $120) | gas, diesel, hybrid |
| Engine air filter | needed | 15,000 mi / 24 mo | $40 | gas, diesel, hybrid |
| Coolant flush | needed | 60,000 mi / 60 mo (EV battery coolant 120,000 mi / 96 mo) | $150 | all |
| Transmission fluid | needed | 60,000 mi | $200 | gas, diesel, hybrid |
| Spark plugs | needed | 100,000 mi | $250 | gas, hybrid |
| Timing belt | needed | 100,000 mi / 84 mo | $800 | gas, diesel, hybrid (note: "only if it has a belt") |
| Serpentine belt | needed | 60,000 mi / 60 mo | $150 | gas, diesel, hybrid |
| Fuel filter | needed | 20,000 mi / 24 mo | $150 | diesel |
| DEF (diesel exhaust fluid) | needed | 7,500 mi | $30 | diesel |
| Cabin air filter | comfort | 15,000 mi / 12 mo | $40 | all |
| AC service | comfort | 24 mo | $150 | all |
| Wash & wax | comfort | 6 mo | $60 | all |

Per-engine differences are written as overrides on the entry, e.g. `electric: { everyMiles: 6000 }`. A helper `recommendedFor(powertrain)` returns the resolved list, and `notOnSchedule(car)` filters by `car.powertrain`.

### 3. "+ Add item" flow (Service screen; also reachable from Home)

1. The **Service schedule** box's buttons become **+ Add item** and **+ Add your own** (the custom form as today). The separate always-open "Recommended schedules" box from 0.6.0 is replaced by this flow. Removing items stays a **−** button on each row.
2. **+ Add item** opens a sheet with a scrolling list of recommendations for this car's engine type that aren't on the schedule, grouped Safety / Needed / Comfort. Each row shows the item, its interval, the typical cost and the one-line reason.
3. Tapping a row shows step 2 in the same sheet:
   - **Last done (date)**: optional, cannot be in the future.
   - **Odometer then**: optional.
   - **Cost estimate ($)**: prefilled with the typical cost, editable.
   - **Confirm** and **Back**. With everything blank, Confirm still adds the item.
4. On Confirm: add the service (with `estimate` = the cost field, `include: true`, `addedAt` = today). If a date or odometer was given, also add a past maintenance entry for it (as **Log last** does today, amount 0, note "Last done, entered when added"). If only the odometer is given, the date is today.
5. Toast: "Brake pads added: saving $4.81/wk to start." (the steady rate from §4).

### 4. Cycle length and the Steady rate (`calc.js`)

**Miles per week** (`milesPerWeek(car)`), first that works:
1. Odometer readings (existing `milesPerDay` × 7: 2+ readings, ≥ 14 days apart).
2. Fuel entries with `tripMiles` (imported old-tracker logs, or a future trip-miles field): total trip miles ÷ weeks covered, needing ≥ 2 such entries spanning ≥ 14 days. *Builder's call on the exact window: use all of them.*
3. Otherwise unknown.

**Cycle weeks** for a service, `cycleWeeks(service, mpw)`:
- `byMonths` = everyMonths × 52 ÷ 12 (if set)
- `byMiles` = everyMiles ÷ mpw (if both are known)
- cycle = the smaller of the known ones.
- **If neither can be worked out** (a miles-only item while mileage is unknown) → **52 weeks**, the 1/52 rule.
- *Claude's call, to confirm with the user:* an item with a months interval uses it from day one (a 48-month battery saves 1/208 per week, not 1/52), because the months interval is already known and 1/52 would save four times too much. The 1/52 rule covers whatever can't be worked out.

**Steady weekly amount for a service** = estimate ÷ cycle weeks, where estimate = `service.estimate` → last paid cost → the catalog's typical cost for that item name → 0. This replaces today's estimate ÷ weeks until due for services, and services with no history are no longer switched off or $0. Their note becomes "saving from today; add when it was last done for a due date". Any service with an amount counts toward set-aside (the include checkbox still applies, with comfort items off by default as today).

**Due date** still comes from `serviceStatus` (last done + interval). With no history and an `addedAt`, show "due date unknown" and don't alert.

**Catch-up warning (Steady only):** if an item is due within 8 weeks and the steady amount × weeks left is less than the estimate, show the note "due soon, may need about $X extra" and put it in Due this week / alerts as today. X = estimate − steady × weeks left.

Bills and deferred repairs keep their current weekly math.

### 5. Pay schedule and settings

- **Device settings** (personal, not per car, not shared): `pay: { every: 'week' | '2weeks', start: 'YYYY-MM-DD' }`, `method: 'steady' | 'jars'`. Defaults: weekly, start = today, steady.
- A **Budget settings** sheet opens from a "⚙ Pay & saving" button in Home's Weekly box. It holds the pay frequency, the first payday (date), and the saving method (two radio choices with a one-line explanation each).
- **Next payday** = the first date ≥ today on start + n × (7 or 14) days.
- Home's Weekly box gains a **Per paycheck** line: the suggested weekly total × 1 or × 2, broken down as "fuel $a + set aside $b", with "next payday Fri Dec 12". Fuel is included because it is part of the car's cost per paycheck, but it is never put into jars. The existing weekly figures stay. *Claude's call.*
- Pay frequencies are weekly and bi-weekly only, as the user asked. Twice-monthly or monthly could be added later.

### 6. Savings jars (0.8.0)

**Data:** each deposit is an entry of a new kind `saving` (added to `MONTHLY_KINDS`, so it lives in the monthly files, merges, and appears in backups and History):
`{ id, kind: 'saving', date, amount, alloc: { '<itemKey>': dollars, ... }, by, updatedAt }`, where itemKey is setAside's key (`service:<id>`, `bill:<id>`, `deferred:<id>`).
- `saving` entries are **excluded from spending** everywhere: `paid()`, weekly averages, bars, projections and History's "paid" total. History shows them with the label "Set aside".

**Jar balance** for an item = sum of its allocations − sum of payments for that item dated on or after its first allocation, floor 0. Payments: maintenance entries with that `serviceId`, bill payments with that `billId`, and the deferred repair's own cost once marked done. Derived, never stored.

**Suggested per paycheck** for an item = (estimate − balance) ÷ paychecks until due (at least 1). Items with no due date use their cycle (§4) converted to paychecks. The total across included items is the suggestion.

**Payday flow:** Home's paycheck box, in jar mode, shows "Suggested this paycheck: $X" and a **Set aside…** button. The sheet asks "How much did you put aside?" (prefilled with the suggestion, any amount accepted, including less). On Confirm, the app splits the amount automatically: mandatory first, then safety, needed, comfort; within a priority, earliest due first; each item up to what it still needs this paycheck. Any leftover goes to the same order up to each item's full remaining estimate. If money is still left, it goes to a general "Buffer" key. The user can open a deposit in History to see the split; editing the split by hand is not in scope.

**Home in jar mode:** each set-aside row shows "jar $X of $Y" instead of /wk. A row is marked "covered" when its balance ≥ estimate.

**Shared cars:** deposits are car entries, so when two phones share a car by file they share the car's jars (both people's deposits count). The pay schedule and the method stay per device. *Claude's call.*

**Switching methods** never deletes deposits. Steady mode just ignores them for its math.

## Constraints

- Plain ES modules, no build, no dependencies. Everything that touches money lives in pure functions in `calc.js` (tested in `tests/`).
- Old data must load: missing `powertrain` means gas; services without `addedAt` work as before; no migration step is needed.
- Bundle import/merge must keep working: new fields ride along in existing files; `saving` entries are ordinary entries.
- Every release bumps `js/version.js` (CHANGELOG at the top) and keeps the version test passing.
- No user data in `innerHTML` (keep using `h()`).

## Left to the builder

- Exact wording of notes and toasts, and the layout of the add-item sheet (follow the existing sheet/form styles).
- Whether the add-item list has a search box (only if it feels long once filtered).
- Test coverage: cycle weeks (all branches including the 52-week fallback), miles per week from both sources, steady amounts, catalog filtering per engine type, next payday, per-paycheck totals; for jars: the allocation order, balances after a payment, and that `saving` entries are excluded from spending.
