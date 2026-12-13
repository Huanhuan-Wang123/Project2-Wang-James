'use strict';
const { requestStatus } = require('./request-status');
module.exports = function installDashboard(app, pool, auth) {
  // Query 1 — Best Customers
  report('best-customers', 'clients', `
    SELECT
        c.client_id,
        c.first_name,
        c.last_name,
        COUNT(o.order_id) AS completed_projects,
        SUM(p.amount_paid) AS total_amount_paid
    FROM clients AS c
    JOIN project_requests AS pr
        ON c.client_id = pr.client_id
    JOIN installation_orders AS o
        ON pr.request_id = o.request_id
    JOIN bills AS b
        ON o.order_id = b.order_id
    JOIN payments AS p
        ON b.bill_id = p.bill_id
    WHERE o.status = 'completed'
    GROUP BY c.client_id, c.first_name, c.last_name
    ORDER BY total_amount_paid DESC;
  `);

  // Query 2 — Window Shoppers
  app.get('/api/anna/reports/window-shoppers', auth.requireRole('anna'), async (req, res) => {
    try {
      const [clients] = await pool.execute(`
        SELECT
            c.client_id,
            c.first_name,
            c.last_name,
            COUNT(*) AS request_count
        FROM clients AS c
        JOIN project_requests AS pr
            ON c.client_id = pr.client_id
        WHERE NOT EXISTS (
            SELECT 1
            FROM quotes AS q
            JOIN project_requests AS pr2
                ON q.request_id = pr2.request_id
            WHERE pr2.client_id = c.client_id
                AND q.accepted_at IS NOT NULL
        )
        GROUP BY c.client_id, c.first_name, c.last_name
        HAVING COUNT(*) >= 3;
    `);

      res.json({ clients });
    } catch (error) {
      console.error('Window shoppers report failed:', error.code || error.name);
      res.status(500).json({ error: 'Could not load window shoppers.' });
    }
  });

  // Query 3 — This Month's Flooring Sales
  app.get('/api/anna/reports/monthly-sales', auth.requireRole('anna'), async (req, res) => {
    const { month, year } = req.query;
    if (
      typeof month !== 'string' || !/^(0?[1-9]|1[0-2])$/.test(month) ||
      typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year)
    ) {
      return res.status(400).json({ error: 'Choose a month from 1 to 12 and a year from 1000 to 9999.' });
    }

    try {
      const sql = `
        SELECT
            c.first_name,
            c.last_name,
            pr.request_id,
            pr.service_address,
            q.accepted_at,
            q.total_quoted_price,
            o.scheduled_start_at
        FROM quotes AS q
        JOIN project_requests AS pr
            ON q.request_id = pr.request_id
        JOIN clients AS c
            ON pr.client_id = c.client_id
        JOIN installation_orders AS o
            ON q.quote_id = o.accepted_quote_id
        WHERE MONTH(q.accepted_at) = ?
            AND YEAR(q.accepted_at) = ?
        ORDER BY q.accepted_at DESC;
      `;
      // Preserve the database's local dates and times when sending JSON.
      const [sales] = await pool.execute({ sql, dateStrings: true }, [Number(month), Number(year)]);
      res.json({ sales });
    } catch (error) {
      console.error('Monthly sales report failed:', error.code || error.name);
      res.status(500).json({ error: 'Could not load monthly sales.' });
    }
  });

  // Project Query 4. Check for matching requests for each client, using the outer client ID.
  app.get('/api/anna/reports/inactive-clients', auth.requireRole('anna'), async (req, res) => {
    try {
      const [clients] = await pool.execute(`
        SELECT c.client_id, c.first_name, c.last_name
        FROM clients AS c
        WHERE NOT EXISTS (
          SELECT 1
          FROM project_requests AS pr
          WHERE pr.client_id = c.client_id
        )
        ORDER BY c.client_id
      `);

      res.json({clients});
    } catch (error) {
      console.error('Inactive clients report failed:', error.code || error.name);
      res.status(500).json({error: 'Could not load inactive clients.'});
    }
  });
  // Each report uses a fixed query and returns a named collection.
  function report(path, collection, sql) {
    app.get('/api/anna/reports/' + path, auth.requireRole('anna'), async (req, res) => {
      try {
        const [rows] = await pool.execute({ sql, dateStrings: true });
        res.json({ [collection]: rows });
      } catch (error) {
        console.error('Report failed', path, error.code || error.name);
        res.status(500).json({ error: 'Could not load this report. Try refreshing the dashboard.' });
      }
    });
  }

  // Query 5 — Largest Flooring Project
  report('largest-projects', 'projects', `
    WITH order_totals AS (
        SELECT
            o.order_id,
            SUM(oi.installed_area_sqft) AS total_area
        FROM installation_orders AS o
        JOIN order_items AS oi
            ON o.order_id = oi.order_id
        WHERE o.status = 'completed'
        GROUP BY o.order_id
    )
    SELECT
        c.first_name,
        c.last_name,
        ot.order_id,
        ot.total_area,
        o.completed_date,
        o.agreed_price
    FROM order_totals AS ot
    JOIN installation_orders AS o
        ON ot.order_id = o.order_id
    JOIN project_requests AS pr
        ON o.request_id = pr.request_id
    JOIN clients AS c
        ON pr.client_id = c.client_id
    WHERE ot.total_area = (
        SELECT MAX(total_area)
        FROM order_totals
    )
    ORDER BY ot.order_id;
  `);

  // Query 6 — Most Popular Flooring Materials
  report('popular-materials', 'products', `
    SELECT
        p.product_id,
        p.product_name,
        COALESCE(
            SUM(oi.installed_area_sqft),
            0
        ) AS total_installed_area
    FROM products AS p
    LEFT JOIN order_items AS oi
        ON p.product_id = oi.product_id
    GROUP BY p.product_id, p.product_name
    ORDER BY total_installed_area DESC;
  `);

  // Query 7 — Material Cost Analysis
  report('material-cost-analysis', 'overruns', `
    SELECT
        o.order_id,
        c.first_name,
        c.last_name,
        p.product_name,
        SUM(oi.estimated_quantity) AS estimated_quantity,
        SUM(oi.actual_quantity_used) AS actual_quantity_used,
        ROUND(
            (SUM(oi.actual_quantity_used) - SUM(oi.estimated_quantity))
            / SUM(oi.estimated_quantity) * 100,
            2
        ) AS percentage_difference,
        ROUND(
            SUM(
                (oi.actual_quantity_used - oi.estimated_quantity)
                * oi.agreed_unit_price
            ),
            2
        ) AS additional_cost
    FROM installation_orders AS o
    JOIN order_items AS oi
        ON o.order_id = oi.order_id
    JOIN products AS p
        ON oi.product_id = p.product_id
    JOIN project_requests AS pr
        ON o.request_id = pr.request_id
    JOIN clients AS c
        ON pr.client_id = c.client_id
    WHERE o.status = 'completed'
    GROUP BY
        o.order_id,
        c.first_name,
        c.last_name,
        p.product_id,
        p.product_name
    HAVING SUM(oi.actual_quantity_used) >= SUM(oi.estimated_quantity) * 1.10
    ORDER BY percentage_difference DESC;
  `);

  // Query 8 — Overdue Bills
  report('overdue-bills', 'bills', `
    SELECT
        c.first_name,
        c.last_name,
        b.bill_id,
        b.issued_at,
        bv.total_amount,
        TIMESTAMPDIFF(DAY, b.issued_at, NOW()) AS days_outstanding
    FROM bills AS b
    JOIN bill_versions AS bv
        ON b.bill_id = bv.bill_id
    JOIN installation_orders AS o
        ON b.order_id = o.order_id
    JOIN project_requests AS pr
        ON o.request_id = pr.request_id
    JOIN clients AS c
        ON pr.client_id = c.client_id
    WHERE b.status = 'unpaid'
        AND b.issued_at < NOW() - INTERVAL 7 DAY
        AND bv.version_number = (
            SELECT MAX(bv2.version_number)
            FROM bill_versions AS bv2
            WHERE bv2.bill_id = b.bill_id
        )
    ORDER BY b.issued_at ASC;
  `);

  // Query 9 — Problem Customers
  report('problem-customers', 'clients', `
    SELECT
        c.client_id,
        c.first_name,
        c.last_name,
        COUNT(b.bill_id) AS overdue_count
    FROM clients AS c
    JOIN project_requests AS pr
        ON c.client_id = pr.client_id
    JOIN installation_orders AS o
        ON pr.request_id = o.request_id
    JOIN bills AS b
        ON o.order_id = b.order_id
    LEFT JOIN payments AS p
        ON b.bill_id = p.bill_id
    WHERE COALESCE(p.paid_at, NOW()) > b.issued_at + INTERVAL 7 DAY
    GROUP BY c.client_id, c.first_name, c.last_name
    HAVING overdue_count >= 2
        AND SUM(
            CASE
                WHEN p.paid_at <= b.issued_at + INTERVAL 14 DAY
                THEN 1
                ELSE 0
            END
        ) = 0;
  `);

  // Query 10 — Excellent Customers
  report('excellent-customers', 'clients', `
    SELECT
        c.client_id,
        c.first_name,
        c.last_name,
        COUNT(b.bill_id) AS bill_count,
        SUM(p.amount_paid) AS total_amount_paid,
        AVG(TIMESTAMPDIFF(SECOND, b.issued_at, p.paid_at)) / 3600 AS average_payment_hours
    FROM clients AS c
    JOIN project_requests AS pr
        ON c.client_id = pr.client_id
    JOIN installation_orders AS o
        ON pr.request_id = o.request_id
    JOIN bills AS b
        ON o.order_id = b.order_id
    LEFT JOIN payments AS p
        ON b.bill_id = p.bill_id
    GROUP BY c.client_id, c.first_name, c.last_name
    HAVING COUNT(b.bill_id) = COUNT(p.payment_id)
        AND MAX(TIMESTAMPDIFF(SECOND, b.issued_at, p.paid_at)) <= 86400;
  `);

  // Workspace lists. Each list joins through project_requests so clients can be filtered by owner.
  app.get('/api/dashboard', auth.requireLogin, async (req, res) => {
    const staff = req.user.role === 'anna';
    const where = staff ? '' : ' WHERE pr.client_id = ?';
    const args = staff ? [] : [req.user.client_id];
    try {
      const [requests] = await pool.execute(
        `SELECT pr.request_id, pr.client_id, pr.service_address,
        ${requestStatus} AS request_status,
        CAST(pr.preferred_start_date AS CHAR) AS preferred_start_date, pr.proposed_budget,
        c.first_name, c.last_name FROM project_requests pr JOIN clients c ON c.client_id = pr.client_id${
          where}
        ORDER BY pr.request_id DESC`,
        args);
      const [quotes] = await pool.execute(
        `SELECT q.quote_id, q.request_id, q.total_quoted_price,
        CAST(q.accepted_at AS CHAR) AS accepted_at, pr.service_address,
        EXISTS (SELECT 1 FROM negotiation_events e
                WHERE e.quote_id = q.quote_id AND e.event_type = 'quote_rejected') AS rejected,
        (SELECT e.event_type = 'counteroffer' FROM negotiation_events e
         WHERE e.quote_id = q.quote_id ORDER BY e.event_id DESC LIMIT 1) AS change_requested
        FROM quotes q JOIN project_requests pr ON pr.request_id = q.request_id${
          where} ORDER BY q.quote_id DESC`,
        args);
      const [orders] = await pool.execute(
        `SELECT o.order_id, o.request_id, o.accepted_quote_id, o.status, o.agreed_price, o.service_address
        FROM installation_orders o JOIN project_requests pr ON pr.request_id = o.request_id${
          where} ORDER BY o.order_id DESC`,
        args);
      // Select the latest amount for each bill while keeping earlier versions in the database.
      const [bills] = await pool.execute(
        `SELECT b.bill_id, b.order_id, b.status, v.version_number, v.total_amount, pr.service_address
        FROM bills b JOIN installation_orders o ON o.order_id = b.order_id
        JOIN project_requests pr ON pr.request_id = o.request_id
        LEFT JOIN bill_versions v ON v.bill_id = b.bill_id AND v.version_number =
          (SELECT MAX(v2.version_number) FROM bill_versions v2 WHERE v2.bill_id = b.bill_id)
        ${where} ORDER BY b.bill_id DESC`,
        args);
      const [clients] = staff ?
        await pool.query(
          `SELECT client_id, first_name, last_name, address, phone_number, email FROM clients ORDER BY client_id DESC`) :
        [[]];
      res.json({user: req.user, requests, quotes, orders, bills, clients});
    } catch (e) {
      console.error('Dashboard failed:', e.code || e.name);
      res.status(500).json({error: 'Could not load your dashboard.'});
    }
  });
};
