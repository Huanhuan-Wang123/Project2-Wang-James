# Run the flooring site locally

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

## Project report

[Read the PDF](Project2-LaTeX/Project2.pdf) or follow the [LaTeX build instructions](Project2-LaTeX/README.md). The website runs independently of the report build.
