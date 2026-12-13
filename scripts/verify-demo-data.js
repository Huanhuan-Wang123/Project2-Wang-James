'use strict';
// Read-only checks for a fresh import of sql/demo-seed.sql, before website edits.
require('dotenv').config();
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

(async () => {
  assert.match(process.env.DB_NAME || '', /^project2_demo_test(_[0-9]+)?$/,
    'Select a dedicated demo test database with DB_NAME.');
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME, dateStrings: true
  });
  const checks = [];
  async function check(name, sql, verify) {
    const [rows] = await db.query(sql);
    verify(rows);
    checks.push({name, result: 'passed', rows});
  }
  try {
    for (const [table, expected] of Object.entries({clients:7, project_requests:17,
      request_rooms:19, quotes:17, quote_items:36, installation_orders:14,
      order_items:16, bills:12, bill_versions:12, payments:4})) {
      await check(table + ' count', `SELECT COUNT(*) n FROM ${table}`, r => assert.equal(r[0].n, expected));
    }
    await check('Dates follow the workflow', `SELECT o.order_id FROM installation_orders o
      JOIN quotes q ON q.quote_id=o.accepted_quote_id LEFT JOIN bills b ON b.order_id=o.order_id
      LEFT JOIN payments p ON p.bill_id=b.bill_id
      WHERE o.create_date < q.accepted_at OR o.scheduled_start_at < q.accepted_at
        OR o.completed_date < o.create_date OR b.issued_at < o.completed_date OR p.paid_at < b.issued_at`,
      r => assert.equal(r.length,0));
    await check('Every quoted room has a material line', `SELECT r.room_id FROM request_rooms r
      JOIN quotes q ON q.request_id=r.request_id WHERE NOT EXISTS
      (SELECT 1 FROM quote_items qi WHERE qi.quote_id=q.quote_id AND qi.room_id=r.room_id AND qi.item_type='material')`,
      r => assert.equal(r.length,0));
    await check('Quote line totals match header totals', `SELECT q.quote_id FROM quotes q JOIN quote_items i ON i.quote_id=q.quote_id
      GROUP BY q.quote_id,q.total_quoted_price HAVING SUM(i.line_amount)<>q.total_quoted_price`, r=>assert.equal(r.length,0));
    await check('Best-customer controls', `SELECT pr.client_id,COUNT(*) projects,SUM(p.amount_paid) total_paid
      FROM payments p JOIN bills b ON b.bill_id=p.bill_id JOIN installation_orders o ON o.order_id=b.order_id
      JOIN project_requests pr ON pr.request_id=o.request_id WHERE o.status='completed' GROUP BY pr.client_id ORDER BY pr.client_id`,
      r=>assert.deepEqual(r.map(x=>[x.client_id,x.projects,Number(x.total_paid)]),[[102,2,15675],[106,2,11800]]));
    await check('Largest completed projects tie', `SELECT o.order_id,SUM(i.installed_area_sqft) area
      FROM installation_orders o JOIN order_items i ON i.order_id=o.order_id WHERE o.status='completed'
      GROUP BY o.order_id ORDER BY area DESC,o.order_id LIMIT 2`,
      r=>assert.deepEqual(r.map(x=>[x.order_id,Number(x.area)]),[[501,1200],[506,1200]]));
    await check('Unused catalog product', `SELECT p.product_id,COALESCE(SUM(i.installed_area_sqft),0) area
      FROM products p LEFT JOIN order_items i ON i.product_id=p.product_id WHERE p.product_id=2 GROUP BY p.product_id`,
      r=>assert.equal(Number(r[0].area),0));
    await check('9, 10 and 11 percent material groups', `SELECT order_id,
      ROUND((SUM(actual_quantity_used)/SUM(estimated_quantity)-1)*100,2) percent_overrun,
      SUM((actual_quantity_used-estimated_quantity)*agreed_unit_price) extra_cost,
      SUM(actual_quantity_used)>=SUM(estimated_quantity)*1.10 included
      FROM order_items WHERE order_id BETWEEN 512 AND 514 GROUP BY order_id ORDER BY order_id`,
      r=>assert.deepEqual(r.map(x=>[Number(x.percent_overrun),Number(x.extra_cost),x.included]),[[9,36,0],[10,40,1],[11,44,1]]));
    await check('Overdue boundary at fixed seed anchor', `SELECT bill_id,
      TIMESTAMPDIFF(SECOND,issued_at,(SELECT DATE_ADD(issued_at,INTERVAL 6 DAY) FROM bills WHERE bill_id=610))/86400 age_days,
      issued_at < (SELECT DATE_SUB(DATE_ADD(issued_at,INTERVAL 6 DAY),INTERVAL 7 DAY) FROM bills WHERE bill_id=610) overdue
      FROM bills WHERE bill_id BETWEEN 610 AND 612 ORDER BY bill_id`,
      r=>assert.deepEqual(r.map(x=>[Number(x.age_days),x.overdue]),[[6,0],[7,0],[8,1]]));
    await check('Grace cure-window setup', `SELECT bill_id,TIMESTAMPDIFF(HOUR,issued_at,NOW()) age_hours
      FROM bills WHERE bill_id BETWEEN 607 AND 609 AND status='unpaid' ORDER BY bill_id`,
      r=>{assert.equal(r.length,3);assert(r.every(x=>x.age_hours>168 && x.age_hours<336));});
    await check('Payment timing controls', `SELECT p.bill_id,TIMESTAMPDIFF(SECOND,b.issued_at,p.paid_at)/3600 hours
      FROM payments p JOIN bills b ON b.bill_id=p.bill_id ORDER BY p.bill_id`,
      r=>assert.deepEqual(r.map(x=>Number(x.hours)),[6,9,24,25]));
    console.log(JSON.stringify({database:process.env.DB_NAME,checks},null,2));
  } finally { await db.end(); }
})().catch(error => { console.error(error.code || error.message); process.exitCode=1; });
