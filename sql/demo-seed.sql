-- Reproducible fictional dashboard data for the local installation test.
-- Safety: this script refuses to run unless the selected database is project2_demo_test.
-- It removes and recreates only the rows with the fixed demo IDs below.
-- It does not create login accounts or store passwords.

USE project2_demo_test;

DROP PROCEDURE IF EXISTS project2_demo_seed;
DELIMITER $$
CREATE PROCEDURE project2_demo_seed()
BEGIN
  IF DATABASE() <> 'project2_demo_test' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Refusing to seed: select project2_demo_test first.';
  END IF;

  START TRANSACTION;

  -- Remove only this seed's dependency chain so the script can be rerun.
  DELETE FROM bill_events WHERE bill_version_id IN (701, 702, 703, 704);
  DELETE FROM payments WHERE payment_id IN (801, 802);
  DELETE FROM bill_items WHERE bill_version_id IN (701, 702, 703, 704);
  DELETE FROM bill_versions WHERE bill_version_id IN (701, 702, 703, 704);
  DELETE FROM bills WHERE bill_id IN (601, 602, 603, 604);
  DELETE FROM order_items WHERE order_item_id IN (901, 902, 903, 904, 905, 906);
  DELETE FROM installation_orders WHERE order_id IN (501, 502, 503, 504, 505);
  DELETE FROM negotiation_events WHERE event_id IN (1001, 1002, 1003);
  DELETE FROM quote_items WHERE quote_item_id IN (1101, 1102, 1103, 1104, 1105, 1106, 1107, 1108, 1109, 1110, 1111, 1112, 1113, 1114, 1115, 1116, 1117);
  DELETE FROM quotes WHERE quote_id IN (401, 402, 403, 404, 405, 406, 407, 408);
  DELETE FROM request_rooms WHERE room_id IN (301, 302, 303, 304, 305, 306, 307, 308, 309, 310);
  DELETE FROM project_photos WHERE photo_id IN (1201, 1202, 1203, 1204, 1205, 1206, 1207, 1208);
  DELETE FROM project_requests WHERE request_id IN (201, 202, 203, 204, 205, 206, 207, 208);
  DELETE FROM clients WHERE client_id IN (101, 102, 103, 104, 105);

  INSERT INTO clients
    (client_id, first_name, last_name, address, phone_number, email, payment_method_ref)
  VALUES
    (101, 'Maya', 'Alvarez', '101 Cedar Lane, Raleigh, NC 27601', '555-0101', 'maya.alvarez@example.test', 'demo-visa'),
    (102, 'Noah', 'Bennett', '202 Maple Street, Raleigh, NC 27602', '555-0102', 'noah.bennett@example.test', 'demo-mastercard'),
    (103, 'Priya', 'Chen', '303 Birch Avenue, Raleigh, NC 27603', '555-0103', 'priya.chen@example.test', 'demo-visa'),
    (104, 'Lucas', 'Morgan', '404 Pine Road, Raleigh, NC 27604', '555-0104', 'lucas.morgan@example.test', 'demo-visa'),
    (105, 'Sofia', 'Rivera', '505 Oak Court, Raleigh, NC 27605', '555-0105', 'sofia.rivera@example.test', 'demo-mastercard');

  -- Maya has three unaccepted requests: Window Shoppers.
  INSERT INTO project_requests
    (request_id, client_id, service_address, preferred_start_date, proposed_budget, notes)
  VALUES
    (201, 101, '101 Cedar Lane, Raleigh, NC 27601', '2026-12-20', 3200.00, 'Comparing options for the foyer.'),
    (202, 101, '101 Cedar Lane, Raleigh, NC 27601', '2027-01-10', 6400.00, 'Considering hardwood for the living room.'),
    (203, 101, '101 Cedar Lane, Raleigh, NC 27601', '2027-02-05', 4100.00, 'Exploring a durable floor for the den.'),
    (204, 102, '202 Maple Street, Raleigh, NC 27602', '2026-10-10', 12000.00, 'Large open-plan installation.'),
    (205, 102, '202 Maple Street, Raleigh, NC 27602', '2026-09-05', 4500.00, 'Guest bedroom refresh.'),
    (206, 104, '404 Pine Road, Raleigh, NC 27604', '2026-08-15', 3400.00, 'Replace worn laminate.'),
    (207, 104, '404 Pine Road, Raleigh, NC 27604', '2026-07-20', 3000.00, 'Waterproof flooring for the kitchen.'),
    (208, 105, '505 Oak Court, Raleigh, NC 27605', '2026-12-20', 5000.00, 'Scheduled demonstration project.');

  INSERT INTO request_rooms
    (room_id, request_id, product_id, room_name, length_ft, width_ft, area_sqft, current_floor_type, removal_required, installation_preference)
  VALUES
    (301, 201, 2, 'Foyer', 16, 10, 160, 'Carpet', 1, 'Quiet installation'),
    (302, 202, 3, 'Living room', 25, 16, 400, 'Carpet', 1, 'Natural finish'),
    (303, 203, 6, 'Den', 20, 15, 300, 'Vinyl', 1, 'Water resistant'),
    (304, 204, 3, 'Great room', 30, 30, 900, 'Carpet', 1, 'Wide plank look'),
    (305, 204, 3, 'Dining area', 20, 15, 300, 'Tile', 1, 'Continuous flooring'),
    (306, 205, 4, 'Guest bedroom', 20, 20, 400, 'Carpet', 1, 'Warm wood tone'),
    (307, 206, 5, 'Family room', 30, 15, 450, 'Laminate', 1, 'Low maintenance'),
    (308, 207, 6, 'Kitchen', 20, 15, 300, 'Vinyl', 1, 'Waterproof'),
    (309, 208, 7, 'Entry hall', 30, 20, 600, 'Tile', 1, 'Slip resistant'),
    (310, 208, 7, 'Mudroom', 15, 10, 150, 'Vinyl', 1, 'Easy cleaning');

  INSERT INTO quotes
    (quote_id, request_id, quote_at, estimated_material_cost, estimated_labor_cost, other_charges_or_discount, total_quoted_price, proposed_start_date, proposed_end_date, note, accepted_at)
  VALUES
    (401, 201, '2026-12-01 09:00:00', 700.00, 900.00, 0.00, 1600.00, '2026-12-20 09:00:00', '2026-12-20 17:00:00', 'Preliminary foyer estimate.', NULL),
    (402, 202, '2026-12-02 09:00:00', 3150.00, 1800.00, 0.00, 4950.00, '2027-01-10 09:00:00', '2027-01-12 17:00:00', 'Preliminary hardwood estimate.', NULL),
    (403, 203, '2026-12-03 09:00:00', 1400.00, 1200.00, 0.00, 2600.00, '2027-02-05 09:00:00', '2027-02-06 17:00:00', 'Preliminary den estimate.', NULL),
    (404, 204, '2026-10-01 09:00:00', 9450.00, 2400.00, 0.00, 11850.00, '2026-10-10 09:00:00', '2026-10-15 17:00:00', 'Large open-plan project.', '2026-11-05 10:00:00'),
    (405, 205, '2026-08-20 09:00:00', 2625.00, 1200.00, 0.00, 3825.00, '2026-09-05 09:00:00', '2026-09-06 17:00:00', 'Guest bedroom project.', '2026-10-14 11:00:00'),
    (406, 206, '2026-08-01 09:00:00', 1537.25, 1400.00, 0.00, 2937.25, '2026-08-15 09:00:00', '2026-08-17 17:00:00', 'Family room project.', '2026-08-10 11:00:00'),
    (407, 207, '2026-07-01 09:00:00', 1338.75, 1100.00, 0.00, 2438.75, '2026-07-20 09:00:00', '2026-07-22 17:00:00', 'Kitchen project.', '2026-07-10 11:00:00'),
    (408, 208, '2026-12-04 09:00:00', 2968.50, 1800.00, 0.00, 4768.50, '2026-12-20 09:00:00', '2026-12-22 17:00:00', 'Scheduled demonstration project.', '2026-12-05 11:00:00');

  INSERT INTO quote_items
    (quote_item_id, quote_id, product_id, room_id, item_type, quantity, quantity_unit, unit_price, line_amount, waste_percent)
  VALUES
    (1101, 401, 2, 301, 'material', 168.000, 'sqft', 4.0000, 672.00, 5.00),
    (1102, 401, NULL, NULL, 'labor', NULL, NULL, NULL, 928.00, NULL),
    (1103, 402, 3, 302, 'material', 420.000, 'sqft', 7.5000, 3150.00, 5.00),
    (1104, 402, NULL, NULL, 'labor', NULL, NULL, NULL, 1800.00, NULL),
    (1105, 403, 6, 303, 'material', 315.000, 'sqft', 4.2500, 1338.75, 5.00),
    (1106, 403, NULL, NULL, 'labor', NULL, NULL, NULL, 1261.25, NULL),
    (1107, 404, 3, 304, 'material', 945.000, 'sqft', 7.5000, 7087.50, 5.00),
    (1108, 404, 3, 305, 'material', 315.000, 'sqft', 7.5000, 2362.50, 5.00),
    (1109, 404, NULL, NULL, 'labor', NULL, NULL, NULL, 2400.00, NULL),
    (1110, 405, 4, 306, 'material', 420.000, 'sqft', 6.2500, 2625.00, 5.00),
    (1111, 405, NULL, NULL, 'labor', NULL, NULL, NULL, 1200.00, NULL),
    (1112, 406, 5, 307, 'material', 472.500, 'sqft', 3.2500, 1537.25, 5.00),
    (1113, 406, NULL, NULL, 'labor', NULL, NULL, NULL, 1400.00, NULL),
    (1114, 407, 6, 308, 'material', 315.000, 'sqft', 4.2500, 1338.75, 5.00),
    (1115, 407, NULL, NULL, 'labor', NULL, NULL, NULL, 1100.00, NULL),
    (1116, 408, 7, 309, 'material', 630.000, 'sqft', 3.9500, 2488.50, 5.00),
    (1117, 408, NULL, NULL, 'labor', NULL, NULL, NULL, 2280.00, NULL);

  INSERT INTO negotiation_events
    (event_id, request_id, quote_id, event_type, actor_role, created_date, message)
  VALUES
    (1001, 201, 401, 'counteroffer', 'client', '2026-12-02 12:00:00', 'Could you provide a lower-cost option?'),
    (1002, 202, 402, 'reply', 'anna', '2026-12-03 12:00:00', 'The preliminary estimate is still available for review.'),
    (1003, 203, 403, 'counteroffer', 'client', '2026-12-04 12:00:00', 'Please compare laminate and vinyl options.');

  INSERT INTO installation_orders
    (order_id, request_id, accepted_quote_id, create_date, service_address, agreed_price, scheduled_start_at, scheduled_end_at, status, actual_installation_date, completed_date, completion_note)
  VALUES
    (501, 204, 404, '2026-11-05 10:00:00', '2026 Maple Street, Raleigh, NC 27602', 11850.00, '2026-10-10 09:00:00', '2026-10-15 17:00:00', 'completed', '2026-10-10', '2026-10-15 16:00:00', 'Completed with a 10 percent material overrun for the great room.'),
    (502, 205, 405, '2026-10-14 11:00:00', '2026 Maple Street, Raleigh, NC 27602', 3825.00, '2026-09-05 09:00:00', '2026-09-06 17:00:00', 'completed', '2026-09-05', '2026-09-06 15:00:00', 'Completed on schedule.'),
    (503, 206, 406, '2026-08-10 11:00:00', '404 Pine Road, Raleigh, NC 27604', 2937.25, '2026-08-15 09:00:00', '2026-08-17 17:00:00', 'completed', '2026-08-15', '2026-08-17 15:00:00', 'Completed; payment remains outstanding.'),
    (504, 207, 407, '2026-07-10 11:00:00', '404 Pine Road, Raleigh, NC 27604', 2438.75, '2026-07-20 09:00:00', '2026-07-22 17:00:00', 'completed', '2026-07-20', '2026-07-22 15:00:00', 'Completed; payment remains outstanding.'),
    (505, 208, 408, '2026-12-05 11:00:00', '505 Oak Court, Raleigh, NC 27605', 4768.50, '2026-12-20 09:00:00', '2026-12-22 17:00:00', 'scheduled', NULL, NULL, NULL);

  INSERT INTO order_items
    (order_item_id, order_id, request_id, room_id, product_id, estimated_quantity, actual_quantity_used, quantity_unit, installed_area_sqft, agreed_unit_price)
  VALUES
    (901, 501, 204, 304, 3, 945.000, 1039.500, 'sqft', 900.000, 7.5000),
    (902, 501, 204, 305, 3, 315.000, 330.750, 'sqft', 300.000, 7.5000),
    (903, 502, 205, 306, 4, 420.000, 420.000, 'sqft', 400.000, 6.2500),
    (904, 503, 206, 307, 5, 472.500, 520.000, 'sqft', 450.000, 3.2500),
    (905, 504, 207, 308, 6, 315.000, 315.000, 'sqft', 300.000, 4.2500),
    (906, 505, 208, 309, 7, 630.000, NULL, 'sqft', NULL, 3.9500);

  INSERT INTO bills (bill_id, order_id, issued_at, status)
  VALUES
    (601, 501, '2026-10-16 09:00:00', 'paid'),
    (602, 502, '2026-09-07 09:00:00', 'paid'),
    (603, 503, '2026-08-18 09:00:00', 'unpaid'),
    (604, 504, '2026-07-23 09:00:00', 'unpaid');

  INSERT INTO bill_versions
    (bill_version_id, bill_id, version_number, created_at, total_amount)
  VALUES
    (701, 601, 1, '2026-10-16 09:00:00', 11850.00),
    (702, 602, 1, '2026-09-07 09:00:00', 3825.00),
    (703, 603, 1, '2026-08-18 09:00:00', 2937.25),
    (704, 604, 1, '2026-07-23 09:00:00', 2438.75);

  INSERT INTO bill_items (bill_version_id, item_type, description, line_amount)
  VALUES
    (701, 'base_charge', 'Materials and labor from quote #404.', 11850.00),
    (702, 'base_charge', 'Materials and labor from quote #405.', 3825.00),
    (703, 'base_charge', 'Materials and labor from quote #406.', 2937.25),
    (704, 'base_charge', 'Materials and labor from quote #407.', 2438.75);

  INSERT INTO payments (payment_id, bill_id, bill_version_id, paid_at, amount_paid)
  VALUES
    (801, 601, 701, '2026-10-16 15:00:00', 11850.00),
    (802, 602, 702, '2026-09-07 18:00:00', 3825.00);

  COMMIT;
END$$
DELIMITER ;

CALL project2_demo_seed();
DROP PROCEDURE project2_demo_seed;

-- Compact verification output for the guide and for repeatable smoke checks.
SELECT 'seeded database' AS check_name, DATABASE() AS value;
SELECT 'clients' AS check_name, COUNT(*) AS value FROM clients WHERE client_id BETWEEN 101 AND 105;
SELECT 'requests' AS check_name, COUNT(*) AS value FROM project_requests WHERE request_id BETWEEN 201 AND 208;
SELECT 'quotes' AS check_name, COUNT(*) AS value FROM quotes WHERE quote_id BETWEEN 401 AND 408;
SELECT 'orders' AS check_name, COUNT(*) AS value FROM installation_orders WHERE order_id BETWEEN 501 AND 505;
SELECT 'bills' AS check_name, COUNT(*) AS value FROM bills WHERE bill_id BETWEEN 601 AND 604;
SELECT 'payments' AS check_name, COUNT(*) AS value FROM payments WHERE payment_id BETWEEN 801 AND 802;
