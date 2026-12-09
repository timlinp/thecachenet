// App version and change journal. Every update to the app adds an entry at the top and bumps
// APP_VERSION to match, so the footer and About screen show which version a device is running.
export const CHANGELOG = [
  {
    version: '0.10.1', date: '2026-12-09',
    changes: [
      'A one-time welcome note for testers: what to try, and where to send problems and suggestions (Ko-fi).',
      '“Report a problem or suggestion” link at the bottom of every screen.',
    ],
  },
  {
    version: '0.10.0', date: '2026-12-09',
    changes: [
      'What this car costs: Home → Projections → “What this car costs →”. Per week, per month and per mile, plus what you’ve actually spent.',
      'The whole loan: every payment added up, what’s paid and left, the last payment date, and (with the APR) how much is interest.',
      'The next 5 years and the car’s expected life (200,000–250,000 mi; change it in Car settings), each with a range from your own gas prices, driving and repair bills.',
      'Steadier weekly numbers: monthly bills count at their weekly share, fuel comes from your miles and MPG, and miles per week uses recent readings only.',
    ],
  },
  {
    version: '0.9.1', date: '2026-12-09',
    changes: ['Recommended oil change is now every 10,000 mi or 12 months, the same as a new car starts with (every 5,000 mi for older cars or hard driving; see the manual).'],
  },
  {
    version: '0.9.0', date: '2026-12-09',
    changes: [
      'Car payments: Service → + Add car payment. Only the payment, how often and the next due date are needed. Don’t know the payment? “Work it out” estimates it from price, down payment, APR and length.',
      'Bills can now repeat weekly, every 2 weeks, or on a custom schedule (every few weeks or months), not just monthly or yearly.',
      'Pay what you actually paid: paying less keeps “$X still due” on Home until it’s covered; paying more is noted.',
      'Before-payday warning: Home tells you when a car payment or other required bill is due before your next payday (in jar mode, only when the jar is short).',
      'Tips to call your lender or insurer at the right moment. Turn them off in ⚙ Pay & saving.',
      'Labelled “Web alpha” while the app is being built.',
    ],
  },
  {
    version: '0.8.1', date: '2026-12-09',
    changes: ['Until you set a payday, Home asks you to set one instead of showing “next payday: today” every day.'],
  },
  {
    version: '0.8.0', date: '2026-12-09',
    changes: [
      'Savings jars: choose it in ⚙ Pay & saving if your paychecks are tight or change from week to week.',
      'Each payday tap Set aside… and enter whatever you put aside ($20 one time, $3 the next). The app splits it: mandatory first, then safety, needed, comfort, soonest due first.',
      'Home shows what each jar holds ("jar $60 of $250", or covered). Paying for an item takes it out of its jar.',
      'Set-aside money appears in History as "Set aside" and is never counted as spending.',
    ],
  },
  {
    version: '0.7.0', date: '2026-12-09',
    changes: [
      'Engine type per car (gas, diesel, hybrid, electric), set when adding a car or in Car settings.',
      'Recommended maintenance now depends on the engine type and shows a typical cost for each item.',
      '+ Add item: pick from the list, optionally enter when it was last done, and Confirm. Every field can stay blank.',
      'Items save from day one: 1/52 of the cost per week to start, adjusting once your mileage is known. Items due soon show how much extra may be needed.',
      'Pay & saving: set weekly or every-2-weeks pay and a payday; Home shows the car’s cost per paycheck and the next payday.',
    ],
  },
  {
    version: '0.6.0', date: '2026-12-09',
    changes: [
      'Recommended schedules on the Service screen, grouped Safety / Needed / Comfort: tap + to add one to the car, then adjust it.',
      'Tap − to take a service or bill off the car, on the Service screen or straight from Home. Past entries stay in history.',
      'New cars start with just an oil change instead of fixed Brakes and Timing belt items.',
    ],
  },
  {
    version: '0.5.0', date: '2026-12-09',
    changes: [
      'Import a log file from the old tracker (for example vehicle-cost-data.json) from Share → Import or Data → Restore.',
      'Importing the same old file twice no longer duplicates entries.',
      'Import log on the Data screen: what each import added or merged, and anything it skipped.',
      'Version number in the footer and this What’s new list on About.',
    ],
  },
  {
    version: '0.4.0', date: '2026-12-09',
    changes: ['Car code drawn as a QR image.', 'About screen listing third-party software and licenses.', 'Fixes from review.'],
  },
  {
    version: '0.3.0', date: '2026-12-09',
    changes: ['Share: show a car code, scan or paste one, send records by email, import a file.', 'Your data screen with backup and restore.', 'Personal page links to this app.'],
  },
  {
    version: '0.2.0', date: '2026-12-09',
    changes: ['Entry forms, history and service schedule.'],
  },
  {
    version: '0.1.0', date: '2026-12-09',
    changes: ['App shell, home screen and per-car JSON files.', 'Brings over data saved by the old tracker in this browser.'],
  },
];

export const APP_VERSION = CHANGELOG[0].version;
export const APP_DATE = CHANGELOG[0].date;
