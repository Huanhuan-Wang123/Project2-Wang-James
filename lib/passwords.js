'use strict';
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);
const options = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const normalizeUsername = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 128 && Buffer.byteLength(value) <= 512;
async function hashPassword(password) {
  if (!validPassword(password)) throw new Error('Use a password of 12–128 characters.');
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64, options);
  return `scrypt$65536$8$1$${salt}$${key.toString('hex')}`;
}
// Use the same scrypt work for a missing account so password checks follow a similar timing path.
const dummy = `scrypt$65536$8$1$${'0'.repeat(32)}$${'0'.repeat(128)}`;
async function verifyPassword(password, stored) {
  if (!validPassword(password)) return false;
  const encoded = typeof stored === 'string' ? stored : dummy;
  const parts = encoded.split('$');
  const valid = parts.length === 6 && parts.slice(0, 4).join('$') === 'scrypt$65536$8$1' &&
    /^[0-9a-f]{32}$/.test(parts[4]) && /^[0-9a-f]{128}$/.test(parts[5]);
  const source = valid ? parts : dummy.split('$');
  const actual = await derive(password, source[4], 64, options);
  const match = timingSafeEqual(actual, Buffer.from(source[5], 'hex'));
  return valid && stored != null && match;
}
module.exports = { hashPassword, verifyPassword, validPassword, usernamePattern, normalizeUsername };
