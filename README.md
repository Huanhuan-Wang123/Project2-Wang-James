# Run the flooring site locally

For a site with sample projects and all ten reports, complete steps 1 and 2, then follow [Demo database and logins](#demo-database-and-logins). For a regular installation, follow all six steps.

1. Install Node.js 22 or 24 with npm and start MySQL 8.0.16+ or MariaDB (XAMPP works). If you use phpMyAdmin, start Apache too.
2. Open a terminal in the folder containing `app.js`. Stop any older copy of the site with Ctrl+C, then run `npm ci`. Repeat this after pulling dependency changes.
3. Choose the database setup that applies to you.

   **New database** — Create an empty database named `project2_local` using `utf8mb4`. Select it in phpMyAdmin and use **Import** for each file in order.

   1. `schema.sql`
   2. `sql/auth-schema.sql`
   3. `products.sql`

   **Existing project database** — Keep your data. Import only `sql/auth-schema.sql` if the login tables are missing. In the SQL tab, run `SHOW COLUMNS FROM quote_items LIKE 'room_id';`. Only if it returns no rows, run this once.

   ```sql
   ALTER TABLE quote_items
     ADD COLUMN room_id INT UNSIGNED NULL,
     ADD FOREIGN KEY (room_id) REFERENCES request_rooms(room_id);
   ```

4. Create or check `.env` beside `app.js`. Use your local database name, port and credentials. Leave the password empty only if your local account has no password.

   ```dotenv
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_NAME=project2_local
   DB_USER=root
   DB_PASSWORD=
   ```

5. Run `npm run setup-auth` to create Anna’s login. Existing logins stay unchanged. If prompted, choose an existing client to link or press Enter to skip.
6. Run `npm start` and leave the terminal open. Visit [the login page](http://127.0.0.1:3000/login.html). Sign in as Anna or register a client with a demo card. Use a private window to stay signed in as both users.

For subsequent starts, start the database, then run `npm start`.

## Run the automated checks

Run these from a clean checkout after `npm ci` and before changing demo records:

```powershell
npm.cmd test
```

The test suite uses a fake database and does not require MySQL. It checks authentication, sessions, CSRF protection, registration, business access boundaries, and the ten report routes. For the live database setup and before-and-after browser demonstrations, follow the [integrated test checklist](docs/test-database-checklist.md).

## Demo database and logins

If you already imported the demo data, skip to **Select the demo database**. Keep your regular database and its logins separate.

### Import the sample data once

In phpMyAdmin, create an empty database called `project2_demo_test_1` with collation `utf8mb4_unicode_ci`. For another rehearsal, use an unused numeric suffix such as `project2_demo_test_2`. Select the new database, then use **Import** to load these files one at a time, in order.

1. `schema.sql`
2. `sql/auth-schema.sql`
3. `products.sql`
4. `sql/demo-seed.sql`

The seed refuses databases containing clients. It creates seven fictional clients and their project histories. Login accounts are created separately.

**MariaDB error #1558 on XAMPP for Linux.** If the fourth import fails at `CREATE PROCEDURE` because `mysql.proc` has the wrong column count, keep the first three imports. From the project folder, run the following command against the empty demo database. It runs the same checks and inserts in a MariaDB anonymous block without creating a stored procedure. Use your local database administrator username and the database name you created. This workaround is specific to MariaDB.

```bash
sed -e '/^CREATE PROCEDURE project2_demo_seed()/d' \
    -e 's/^BEGIN$/BEGIN NOT ATOMIC/' \
    -e '/^CALL project2_demo_seed();/d' \
    -e '/^DROP PROCEDURE project2_demo_seed;/d' sql/demo-seed.sql |
  /opt/lampp/bin/mysql -u root -p project2_demo_test_1
```

### Select the demo database

Check the connection settings in `.env` using step 4 above. The database user needs `SELECT`, `INSERT`, `UPDATE` and `DELETE` on the demo database. Access to `project2_local` alone is insufficient.

Stop any running copy of the site with Ctrl+C. In the project folder, choose the command for your terminal. Replace the database name if you used a different suffix. Keep using this terminal for the remaining commands.

**Bash (Linux or macOS)**

```bash
export DB_NAME=project2_demo_test_1
```

**Windows PowerShell**

```powershell
$env:DB_NAME = 'project2_demo_test_1'
```

### Verify the data and create logins

Run these commands one at a time. In PowerShell, use `npm.cmd` if script execution is restricted.

```bash
node scripts/verify-demo-data.js
npm run setup-auth
npm run setup-demo
npm start
```

- **Verify** checks a fresh import before you make changes through the website. Expect 7 clients, 17 requests, 19 rooms, 17 quotes, 14 orders, 12 bills and 4 payments.
- **Staff login** — At the username prompt, press Enter to accept `anna`. Choose a password of 12–128 characters and confirm it. Press Enter at the client ID prompt to skip manual linking. If Anna already has a login in this database, keep using it.
- **Client logins** — Enter a separate demo-only password twice. The seven new accounts share this password. Rerunning setup skips existing logins and preserves their passwords. Registering a new client creates a separate record without the sample history.

| Client ID | Client | Default username | Demo |
|---|---|---|---|
| 101 | Maya Alvarez | `maya` | Window shoppers and monthly sales |
| 102 | Noah Bennett | `noah` | Prompt payments |
| 103 | Priya Chen | `priya` | First request and material usage |
| 104 | Lucas Morgan | `lucas` | Overdue bills |
| 105 | Sofia Rivera | `sofia` | Material overruns and bill ages |
| 106 | Ethan Brooks | `ethan` | Largest project and total spending |
| 107 | Grace Patel | `grace` | Repeated overdue bills |

Open [the login page](http://127.0.0.1:3000/login.html) as Anna and use a private window for the client. Open **Reports** and click **Refresh** after client actions. The [demo guide](docs/demo-data-guide.md) lists the expected starting results.

For later sessions, select the demo database again and run `npm start`. To return to the database in `.env`, stop the server, run `unset DB_NAME` in Bash or `Remove-Item Env:DB_NAME` in PowerShell, then restart the server.

## Project report

[Read the PDF](Project2-LaTeX/Project2.pdf) or follow the [LaTeX build instructions](Project2-LaTeX/README.md). The website runs independently of the report build. Before submitting, replace the two Access ID placeholders and the presentation video placeholder in `Project2-LaTeX/sections/cover.tex`, then rebuild the PDF and confirm the video link works.

The [integrated test checklist](docs/test-database-checklist.md) records the fresh-install test, demo-data verification, report demonstrations, and remaining handoff checks. The [demo guide](docs/demo-data-guide.md) is the shorter reference for creating a disposable demo database.

## Final submission hygiene

Do not commit `.env`, passwords, `node_modules`, local databases, private uploads, browser credentials, or temporary test worktrees. Keep a final ZIP limited to the source files, SQL scripts, documentation, tests, and the reviewed `Project2-LaTeX/Project2.pdf`. Run `npm.cmd test` from a clean checkout before creating the ZIP.
