'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {hashPassword, verifyPassword} = require('../lib/passwords');
const {sameToken} = require('../lib/auth');
const {app, pool} = require('../app');
const {installFakeDatabase} = require('./helpers/fake-db');
test('password hashing and constant-length token checks', async () => {
  const password = 'test-only-password-long';
  const a = await hashPassword(password), b = await hashPassword(password);
  assert.notEqual(a, b);
  assert(await verifyPassword(password, a));
  assert(!await verifyPassword('a-different-password', a));
  assert(!await verifyPassword(password, null));
  assert(sameToken('a'.repeat(64), 'a'.repeat(64)));
  assert(!sameToken('a'.repeat(64), 'b'.repeat(64)));
  assert(!sameToken('x', 'x'));
});
// Run requests against an actual Express listener with a fake database behind it.
test('HTTP login, registration, sessions, CSRF and all business access boundaries', async t => {
  const {state, password} = await installFakeDatabase(pool);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function call(
    path, {method = 'GET', cookie, csrf, body, origin = 'http://127.0.0.1:3000', header = 'auth-page'} = {}) {
    const headers = {};
    if (cookie)
      headers.Cookie = cookie;
    if (csrf)
      headers['X-CSRF-Token'] = csrf;
    if (method !== 'GET') {
      headers.Origin = origin;
      headers['X-Requested-With'] = header;
    }
    const response = await fetch(
      base + path, {method, headers, body: body ? new URLSearchParams(body) : undefined, redirect: 'manual'});
    const type = response.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await response.json() : await response.text();
    return {response, data};
  }
  async function login(username, cookie) {
    const result = await call('/api/auth/login', {method: 'POST', body: {username, password}, cookie});
    assert.equal(result.response.status, 200);
    const raw = result.response.headers.get('set-cookie');
    assert.match(raw, /HttpOnly/i);
    assert.match(raw, /SameSite=Lax/i);
    const session = raw.split(';')[0];
    const me = await call('/api/auth/me', {cookie: session});
    return {cookie: session, csrf: me.data.csrf_token, user: me.data.user};
  }
  for (const path of
         ['/api/dashboard', '/api/products', '/api/project-requests/3/photos/1', '/api/project-requests/3', '/api/quotes/3',
          '/api/quotes/3/items', '/api/orders/1', '/api/bills/1', '/api/anna/orders/1', '/api/anna/bills/1',
          '/health'])
    assert.equal((await call(path)).response.status, 401, path);
  assert.equal((await call('/order-details.html?id=1')).response.status, 302);
  assert.equal(
    (await call(
       '/api/auth/login',
       {method: 'POST', body: {username: 'anna', password}, origin: 'https://evil.example'}))
      .response.status,
    403);
  assert.equal(
    (await call(
       '/api/auth/login', {method: 'POST', body: {username: 'anna', password: 'not-the-right-password'}}))
      .response.status,
    401);
  const client = await login('client2'), other = await login('client3'), anna = await login('anna');
  assert.equal(client.user.client_id, 2);
  assert.equal(anna.user.role, 'anna');
  assert.equal(state.sessions.length, 3);
  assert(!state.sessions.some(s => client.cookie.includes(s.token_hash)));
  for (const path of
         ['/api/project-requests/3', '/api/quotes/3', '/api/quotes/3/items', '/api/orders/1',
          '/api/bills/1']) {
    assert.equal((await call(path, client)).response.status, 200, path + ' owner');
    assert([403, 404].includes((await call(path, other)).response.status), path + ' other');
  }
  for (const report of [
    'best-customers', 'popular-materials', 'material-cost-analysis',
    'overdue-bills', 'problem-customers', 'excellent-customers'
  ]) {
    const path = '/api/anna/reports/' + report;
    assert.equal((await call(path)).response.status, 401, path);
    assert.equal((await call(path, client)).response.status, 403, path);
  }
  const board = await call('/api/dashboard', client);
  assert.equal(board.data.requests.length, 1);
  assert.equal(board.data.clients.length, 0);
  const empty = await call('/api/dashboard', other);
  for (const key of ['requests', 'quotes', 'orders', 'bills', 'clients'])
    assert.equal(empty.data[key].length, 0);
  const staff = await call('/api/dashboard', anna);
  assert.equal(staff.data.clients.length, 2);
  assert.equal((await call('/api/bills/1?viewer=anna', other)).response.status, 403);
  for (const path of
         ['/api/anna/orders/1', '/api/anna/bills/1', '/api/anna/quotes/3/customer-state', '/health',
          '/catalog.html', '/anna-order.html', '/bill-details.html?viewer=anna'])
    assert.equal((await call(path, client)).response.status, 403, path);
  for (const path
         of ['/api/anna/orders/1', '/api/anna/bills/1', '/api/anna/quotes/3/customer-state', '/api/quotes/3'])
    assert.equal((await call(path, anna)).response.status, 200, path);
  assert.equal((await call('/api/project-requests/3/photos/1', other)).response.status, 404);
  assert.equal((await call('/api/anna/products', {...anna, method: 'POST', body: {unit_price: '-1'}})).response.status, 400);
  const staffActions = [
    '/api/anna/products', '/api/anna/products/2',
    '/api/project-requests/3/quotes', '/api/anna/orders/1/start', '/api/anna/orders/1/progress',
    '/api/anna/orders/1/bill', '/api/anna/bills/1/replies', '/api/anna/bills/1/revisions',
    '/api/anna/bills/1/payments'
  ];
  for (const path of staffActions) {
    assert.equal(
      (await call(path, {...client, method: 'POST', body: {role: 'anna', client_id: '2'}})).response.status,
      403, path);
    assert.equal((await call(path, {method: 'POST', body: {}})).response.status, 401, path + ' anonymous');
  }
  assert.equal(
    (await call('/api/quotes/3/messages', {...other, method: 'POST', body: {message: 'unauthorized'}}))
      .response.status,
    403);
  assert.equal(
    (await call(
       '/api/bills/1/disputes',
       {...other, method: 'POST', body: {bill_version_id: '2', message: 'unauthorized'}}))
      .response.status,
    403);
  for (const path
         of ['/project-requests', '/api/quotes/3/messages', '/api/quotes/3/accept', '/api/quotes/3/reject',
          '/api/bills/1/payments', '/api/bills/1/disputes'])
    assert.equal((await call(path, {...anna, method: 'POST', body: {}})).response.status, 403);
  assert.equal(
    (await call('/api/auth/logout', {...client, csrf: 'bad', method: 'POST'})).response.status, 403);
  assert.equal(
    (await call('/api/auth/logout', {...client, method: 'POST', origin: 'https://evil.example'}))
      .response.status,
    403);
  // Registration cannot claim Client 2 or grant Anna access. Duplicate rollback preserves clients.
  const registration = {
    username: 'newclient',
    demo_card: 'demo-visa',
    password,
    confirm_password: password,
    first_name: 'New',
    last_name: 'Client',
    address: 'Example',
    phone_number: '000',
    email: 'new@example.test',
    role: 'anna',
    client_id: '2'
  };
  assert.equal((await call('/api/auth/register', {method: 'POST', body: registration})).response.status, 201);
  assert.equal(state.clients.at(-1).payment_method_ref, 'demo-visa');
  const invalidCard = {...registration, username: 'invalidcard', demo_card: 'unknown'};
  assert.equal((await call('/api/auth/register', {method: 'POST', body: invalidCard})).response.status, 400);
  const newcomer = state.accounts.find(a => a.username === 'newclient');
  assert.equal(newcomer.role, 'client');
  assert.notEqual(newcomer.client_id, 2);
  assert.match(newcomer.password_hash, /^scrypt\$/);
  const count = state.clients.length;
  assert.equal((await call('/api/auth/register', {method: 'POST', body: registration})).response.status, 409);
  assert.equal(state.clients.length, count);
  assert.equal((await call('/%2e/anna-order.html', client)).response.status, 403);
  assert.equal(
    (await call(
       '/api/quotes/3/messages', {cookie: client.cookie, method: 'POST', body: {message: 'missing token'}}))
      .response.status,
    403);
  const submitted = await call('/project-requests', {
    ...other,
    method: 'POST',
    body: {
      service_address: 'New project',
      preferred_start_date: '2027-01-15',
      proposed_budget: '1000',
      room_name: 'Kitchen',
      length_ft: '',
      width_ft: '',
      area_sqft: '100',
      product_id: '2',
      current_floor_type: '',
      removal_required: '0',
      installation_preference: '',
      client_id: '2'
    }
  });
  assert.equal(submitted.response.status, 201);
  assert.equal(state.newRequests.at(-1).client_id, 3);
  const rotated = await login('client2', client.cookie);
  assert.notEqual(rotated.cookie, client.cookie);
  assert.equal((await call('/api/auth/me', client)).response.status, 401);
  assert.equal((await call('/api/auth/logout', {...rotated, method: 'POST'})).response.status, 200);
  assert.equal((await call('/api/orders/1', rotated)).response.status, 401);
  state.sessions.find(s => s.account_id === 3).expires_at = 0;
  assert.equal((await call('/api/auth/me', other)).response.status, 401);
  // Login throttling stops repeated wrong credentials.
  for (let i = 0; i < 10; i++)
    await call('/api/auth/login', {method: 'POST', body: {username: 'missing', password: 'too-short'}});
  assert.equal(
    (await call('/api/auth/login', {method: 'POST', body: {username: 'missing', password: 'too-short'}}))
      .response.status,
    429);
});
