# Vehicle Cost Tracker: app design (v2 prototype → Android)

Date: 2026-12-09 · Status: draft for owner approval (reviewed by a builder check)
Lives in: `thecache-site` (thecache.net). Current prototype: `personal/index.html` + `js/vehicle.js`.

## 1. Intent

Turn the Personal page's Vehicle Cost Tracker into a real app: first a working
prototype on thecache.net, then the same code packaged for Google Play.
iPhone later.

The owner wants a budgeting tool for what a car *really* costs, one that tells a
household how much to set aside each week, including bills and repairs that are
coming. For example: "fuel averages $50/week; save another $33/week for the
insurance, tags, inspection and the $1,200 AC repair you want done by July."

### Ground rules (owner's, non-negotiable)

- All data stays on the device. No GPS, no cloud, no server, no analytics, no
  ads, no crash reporting, no third-party scripts or CDNs.
- Collect nothing beyond what law requires. The goal is that the store privacy forms
  can honestly say "no data collected".
- No accounts or logins. The phone's own lock is the security.
- Data is plain JSON the user can see, find and open. The app tells them where
  it is and how to view it.
- Sharing happens only by the user's own action: a QR code shown on screen, or a
  file they send by email (or any share target).

### Anti-goals (would make it a failure even if it works)

- Any network call carrying user data, or any SDK that phones home.
- A sign-up wall, or features held back from the free base app in v1.
- Data locked in an opaque store the user can't read or back up.
- Nagging. Alerts are gentle and dismissible.

## 2. Phases

| Phase | What | This design covers |
|---|---|---|
| **A. Web prototype** | Full v1 feature set on thecache.net, plain HTML/CSS/JS, no build tools | **Yes, build this now** |
| B. Android | Same code wrapped with Capacitor; real files in Documents, notifications, camera, share sheet; Play listing (free) | Direction only (§9) |
| C. iPhone | Same code, Capacitor iOS; needs Mac or cloud build + $99/yr | Later |
| D. Supporter tier | Optional paid tier (§10) | Later, separate design |

## 3. Approaches considered

1. **One shared web codebase, wrapped with Capacitor for Android/iOS.** *Chosen.*
   One codebase serves thecache.net and the app, so fixes land in both. It keeps the site's look,
   and Capacitor gives access to files, share, notifications and the camera. Cost: installing Node.js and
   Android Studio for Phase B.
2. Flutter / React Native rewrite: more native feel, but a second codebase in
   another language, and the web version would drift apart from it.
3. Trusted Web Activity (store wrapper around the site): fastest listing, but
   weak file, attachment, notification and camera support, and no iOS path.

The owner picked 1 and asked to prototype on thecache.net first, keeping the build simple.

## 4. Where it lives (builder's layout, owner may change)

- New dedicated page **`personal/vehicle/`** (`index.html`, `app.css`, `js/*.js`
  as ES modules). Mobile-first, app-like, full width. Phase B points Capacitor's
  `webDir` at this folder.
- The Personal page card's "Try the app" links to it. The old inline demo and
  `js/vehicle.js` are removed once migration (§8.6) works.
- Code is split so the logic is testable without a browser UI:
  - `model.js`: schemas, IDs, file paths, merge
  - `calc.js`: pure projection and alert math
  - `storage.js`: an adapter with one interface (`list / read / write / remove` by path). Web
    implementation uses browser storage; Phase B adds a Capacitor Filesystem one.
  - `share.js`: QR payload, bundle export/import
  - `ui.js` / `app.js`: screens
- Tests: there's no Node on this machine, so tests run in the browser:
  `personal/vehicle/tests.html` runs plain assertions against `model.js` and
  `calc.js`. It isn't linked from the site.

## 5. Data: files and schemas

### 5.1 Folder layout (owner's)

```
Documents/TheCache/
└── <Car Name>/
    ├── <Car Name>_Car.json            car info, drivers, settings, recurring bills
    ├── <Car Name>_YYYY-MM.json        one per month: running costs
    └── <Car Name>_Maintenance.json    entire maintenance & paperwork history
```

- Characters that aren't allowed in file names (`\ / : * ? " < > |`) become `-`. Leading and trailing spaces and dots are trimmed.
- Renaming a car renames its folder and files. The `carId` inside each file is
  the real link.
- On the web, the same paths are keys in browser storage (one key per file, or
  one map of path → text; builder's call). The "Your data" screen shows them as
  files.

### 5.2 Common fields

Every file: `"format": "thecache.vehicle"`, `"version": 2`, `"carId"`.
Every entry: `id` (unique, random), `kind`, `date` (YYYY-MM-DD), `by` (the
nickname of whoever logged it), `updatedAt` (ISO timestamp), `notes` (optional).
Deleted entries stay as tombstones `{id, deleted: true, updatedAt}` so merges
don't bring them back.

### 5.3 `_Car.json`

```json
{ "format":"thecache.vehicle","version":2,"carId":"…",
  "name":"Daily Driver","model":"2014 Civic",
  "drivers":["Pat","Sam"],
  "services":[ { "id":"…","item":"Oil change","priority":"needed",
                 "everyMiles":10000,"everyMonths":12,"estimate":45.00,
                 "include":true,"updatedAt":"…" } ],
  "bills":[ { "id":"…","kind":"insurance","label":"Insurance","amount":96.00,
              "carsOnPolicy":2,"policyAmount":192.00,
              "repeat":"monthly","nextDue":"2026-12-15","include":true,
              "updatedAt":"…" } ] }
```

`bills` holds recurring obligations: insurance (monthly), registration and
tags (yearly), inspection and emissions (yearly). `repeat` ∈ monthly | yearly | none.

`services` is the car's **service schedule**: maintenance that keeps the vehicle
alive, due every N miles and/or M months, whichever comes first. A new car starts
with the owner's example intervals, all editable and deletable: **oil change
every 10,000 mi, timing belt every 50,000 mi, brakes every 100,000 mi**. The user
can add more (tires, battery, coolant, transmission fluid, etc.). Each service
has a `priority` (§5.7) and an `estimate` (defaults to the last logged cost of
that item when there is one). This replaces the old prototype's oil-only settings.

### 5.4 `_YYYY-MM.json` (running costs)

The month comes from the entry's `date`. Kinds:

- `fuel`: `odometer`, `gallons`, `amount` (paid at pump), `full` (bool)
- `insurance`: `amount` (this car's share), `policyAmount`, `carsOnPolicy`
- `subscription`, `other`: `amount`, `item`

### 5.5 `_Maintenance.json` (entire history)

Kinds: `maintenance` (with `item` ∈ oil change | tires | brakes | battery |
repair | other, free text allowed), `registration`, `tags`, `inspection`,
`emissions`, `deferred`.
Fields: `amount`, `odometer` (optional), `shop` (optional), `item`, and for
paperwork kinds `nextDue`. Deferred repairs add `estimate`, `targetDate`,
`include` (counts toward savings) and `status` (open | done, plus `doneEntryId`).
Maintenance and deferred entries carry a `priority` (§5.7) and, when they are a
scheduled service, `serviceId` so logging one resets that service's countdown.

**History from day one:** the user can load the car's entire past maintenance
record: any past date and odometer, entered one by one in an "Add past
service" flow that stays open for the next entry. The most recent entry per
service sets where its countdown starts. Past entries count in the history and
the per-service "last cost" estimate. In the weekly averages they count only if
they fall within the 8-week window (old ones naturally don't).

### 5.7 Priority categories (owner's)

Every maintenance item, scheduled service and deferred repair gets one:

| Priority | Meaning | Examples | Savings default |
|---|---|---|---|
| **Mandatory** | legally required to drive | insurance, registration, tags, inspection, emissions | always included (no untick) |
| **Safety** | unsafe to skip | tires, brakes | included; overdue items are flagged prominently |
| **Needed** | keeps the vehicle alive longer | oil, timing belt, fluids | included |
| **Comfort** | nice to have ("luxury") | AC | included only if ticked; default unticked |

The savings breakdown is grouped in this order, so the user sees which money is
non-negotiable and which can wait. Default priority for built-in items: tires
and brakes = Safety; oil, timing belt, battery, fluids = Needed; AC = Comfort;
"repair/other" asks the user.

### 5.6 Device-only settings

The device nickname, dismissed alerts and the last-opened car live in device
settings, not in car files. They are never shared.

## 6. Recording (owner-approved fields)

| Entry | User types | App derives |
|---|---|---|
| Fuel | date, odometer, gallons, $ at pump, ☐ full | $/gal; MPG = odometer distance between consecutive *full* fills ÷ gallons bought in that span |
| Insurance | monthly payment (policy total), # cars on policy, due day | this car's share; creates/updates the monthly bill |
| Maintenance | date (past allowed), odometer, what (picks from the service schedule or free text), priority, cost, shop?, notes | logging a scheduled service resets its countdown |
| Registration / Tags / Inspection / Emissions | date paid, cost, next due date | updates the matching yearly bill |
| Deferred repair | what, priority (Safety/Needed/Comfort), estimated cost, **"needed by" date** (quick picks: 3 mo, 6 mo, before summer = Jul 1, custom) | spreads the cost into weekly savings; **Mark done** turns it into a maintenance entry (cost editable) |
| Other / Subscription | date, amount, what | — |

- "Miles since last fill" from the old prototype is dropped. MPG comes from the odometer.
- The separate reminder form is dropped. Reminders come from entries plus the
  editable service schedule (§5.3).
- Typed entries only. Receipt photos are a later feature.
- Entries can be **edited** and deleted.
- **Quick Fuel** is one tap from the home screen.

## 7. Home screen and the numbers

```
 ┌─ THECACHE · DAILY DRIVER ───────────────────┐
 │ ! Oil change due in ~300 mi or by Dec 20    │  alert bar (dismiss)
 │ [ + QUICK FUEL ]                            │
 │ AVG ACTUAL WEEKLY        $52.00             │
 │ SUGGESTED WEEKLY         $83.00             │
 │   Fuel (avg)              $50.00            │
 │   Save for upcoming       $33.00  ▼         │
 │ DUE THIS WEEK                               │
 │   ☐ Insurance  Dec 15            $96.00     │
 │ DAILY · MONTHLY · YEARLY projections        │
 └─────────────────────────────────────────────┘
```

Definitions (§7 numbers are the owner's concept; the formulas are the builder's
proposal and should be kept unless they fail on real data):

- **Weeks** run Monday to Sunday.
- **Avg actual weekly** = paid spend (everything except open deferred repairs) over the last 8
  complete weeks ÷ the number of those weeks that have data (minimum 1).
- **Fuel (avg)** = the same calculation, fuel only.
- **Save for upcoming** = the sum of the weekly set-aside for each *included* item:
  - Recurring bill: annual cost ÷ 52 (monthly × 12, yearly × 1). This is a steady
    amount, so a bill coming due next week doesn't spike that week.
  - Scheduled service (oil, timing belt, brakes, …): next due = last done
    odometer + `everyMiles` (or last done date + `everyMonths`, whichever comes
    first). Miles are converted to a date using the average miles per day from
    odometer history (fuel and maintenance entries). Set-aside = estimate ÷ weeks
    until due (minimum 1), so a $600 timing belt due in 2 years is about $6/week. A
    service with no "last done" entry asks "when was this last done?". Until it's
    answered, the service is left out and the breakdown says so.
  - Open deferred repair: estimate ÷ weeks until `targetDate` (minimum 1). Past the
    target date, the full estimate counts this week and the item is flagged.
  - Each item has a checkbox to include or exclude it, defaulting by priority
    (§5.7): Mandatory always on, Safety and Needed on, Comfort off. The breakdown
    is grouped Mandatory → Safety → Needed → Comfort.
- **Suggested weekly** = Fuel (avg) + Save for upcoming.
- **Projections**: daily = suggested ÷ 7, monthly = suggested × 52 ÷ 12,
  yearly = suggested × 52. Each is shown next to the actual equivalent. Before 30 days
  of paid entries, the actual figures say "need more data".
- **Due this week**: bills, paperwork and scheduled services due within the next 7 days or overdue.
  Ticking one opens a prefilled entry (amount editable); saving it logs the
  expense and rolls a recurring bill's `nextDue` forward.
- **Alert bar** on open: items overdue, or due within 7 days, or a service within
  ~300 mi (estimated). Safety items show first. Gentle wording, one line each, dismissible. A dismissed alert
  comes back only if its due date changes. On the web it's in-page only.

Also kept from the old prototype: a weekly spending bar chart (last 8 weeks) and
the full expense history table (now editable).

## 8. Profiles, sharing, transparency

### 8.1 Nickname
On first run, the app asks for a nickname. The user types one, or adopts one from a scanned
QR code. It's stored in device settings and written as `by` on every entry. The car's
`drivers` list grows as nicknames appear. This replaces "Driver 1 / Driver 2" and
the "Shared vehicle" yes/no.

### 8.2 QR share (text only, small)
The payload is compact text JSON, e.g. `{"t":"tc-car","v":1,"id":"<carId>","n":"Daily Driver","by":"Pat"}`.
No costs, notes or entries. The scanning phone shows "Daily Driver from Pat" and offers:
- **Merge with [car ▾]**: that local car adopts the sender's `carId` (its files
  are rewritten), so later record files from either phone merge into it.
- **Keep as my own**: creates a new, empty local car with a new `carId`
  named after the QR's car name.

Web: show the QR always. Scan with the camera via `BarcodeDetector` where the
browser supports it; otherwise offer "paste code text". Phase B uses native
camera scanning.

### 8.3 Records file (email / share)
**Send by email** packages the car's folder as **one JSON bundle**
`<Car Name>.tcvehicle.json` = `{format:"thecache.vehicle.bundle", version:2,
files:{"<path>": <file JSON>, …}}` (builder's call: one readable text file
instead of a zip). Web: Web Share API with files where supported (Android
Chrome), otherwise download the file and tell the user to attach it. Phase B:
native share sheet.

**Open / Import** a bundle (or a single car file):
- If its `carId` matches a local car: merge.
- If not: ask "Add as a new car" or "Merge into [car ▾]".
- Merge rule: union by entry `id`; on conflict, newer `updatedAt` wins; tombstones
  win over older live entries. Importing the same file twice changes nothing.
- **Car file merge** (calls made while writing this up):
  - `services` and `bills` items carry `id` + `updatedAt` and get tombstones, just like entries.
  - `name` and `model` carry `nameUpdatedAt`; the newer value wins in the data. Each
    phone's **folder and file names follow its own local name**, and `carId` is the link.
  - `drivers` = union of both lists.
- **Same bill paid on two phones:** a payment logged from "Due this week" carries
  `billId` + `forDue` (the due date it paid). On merge, payments with the same
  `billId` + `forDue` collapse to the newer one, and the bill's `nextDue` = the
  later of the two. This stops double-counting and double-rolling.
- **Full restore** (new phone): import a bundle of all cars with "Replace
  everything" (with confirmation).

### 8.4 "Your data" screen
Lists every file (path, size, last changed) and has **View raw** (pretty JSON
in the app), **Download / Share** and a short note: "These are plain text files.
On Android they're in Documents/TheCache. Open them with the Files app or any
text editor." On the web, explain they're kept in this browser and can be
downloaded.

### 8.5 Support
A small footer with links to thecache.net and Ko-fi (labeled as optional support for
the developer). No ads.

### 8.6 Migration
On first load, if the old `localStorage['thecache.vehicle.v1']` exists, convert it:
vehicles → cars; entries split into monthly and maintenance files by kind;
"Driver 1/2" → `by`; `rem.reg` / `rem.inspect` → yearly bills with `nextDue`
(amount 0 until the user sets one); `rem.oilMiles/oilMonths/oilLast/oilDate` →
the oil-change service plus a "last done" maintenance entry; old `Maintenance`
entries get priority Needed; old `Deferred repair` entries become open deferred
repairs with no target date (shown as "set a needed-by date"). Keep the old key until conversion succeeds, then
leave it in place, marked as migrated (don't delete user data).

## 9. Phase B direction (Android, not built now)
Capacitor project wrapping `personal/vehicle/`. Plugins: Filesystem (write to
`Documents/TheCache`; verify scoped-storage behavior on Android 11+), Share,
Local Notifications (reminders scheduled on the phone), on-device barcode
scanning (prefer one that sends no telemetry; verify). Needs Node.js and
Android Studio installed. Play listing: free, with "No data collected" in
the Data safety section, and a privacy policy page on thecache.net. Google's
new-account rule (12 testers × 14 days of closed testing) applies. The owner
creates the Play Console account ($25); the builder never does.

## 10. Supporter tier direction (later, separate design)
Optional. Sign in with Google (passkeys on Android/Windows). Data is saved to the
user's **own Google Drive** in a visible `TheCache` folder in the same JSON
layout, never on an owner-run server. Adds 5 more cars, unlimited drivers per
car, and beta access to future apps via Play testing tracks. The free version's car cap (likely 2)
is decided then. v1 has no cap and no locked features. The v1 file format is
designed so these files can be uploaded and merged as-is.

## 11. Non-goals for Phase A
Native app packaging, notifications outside the page, receipt photos, payments,
accounts, cloud, iOS, loan/lease tools, VIN lookup.

## 12. Style
The site's navy/amber/cyan palette and Cascadia Mono, with a terminal/DOS feel (the owner
likes a WWIV BBS / DOS look). Mobile-first: big tap targets, the Quick Fuel button
above the fold. Reuse `css/site.css` variables. Respect reduced-motion.

## 13. Calls made while writing this up (owner may override)
- **Units:** US only (miles, gallons, USD). `_Car.json` carries `"units":"us"`
  and `"currency":"USD"` so other markets can be added later without renaming
  fields. "Before summer" = Jul 1.
- **Local preview / tests:** ES modules need http, not `file://`, and there is no
  Node/Python here. Add a tiny PowerShell static server script (`tools/serve.ps1`,
  localhost only) plus a `.claude/launch.json` entry. Nothing is published to
  thecache.net until the owner chooses to deploy.
- **Repo:** two identical copies of the site repo exist (`Documents/TheCache/thecache-site`,
  which CLAUDE.md names as primary, and `Documents/thecache-site`, which this branch
  was cut from). The owner should pick one before code lands.

## 14. Left to the builder
Exact screen navigation (tabs vs. single scroll), the web storage key scheme, the ID
format, the QR library choice (must be vendored locally under a permissive license,
with no CDN; ask the owner before downloading it), copy and wording, and chart
styling.
