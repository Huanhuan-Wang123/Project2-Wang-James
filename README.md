# Project 2 — Flooring Sales and Installation

## Installation

Install Node.js 22 or 24 with npm and start MySQL 8.0.16+ or MariaDB. If you use phpMyAdmin through XAMPP, start Apache as well.

Open a terminal in the directory containing `app.js` and run `npm ci`. In PowerShell, use `npm.cmd` if script execution is restricted.

## Database setup

Create an empty database with the `utf8mb4_unicode_ci` collation. Use `project2_demo_test_1` for the seven sample clients and their project histories, or `project2_local` to start with the product catalog only.

Select the database in phpMyAdmin and import these files in order.

1. `schema.sql`
2. `sql/auth-schema.sql`
3. `products.sql`
4. `sql/demo-seed.sql` (demo database only)

The demo import requires an empty client table. If MariaDB reports error #1558, follow the [XAMPP instructions](#mariadb-error-1558-on-xampp-for-linux).

Create `.env` beside `app.js`. Set the database name and credentials to match your installation. The database user needs `SELECT`, `INSERT`, `UPDATE` and `DELETE` privileges.

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=project2_demo_test_1
DB_USER=root
DB_PASSWORD=
```

Leave `DB_PASSWORD` empty only if the account has no password. An existing `DB_NAME` environment variable overrides the value in `.env`.

## Account setup

For a fresh demo import, run `node scripts/verify-demo-data.js` before changing any records.

1. Run `npm run setup-auth`. Press Enter to use the staff username `anna`. Choose and confirm a password of 12–128 characters. Press Enter at the client ID prompt to skip manual linking.
2. For the demo database, run `npm run setup-demo`. Choose and confirm a separate password shared by the seven sample clients. Both setup commands preserve existing logins.

| Client ID | Client | Default username | Demo |
|---|---|---|---|
| 101 | Maya Alvarez | `maya` | Window shoppers and monthly sales |
| 102 | Noah Bennett | `noah` | Prompt payments |
| 103 | Priya Chen | `priya` | First request and material usage |
| 104 | Lucas Morgan | `lucas` | Overdue bills |
| 105 | Sofia Rivera | `sofia` | Material overruns and bill ages |
| 106 | Ethan Brooks | `ethan` | Largest project and total spending |
| 107 | Grace Patel | `grace` | Repeated overdue bills |

## Start the website

With the database running, run `npm start` and open [http://127.0.0.1:3000/login.html](http://127.0.0.1:3000/login.html). Sign in as `anna` and use a private window to sign in as a demo client or register a new client. After client actions, refresh Anna’s **Reports** tab to see the updated results.

## MariaDB error 1558 on XAMPP for Linux

If `CREATE PROCEDURE` fails because `mysql.proc` has the wrong column count, keep the first three imports. From the project directory, run the seed as a MariaDB anonymous block using your database administrator account and demo database name.

```bash
sed -e '/^CREATE PROCEDURE project2_demo_seed()/d' \
    -e 's/^BEGIN$/BEGIN NOT ATOMIC/' \
    -e '/^CALL project2_demo_seed();/d' \
    -e '/^DROP PROCEDURE project2_demo_seed;/d' sql/demo-seed.sql |
  /opt/lampp/bin/mysql -u root -p project2_demo_test_1
```

## Team contributions

**Huanhuan Wang** designed the initial database schema and built the account, project request, quote negotiation, installation and billing workflows. She prepared the sample products and demo data, checked the diagrams against the schema and documented installation tests. Her video segment follows a client from registration through payment.

**Owen James** developed the ten SQL reports and integrated them into Anna’s dashboard. He added room-level quote validation, material waste calculations, product management, photo uploads, staff action items and simulated client payments. He also automated demo account setup, assembled the LaTeX report and demonstrated how website actions change the query results.

We spent approximately 1-2 weeks working together on planning, integration, test review and presentation preparation, spending at least one hour on the project each day.
