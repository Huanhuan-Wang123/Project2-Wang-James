require('dotenv').config();

const photos = require('./lib/photos');
const demoCards = require('./lib/demo-cards');
const express = require('express');
const mysql = require('mysql2/promise');

const app = express();
const path = require('node:path');
const { randomUUID } = require('node:crypto');

app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '256kb', parameterLimit: 2000 }));

// Use one MySQL connection pool for authentication, reports, and workflow routes.
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

const { createAuth } = require('./lib/auth');
const { requestStatus, lockRequest } = require('./lib/request-status');
const auth = createAuth(pool);
const requireClient = auth.requireRole('client');
const requireAnna = auth.requireRole('anna');
// Resolve identity before checking write permissions, page access, or business routes.
app.use(auth.loadSession);
app.use(auth.writeProtection);
auth.install(app);
app.use(auth.pageGate);
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
require('./lib/dashboard')(app, pool, auth);

app.get('/health', requireAnna, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT DATABASE() AS db_name');
    res.json({ connected: true, database: rows[0].db_name });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ connected: false });
  }
});
// Project requests and flooring catalog. A request and its rooms are saved together.
require('./lib/catalog')(app, pool, auth);
photos.install(app, pool, auth);
app.post('/project-requests', requireClient, photos.receive, async (req, res) => {
  const body = req.body ?? {};
  const text = value => typeof value === 'string' ? value.trim() : '';

  const address = text(body.service_address);
  const startDate = text(body.preferred_start_date);
  const budget = text(body.proposed_budget);
  const notes = text(body.notes);
  if (notes.length > 5000) return res.status(400).send('Limit notes to 5,000 characters.');
  const clientId = req.user.client_id;

  const roomFields = [
    'room_name', 'length_ft', 'width_ft', 'area_sqft', 'product_id',
    'current_floor_type', 'removal_required', 'installation_preference',
  ];

  // A single room sends one value per field. Multiple rooms send an array.
  const columns = Object.fromEntries(roomFields.map(name => [
    name,
    body[name] == null ? [] : [].concat(body[name]).map(text),
  ]));
  const roomCount = columns.room_name.length;

  const date = new Date(`${startDate}T00:00:00Z`);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === startDate;

  if (!address || address.length > 255 || !validDate ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(budget) ||
      roomCount === 0 ||
      roomFields.some(name => columns[name].length !== roomCount)) {
    return res.status(400).send('Please check the project and room details.');
  }

  const rooms = [];
  const validDimension = value =>
    /^\d{1,7}(\.\d{1,3})?$/.test(value) && Number(value) > 0;
  const validArea = value =>
    /^\d{1,9}(\.\d{1,3})?$/.test(value) && Number(value) > 0;

  for (let i = 0; i < roomCount; i++) {
    const [name, length, width, area, productId, floorType, removal, preference] =
      roomFields.map(field => columns[field][i]);

    const usesDimensions = area === '' &&
      validDimension(length) && validDimension(width);
    const usesDirectArea = length === '' && width === '' && validArea(area);

    if (!usesDimensions && !usesDirectArea) {
      return res.status(400).send(
        `Room ${i + 1}: Enter both length and width, or enter the area directly.`
      );
    }

    if (!name || name.length > 100 || !/^[1-9]\d*$/.test(productId) ||
        !['0', '1'].includes(removal) ||
        floorType.length > 80 || preference.length > 100) {
      return res.status(400).send(`Room ${i + 1}: Please check the room details.`);
    }

    rooms.push({ name, length, width, area, productId, floorType, removal, preference });
  }

  const savedPhotos = [];
  let connection;
  try {
    await photos.save(req.files, savedPhotos);
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [request] = await connection.execute(
      `INSERT INTO project_requests
         (client_id, service_address, preferred_start_date, proposed_budget, notes)
       VALUES (?, ?, ?, ?, ?)`,
      [clientId, address, startDate, budget, notes || null]
    );

    for (const [index, name] of savedPhotos.entries()) {
      await connection.execute(
        'INSERT INTO project_photos (request_id, file_path, photo_slot) VALUES (?, ?, ?)',
        [request.insertId, name, index + 1]);
    }

    for (const room of rooms) {
      await connection.execute(
        `INSERT INTO request_rooms
           (request_id, product_id, room_name, length_ft, width_ft, area_sqft,
            current_floor_type, removal_required, installation_preference)
         VALUES (?, ?, ?, ?, ?,
                 COALESCE(?, ROUND(CAST(? AS DECIMAL(10,3)) *
                                   CAST(? AS DECIMAL(10,3)), 3)),
                 ?, ?, ?)`,
        [
          request.insertId, room.productId, room.name,
          room.length || null, room.width || null,
          room.area || null, room.length || null, room.width || null,
          room.floorType || null, room.removal, room.preference || null,
        ]
      );
    }

    await connection.commit();
    res.status(201).send(`Request submitted. Request ID: ${request.insertId}`);
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(rollbackError => {
        console.error(rollbackError.message);
      });
    }
    await photos.discard(savedPhotos);
    if (error.status === 400) return res.status(400).send(error.message);
    console.error('Request failed', error.code);
    res.status(500).send('Could not save the project request.');
  } finally {
    connection?.release();
  }
});
app.get('/api/project-requests/:requestId', auth.recordAccess('request'), async (req, res) => {
  const { requestId } = req.params;

  if (!/^[1-9]\d*$/.test(requestId)) {
    return res.status(400).json({ error: 'Invalid request ID.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT
         pr.request_id,
         pr.client_id,
         pr.service_address,
         pr.preferred_start_date,
         pr.preferred_end_date,
         pr.proposed_budget,
         pr.notes,
         (SELECT GROUP_CONCAT(photo_slot ORDER BY photo_slot)
          FROM project_photos WHERE request_id = pr.request_id) AS photo_slots,
         ${requestStatus} AS request_status,
         (SELECT e.message FROM negotiation_events e
          WHERE e.request_id = pr.request_id AND e.event_type = 'request_rejected'
          ORDER BY e.event_id DESC LIMIT 1) AS rejection_reason,
         (
           SELECT SUM(r.area_sqft)
           FROM request_rooms AS r
           WHERE r.request_id = pr.request_id
         ) AS total_requested_area_sqft,
         rr.room_id,
         rr.room_name,
         rr.length_ft,
         rr.width_ft,
         rr.area_sqft,
         rr.current_floor_type,
         rr.removal_required,
         rr.installation_preference,
         rr.product_id,
         p.product_name,
         p.unit_price,
         p.pricing_unit
       FROM project_requests AS pr
       JOIN request_rooms AS rr ON rr.request_id = pr.request_id
       JOIN products AS p ON p.product_id = rr.product_id
       WHERE pr.request_id = ?
       ORDER BY rr.room_id`,
      [requestId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project request not found.' });
    }

    return res.json(rows);
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ error: 'Could not load the project request.' });
  }
}); 
// Both actions close the request and all its quotes without deleting their history.
app.post('/api/project-requests/:requestId/cancel', requireClient, closeRequest);
app.post('/api/anna/project-requests/:requestId/reject', requireAnna, closeRequest);

async function closeRequest(req, res) {
  const { requestId } = req.params;
  if (!/^[1-9]\d{0,9}$/.test(requestId) || Number(requestId) > 4294967295) {
    return res.status(400).json({ error: 'Invalid request ID.' });
  }
  const rejecting = req.user.role === 'anna';
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (rejecting && (!reason || reason.length > 5000)) {
    return res.status(400).json({ error: 'Enter a rejection reason between 1 and 5000 characters.' });
  }
  if (!rejecting && req.body?.confirmed !== 'yes') {
    return res.status(400).json({ error: 'Confirm cancellation before submitting.' });
  }

  const status = rejecting ? 'Rejected' : 'Canceled';
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const request = await lockRequest(connection, requestId);
    if (!request || (!rejecting && Number(request.clientId) !== req.user.client_id)) {
      throw quoteActionError(404, 'Project request not found.');
    }
    if (request.status === 'Open') {
      await connection.execute(
        `INSERT INTO negotiation_events (request_id, event_type, actor_role, created_date, message)
         VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?)`,
        [requestId, rejecting ? 'request_rejected' : 'request_canceled', req.user.role,
         rejecting ? reason : 'Client canceled the request.']
      );
    } else if (request.status !== status) {
      throw quoteActionError(409, `This request has already been ${request.status.toLowerCase()}.`);
    }
    await connection.commit();
    res.json({ message: `Request ${status.toLowerCase()}.` });
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    sendQuoteActionError(res, error);
  } finally {
    connection?.release();
  }
}

// Quote drafting. Each saved quote has its own totals, dates, and line items.
app.post('/api/project-requests/:requestId/quotes', requireAnna, async (req, res) => {
  const { requestId } = req.params;
  const body = req.body ?? {};
  const start = body.proposed_start_date ?? '';
  const end = body.proposed_end_date ?? '';
  const note = typeof body.note === 'string' ? body.note.trim() || null : null;

  const validId = value =>
    typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) &&
    Number(value) <= 4294967295;

  function validDateTime(value) {
    if (typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
      return false;
    }
    const date = new Date(`${value}:00Z`);
    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 16) === value;
  }

  if (!validId(requestId) || !validDateTime(start) ||
      (end !== '' && (!validDateTime(end) || end < start))) {
    return res.status(400).send('Please check the request ID and installation dates.');
  }

  // Parse decimal input into scaled integers for exact calculations.
  const limit = 999999999999n;
  function scaled(value, places) {
    const match = typeof value === 'string' &&
      /^(-?)(\d{1,12})(?:\.(\d+))?$/.exec(value.trim());

    if (!match || (match[3] ?? '').length > places) {
      throw new Error('Enter a valid number with the allowed decimal places.');
    }

    const fraction = (match[3] ?? '').padEnd(places, '0');
    const number = BigInt(match[2] + fraction);
    if (number > limit) throw new Error('A number is outside the allowed range.');
    return match[1] === '-' ? -number : number;
  }

  function money(cents) {
    const absolute = cents < 0n ? -cents : cents;
    const fraction = String(absolute % 100n).padStart(2, '0');
    return (cents < 0n ? '-' : '') + `${absolute / 100n}.${fraction}`;
  }

  const fields = [
    'item_type', 'product_id', 'quantity', 'quantity_unit',
    'unit_price', 'waste_percent', 'line_amount', 'room_id',
  ];
  const columns = Object.fromEntries(fields.map(field => [
    field, body[field] == null ? [] : [].concat(body[field]),
  ]));
  const count = columns.item_type.length;
  const allowedTypes = new Set([
    'material', 'removal', 'labor', 'underlayment', 'trim_baseboard',
    'stairs', 'delivery', 'other_charge', 'discount',
  ]);

  const items = [];
  let material = 0n;
  let labor = 0n;
  let adjustment = 0n;

  try {
    if (fields.some(field => columns[field].length !== count)) {
      throw new Error('Check that each quote line has a complete set of fields.');
    }

    for (let i = 0; i < count; i++) {
      const [type, product, quantity, unit, price, waste, amount, roomId] =
        fields.map(field => columns[field][i]);

      if (!allowedTypes.has(type)) throw new Error(`Line ${i + 1}: invalid type.`);

      if (typeof roomId !== 'string' || (roomId !== '' && !validId(roomId))) {
        throw new Error(`Line ${i + 1}: choose a valid room.`);
      }
      if (type === 'material' && roomId === '') {
        throw new Error(`Line ${i + 1}: choose a room for the flooring material.`);
      }

      if (type === 'material') {
        const qty = scaled(quantity, 3);
        const unitPrice = scaled(price, 4);
        const wasteValue = waste === '' ? null : scaled(waste, 2);

        if (!validId(product) || qty <= 0n || unitPrice < 0n ||
            typeof unit !== 'string' || !unit.trim() || unit.trim().length > 30 ||
            (wasteValue !== null && (wasteValue < 0n || wasteValue > 10000n))) {
          throw new Error(`Line ${i + 1}: check the material details.`);
        }

        // Quantity already includes waste. Round quantity × price to cents.
        const lineCents = (qty * unitPrice + 50000n) / 100000n;
        material += lineCents;
        items.push([type, product, quantity, unit.trim(), price,
                    money(lineCents), waste || null, roomId || null]);
      } else {
        const lineCents = scaled(amount, 2);
        if ((type === 'discount' && lineCents > 0n) ||
            (type !== 'discount' && lineCents < 0n)) {
          throw new Error(`Line ${i + 1}: discounts must be negative or zero; charges must be positive or zero.`);
        }

        if (type === 'labor') labor += lineCents;
        else adjustment += lineCents;

        items.push([type, null, null, null, null, money(lineCents), null, roomId || null]);
      }
    }

  } catch (error) {
    return res.status(400).send(error.message);
  }

  const total = material + labor + adjustment;
  if (material < 0n || labor < 0n || total < 0n ||
      material > limit || labor > limit || total > limit ||
      adjustment < -limit || adjustment > limit) {
    return res.status(400).send('The quote amounts are outside the allowed range.');
  }

  const sqlDateTime = value => `${value.replace('T', ' ')}:00`;
  let connection;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const request = await lockRequest(connection, requestId);
    if (!request || request.status !== 'Open') {
      await connection.rollback();
      return request
        ? res.status(409).send('This request is closed. Refresh to see its status.')
        : res.status(404).send('Project request not found.');
    }

    const [rooms] = await connection.execute(
      'SELECT room_id, room_name FROM request_rooms WHERE request_id = ?', [requestId]);
    const roomIds = new Set(rooms.map(room => String(room.room_id)));
    if (items.some(item => item[7] && !roomIds.has(item[7]))) {
      await connection.rollback();
      return res.status(400).send('A selected room does not belong to this request.');
    }
    const covered = new Set(items.filter(item => item[0] === 'material').map(item => item[7]));
    const missing = rooms.filter(room => !covered.has(String(room.room_id)));
    if (!rooms.length || missing.length) {
      await connection.rollback();
      return res.status(400).send('Add flooring material for every room. Missing rooms: ' +
        missing.map(room => room.room_name).join(', '));
    }

    const [quote] = await connection.execute(
      `INSERT INTO quotes
         (request_id, quote_at, estimated_material_cost, estimated_labor_cost,
          other_charges_or_discount, total_quoted_price,
          proposed_start_date, proposed_end_date, note)
       SELECT request_id, CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, ?, ?
       FROM project_requests
       WHERE request_id = ?`,
      [money(material), money(labor), money(adjustment), money(total),
       sqlDateTime(start), end ? sqlDateTime(end) : null, note, requestId]
    );

    if (quote.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).send('Project request not found.');
    }

    for (const item of items) {
      await connection.execute(
        `INSERT INTO quote_items
           (quote_id, item_type, product_id, quantity, quantity_unit,
            unit_price, line_amount, waste_percent, room_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [quote.insertId, ...item]
      );
    }

    await connection.commit();
    return res.status(201).send(
      `Quote created. Quote ID: ${quote.insertId}. Total: $${money(total)}`
    );
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(rollbackError => {
        console.error(rollbackError.message);
      });
    }
    console.error(error.message);
    return res.status(500).send('Could not save the quote and its line items.');
  } finally {
    connection?.release();
  }
});
app.get('/api/quotes/:quoteId', auth.recordAccess('quote'), async (req, res) => {
  const { quoteId } = req.params;

  if (!/^[1-9]\d*$/.test(quoteId)) {
    return res.status(400).json({ error: 'Invalid quote ID.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT quote_id, request_id,
              CAST(quote_at AS CHAR) AS quote_at,
              estimated_material_cost, estimated_labor_cost,
              other_charges_or_discount, total_quoted_price,
              CAST(proposed_start_date AS CHAR) AS proposed_start_date,
              CAST(proposed_end_date AS CHAR) AS proposed_end_date,
              note,
              CAST(accepted_at AS CHAR) AS accepted_at
       FROM quotes
       WHERE quote_id = ?`,
      [quoteId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Quote not found.' });
    }

    return res.json(rows[0]);
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ error: 'Could not load the quote.' });
  }
});
app.get('/api/quotes/:quoteId/items', auth.recordAccess('quote'), async (req, res) => {
  const { quoteId } = req.params;

  if (!/^[1-9]\d*$/.test(quoteId)) {
    return res.status(400).json({ error: 'Invalid quote ID.' });
  }

  try {
    const [items] = await pool.execute(
      `SELECT qi.quote_item_id, qi.item_type,
              qi.room_id, rr.room_name,
              qi.product_id, p.product_name,
              qi.quantity, qi.quantity_unit,
              qi.unit_price, qi.waste_percent, qi.line_amount
       FROM quote_items AS qi
       JOIN quotes AS q ON q.quote_id = qi.quote_id
       LEFT JOIN request_rooms AS rr
         ON rr.room_id = qi.room_id
        AND rr.request_id = q.request_id
       LEFT JOIN products AS p
         ON p.product_id = qi.product_id
       WHERE qi.quote_id = ?
       ORDER BY qi.quote_item_id`,
      [quoteId]
    );

    return res.json(items);
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({
      error: 'Could not load quote line items.'
    });
  }
});
function quoteActionError(status, message) {
  const error = new Error(message);
  error.httpStatus = status;
  return error;
}

// Negotiation state connects all quote versions and the eventual order to one request.
async function ownedQuote(db, quoteId, clientId, lock = false) {
  if (!/^[1-9]\d{0,9}$/.test(quoteId) || Number(quoteId) > 4294967295) {
    throw quoteActionError(400, 'Invalid quote ID.');
  }
  const [rows] = await db.execute(
    `SELECT q.quote_id, q.request_id, pr.client_id, pr.service_address,
            q.total_quoted_price,
            CAST(q.accepted_at AS CHAR) AS accepted_at,
            CAST(q.proposed_start_date AS CHAR) AS proposed_start_date,
            CAST(q.proposed_end_date AS CHAR) AS proposed_end_date
     FROM quotes AS q
     JOIN project_requests AS pr ON pr.request_id = q.request_id
     WHERE q.quote_id = ?${lock ? ' FOR UPDATE' : ''}`,
    [quoteId]
  );
  if (!rows.length) throw quoteActionError(404, 'Quote not found.');
  if (Number(rows[0].client_id) !== clientId) {
    throw quoteActionError(403, 'This quote does not belong to the current client.');
  }
  return rows[0];
}

async function quoteDecisionState(db, quote, lock = false) {
  const suffix = lock ? ' FOR UPDATE' : '';
  const [accepted] = await db.execute(
    `SELECT quote_id FROM quotes
     WHERE request_id = ? AND accepted_at IS NOT NULL${suffix}`,
    [quote.request_id]
  );
  const [orders] = await db.execute(
    `SELECT order_id, accepted_quote_id, agreed_price, status,
            CAST(create_date AS CHAR) AS create_date
     FROM installation_orders WHERE request_id = ?${suffix}`,
    [quote.request_id]
  );
  const [events] = await db.execute(
    `SELECT event_id, quote_id, event_type, actor_role,
            CAST(created_date AS CHAR) AS created_date, message
     FROM negotiation_events WHERE request_id = ?
     ORDER BY event_id${suffix}`,
    [quote.request_id]
  );
  const blocked = events.some(event =>
    ['request_rejected', 'request_canceled'].includes(event.event_type) ||
    (event.event_type === 'quote_rejected' && String(event.quote_id) === String(quote.quote_id))
  );
  return { accepted_quote_id: accepted[0]?.quote_id ?? null,
    order: orders[0] ?? null, events, blocked };
}

function sendQuoteActionError(res, error) {
  if (!error.httpStatus) console.error(error.message);
  const conflict = error.code === 'ER_DUP_ENTRY';
  return res.status(error.httpStatus || (conflict ? 409 : 500)).json({
    error: error.httpStatus ? error.message : conflict
      ? 'An order or acceptance already exists. Refresh the page to check its status.'
      : 'Could not complete this action. Refresh the page to check its status before retrying.'
  });
}

app.get('/api/quotes/:quoteId/customer-state', requireClient, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const quote = await ownedQuote(pool, req.params.quoteId, req.quoteClientId);
    const state = await quoteDecisionState(pool, quote);
    return res.json({ ...state, client_id: req.quoteClientId,
      can_respond: !state.accepted_quote_id && !state.order && !state.blocked });
  } catch (error) {
    return sendQuoteActionError(res, error);
  }
});

async function customerQuoteTransaction(req, res, action) {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const initial = await ownedQuote(connection, req.params.quoteId, req.quoteClientId);
    // Serialize decisions across ALL quote versions for the same request.
    const [requests] = await connection.execute(
      `SELECT request_id FROM project_requests
       WHERE request_id = ? AND client_id = ? FOR UPDATE`,
      [initial.request_id, req.quoteClientId]
    );
    if (!requests.length) throw quoteActionError(403, 'This request does not belong to the current client.');
    const quote = await ownedQuote(connection, req.params.quoteId, req.quoteClientId, true);
    const state = await quoteDecisionState(connection, quote, true);
    const result = await action(connection, quote, state);
    await connection.commit();
    return res.status(result.status).json(result.body);
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    return sendQuoteActionError(res, error);
  } finally {
    connection?.release();
  }
}

app.post('/api/quotes/:quoteId/messages', requireClient, async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 5000) {
    return res.status(400).json({ error: 'Enter a message between 1 and 5000 characters.' });
  }
  return customerQuoteTransaction(req, res, async (connection, quote, state) => {
    if (state.accepted_quote_id || state.order || state.blocked) {
      throw quoteActionError(409, 'This quote is no longer open for negotiation.');
    }
    const [event] = await connection.execute(
      `INSERT INTO negotiation_events
         (request_id, quote_id, event_type, actor_role, created_date, message)
       VALUES (?, ?, 'counteroffer', 'client', CURRENT_TIMESTAMP, ?)`,
      [quote.request_id, quote.quote_id, message]
    );
    return { status: 201, body: { event_id: event.insertId, message: 'Your message has been saved.' } };
  });
});

// Declining one version leaves the request open for another proposal.
app.post('/api/quotes/:quoteId/reject', requireClient, async (req, res) => {
  if (req.body?.confirmed !== 'yes') return res.status(400).json({ error: 'Confirm quote rejection.' });
  return customerQuoteTransaction(req, res, async (connection, quote, state) => {
    if (state.accepted_quote_id || state.order || state.blocked) {
      throw quoteActionError(409, 'This quote is already closed.');
    }
    await connection.execute(
      `INSERT INTO negotiation_events
         (request_id, quote_id, event_type, actor_role, created_date, message)
       VALUES (?, ?, 'quote_rejected', 'client', CURRENT_TIMESTAMP, 'Client declined this quote.')`,
      [quote.request_id, quote.quote_id]);
    return { status: 201, body: { message: 'Quote rejected. The project request remains open.' } };
  });
});

// Accept the quote and copy its agreed terms and material estimates into a single order.
app.post('/api/quotes/:quoteId/accept', requireClient, async (req, res) => {
  if (req.body?.confirmed !== 'yes') {
    return res.status(400).json({ error: 'Confirm that you accept this quote before submitting.' });
  }
  return customerQuoteTransaction(req, res, async (connection, quote, state) => {
    if (state.order) {
      if (String(state.order.accepted_quote_id) !== String(quote.quote_id)) {
        throw quoteActionError(409, 'Another quote for this request already has an order.');
      }
      if (state.order.status === 'canceled') {
        throw quoteActionError(409, 'The existing order is canceled. Contact Anna.');
      }
      if (String(state.accepted_quote_id) !== String(quote.quote_id)) {
        throw quoteActionError(409, 'The order and acceptance records do not match. Contact Anna.');
      }
      return { status: 200, body: { order_id: state.order.order_id,
        already_accepted: true, message: 'This quote was already accepted. The existing order is shown.' } };
    }
    if (state.accepted_quote_id) {
      throw quoteActionError(409, 'A quote for this request is already accepted. Refresh or contact Anna.');
    }
    if (state.blocked) throw quoteActionError(409, 'This quote or request is closed.');

    // order_items represents materials, not general quote charges.
    const [materials] = await connection.execute(
      `SELECT quote_item_id, room_id, product_id, quantity, quantity_unit, unit_price
       FROM quote_items WHERE quote_id = ? AND item_type = 'material'
       ORDER BY quote_item_id FOR UPDATE`,
      [quote.quote_id]
    );
    // Older quotes may predate mandatory per-room estimates.
    const [requestedRooms] = await connection.execute(
      'SELECT room_id FROM request_rooms WHERE request_id = ? FOR UPDATE', [quote.request_id]);
    const covered = new Set(materials.map(item => item.room_id));
    if (!requestedRooms.length || requestedRooms.some(room => !covered.has(room.room_id))) {
      throw quoteActionError(409, 'Missing material estimates. Ask Anna for a new quote covering every room.');
    }
    for (const item of materials) {
      if (item.room_id == null || item.product_id == null ||
          item.quantity == null || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 ||
          item.unit_price == null || !Number.isFinite(Number(item.unit_price)) || Number(item.unit_price) < 0 ||
          typeof item.quantity_unit !== 'string' || !item.quantity_unit.trim()) {
        throw quoteActionError(409, 'A material line is missing its room or material details. Ask Anna to correct the quote.');
      }
      const [rooms] = await connection.execute(
        `SELECT room_id FROM request_rooms
         WHERE room_id = ? AND request_id = ? FOR UPDATE`,
        [item.room_id, quote.request_id]
      );
      if (!rooms.length) throw quoteActionError(409, 'A material line refers to a room outside this request.');
    }

    await connection.execute(
      `UPDATE quotes SET accepted_at = CURRENT_TIMESTAMP
       WHERE quote_id = ? AND accepted_at IS NULL`,
      [quote.quote_id]
    );
    // Copy SQL DATETIME fields directly to avoid timezone conversion.
    const [order] = await connection.execute(
      `INSERT INTO installation_orders
         (request_id, accepted_quote_id, create_date, service_address,
          agreed_price, scheduled_start_at, scheduled_end_at, status)
       SELECT q.request_id, q.quote_id, CURRENT_TIMESTAMP, pr.service_address,
              q.total_quoted_price, q.proposed_start_date, q.proposed_end_date, 'scheduled'
       FROM quotes AS q
       JOIN project_requests AS pr ON pr.request_id = q.request_id
       WHERE q.quote_id = ?`,
      [quote.quote_id]
    );
    for (const item of materials) {
      await connection.execute(
        `INSERT INTO order_items
           (order_id, request_id, room_id, product_id, estimated_quantity,
            quantity_unit, agreed_unit_price)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [order.insertId, quote.request_id, item.room_id, item.product_id,
         item.quantity, item.quantity_unit, item.unit_price]
      );
    }
    // Acceptance is recorded in quotes/orders. The event_type CHECK does not allow 'accepted'.
    return { status: 201, body: { order_id: order.insertId, already_accepted: false,
      message: 'Quote accepted and installation order created.' } };
  });
});

// Read-only order details for the authenticated customer or Anna.
async function sendOrderDetails(req, res) {
  res.set('Cache-Control', 'no-store');
  const { orderId } = req.params;
  if (!/^[1-9]\d{0,9}$/.test(orderId) || Number(orderId) > 4294967295) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }

  try {
    const [orders] = await pool.execute(
      `SELECT o.order_id, o.request_id, o.accepted_quote_id, pr.client_id,
              CAST(o.create_date AS CHAR) AS create_date,
              DATE_FORMAT(CURRENT_DATE(), '%Y-%m-%d') AS server_today,
              o.service_address, o.agreed_price, o.status,
              CAST(o.scheduled_start_at AS CHAR) AS scheduled_start_at,
              CAST(o.scheduled_end_at AS CHAR) AS scheduled_end_at,
              CAST(o.actual_installation_date AS CHAR) AS actual_installation_date,
              CAST(o.completed_date AS CHAR) AS completed_date,
              o.completion_note,
              CAST(q.accepted_at AS CHAR) AS accepted_at,
              q.estimated_material_cost, q.estimated_labor_cost,
              q.other_charges_or_discount
       FROM installation_orders AS o
       JOIN project_requests AS pr ON pr.request_id = o.request_id
       JOIN quotes AS q
         ON q.quote_id = o.accepted_quote_id AND q.request_id = o.request_id
       WHERE o.order_id = ?`,
      [orderId]
    );
    if (!orders.length) return res.status(404).json({ error: 'Order not found.' });
    const order = orders[0];
    if (!req.annaVerified && Number(order.client_id) !== req.quoteClientId) {
      return res.status(403).json({ error: 'This order does not belong to the current client.' });
    }

    const [items] = await pool.execute(
      `SELECT oi.order_item_id, oi.room_id, rr.room_name,
              oi.product_id, p.product_name, oi.estimated_quantity,
              oi.actual_quantity_used, oi.quantity_unit,
              oi.installed_area_sqft, oi.agreed_unit_price
       FROM order_items AS oi
       LEFT JOIN request_rooms AS rr
         ON rr.room_id = oi.room_id AND rr.request_id = oi.request_id
       LEFT JOIN products AS p ON p.product_id = oi.product_id
       WHERE oi.order_id = ? AND oi.request_id = ?
       ORDER BY oi.order_item_id`,
      [orderId, order.request_id]
    );
    const bill = await orderBillSummary(pool, orderId);
    return res.json({ order, items, bill, client_id: req.quoteClientId ?? null, viewer_role: req.annaVerified ? 'anna' : 'client' });
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ error: 'Could not load the installation order.' });
  }
}
app.get('/api/orders/:orderId', requireClient, sendOrderDetails);

app.get('/api/anna/orders/:orderId', requireAnna, sendOrderDetails);

// Anna’s installation actions share an order lock so updates see the current status.
async function annaOrderTransaction(req, res, action) {
  const { orderId } = req.params;
  if (!/^[1-9]\d{0,9}$/.test(orderId) || Number(orderId) > 4294967295) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT order_id, request_id, status,
              DATE_FORMAT(create_date, '%Y-%m-%d') AS created_day,
              CAST(actual_installation_date AS CHAR) AS actual_installation_date,
              DATE_FORMAT(CURRENT_DATE(), '%Y-%m-%d') AS server_today
       FROM installation_orders WHERE order_id = ? FOR UPDATE`,
      [orderId]
    );
    if (!orders.length) throw quoteActionError(404, 'Order not found.');
    const result = await action(connection, orders[0]);
    await connection.commit();
    return res.json(result);
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    if (!error.httpStatus) console.error(error.message);
    return res.status(error.httpStatus || 500).json({
      error: error.httpStatus ? error.message : 'Could not save installation progress. Refresh the order to check its status.'
    });
  } finally {
    connection?.release();
  }
}

app.post('/api/anna/orders/:orderId/start', requireAnna, async (req, res) => {
  const dateText = req.body?.actual_installation_date;
  const date = typeof dateText === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateText)
    ? new Date(`${dateText}T00:00:00Z`) : null;
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateText) {
    return res.status(400).json({ error: 'Enter a valid actual installation date.' });
  }
  return annaOrderTransaction(req, res, async (connection, order) => {
    if (order.status === 'in_progress' && order.actual_installation_date === dateText) {
      return { message: 'Installation has already started.', status: 'in_progress' };
    }
    if (order.status !== 'scheduled') {
      throw quoteActionError(409, 'Only a scheduled order can be started. Refresh the order.');
    }
    if (dateText < order.created_day || dateText > order.server_today) {
      throw quoteActionError(400, 'The actual installation date must be between the order creation date and today.');
    }
    await connection.execute(
      `UPDATE installation_orders SET status = 'in_progress', actual_installation_date = ?
       WHERE order_id = ?`, [dateText, order.order_id]
    );
    return { message: 'Installation started.', status: 'in_progress' };
  });
});

app.post('/api/anna/orders/:orderId/progress', requireAnna, async (req, res) => {
  const body = req.body ?? {};
  const action = body.action;
  if (!['save', 'complete'].includes(action) || (action === 'complete' && body.confirmed !== 'yes')) {
    return res.status(400).json({ error: 'Choose Save Progress or confirm completion.' });
  }
  const note = typeof body.completion_note === 'string' ? body.completion_note.trim() : '';
  if (note.length > 5000) return res.status(400).json({ error: 'Completion note must not exceed 5000 characters.' });
  const fields = ['order_item_id', 'actual_quantity_used', 'installed_area_sqft'];
  const columns = fields.map(name => body[name] == null ? [] : [].concat(body[name]));
  const count = columns[0].length;
  const decimal = value => typeof value === 'string' && /^\d{1,9}(\.\d{1,3})?$/.test(value);
  const ids = new Set();
  const values = [];
  if (columns.some(column => column.length !== count)) {
    return res.status(400).json({ error: 'Each material row must have both actual quantity and installed area.' });
  }
  for (let i = 0; i < count; i++) {
    const [id, quantity, area] = columns.map(column => column[i]);
    if (typeof id !== 'string' || !/^[1-9]\d{0,9}$/.test(id) || Number(id) > 4294967295 || ids.has(id) ||
        !decimal(quantity) || !decimal(area)) {
      return res.status(400).json({ error: `Material row ${i + 1}: enter nonnegative numbers with up to three decimal places.` });
    }
    ids.add(id);
    values.push([id, quantity, area]);
  }
  return annaOrderTransaction(req, res, async (connection, order) => {
    if (order.status === 'completed' && action === 'complete') {
      return { message: 'This order is already completed. Existing records were kept.', status: 'completed' };
    }
    if (order.status !== 'in_progress') {
      throw quoteActionError(409, 'Start installation before recording progress. Completed or canceled orders cannot be changed here.');
    }
    if (!order.actual_installation_date || order.actual_installation_date > order.server_today) {
      throw quoteActionError(409, 'The order needs a valid actual installation date.');
    }
    const [items] = await connection.execute(
      `SELECT order_item_id FROM order_items WHERE order_id = ? AND request_id = ? FOR UPDATE`,
      [order.order_id, order.request_id]
    );
    if (items.length !== count || items.some(item => !ids.has(String(item.order_item_id)))) {
      throw quoteActionError(400, 'Submit exactly the material rows belonging to this order. Refresh and try again.');
    }
    for (const [id, quantity, area] of values) {
      await connection.execute(
        `UPDATE order_items SET actual_quantity_used = ?, installed_area_sqft = ?
         WHERE order_item_id = ? AND order_id = ? AND request_id = ?`,
        [quantity, area, id, order.order_id, order.request_id]
      );
    }
    if (action === 'complete') {
      await connection.execute(
        `UPDATE installation_orders SET status = 'completed', completed_date = CURRENT_TIMESTAMP,
                completion_note = ? WHERE order_id = ?`,
        [note || null, order.order_id]
      );
    } else {
      await connection.execute(
        `UPDATE installation_orders SET completion_note = ? WHERE order_id = ?`,
        [note || null, order.order_id]
      );
    }
    return { message: action === 'complete' ? 'Installation completed.' : 'Installation progress saved.',
      status: action === 'complete' ? 'completed' : 'in_progress' };
  });
});

// A bill has one or more immutable versions; the highest version number is current.
async function orderBillSummary(db, orderId) {
  const [rows] = await db.execute(
    `SELECT b.bill_id, b.status, CAST(b.issued_at AS CHAR) AS issued_at,
            bv.bill_version_id, bv.version_number, bv.total_amount
     FROM bills AS b
     LEFT JOIN bill_versions AS bv
       ON bv.bill_id = b.bill_id AND bv.version_number =
          (SELECT MAX(v.version_number) FROM bill_versions AS v WHERE v.bill_id = b.bill_id)
     WHERE b.order_id = ?`,
    [orderId]
  );
  return rows[0] ?? null;
}

// Issue the initial bill for a completed order and save the first bill version.
app.post('/api/anna/orders/:orderId/bill', requireAnna, async (req, res) => {
  if (req.body?.confirmed !== 'yes') {
    return res.status(400).json({ error: 'Confirm that you want to issue the bill.' });
  }
  const { orderId } = req.params;
  if (!/^[1-9]\d{0,9}$/.test(orderId) || Number(orderId) > 4294967295) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT order_id, accepted_quote_id, status, agreed_price, completed_date
       FROM installation_orders WHERE order_id = ? FOR UPDATE`,
      [orderId]
    );
    if (!orders.length) throw quoteActionError(404, 'Order not found.');
    const order = orders[0];
    const [existing] = await connection.execute(
      `SELECT bill_id, status FROM bills WHERE order_id = ? FOR UPDATE`, [orderId]
    );
    if (existing.length) {
      const [versions] = await connection.execute(
        `SELECT bill_version_id, version_number, total_amount FROM bill_versions
         WHERE bill_id = ? ORDER BY version_number DESC LIMIT 1 FOR UPDATE`,
        [existing[0].bill_id]
      );
      if (!versions.length) throw quoteActionError(409, 'This bill has no version. Check the existing bill before proceeding.');
      await connection.commit();
      return res.json({ ...existing[0], ...versions[0], already_exists: true,
        message: 'This order already has a bill. No duplicate bill was created.' });
    }
    if (order.status !== 'completed' || !order.completed_date) {
      throw quoteActionError(409, 'Complete installation before issuing the bill.');
    }
    const [bill] = await connection.execute(
      `INSERT INTO bills (order_id, issued_at, status)
       VALUES (?, CURRENT_TIMESTAMP, 'unpaid')`, [orderId]
    );
    const [version] = await connection.execute(
      `INSERT INTO bill_versions (bill_id, version_number, created_at, total_amount)
       VALUES (?, 1, CURRENT_TIMESTAMP, ?)`,
      [bill.insertId, order.agreed_price]
    );
    // The entire contracted price is the base charge; it already includes the quote discount.
    await connection.execute(
      `INSERT INTO bill_items (bill_version_id, item_type, description, line_amount)
       VALUES (?, 'base_charge', ?, ?)`,
      [version.insertId,
       `Materials, labor and adjustments from quote #${order.accepted_quote_id}.`,
       order.agreed_price]
    );
    // There is no 'issued' event in the bill_events CHECK; issue time is kept in bills.
    await connection.commit();
    return res.status(201).json({ bill_id: bill.insertId, bill_version_id: version.insertId,
      version_number: 1, total_amount: order.agreed_price, status: 'unpaid', already_exists: false,
      message: 'Bill issued.' });
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    if (!error.httpStatus) console.error(error.message);
    const status = error.httpStatus || (error.code === 'ER_DUP_ENTRY' ? 409 : 500);
    return res.status(status).json({ error: error.httpStatus ? error.message :
      'Could not issue the bill. Refresh the order to check whether a bill already exists.' });
  } finally {
    connection?.release();
  }
});

async function sendBillDetails(req, res) {
  res.set('Cache-Control', 'no-store');
  const { billId } = req.params;
  const requestedVersion = req.query.version;
  const validNumber = value => typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295;
  if (!validNumber(billId) || (requestedVersion !== undefined && !validNumber(requestedVersion))) {
    return res.status(400).json({ error: 'Invalid bill ID or version number.' });
  }
  try {
    const [bills] = await pool.execute(
      `SELECT b.bill_id, b.order_id, b.status, CAST(b.issued_at AS CHAR) AS issued_at,
              o.request_id, o.accepted_quote_id, o.service_address, o.agreed_price,
              CAST(o.completed_date AS CHAR) AS completed_date, pr.client_id
       FROM bills AS b
       JOIN installation_orders AS o ON o.order_id = b.order_id
       JOIN project_requests AS pr ON pr.request_id = o.request_id
       WHERE b.bill_id = ?`, [billId]
    );
    if (!bills.length) return res.status(404).json({ error: 'Bill not found.' });
    const bill = bills[0];
    if (!req.annaVerified && Number(bill.client_id) !== req.quoteClientId) {
      return res.status(403).json({ error: 'This bill does not belong to the current client.' });
    }
    const [versions] = await pool.execute(
      `SELECT bill_version_id, version_number, CAST(created_at AS CHAR) AS created_at, total_amount
       FROM bill_versions WHERE bill_id = ? ORDER BY version_number DESC`, [billId]
    );
    if (!versions.length) return res.status(409).json({ error: 'No version has been recorded for this bill.' });
    const version = requestedVersion === undefined ? versions[0]
      : versions.find(v => String(v.version_number) === requestedVersion);
    if (!version) return res.status(404).json({ error: 'Bill version not found.' });
    const [items] = await pool.execute(
      `SELECT bill_item_id, item_type, description, line_amount
       FROM bill_items WHERE bill_version_id = ? ORDER BY bill_item_id`, [version.bill_version_id]
    );
    const [events] = await pool.execute(
      `SELECT e.bill_event_id, v.version_number, e.event_type, e.actor_role,
              CAST(e.created_at AS CHAR) AS created_at, e.message
       FROM bill_events AS e
       JOIN bill_versions AS v ON v.bill_version_id = e.bill_version_id
       WHERE v.bill_id = ? ORDER BY e.bill_event_id`, [billId]
    );
    const [payments] = await pool.execute(
      `SELECT p.payment_id, p.bill_version_id, v.version_number,
              CAST(p.paid_at AS CHAR) AS paid_at, p.amount_paid
       FROM payments AS p
       JOIN bill_versions AS v ON v.bill_id = p.bill_id AND v.bill_version_id = p.bill_version_id
       WHERE p.bill_id = ?`, [billId]
    );
    if (!req.annaVerified) {
      const [owners] = await pool.execute(
        'SELECT payment_method_ref FROM clients WHERE client_id = ?', [req.quoteClientId]);
      const ref = owners[0]?.payment_method_ref;
      bill.demo_card = demoCards.has(ref) ? ref : null;
    }
    return res.json({ bill, version, versions, items, events, payment: payments[0] ?? null,
      viewer_role: req.annaVerified ? 'anna' : 'client' });
  } catch (error) {
    console.error(error.message);
    return res.status(500).json({ error: 'Could not load the bill.' });
  }
}
app.get('/api/bills/:billId', requireClient, sendBillDetails);
app.get('/api/anna/bills/:billId', requireAnna, sendBillDetails);

// Bill discussions: the server fixes the actor role and checks ownership/version.
// Dispute and reply history is recorded against the bill version under discussion.
async function recordBillMessage(req, res, actorRole) {
  const { billId } = req.params;
  const versionId = req.body?.bill_version_id;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const validId = value => typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295;
  if (!validId(billId) || !validId(versionId) || !message || message.length > 4000) {
    return res.status(400).json({ error: 'Select a bill and enter a message of 1–4000 characters.' });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [bills] = await connection.execute(
      `SELECT b.bill_id, b.status, pr.client_id
       FROM bills AS b
       JOIN installation_orders AS o ON o.order_id = b.order_id
       JOIN project_requests AS pr ON pr.request_id = o.request_id
       WHERE b.bill_id = ? FOR UPDATE`, [billId]
    );
    if (!bills.length) throw quoteActionError(404, 'Bill not found.');
    const bill = bills[0];
    if (actorRole === 'client' && Number(bill.client_id) !== req.quoteClientId) {
      throw quoteActionError(403, 'This bill does not belong to the current client.');
    }
    const [versions] = await connection.execute(
      `SELECT bill_version_id FROM bill_versions
       WHERE bill_id = ? ORDER BY version_number DESC LIMIT 1 FOR UPDATE`, [billId]
    );
    if (!versions.length || String(versions[0].bill_version_id) !== versionId) {
      throw quoteActionError(409, 'The bill changed. Reload it before sending your message.');
    }
    if (bill.status === 'paid') throw quoteActionError(409, 'This bill is already paid. New disputes and replies are closed.');
    if (actorRole === 'anna' && bill.status !== 'disputed') {
      throw quoteActionError(409, 'There is no open dispute to reply to. Refresh the bill.');
    }
    const eventType = actorRole === 'client' ? 'dispute' : 'reply';
    const [previous] = await connection.execute(
      `SELECT bill_event_id, actor_role, event_type, message FROM bill_events
       WHERE bill_version_id = ? ORDER BY bill_event_id DESC LIMIT 1 FOR UPDATE`, [versionId]
    );
    // A repeated click/retry of the latest identical message does not add a duplicate.
    const duplicate = previous[0]?.actor_role === actorRole &&
      previous[0]?.event_type === eventType && previous[0]?.message === message;
    let eventId = previous[0]?.bill_event_id;
    if (!duplicate) {
      const [event] = await connection.execute(
        `INSERT INTO bill_events (bill_version_id, event_type, actor_role, created_at, message)
         VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?)`, [versionId, eventType, actorRole, message]
      );
      eventId = event.insertId;
    }
    if (actorRole === 'client') {
      await connection.execute(`UPDATE bills SET status = 'disputed' WHERE bill_id = ?`, [billId]);
    }
    await connection.commit();
    return res.status(duplicate ? 200 : 201).json({ bill_event_id: eventId, status: 'disputed',
      duplicate, message: duplicate ? 'This message is already recorded.'
        : actorRole === 'client' ? 'Your dispute was sent to Anna.' : 'Your reply was sent to the client.' });
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    if (!error.httpStatus) console.error(error.message);
    return res.status(error.httpStatus || 500).json({ error: error.httpStatus ? error.message
      : 'Could not save the message. Reload the bill and check the messages before retrying.' });
  } finally {
    if (connection) connection.release();
  }
}
app.post('/api/bills/:billId/disputes', requireClient,
  (req, res) => recordBillMessage(req, res, 'client'));
app.post('/api/anna/bills/:billId/replies', requireAnna,
  (req, res) => recordBillMessage(req, res, 'anna'));

// Revisions are new snapshots: copy the previous items, then append one adjustment.
function billCents(value) {
  if (typeof value !== 'string' || !/^-?\d{1,10}(\.\d{1,2})?$/.test(value)) {
    throw quoteActionError(400, 'Enter a valid amount with at most two decimal places.');
  }
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return negative ? -cents : cents;
}
function billDecimal(cents) {
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}
// Create a new bill version with its own items and preserve the earlier versions.
async function createBillRevision(req, res) {
  const { billId } = req.params;
  const body = req.body ?? {};
  const validId = value => typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295;
  const types = ['additional_material', 'subfloor_repair', 'additional_labor', 'upgrade', 'discount', 'credit', 'other_charge'];
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!validId(billId) || !validId(body.bill_version_id) || !types.includes(body.item_type) ||
      !description || description.length > 1000 || !reason || reason.length > 4000 || body.confirmed !== 'true') {
    return res.status(400).json({ error: 'Select the current bill, enter the adjustment description and reason, and confirm the new version.' });
  }
  let connection;
  try {
    const magnitude = billCents(body.amount);
    if (magnitude <= 0n || magnitude > 999999999999n) {
      throw quoteActionError(400, 'Enter an adjustment amount greater than zero, up to 9,999,999,999.99.');
    }
    const adjustment = ['discount', 'credit'].includes(body.item_type) ? -magnitude : magnitude;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [bills] = await connection.execute(
      `SELECT bill_id, status FROM bills WHERE bill_id = ? FOR UPDATE`, [billId]
    );
    if (!bills.length) throw quoteActionError(404, 'Bill not found.');
    if (bills[0].status === 'paid') throw quoteActionError(409, 'A paid bill cannot be revised.');
    const [payments] = await connection.execute(
      `SELECT payment_id FROM payments WHERE bill_id = ? FOR UPDATE`, [billId]
    );
    if (payments.length) throw quoteActionError(409, 'This bill already has a payment and cannot be revised.');
    const [versions] = await connection.execute(
      `SELECT bill_version_id, version_number, total_amount FROM bill_versions
       WHERE bill_id = ? ORDER BY version_number DESC LIMIT 1 FOR UPDATE`, [billId]
    );
    const current = versions[0];
    if (!current || String(current.bill_version_id) !== body.bill_version_id) {
      throw quoteActionError(409, 'The bill changed. Reload it and check the charges before adjusting it.');
    }
    if (Number(current.version_number) >= 4294967295) throw quoteActionError(409, 'The maximum bill version number has been reached.');
    const [items] = await connection.execute(
      `SELECT line_amount FROM bill_items WHERE bill_version_id = ? ORDER BY bill_item_id FOR UPDATE`,
      [current.bill_version_id]
    );
    const oldTotal = billCents(String(current.total_amount));
    if (items.reduce((sum, item) => sum + billCents(String(item.line_amount)), 0n) !== oldTotal) {
      throw quoteActionError(409, 'The current bill items do not match its total. Check the bill before revising it.');
    }
    const newTotal = oldTotal + adjustment;
    if (newTotal < 0n || newTotal > 999999999999n) {
      throw quoteActionError(400, 'The revised total must be between 0.00 and 9,999,999,999.99.');
    }
    const nextNumber = Number(current.version_number) + 1;
    const [version] = await connection.execute(
      `INSERT INTO bill_versions (bill_id, version_number, created_at, total_amount)
       VALUES (?, ?, CURRENT_TIMESTAMP, ?)`, [billId, nextNumber, billDecimal(newTotal)]
    );
    await connection.execute(
      `INSERT INTO bill_items (bill_version_id, item_type, description, line_amount)
       SELECT ?, item_type, description, line_amount FROM bill_items
       WHERE bill_version_id = ? ORDER BY bill_item_id`, [version.insertId, current.bill_version_id]
    );
    await connection.execute(
      `INSERT INTO bill_items (bill_version_id, item_type, description, line_amount) VALUES (?, ?, ?, ?)`,
      [version.insertId, body.item_type, description, billDecimal(adjustment)]
    );
    const currency = cents => Number(billDecimal(cents)).toLocaleString('en-US', {
      style: 'currency', currency: 'USD'
    });
    const history = `${adjustment < 0n ? 'Subtracted' : 'Added'} ${currency(magnitude)} for ${body.item_type.replaceAll('_', ' ')}. The total changed from ${currency(oldTotal)} to ${currency(newTotal)}. ${reason}`;
    await connection.execute(
      `INSERT INTO bill_events (bill_version_id, event_type, actor_role, created_at, message)
       VALUES (?, 'revision', 'anna', CURRENT_TIMESTAMP, ?)`, [version.insertId, history]
    );
    // A revised bill is issued unpaid; previous disputes remain in its history.
    await connection.execute(`UPDATE bills SET status = 'unpaid' WHERE bill_id = ?`, [billId]);
    await connection.commit();
    return res.status(201).json({ bill_id: Number(billId), bill_version_id: version.insertId,
      version_number: nextNumber, total_amount: billDecimal(newTotal), status: 'unpaid',
      message: `Revised bill issued. Payment is due.` });
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    if (!error.httpStatus) console.error(error.message);
    return res.status(error.httpStatus || (error.code === 'ER_DUP_ENTRY' ? 409 : 500)).json({
      error: error.httpStatus ? error.message : 'Could not create the revision. Reload the bill and check the charges before retrying.'
    });
  } finally {
    if (connection) connection.release();
  }
}
app.post('/api/anna/bills/:billId/revisions', requireAnna, createBillRevision);

// Record a full settlement already received; this route does not move money.
async function recordBillPayment(req, res) {
  const { billId } = req.params;
  const body = req.body ?? {};
  const validId = value => typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295;
  const resolution = typeof body.resolution === 'string' ? body.resolution.trim() : '';
  if (!validId(billId) || !validId(body.bill_version_id) || body.confirmed !== 'true' || resolution.length > 4000) {
    return res.status(400).json({ error: 'Confirm payment for the current bill.' });
  }
  let connection;
  try {
    const amount = billCents(body.amount);
    if (amount < 0n || amount > 999999999999n) throw quoteActionError(400, 'Enter a valid payment amount from 0.00 to 9,999,999,999.99.');
    connection = await pool.getConnection();
    await connection.beginTransaction();
    // All bill mutations lock this row first, serializing payments and revisions.
    const [bills] = await connection.execute(`SELECT bill_id, status FROM bills WHERE bill_id = ? FOR UPDATE`, [billId]);
    if (!bills.length) throw quoteActionError(404, 'Bill not found.');
    const bill = bills[0];
    // Derive ownership and the saved method from the session, never a submitted client ID.
    if (!req.annaVerified) {
      const [owners] = await connection.execute(
        `SELECT c.payment_method_ref FROM bills b
         JOIN installation_orders o ON o.order_id = b.order_id
         JOIN project_requests pr ON pr.request_id = o.request_id
         JOIN clients c ON c.client_id = pr.client_id
         WHERE b.bill_id = ? AND c.client_id = ? FOR UPDATE`, [billId, req.quoteClientId]);
      if (!owners.length) throw quoteActionError(403, 'This bill belongs to another client.');
      const ref = owners[0].payment_method_ref;
      if (!demoCards.has(body.demo_card) || (demoCards.has(ref) && ref !== body.demo_card)) {
        throw quoteActionError(400, 'Choose your registered demo card.');
      }
      // Accounts created before demo cards existed can enroll on first payment.
      if (!demoCards.has(ref)) {
        await connection.execute('UPDATE clients SET payment_method_ref = ? WHERE client_id = ?',
          [body.demo_card, req.quoteClientId]);
      }
    }
    const [payments] = await connection.execute(
      `SELECT payment_id, bill_version_id, amount_paid FROM payments WHERE bill_id = ? FOR UPDATE`, [billId]
    );
    const [versions] = await connection.execute(
      `SELECT bill_version_id, version_number, total_amount FROM bill_versions
       WHERE bill_id = ? ORDER BY version_number DESC LIMIT 1 FOR UPDATE`, [billId]
    );
    const version = versions[0];
    if (!version || String(version.bill_version_id) !== body.bill_version_id) {
      throw quoteActionError(409, 'The bill changed. Reload it and check the total before recording payment.');
    }
    const total = billCents(String(version.total_amount));
    if (amount !== total) {
      throw quoteActionError(400, `This bill requires one full settlement of ${billDecimal(total)} USD. Partial payments and overpayments are not supported.`);
    }
    const previous = payments[0];
    if (previous) {
      if (bill.status === 'paid' && String(previous.bill_version_id) === body.bill_version_id &&
          billCents(String(previous.amount_paid)) === amount) {
        await connection.commit();
        return res.json({ payment_id: previous.payment_id, bill_version_id: version.bill_version_id,
          amount_paid: billDecimal(amount), status: 'paid', duplicate: true,
          message: 'This settlement is already recorded. No duplicate payment was created.' });
      }
      throw quoteActionError(409, 'A payment already exists for this bill. Review Payment Record before proceeding.');
    }
    if (bill.status === 'paid') throw quoteActionError(409, 'The bill is marked paid but has no payment record. Check the existing data before proceeding.');
    if (!['unpaid', 'disputed'].includes(bill.status)) throw quoteActionError(409, 'This bill cannot be settled in its current state.');
    if (req.annaVerified && bill.status === 'disputed' && !resolution) {
      throw quoteActionError(400, 'Describe how the dispute was resolved with the client before recording settlement.');
    }
    if (!req.annaVerified) {
      const message = (bill.status === 'disputed' ? 'Client accepted the disputed amount. ' : '') +
        `Simulated payment with ${demoCards.get(body.demo_card)}.`;
      await connection.execute(
        `INSERT INTO bill_events (bill_version_id, event_type, actor_role, created_at, message)
         VALUES (?, 'reply', 'client', CURRENT_TIMESTAMP, ?)`, [version.bill_version_id, message]);
    } else if (bill.status === 'disputed') {
      await connection.execute(
        `INSERT INTO bill_events (bill_version_id, event_type, actor_role, created_at, message)
         VALUES (?, 'reply', 'anna', CURRENT_TIMESTAMP, ?)`,
        [version.bill_version_id, `Dispute resolved. The client accepted the bill. ${resolution}`]
      );
    }
    const [payment] = await connection.execute(
      `INSERT INTO payments (bill_id, bill_version_id, paid_at, amount_paid)
       VALUES (?, ?, CURRENT_TIMESTAMP, ?)`, [billId, version.bill_version_id, billDecimal(amount)]
    );
    await connection.execute(`UPDATE bills SET status = 'paid' WHERE bill_id = ?`, [billId]);
    await connection.commit();
    return res.status(201).json({ payment_id: payment.insertId, bill_version_id: version.bill_version_id,
      amount_paid: billDecimal(amount), status: 'paid', duplicate: false,
      message: amount === 0n ? 'Zero balance settled. The bill is now paid; no funds were received.'
        : 'Full payment recorded. The bill is now paid.' });
  } catch (error) {
    if (connection) await connection.rollback().catch(e => console.error(e.message));
    if (!error.httpStatus) console.error(error.message);
    return res.status(error.httpStatus || (error.code === 'ER_DUP_ENTRY' ? 409 : 500)).json({
      error: error.httpStatus ? error.message : 'Could not record settlement. Reload the bill and check the payment before retrying.'
    });
  } finally {
    if (connection) connection.release();
  }
}
app.post('/api/bills/:billId/payments', requireClient, recordBillPayment);
app.post('/api/anna/bills/:billId/payments', requireAnna, recordBillPayment);

app.get('/api/anna/quotes/:quoteId/customer-state', requireAnna, auth.recordAccess('quote'), async (req, res) => {
  try {
    const quote = await ownedQuote(pool, req.params.quoteId, req.recordClientId);
    const state = await quoteDecisionState(pool, quote);
    return res.json({ ...state, can_respond: false });
  } catch (error) { return sendQuoteActionError(res, error); }
});
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Request failed:', error.code || error.name);
  res.status(error.status === 413 ? 413 : 500).json({ error: error.status === 413 ? 'The submitted form is too large.' : 'Could not complete the request.' });
});
// Start the local server only when launched directly. Tests import the app and supply their own server.
if (require.main === module) {
  Promise.all([
    pool.query('SELECT account_id FROM auth_accounts LIMIT 0'),
    pool.query('SELECT token_hash FROM auth_sessions LIMIT 0')
  ]).then(() => app.listen(3000, '127.0.0.1', () => {
    console.log('Server running at http://127.0.0.1:3000 — login required');
  })).catch(async error => {
    console.error('Startup failed. Check .env and run sql/auth-schema.sql in the existing database. Error:', error.code || error.name);
    await pool.end(); process.exitCode = 1;
  });
}
module.exports = { app, pool };
