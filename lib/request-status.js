'use strict';

// Derive the request status from its history wherever project_requests is aliased as pr.
const requestStatus = `CASE
  WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.request_id = pr.request_id AND q.accepted_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM installation_orders o WHERE o.request_id = pr.request_id)
    THEN 'Accepted'
  ELSE COALESCE((
    SELECT CASE e.event_type WHEN 'request_canceled' THEN 'Canceled' ELSE 'Rejected' END
    FROM negotiation_events e
    WHERE e.request_id = pr.request_id AND e.event_type IN ('request_canceled', 'request_rejected')
    ORDER BY e.event_id DESC LIMIT 1
  ), 'Open')
END`;

// Lock the same request row as quote acceptance before reading the latest decision.
async function lockRequest(connection, requestId) {
  const [requests] = await connection.execute(
    'SELECT client_id FROM project_requests WHERE request_id = ? FOR UPDATE', [requestId]
  );
  if (!requests.length) return null;
  const [rows] = await connection.execute(
    `SELECT ${requestStatus} AS status FROM project_requests pr WHERE pr.request_id = ?`, [requestId]
  );
  return { clientId: requests[0].client_id, status: rows[0].status };
}

module.exports = { requestStatus, lockRequest };
