'use strict';
require('dotenv').config();
const mysql = require('mysql2/promise');
const readline = require('node:readline');
const {Writable} = require('node:stream');
const {hashPassword, usernamePattern, normalizeUsername, validPassword} = require('../lib/passwords');
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
});
function ask(prompt, secret = false) {
  if (!process.stdin.isTTY)
    throw new Error(
      'Run setup in an interactive terminal. Passwords must not be passed on the command line.');
  process.stdout.write(prompt);
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!secret)
        process.stdout.write(chunk);
      callback();
    }
  });
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({input: process.stdin, output, terminal: true});
    rl.on('SIGINT', () => {
      rl.close();
      reject(new Error('Setup cancelled.'));
    });
    rl.question('', value => {
      rl.close();
      if (secret)
        process.stdout.write('\n');
      resolve(value);
    });
  });
}
// Collect credentials interactively and hash the password before any account insert.
async function credentials(defaultName) {
  const username = normalizeUsername(await ask(`Username [${defaultName}]: `) || defaultName);
  if (!usernamePattern.test(username))
    throw new Error('Username must be 3–64 letters, digits, dots, underscores or hyphens.');
  const password = await ask('Password (12–128 characters; hidden): ', true);
  const confirm = await ask('Repeat password (hidden): ', true);
  if (!validPassword(password) || confirm !== password)
    throw new Error('Passwords must match and be 12–128 characters. No account was created.');
  return {username, hash: await hashPassword(password)};
}
(async () => {
  await pool.query('SELECT account_id FROM auth_accounts LIMIT 0');
  await pool.query('SELECT token_hash FROM auth_sessions LIMIT 0');
  const [staff] = await pool.query("SELECT username FROM auth_accounts WHERE role = 'anna'");
  if (!staff.length) {
    console.log('Create the Anna staff login. Choose your own password.');
    const {username, hash} = await credentials('anna');
    await pool.execute(
      "INSERT INTO auth_accounts (username, password_hash, role, client_id) VALUES (?, ?, 'anna', NULL)",
      [username, hash]);
    console.log(`Staff account created: ${username}`);
  } else
    console.log('Anna login already exists; it was not changed.');
  const [clients] = await pool.query(`SELECT c.client_id, c.first_name, c.last_name FROM clients c
    LEFT JOIN auth_accounts a ON a.client_id = c.client_id WHERE a.account_id IS NULL ORDER BY c.client_id`);
  if (!clients.length) {
    console.log('All existing clients already have accounts. New clients can register on the website.');
    return;
  }
  console.log('\nExisting clients without a login:');
  for (const c of clients)
    console.log(`${c.client_id}: ${c.first_name} ${c.last_name}`);
  console.log(
    'To keep the previous test orders and paid bill, link Client ID 2. Do not register a replacement client.');
  const id = (await ask('Client ID to link (Enter to skip): ')).trim();
  if (!id)
    return;
  if (!/^[1-9]\d{0,9}$/.test(id) || !clients.some(c => String(c.client_id) === id))
    throw new Error('Choose one of the listed client IDs.');
  const {username, hash} = await credentials(`client${id}`);
  await pool.execute(
    "INSERT INTO auth_accounts (username, password_hash, role, client_id) VALUES (?, ?, 'client', ?)",
    [username, hash, id]);
  console.log(
    `Account ${username} is linked to existing Client ${id}. Existing business records were not changed.`);
})()
  .catch(error => {
    console.error(
      error.code === 'ER_NO_SUCH_TABLE' ?
        'Run sql/auth-schema.sql in the existing database first.' :
        error.code === 'ER_DUP_ENTRY' ?
        'Username or client account already exists. Nothing was overwritten.' :
        error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
