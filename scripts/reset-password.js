'use strict';
const {hashPassword, validPassword, normalizeUsername, usernamePattern} = require('../lib/passwords');
// Update the password and invalidate active sessions in the same transaction.
async function resetPassword(pool, username, password) {
  username = normalizeUsername(username);
  if (!usernamePattern.test(username))
    throw new Error('Enter a valid username.');
  if (!validPassword(password))
    throw new Error('Use 12–128 characters for the new password.');
  const passwordHash = await hashPassword(password);
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT account_id, username, role, client_id FROM auth_accounts WHERE username = ? FOR UPDATE',
      [username]);
    if (!rows.length)
      throw new Error('Account not found. No data was changed. Check the username.');
    const account = rows[0];
    await connection.execute(
      'UPDATE auth_accounts SET password_hash = ? WHERE account_id = ?', [passwordHash, account.account_id]);
    await connection.execute('DELETE FROM auth_sessions WHERE account_id = ?', [account.account_id]);
    await connection.commit();
    return account;
  } catch (error) {
    if (connection)
      await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection?.release();
  }
}
async function main() {
  require('dotenv').config();
  const mysql = require('mysql2/promise');
  const readline = require('node:readline');
  const {Writable} = require('node:stream');
  const username = normalizeUsername(process.argv[2]);
  if (process.argv.length !== 3 || !usernamePattern.test(username))
    throw new Error('Usage: node scripts/reset-password.js client2');
  if (!process.stdin.isTTY)
    throw new Error(
      'Run this command in an interactive terminal. Do not pass passwords on the command line.');
  function askSecret(prompt) {
    // Print on its own line so Windows readline cannot erase the prompt.
    console.log(prompt);
    const output = new Writable({
      write(chunk, encoding, callback) {
        callback();
      }
    });
    return new Promise((resolve, reject) => {
      const rl = readline.createInterface({input: process.stdin, output, terminal: true});
      let answered = false;
      rl.on('SIGINT', () => {
        rl.close();
      });
      rl.on('close', () => {
        if (!answered)
          reject(new Error('Reset cancelled. No password was changed.'));
      });
      rl.question('', value => {
        answered = true;
        rl.close();
        process.stdout.write('\n');
        resolve(value);
      });
    });
  }
  const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });
  try {
    const [rows] = await pool.execute(
      'SELECT username, role, client_id FROM auth_accounts WHERE username = ?', [username]);
    if (!rows.length)
      throw new Error('Account not found. Check the username; do not register a replacement customer.');
    console.log(`Resetting ${rows[0].username} (${rows[0].role}${
      rows[0].client_id == null ? '' : ', Client ' + rows[0].client_id}).`);
    console.log(
      'Orders, quotes, bills and payments will be preserved. Password entry is hidden. Press Ctrl+C to cancel.');
    let password;
    for (;;) {
      password = await askSecret('New password (12–128 characters):');
      if (!validPassword(password)) {
        console.log('Password length must be 12–128 characters. Please try again.');
        continue;
      }
      const confirmation = await askSecret('Repeat the same new password:');
      if (password !== confirmation) {
        console.log('The two passwords did not match. Please enter them again.');
        continue;
      }
      break;
    }
    const account = await resetPassword(pool, username, password);
    console.log(
      `Password reset for ${account.username}. Existing sessions for this account were signed out.`);
    console.log('Restart the app with npm.cmd start, then sign in with the new password.');
  } finally {
    await pool.end();
  }
}
if (require.main === module)
  main().catch(error => {
    console.error(
      error.code ? `Reset failed (${error.code}). Check the database connection and login tables.` :
                   error.message);
    process.exitCode = 1;
  });
module.exports = {resetPassword};
