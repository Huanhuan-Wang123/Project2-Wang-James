'use strict';
// Test-only SQL adapter. No live database credentials or production data.
const {hashPassword} = require('../../lib/passwords');
const {randomBytes} = require('node:crypto');
async function installFakeDatabase(pool) {
  const password = 'Test-' + randomBytes(18).toString('hex');
  const hash = await hashPassword(password);
  const clients = [
    {
      client_id: 2,
      first_name: 'Test',
      last_name: 'Customer',
      address: 'Test address',
      phone_number: '000',
      email: 'client@example.test'
    },
    {
      client_id: 3,
      first_name: 'Other',
      last_name: 'Customer',
      address: 'Other address',
      phone_number: '000',
      email: 'other@example.test'
    }
  ];
  const accounts = [
    {account_id: 1, username: 'anna', password_hash: hash, role: 'anna', client_id: null},
    {account_id: 2, username: 'client2', password_hash: hash, role: 'client', client_id: 2},
    {account_id: 3, username: 'client3', password_hash: hash, role: 'client', client_id: 3}
  ];
  const state =
    {clients, accounts, sessions: [], newRequests: [], calls: [], commits: 0, rollbacks: 0, releases: 0};
  const request = {
    request_id: 3,
    client_id: 2,
    service_address: '100 Test Street',
    preferred_start_date: '2027-01-15',
    proposed_budget: '4000.00',
    first_name: 'Test',
    last_name: 'Customer'
  };
  const quote = {
    quote_id: 3,
    request_id: 3,
    client_id: 2,
    total_quoted_price: '3580.00',
    accepted_at: '2026-12-05 23:26:36',
    estimated_material_cost: '3080.00',
    estimated_labor_cost: '600.00',
    other_charges_or_discount: '-100.00'
  };
  const order = {
    order_id: 1,
    request_id: 3,
    accepted_quote_id: 3,
    client_id: 2,
    service_address: '100 Test Street',
    agreed_price: '3580.00',
    status: 'completed',
    create_date: '2026-12-05 23:26:36',
    server_today: '2026-12-07',
    actual_installation_date: '2026-12-06',
    completed_date: '2026-12-06 10:19:31',
    ...Object.fromEntries([
      'estimated_material_cost', 'estimated_labor_cost', 'other_charges_or_discount'
    ].map(k => [k, quote[k]]))
  };
  const bill = {
    bill_id: 1,
    order_id: 1,
    request_id: 3,
    accepted_quote_id: 3,
    client_id: 2,
    service_address: order.service_address,
    agreed_price: order.agreed_price,
    status: 'paid'
  };
  const versions = [
    {bill_version_id: 2, version_number: 2, total_amount: '3480.00', created_at: '2026-12-06 21:30:00'},
    {bill_version_id: 1, version_number: 1, total_amount: '3580.00', created_at: '2026-12-06 20:11:12'}
  ];
  function dashboardRows(sql, args, rows) {
    return args.length && Number(args[0]) !== 2 ? [] : rows;
  }
  // Dispatch recognizable SQL to fixtures and keep a log for the test assertions.
  async function execute(sql, args = []) {
    const q = sql.replace(/\s+/g, ' ').trim();
    state.calls.push({sql: q, args});
    if (q.includes('FROM auth_sessions s JOIN auth_accounts')) {
      const session = state.sessions.find(s => s.token_hash === args[0] && s.expires_at > Date.now());
      if (!session)
        return [[]];
      const account = state.accounts.find(a => a.account_id === session.account_id);
      const client = state.clients.find(c => c.client_id === account.client_id) || {};
      return [[{...account, ...client, ...session}]];
    }
    if (q.startsWith('SELECT account_id, password_hash FROM auth_accounts'))
      return [state.accounts.filter(a => a.username === args[0])];
    if (q.startsWith('INSERT INTO auth_sessions')) {
      state.sessions.push(
        {token_hash: args[0], account_id: args[1], csrf_token: args[2], expires_at: Date.now() + 28800000});
      return [{affectedRows: 1}];
    }
    if (q.startsWith('DELETE FROM auth_sessions WHERE token_hash')) {
      state.sessions = state.sessions.filter(s => s.token_hash !== args[0]);
      return [{affectedRows: 1}];
    }
    if (q.startsWith('DELETE FROM auth_sessions WHERE expires_at')) {
      state.sessions = state.sessions.filter(s => s.expires_at > Date.now());
      return [{affectedRows: 0}];
    }
    if (q.startsWith('INSERT INTO project_requests')) {
      const id = 10 + state.newRequests.length;
      state.newRequests.push({request_id: id, client_id: args[0]});
      return [{insertId: id}];
    }
    if (q.startsWith('INSERT INTO request_rooms'))
      return [{affectedRows: 1}];
    if (q.startsWith('INSERT INTO clients')) {
      const id = Math.max(...state.clients.map(c => c.client_id)) + 1;
      state.clients.push({
        client_id: id,
        first_name: args[0],
        last_name: args[1],
        address: args[2],
        phone_number: args[3],
        email: args[4],
        payment_method_ref: args[5]
      });
      return [{insertId: id}];
    }
    if (q.startsWith('INSERT INTO auth_accounts')) {
      if (state.accounts.some(a => a.username === args[0])) {
        const e = new Error('Duplicate');
        e.code = 'ER_DUP_ENTRY';
        throw e;
      }
      const id = state.accounts.length + 1;
      state.accounts.push(
        {account_id: id, username: args[0], password_hash: args[1], role: 'client', client_id: args[2]});
      return [{insertId: id}];
    }
    if (q.startsWith('SELECT pr.client_id FROM quotes'))
      return [String(args[0]) === '3' ? [{client_id: 2}] : []];
    if (q.startsWith('SELECT client_id FROM project_requests'))
      return [String(args[0]) === '3' ? [{client_id: 2}] : []];
    if (q.includes('FROM project_requests pr JOIN clients'))
      return [dashboardRows(q, args, [request])];
    if (q.includes('FROM quotes q JOIN project_requests') && q.includes('ORDER BY q.quote_id DESC'))
      return [dashboardRows(q, args, [quote])];
    if (
      q.includes('FROM installation_orders o JOIN project_requests') &&
      q.includes('ORDER BY o.order_id DESC'))
      return [dashboardRows(q, args, [order])];
    if (q.includes('FROM bills b JOIN installation_orders'))
      return [dashboardRows(q, args, [{...bill, version_number: 2, total_amount: '3480.00'}])];
    if (q.includes('FROM clients ORDER BY'))
      return [state.clients];
    if (q.includes('FROM products ORDER BY'))
      return [[{
        product_id: 2,
        product_name: 'Demo Oak',
        flooring_type: 'Hardwood',
        unit_price: '4.0000',
        pricing_unit: 'sqft'
      }]];
    if (q.includes('FROM project_requests AS pr JOIN request_rooms'))
      return [[{
        ...request,
        room_id: 4,
        room_name: 'living room',
        area_sqft: '500',
        product_id: 2,
        product_name: 'Demo Oak',
        unit_price: '4.0000',
        pricing_unit: 'sqft',
        removal_required: 0
      }]];
    if (q.includes('FROM quotes WHERE quote_id'))
      return [[quote]];
    if (q.includes('FROM quote_items AS qi'))
      return [[{
        quote_item_id: 1,
        room_id: 4,
        room_name: 'living room',
        item_type: 'material',
        product_id: 2,
        product_name: 'Demo Oak',
        quantity: '550',
        quantity_unit: 'sqft',
        unit_price: '4',
        line_amount: '2200'
      }]];
    if (q.includes('FROM installation_orders AS o'))
      return [String(args[0]) === '1' ? [order] : []];
    if (q.includes('FROM order_items AS oi'))
      return [[{
        room_name: 'living room',
        product_name: 'Demo Oak',
        quantity_unit: 'sqft',
        estimated_quantity: '550',
        actual_quantity_used: '540',
        agreed_unit_price: '4',
        installed_area_sqft: '500'
      }]];
    if (q.includes('FROM bills AS b') && q.includes('WHERE b.order_id'))
      return [[{...bill, ...versions[0]}]];
    if (q.includes('FROM bills AS b') && q.includes('WHERE b.bill_id'))
      return [String(args[0]) === '1' ? [bill] : []];
    if (q.includes('FROM bill_versions WHERE bill_id'))
      return [versions];
    if (q.includes('FROM bill_items WHERE bill_version_id'))
      return [[
        {
          bill_item_id: 1,
          item_type: 'base_charge',
          description: 'Agreed installation price',
          line_amount: '3580.00'
        },
        ...(
          Number(args[0]) === 2 ?
            [{bill_item_id: 2, item_type: 'credit', description: 'Courtesy credit', line_amount: '-100.00'}] :
            [])
      ]];
    if (q.includes('FROM bill_events AS e'))
      return [[{
        actor_role: 'anna',
        event_type: 'revision',
        message: 'Test credit',
        version_number: 2,
        created_at: '2026-12-06 21:30:00'
      }]];
    if (q.startsWith('SELECT payment_method_ref FROM clients')) return [[{payment_method_ref: 'demo-visa'}]];
    if (q.includes('FROM payments AS p'))
      return [[{
        payment_id: 1,
        bill_version_id: 2,
        version_number: 2,
        amount_paid: '3480.00',
        paid_at: '2026-12-07 09:17:58'
      }]];
    if (q.includes('FROM quotes q') || q.includes('FROM quotes AS q'))
      return [[{...quote, service_address: order.service_address}]];
    if (q.includes('FROM quotes WHERE request_id'))
      return [[{quote_id: 3}]];
    if (q.includes('FROM installation_orders WHERE request_id'))
      return [[order]];
    if (q.includes('FROM negotiation_events'))
      return [[]];
    if (q.includes('SELECT DATABASE()'))
      return [[{db_name: 'test_only'}]];
    throw new Error('Unmocked SQL: ' + q);
  }
  pool.execute = execute;
  pool.query = execute;
  pool.getConnection = async () => {
    let snapshot;
    return {
      execute,
      query: execute,
      beginTransaction: async () => {
        snapshot =
          structuredClone({accounts: state.accounts, clients: state.clients, sessions: state.sessions});
      },
      commit: async () => {
        state.commits++;
      },
      rollback: async () => {
        Object.assign(state, snapshot);
        state.rollbacks++;
      },
      release: () => {
        state.releases++;
      }
    };
  };
  return {state, password};
}
module.exports = {installFakeDatabase};
