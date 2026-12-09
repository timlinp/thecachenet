// App version and change journal. Every update to the app adds an entry at the top and bumps
// APP_VERSION to match, so the footer and About screen show which version a device is running.
export const CHANGELOG = [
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
