# Dashboard demonstration data

Use [the test plan and results](test-database-checklist.md) for the complete procedure, expected outcomes, screenshots, and outstanding work.

## Prepare a new test database

Create an empty database named `project2_demo_test_<digits>` with `utf8mb4`, using an unused numeric suffix. Select it and import these files in order:

1. `schema.sql`
2. `sql/auth-schema.sql`
3. `products.sql`
4. `sql/demo-seed.sql`

The seed accepts only `project2_demo_test` or `project2_demo_test_<digits>`. It does not switch databases or delete existing clients. It refuses a populated client dataset. For a repeat run, use a fresh database; do not reset an existing database containing work you want to keep. If an import fails after creating the helper procedure, inspect the error before removing that procedure or retrying.

## Seed contents

| Client | ID | Demonstration |
| --- | --- | --- |
| Maya Alvarez | 101 | Three requests, no accepted quote |
| Noah Bennett | 102 | Two paid projects, $15,675 total, payments in 6 and 9 hours; 1,200 sq ft project |
| Priya Chen | 103 | No requests; link a login before her website test |
| Lucas Morgan | 104 | Two historical overdue unpaid bills |
| Sofia Rivera | 105 | Scheduled installation covering both rooms; completed 9%, 10%, 11% material controls and 6-, 7-, 8-day bill controls |
| Ethan Brooks | 106 | Two paid projects, $11,800 total, 24- and 25-hour payments; second 1,200 sq ft project and scheduled 1,300 sq ft project |
| Grace Patel | 107 | Three unpaid bills aged 9, 10, 11 days; pay bill 607 for the overdue cure-window demonstration |

Fresh counts: **7 clients, 17 requests, 19 rooms, 17 quotes, 14 orders, 12 bills, 4 payments**. Product 2 has zero installed area. Historical dates derive from a single seed anchor printed by the import. At that anchor, a bill exactly seven days old is not yet older than seven days.

Query 7 aggregates by order and product: Noah's two product-3 lines yield 8.75% together. Separate orders 512, 513, and 514 provide unambiguous 9%, 10%, and 11% cases. Orders 501 and 506 tie for largest completed installation at 1,200 sq ft.

## Verify and use the website

From the repository root in a dedicated PowerShell terminal, select your new database through the environment. This leaves the existing `.env` file unchanged:

```powershell
$env:DB_NAME = 'project2_demo_test_20261213' # Replace with your newly created database name.
node scripts/verify-demo-data.js
npm.cmd run setup-auth
npm.cmd run setup-demo
npm.cmd start
```

Run the verifier before making website changes. Use npm run setup-auth to create Anna’s login if needed. Press Enter at the client ID prompt to skip individual setup. Run npm run setup-demo to link all remaining seeded clients at once. Enter a fresh demo-only password twice. New accounts share that password and use lowercase first names as usernames. Existing logins stay unchanged. The SQL seed contains no login credentials. Use fictional demo cards and separate browser sessions for Anna and clients.

Open <http://127.0.0.1:3000/login.html>. Anna’s Reports tab includes all ten queries. Check the selected month and year for Query 3 and the age of seeded bills for Queries 8 and 9.

The December 13 automated run used `project2_demo_test_20261213`. That database now contains the recorded website actions, so a fresh run needs another suffix. Disposable run credentials are stored only in the ignored `.local-tests/test-credentials.json`. Existing databases and the repository's `.env` were preserved.
