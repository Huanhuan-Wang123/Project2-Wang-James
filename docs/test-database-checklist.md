# Test database: procedure and results

Plan prepared: December 13, 2026. Results below distinguish completed checks from pending manual work.

## Work order

1. Finish this plan and inspect existing databases without changing them.
2. Combine James's Queries 5–7 with this test branch. Leave `main` and unrelated local files unchanged.
3. Independently clone current GitHub `main` and follow its README with a new database; record deviations and results in section 5.
4. Expand the reproducible seed, import it into a separate new test database, and verify counts, dates, totals, constraints, and boundary cases.
5. Exercise available reports before and after website actions. Record missing report implementations as blocked; data checks alone do not count as website demonstrations.
6. Verify diagrams against the installed schema and workflow rules, regenerate them, and prepare their submission PDF section (section 6).
7. Review failures and evidence with the user before merging into `main`.

| Run details | Record here |
| --- | --- |
| Tester / date / local time zone | Codex / December 13, 2026 / America/New_York |
| Branch / commit (`git branch --show-current`, `git rev-parse --short HEAD`) | `integrate/install-test`; dashboard merge `5d7fab2`, plus seed/diagram changes documented here |
| Test database | `project2_demo_test_20261213` (existing databases preserved) |
| MySQL or MariaDB version | MariaDB 10.4.32; Node 24.21.0 |
| Test start time T (`SELECT NOW();`) | Seed anchor: 2026-12-13 09:26:27 |
| Overall result | Available reports passed; Q1/Q8/Q9/Q10 blocked by missing website reports; final submission incorporation pending |

## 1. Suggested data

The [seed](../sql/demo-seed.sql) now includes all seven fictional clients below. It uses relative historical dates, requires an empty client dataset, and refuses database names outside `project2_demo_test` or `project2_demo_test_<digits>`.

| Client | Starting data | Purpose |
| --- | --- | --- |
| Maya (existing 101) | Three requests, no accepted quote | Window shopper; accept a quote through the website to remove her from the report. |
| Noah (existing 102) | Two completed, paid projects; payments 6 and 9 hours after billing; largest project 1,200 sq ft | Best/excellent customer; existing total paid is $15,675. |
| Priya (existing 103) | A login account and no requests | Inactive client; submit her first request through the website. |
| Lucas (existing 104) | Two completed projects with unpaid historical bills | Overdue bills and repeated overdue customer. |
| Sofia (existing 105) | A scheduled installation, with a material line for every room | Demonstrate progress, actual usage, completion, billing, and payment through the website. |
| Ethan (106) | Two completed, paid projects, one at 1,200 sq ft; payments exactly 24 and 25 hours after issue; another scheduled 1,300 sq ft project | Multiple paying clients, largest-project tie, payment boundary, and a new largest project after completion. He must not qualify as consistently paying within 24 hours. |
| Grace (107) | Three unpaid bills issued 9, 10, and 11 days before T | Initially repeated overdue; pay the 9-day-old bill through the website. Two remain overdue, but her payment within seven days of becoming overdue should exclude her under Query 9's rule. |

Implemented controls:

- Material usage: three completed order/product groups with estimate 100 and actual 109, 110, and 111. Query 7 should exclude 9% and include exactly 10% and 11%. At $4 per unit, included extra costs are $40 and $44.
- Use separate orders or products for those groups. James's query aggregates rooms by order and product. Noah's existing lines total 1,260 estimated and 1,370.25 actual: **8.75%, not 10%**.
- Keep one product with zero installed area. Product 2 currently has no installed area; use it in a new website installation to demonstrate a change from zero.
- Include unpaid bills issued T minus 6 days, exactly 7 days, and 8 days. Only the 8-day bill qualifies at T. Record the actual query time: the exactly-7-day bill crosses the boundary as time passes.
- Dates now follow quote, acceptance, installation, bill, payment. Noah's old out-of-order dates were corrected.
- Sofia's quote/order now covers both rooms, with matching line and header totals.
- Capture T once for each seed run and derive new historical dates from it. No waiting seven days is needed.

## 2. Setup procedure

1. Confirm the branch is `integrate/install-test`. James's Queries 5–7 are now merged. Queries 2–7 are available; Queries 1 and 8–10 still lack report routes/panels. Mark unavailable reports **Blocked**, not Passed.
2. Start MySQL/MariaDB. In phpMyAdmin, create an **empty** database with `utf8mb4`, named `project2_demo_test_<digits>` using an unused suffix. This run used `project2_demo_test_20261213`; it now contains the recorded website changes. Keep your normal database and existing `project2_demo_test` unchanged.
3. Select that database and import, in order: `schema.sql`, `sql/auth-schema.sql`, then `products.sql`. Run `SELECT DATABASE(), NOW();` and record the database/time above.
4. In a dedicated PowerShell terminal, run the following. The temporary environment variable overrides `.env` for this terminal without editing it. Other database connection settings still come from `.env`; check that they point to your local test server.

   ```powershell
   Set-Location C:\Project2-Wang-James-github
   git branch --show-current
   $env:DB_NAME = 'project2_demo_test_20261213' # For a new run, use your new database name.
   npm.cmd ci
   npm.cmd run setup-auth
   npm.cmd start
   ```

5. Create Anna's login when prompted. Open <http://127.0.0.1:3000/login.html>. Stop any other website using port 3000 first. Record the empty dashboard: zero requests, quotes, orders, and bills. The product catalog should contain six products.
6. Select the new database and import `sql/demo-seed.sql` using phpMyAdmin. The script does **not** switch databases. Expected counts: **7 clients, 17 requests, 17 quotes, 14 orders, 12 bills, 4 payments**. A second import refuses existing clients rather than deleting data.
7. Stop the app with Ctrl+C, then run `npm.cmd run setup-auth` again in the same terminal to link seeded client IDs to logins; repeat for each client used in testing. Restart with `npm.cmd start`. Seeded client rows alone do not create login accounts. Keep passwords out of this file.
8. Before website edits, run `node scripts/verify-demo-data.js` from the same terminal. This read-only check verifies counts, chronological dates, room coverage, quote totals, largest ties, unused products, overruns, overdue boundaries, and payment timing. Evidence from this run: [seed-verification.json](test-evidence/seed-verification.json).
9. Use separate browser sessions for Anna and a client. For each case below, capture the report before the action, perform the action through the website, refresh the report, and record the result and screenshot names. For monthly sales, record the selected month/year.
10. Save evidence before resetting. The seed intentionally refuses populated databases. Prepare a fresh test database for each repeat run. Stop the app and close the dedicated terminal when finished. Passwords for this automated run are in the ignored `.local-tests/test-credentials.json`, not in Git; new manual runs should use the setup prompts.

## 3. Website test cases

Run each case from the stated baseline. Use fresh data when earlier cases have changed its prerequisites. Expected outcomes below are targets; pending report implementations still need verification against `sql.txt`.

| ID / query | Before | Website action | Expected after |
| --- | --- | --- | --- |
| Q1 Best customers | Noah and Ethan each have two completed paid projects | Complete, bill, and pay Ethan's extra project | Ethan has three qualifying projects; his total paid increases by the bill amount. |
| Q2 Window shoppers | Maya appears with three requests | As Maya, accept one of her quotes | Maya disappears. |
| Q3 Monthly sales | Record sales for the actual test month/year | Accept a new quote during that month | One new sale appears with the accepted amount. For a historical control, use the month of Noah's seeded quote 404 (T minus 38 days), $11,850. |
| Q4 Inactive clients | Priya has a login, no requests, and appears in the report | As Priya, submit one valid request | Priya disappears. |
| Q5 Largest project | Noah and Ethan both appear at 1,200 sq ft | Complete Ethan's scheduled project with 1,300 installed sq ft | Ethan's new order is the sole largest project. |
| Q6 Popular materials | Record all product totals, including product 2 at zero | Complete a new installation using 200 sq ft of product 2 | Its total increases from 0 to 200; verify totals and ranking. |
| Q7 Material overruns | The completed 9% case is absent; 10% and 11% cases appear | Create and complete another order with estimate 100 and actual 110 at $4/unit | A new 10% row appears with $40 extra cost. Record actual installed area separately from material used. |
| Q8 Overdue bills | Lucas's two old unpaid bills appear; 6-day control is absent | As Lucas, pay one overdue bill | That bill disappears; the other stays. |
| Q9 Problem customers | Grace has three overdue bills and no payments | As Grace, pay the bill issued nine days ago | Grace disappears despite two remaining overdue bills, because the payment was within seven days after becoming overdue. |
| Q10 Excellent customers | Noah qualifies; Ethan does not because one payment took 25 hours | Complete and bill another Noah project, then pay it immediately | Noah still qualifies; paid bill count and total increase, and average payment time updates. |

For Q9, historical seed data supplies the age; the website supplies the payment. For Q10, also capture the intermediate unpaid-bill state: Noah should stop qualifying until that bill is paid.

## 4. Results log

Use **Not run / Passed / Failed / Blocked**. Record actual values, not just a check mark. For a failure or blocker, include the error or missing prerequisite.

| Test | Actual before | Actual after | Status | Screenshot / issue |
| --- | --- | --- | --- | --- |
| Empty database and login | Fresh README database | Anna logged in; empty work lists | Passed | [Dashboard](test-evidence/readme-empty-dashboard.png) |
| Seed counts and client logins | Empty demo database | 7 / 17 / 17 / 14 / 12 / 4 counts matched; Anna, Maya, Priya browser logins verified | Passed | [Checks](test-evidence/seed-verification.json); seven client logins provisioned locally |
| Q1 | Noah: 2 paid projects, $15,675; Ethan: 2, $11,800 | No website report | Blocked | Seed controls passed; report implementation required |
| Q2 | Maya appeared with 3 requests | After accepting quote 401, no window shoppers | Passed | [After](test-evidence/q2-q3-after.png) |
| Q3 | 2 December sales; quote 401 was unaccepted | 5 sales after Maya's $1,600 acceptance and the two Priya acceptances used in Q6/Q7 | Passed | [After](test-evidence/q2-q3-after.png); shared run has three new sales |
| Q4 | Priya appeared with no requests | Request 218 submitted; inactive report empty | Passed | [After](test-evidence/q4-after.png) |
| Q5 | Orders 501 and 506 tied at 1,200 sq ft | Order 508 completed at 1,300 sq ft; sole largest | Passed | [After](test-evidence/q5-after.png) |
| Q6 | Product 2 had 0 installed sq ft | Order 516 completed; total 200 sq ft | Passed | [After](test-evidence/q6-after.png) |
| Q7 | Order 512 (9%) excluded; 513 (10%) and 514 (11%) included | New order 517: 100 estimated, 110 used, 10%, $40 extra | Passed | [After](test-evidence/q7-after.png) |
| Q8 | 6/7/8-day controls verified at seed anchor | No website report; bills preserved for manual demonstration | Blocked | Report implementation required |
| Q9 | Grace has 3 overdue bills within cure window | No website report; bills preserved | Blocked | Report implementation required |
| Q10 | Payment controls: 6, 9, 24, 25 hours | No website report | Blocked | Report implementation required |

Remaining issues: implement or obtain Q1/Q8/Q9/Q10 reports, then run their full website demonstrations; incorporate diagram section into final team submission. The existing untracked `test/photos.test.js` remains unrelated and incompatible with the current photo API.

Ready for user review: **Yes, partial results available. Not ready to merge as a fully completed assignment.**

## 5. Independent installation from current main

Use a fresh clone, not this working directory or copied `node_modules`. Record the remote main commit. Follow the cloned README in order, using a distinct empty database such as `project2_readme_test_20261213`. Do not overwrite an existing database with that name. The separate database name is an intentional isolation adjustment to the README's example.

| Step | Procedure / expected result | Actual result / evidence | Status |
| --- | --- | --- | --- |
| I1 | Clone GitHub main into a new folder; record URL and commit | `.local-tests/readme-main`, `Huanhuan-Wang123/Project2-Wang-James`, commit `5809af3` | Passed |
| I2 | Check supported Node version and install only with `npm ci` | Node 24.21.0; 88 lockfile packages installed | Passed |
| I3 | Import schema, auth schema, products in README order into the new database | `project2_readme_test_20261213`: 17 tables, 6 products | Passed |
| I4 | Create local `.env` using README variables; run the actual `npm run setup-auth` prompts | Actual interactive script created Anna; no direct SQL shortcut for this check | Passed |
| I5 | Start with `npm start`; Anna can log in and view empty lists/catalog | Browser login and empty work lists passed after resolving port conflict | Passed |
| I6 | Register a disposable client with a demo card, log out/in, and submit a valid request | `readme-tester` registered through UI; new session logged in and submitted a 200 sq ft request | Passed |
| I7 | Restart the app and verify accounts and request persist | Login worked and one saved request remained after restart | Passed |
| I8 | Run `npm test` in this clean clone | 2 passed, 0 failed | Passed |

Record each undocumented dependency, command, manual workaround, or database assumption. A failed step followed by a fix must retain the original failure in this log. Run equivalent checks again on the combined test branch; a successful main installation does not validate later changes.

## 6. Diagram verification and submission

Compare `schema.sql`, `sql/auth-schema.sql`, live table metadata, and application routes. Check all tables/columns, primary and foreign keys, unique constraints, nullable fields, and relationship cardinalities. Distinguish database constraints from rules enforced only by the application.

| Area | Required coverage in ER and relational schema | Result / discrepancy | Status |
| --- | --- | --- | --- |
| D1 Authentication | Accounts, client link, role rules; sessions, expiry, tokens, account deletion | Included; role-dependent client requirement distinguished | Passed |
| D2 Catalog and rooms | Products, requests, room dimensions/area, product links | Added previously missing client/request relationship; full SQL constraints included | Passed |
| D3 Quotes | Room-specific material items, accepted quote uniqueness, same-request consistency | Corrected generated-field description and marked required material room as an application rule | Passed |
| D4 Negotiation | Request/quote links, actors, event types, required rejection reason | Both request and optional quote links included | Passed |
| D5 Photos | Request link, slots 1–5 and uniqueness; files stored outside public pages | Slot constraint included; file-serving access checked against `lib/photos.js` | Passed |
| D6 Installation | Accepted quote/order links, room-specific usage, estimates/actuals, completion rules | Composite keys and all order-item fields included | Passed |
| D7 Billing | Bills, revisions, line items, dispute/history events, payments tied to correct bill/version | Added explicit composite unique keys; full payment FK and bill uniqueness included | Passed |
| D8 PDF output | Regenerate both diagrams; inspect every page for clipping, readable text, legends and correct links | 17 ER pages + 12 relational pages; all 17 tables, 126 columns, 21 SQL FKs; no text outside page bounds | Passed |
| D9 Submission | Include both verified diagrams in the final submission PDF; record filename and page ranges | [Diagram section](database-diagrams-submission.pdf): ER pp. 1–17, relational pp. 18–29 | Awaiting final team PDF incorporation |

If the team's final submission PDF is not available, prepare a separate PDF containing both diagrams and record D9 as awaiting incorporation into the final submission. Keep the supplied assignment PDF unchanged.

## 7. Execution notes

Append dated evidence and blockers here as implementation proceeds. Never mark a browser test passed based only on SQL or an HTTP request.

- **December 13:** Completed the plan; merged James's three report commits into the test branch (`5d7fab2`). `main` remains at `5809af3`; nothing pushed.
- **Installation adjustment:** Used new database names and CLI SQL imports instead of phpMyAdmin; both execute the same README files in order. Existing root `.env` was not edited. Port 3000 was occupied; the user authorized stopping that website. The new account initially failed against the old server, then passed against the fresh-clone server.
- **Harness corrections:** Registration correctly redirects to `login.html?registered=1`; quote acceptance correctly returns HTTP 201. Initial browser assertions expected a dashboard redirect and HTTP 200 respectively. Corrected the harness and completed the checks; these were test assumptions, not website defects.
- **Seed verification:** Read-only checks passed; [guard tests](test-evidence/seed-guards.json) confirmed populated databases and non-demo database names are rejected. Original `project2_demo_test` and `project2_flooring_wj` were preserved.
- **Evidence:** [Before reports](test-evidence/reports-before.png), [browser values](test-evidence/browser-results.json), [schema/PDF checks](test-evidence/diagram-verification.json). The test database now contains the demonstrated changes; use a fresh suffix to reproduce the baseline.
- **Diagram changes:** The old ER layout omitted relationships and crowded some labels. Replaced it with a linked entity atlas generated from the versioned SQL foreign keys and the reviewed column list. Each relational table stays together on a page. Build with `python -m pip install -r requirements-diagrams.txt`, then `python scripts/build-diagrams.py`.
- **Remaining scope:** Q1/Q8/Q9/Q10 website report implementation is still missing from the supplied branches. Their demonstration rows remain available. The combined diagram section is ready, but the team's final submission PDF still needs those pages incorporated.
- **Handoff:** Stopped the test web server after checks. To inspect the recorded state, set `$env:DB_NAME = 'project2_demo_test_20261213'` in a dedicated PowerShell terminal and run `npm.cmd start`. The test clone and local credentials remain under ignored `.local-tests/`; no password is committed.
