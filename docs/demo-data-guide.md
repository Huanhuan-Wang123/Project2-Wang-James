# Dashboard demonstration data

This guide describes the fictional data in [`sql/demo-seed.sql`](../sql/demo-seed.sql). It is intended for the local installation test only. The seed is guarded so it runs only when the selected database is `project2_demo_test`, and rerunning it replaces only its fixed demo IDs.

The seed creates five fictional clients:

| Client | Purpose | Records |
| --- | --- | --- |
| Maya Alvarez | Window shopper | Three requests and no accepted quote |
| Noah Bennett | Best and excellent customer | Two completed, paid projects; one large 1,200 sq ft project |
| Priya Chen | Registered but inactive | No project requests |
| Lucas Morgan | Problem customer | Two completed projects with overdue unpaid bills |
| Sofia Rivera | Live workflow demonstration | One accepted quote and scheduled installation |

## Run the seed

Keep the Node app running if you want to use the website while seeding. From `C:\Project2-install-test`, run the following command in PowerShell:

```powershell
$mysql = 'C:\xampp\mysql\bin\mysql.exe'
Get-Content -Raw sql\demo-seed.sql | & $mysql --protocol=TCP --host=127.0.0.1 --port=3306 --user=root --database=project2_demo_test
```

The command does not include a password. If your local MySQL account requires one, omit the password from chat and add `--password` interactively in your own terminal. The script itself refuses to run against another selected database.

The final verification rows should report 5 clients, 8 requests, 8 quotes, 5 orders, 4 bills, and 2 payments. The script does not create `auth_accounts` rows for the fictional clients and contains no password hashes or database credentials.

## Client logins without repository secrets

Use the website registration form for a new disposable client, selecting `demo-visa` or `demo-mastercard`. Enter the username and password directly in the browser. The password is hashed by the application and never belongs in this repository.

To sign in as one of the seeded historical clients, run `npm.cmd run setup-auth` in an interactive terminal after seeding. Anna already exists, so the script will leave her account unchanged and list clients without accounts. Choose a seeded client ID, such as 102 for Noah or 104 for Lucas, then enter the username and password directly at the prompts. Repeat the command for another client if needed. Do not put those passwords in SQL, `.env`, Markdown, or chat.

## Before-and-after website demonstrations

Before seeding, Anna’s dashboard should show zero requests, quotes, orders, and bills. After seeding, sign in as Anna and refresh [the dashboard](http://127.0.0.1:3000/dashboard.html). The Work section should show 8 requests, 8 quotes, 5 orders, and 4 bills; the Clients section should show the five fictional clients.

Use the Reports section to demonstrate the implemented reports:

1. **Window Shoppers** should list Maya Alvarez with 3 requests.
2. **This Month’s Flooring Sales** should return one sale for November 2026: Noah Bennett’s request 204, quote 404, accepted at `2026-11-05 10:00:00`, total `$11,850.00`.
3. **Registered but Inactive Clients** should list Priya Chen.

The seeded order and billing pages provide additional demonstrations:

- Open Noah’s completed order and paid bill to show installed areas, the historical bill, and its payment record.
- Open Lucas’s bills 603 and 604 to show unpaid historical billing records. The dates are more than seven days before the current test date, so they are suitable for overdue analysis.
- Open Sofia’s scheduled order 505. As Anna, start the installation, save actual quantities and areas, complete it, and issue the bill. This demonstrates the scheduled → in progress → completed → billed flow.
- Sign in as a seeded client after linking an account. The client can view only that client’s requests, quotes, orders, and bills. A client can pay a current bill with the registered demo card; no real payment details are used.

## Scenario coverage and expected results

The teammate task list is recorded in [`sql.txt`](../sql.txt). The seed covers all ten scenarios so their SQL can be tested even where the website report is not yet implemented.

| Query | Seeded evidence | Expected result |
| --- | --- | --- |
| 1. Best Customers | Noah has two completed paid orders | Noah, 2 projects, `$15,675.00` paid |
| 2. Window Shoppers | Maya has 3 requests and no accepted quote | Maya, 3 requests |
| 3. This Month’s Flooring Sales | Quote 404 accepted in November 2026 | Noah, request 204, `$11,850.00` |
| 4. Registered but Inactive | Priya has no requests | Priya |
| 5. Largest Flooring Project | Order 501 has 1,200 installed sq ft | Noah, order 501, 1,200 sq ft, `$11,850.00` |
| 6. Most Popular Flooring Materials | Completed orders record installed areas by product | Product 3 leads with 1,200 sq ft |
| 7. Material Cost Analysis | Orders 501 and 503 have material use at least 10% above estimate | Noah product 3 great room line: 945 estimated, 1,039.5 actual, 10.00% overrun; Lucas product 5 line: 472.5 estimated, 520 actual, 10.05% overrun |
| 8. Overdue Bills | Lucas bills 603 and 604 are unpaid and historical | Bills 603 and 604 |
| 9. Problem Customers | Lucas has two overdue bills and no overdue payment | Lucas |
| 10. Excellent Customers | Noah’s two bills were paid 6 and 9 hours after issue | Noah, 2 bills, `$15,675.00`, average 7.5 hours |

## Implementation status

The current website implements Query 2 at `/api/anna/reports/window-shoppers`, Query 3 at `/api/anna/reports/monthly-sales`, and Query 4 at `/api/anna/reports/inactive-clients`. The other seven task-list queries are not exposed as dashboard API routes or website report panels yet: Best Customers, Largest Flooring Project, Most Popular Flooring Materials, Material Cost Analysis, Overdue Bills, Problem Customers, and Excellent Customers. The seed supplies data for them, but it does not pretend those reports are implemented.

The application workflows for registration, requests, quotes, quote acceptance, installations, bills, bill revisions, disputes, and payments are implemented in the current code. A seed-created historical record bypasses those UI actions intentionally so the reports have stable historical dates. Use Sofia’s scheduled order for an end-to-end live workflow demonstration.

