-- Fictional demonstration data. Import schema.sql, sql/auth-schema.sql and products.sql first.
-- Choose an EMPTY dedicated project2_demo_test or project2_demo_test_<digits> database.
-- This script never switches databases, deletes existing data, or creates login credentials.
-- Repeatable setup means importing into a fresh test database; reruns refuse existing clients.
-- @demo_t is captured once, so historical dates and boundary checks share one anchor.

DELIMITER $$
CREATE PROCEDURE project2_demo_seed()
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF DATABASE() IS NULL OR DATABASE() NOT REGEXP '^project2_demo_test(_[0-9]+)?$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Select a dedicated project2_demo_test database.';
  END IF;
  IF EXISTS (SELECT 1 FROM clients) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seed requires an empty client dataset; no existing data was changed.';
  END IF;
  IF (SELECT COUNT(*) FROM products WHERE product_id BETWEEN 2 AND 7) <> 6 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Import products.sql first.';
  END IF;
  SET @demo_t = NOW();
  START TRANSACTION;

  INSERT INTO clients (client_id, first_name, last_name, address, phone_number, email, payment_method_ref)
  VALUES
    (101, 'Maya', 'Alvarez', '101 Demo Lane, Raleigh, NC 27601', '555-0101', 'maya.alvarez@example.test', 'demo-visa'),
    (102, 'Noah', 'Bennett', '102 Demo Lane, Raleigh, NC 27601', '555-0102', 'noah.bennett@example.test', 'demo-visa'),
    (103, 'Priya', 'Chen', '103 Demo Lane, Raleigh, NC 27601', '555-0103', 'priya.chen@example.test', 'demo-visa'),
    (104, 'Lucas', 'Morgan', '104 Demo Lane, Raleigh, NC 27601', '555-0104', 'lucas.morgan@example.test', 'demo-visa'),
    (105, 'Sofia', 'Rivera', '105 Demo Lane, Raleigh, NC 27601', '555-0105', 'sofia.rivera@example.test', 'demo-visa'),
    (106, 'Ethan', 'Brooks', '106 Demo Lane, Raleigh, NC 27601', '555-0106', 'ethan.brooks@example.test', 'demo-visa'),
    (107, 'Grace', 'Patel', '107 Demo Lane, Raleigh, NC 27601', '555-0107', 'grace.patel@example.test', 'demo-visa');

  INSERT INTO project_requests (request_id, client_id, service_address, preferred_start_date, proposed_budget, notes)
  VALUES
    (201, 101, '101 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL 1 DAY)), 1600, 'Window shopper: accept this quote for Q2/Q3.'),
    (202, 101, '101 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL 1 DAY)), 4950, 'Window shopper request 2.'),
    (203, 101, '101 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL 1 DAY)), 2600, 'Window shopper request 3.'),
    (204, 102, '102 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -36 DAY)), 11850, 'Largest-project tie at 1200; aggregated material overrun 8.75%.'),
    (205, 102, '102 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -66 DAY)), 3825, 'Second promptly paid project.'),
    (206, 104, '104 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -56 DAY)), 2937.25, 'Historical unpaid bill; material overrun above 10%.'),
    (207, 104, '104 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -76 DAY)), 2438.75, 'Second historical unpaid bill.'),
    (208, 105, '105 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL 1 DAY)), 4768.5, 'Both rooms covered; live workflow demonstration.'),
    (209, 106, '106 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -46 DAY)), 10000, 'Tie at 1200 sq ft; exactly 24-hour payment.'),
    (210, 106, '106 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -51 DAY)), 1800, '25-hour payment excludes Ethan from excellent customers.'),
    (211, 106, '106 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL 1 DAY)), 8000, 'Complete with 1300 installed sq ft for Q1/Q5.'),
    (212, 107, '107 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -15 DAY)), 700, 'Pay bill 607 to demonstrate an overdue payment within the cure window.'),
    (213, 107, '107 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -16 DAY)), 700, 'Pay bill 607 to demonstrate an overdue payment within the cure window.'),
    (214, 107, '107 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -17 DAY)), 700, 'Pay bill 607 to demonstrate an overdue payment within the cure window.'),
    (215, 105, '105 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -12 DAY)), 600, 'Overrun 9 percent; bill age 6 days at seed anchor.'),
    (216, 105, '105 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -13 DAY)), 600, 'Overrun 10 percent; bill age 7 days at seed anchor.'),
    (217, 105, '105 Demo Lane, Raleigh, NC 27601', DATE(DATE_ADD(@demo_t, INTERVAL -14 DAY)), 600, 'Overrun 11 percent; bill age 8 days at seed anchor.');

  INSERT INTO request_rooms (room_id, request_id, product_id, room_name, length_ft, width_ft, area_sqft, current_floor_type, removal_required, installation_preference)
  VALUES
    (301, 201, 2, 'Foyer', NULL, NULL, 160, 'Carpet', 1, 'Standard installation'),
    (302, 202, 3, 'Living room', NULL, NULL, 400, 'Carpet', 1, 'Standard installation'),
    (303, 203, 6, 'Den', NULL, NULL, 300, 'Carpet', 1, 'Standard installation'),
    (304, 204, 3, 'Great room', NULL, NULL, 900, 'Carpet', 1, 'Standard installation'),
    (305, 204, 3, 'Dining area', NULL, NULL, 300, 'Carpet', 1, 'Standard installation'),
    (306, 205, 4, 'Guest bedroom', NULL, NULL, 400, 'Carpet', 1, 'Standard installation'),
    (307, 206, 5, 'Family room', NULL, NULL, 450, 'Carpet', 1, 'Standard installation'),
    (308, 207, 6, 'Kitchen', NULL, NULL, 300, 'Carpet', 1, 'Standard installation'),
    (309, 208, 7, 'Entry hall', NULL, NULL, 600, 'Carpet', 1, 'Standard installation'),
    (310, 208, 7, 'Mudroom', NULL, NULL, 150, 'Carpet', 1, 'Standard installation'),
    (311, 209, 4, 'Showroom', NULL, NULL, 1200, 'Carpet', 1, 'Standard installation'),
    (312, 210, 5, 'Office', NULL, NULL, 300, 'Carpet', 1, 'Standard installation'),
    (313, 211, 6, 'New showroom', NULL, NULL, 1300, 'Carpet', 1, 'Standard installation'),
    (314, 212, 6, 'Grace room 1', NULL, NULL, 100, 'Carpet', 1, 'Standard installation'),
    (315, 213, 6, 'Grace room 2', NULL, NULL, 100, 'Carpet', 1, 'Standard installation'),
    (316, 214, 6, 'Grace room 3', NULL, NULL, 100, 'Carpet', 1, 'Standard installation'),
    (317, 215, 7, 'Boundary room 1', NULL, NULL, 90, 'Carpet', 1, 'Standard installation'),
    (318, 216, 7, 'Boundary room 2', NULL, NULL, 90, 'Carpet', 1, 'Standard installation'),
    (319, 217, 7, 'Boundary room 3', NULL, NULL, 90, 'Carpet', 1, 'Standard installation');

  INSERT INTO quotes (quote_id, request_id, quote_at, estimated_material_cost, estimated_labor_cost, other_charges_or_discount, total_quoted_price, proposed_start_date, proposed_end_date, note, accepted_at)
  VALUES
    (401, 201, DATE_ADD(@demo_t, INTERVAL -3 DAY), 672.00, 928.00, 0, 1600.00, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'Window shopper: accept this quote for Q2/Q3.', NULL),
    (402, 202, DATE_ADD(@demo_t, INTERVAL -3 DAY), 3150.00, 1800.00, 0, 4950.00, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'Window shopper request 2.', NULL),
    (403, 203, DATE_ADD(@demo_t, INTERVAL -3 DAY), 1338.75, 1261.25, 0, 2600.00, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'Window shopper request 3.', NULL),
    (404, 204, DATE_ADD(@demo_t, INTERVAL -40 DAY), 9450.00, 2400.00, 0, 11850.00, DATE_ADD(@demo_t, INTERVAL -36 DAY), DATE_ADD(@demo_t, INTERVAL -31 DAY), 'Largest-project tie at 1200; aggregated material overrun 8.75%.', DATE_ADD(@demo_t, INTERVAL -38 DAY)),
    (405, 205, DATE_ADD(@demo_t, INTERVAL -70 DAY), 2625.00, 1200.00, 0, 3825.00, DATE_ADD(@demo_t, INTERVAL -66 DAY), DATE_ADD(@demo_t, INTERVAL -61 DAY), 'Second promptly paid project.', DATE_ADD(@demo_t, INTERVAL -68 DAY)),
    (406, 206, DATE_ADD(@demo_t, INTERVAL -60 DAY), 1535.63, 1401.62, 0, 2937.25, DATE_ADD(@demo_t, INTERVAL -56 DAY), DATE_ADD(@demo_t, INTERVAL -51 DAY), 'Historical unpaid bill; material overrun above 10%.', DATE_ADD(@demo_t, INTERVAL -58 DAY)),
    (407, 207, DATE_ADD(@demo_t, INTERVAL -80 DAY), 1338.75, 1100.00, 0, 2438.75, DATE_ADD(@demo_t, INTERVAL -76 DAY), DATE_ADD(@demo_t, INTERVAL -71 DAY), 'Second historical unpaid bill.', DATE_ADD(@demo_t, INTERVAL -78 DAY)),
    (408, 208, DATE_ADD(@demo_t, INTERVAL -3 DAY), 3110.63, 1657.87, 0, 4768.50, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'Both rooms covered; live workflow demonstration.', DATE_ADD(@demo_t, INTERVAL -2 DAY)),
    (409, 209, DATE_ADD(@demo_t, INTERVAL -50 DAY), 7875.00, 2125.00, 0, 10000.00, DATE_ADD(@demo_t, INTERVAL -46 DAY), DATE_ADD(@demo_t, INTERVAL -41 DAY), 'Tie at 1200 sq ft; exactly 24-hour payment.', DATE_ADD(@demo_t, INTERVAL -48 DAY)),
    (410, 210, DATE_ADD(@demo_t, INTERVAL -55 DAY), 1023.75, 776.25, 0, 1800.00, DATE_ADD(@demo_t, INTERVAL -51 DAY), DATE_ADD(@demo_t, INTERVAL -46 DAY), '25-hour payment excludes Ethan from excellent customers.', DATE_ADD(@demo_t, INTERVAL -53 DAY)),
    (411, 211, DATE_ADD(@demo_t, INTERVAL -3 DAY), 5801.25, 2198.75, 0, 8000.00, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'Complete with 1300 installed sq ft for Q1/Q5.', DATE_ADD(@demo_t, INTERVAL -2 DAY)),
    (412, 212, DATE_ADD(@demo_t, INTERVAL -19 DAY), 446.25, 253.75, 0, 700.00, DATE_ADD(@demo_t, INTERVAL -15 DAY), DATE_ADD(@demo_t, INTERVAL -10 DAY), 'Pay bill 607 to demonstrate an overdue payment within the cure window.', DATE_ADD(@demo_t, INTERVAL -17 DAY)),
    (413, 213, DATE_ADD(@demo_t, INTERVAL -20 DAY), 446.25, 253.75, 0, 700.00, DATE_ADD(@demo_t, INTERVAL -16 DAY), DATE_ADD(@demo_t, INTERVAL -11 DAY), 'Pay bill 607 to demonstrate an overdue payment within the cure window.', DATE_ADD(@demo_t, INTERVAL -18 DAY)),
    (414, 214, DATE_ADD(@demo_t, INTERVAL -21 DAY), 446.25, 253.75, 0, 700.00, DATE_ADD(@demo_t, INTERVAL -17 DAY), DATE_ADD(@demo_t, INTERVAL -12 DAY), 'Pay bill 607 to demonstrate an overdue payment within the cure window.', DATE_ADD(@demo_t, INTERVAL -19 DAY)),
    (415, 215, DATE_ADD(@demo_t, INTERVAL -16 DAY), 400.00, 200.00, 0, 600.00, DATE_ADD(@demo_t, INTERVAL -12 DAY), DATE_ADD(@demo_t, INTERVAL -7 DAY), 'Overrun 9 percent; bill age 6 days at seed anchor.', DATE_ADD(@demo_t, INTERVAL -14 DAY)),
    (416, 216, DATE_ADD(@demo_t, INTERVAL -17 DAY), 400.00, 200.00, 0, 600.00, DATE_ADD(@demo_t, INTERVAL -13 DAY), DATE_ADD(@demo_t, INTERVAL -8 DAY), 'Overrun 10 percent; bill age 7 days at seed anchor.', DATE_ADD(@demo_t, INTERVAL -15 DAY)),
    (417, 217, DATE_ADD(@demo_t, INTERVAL -18 DAY), 400.00, 200.00, 0, 600.00, DATE_ADD(@demo_t, INTERVAL -14 DAY), DATE_ADD(@demo_t, INTERVAL -9 DAY), 'Overrun 11 percent; bill age 8 days at seed anchor.', DATE_ADD(@demo_t, INTERVAL -16 DAY));

  INSERT INTO quote_items (quote_item_id, quote_id, product_id, room_id, item_type, quantity, quantity_unit, unit_price, line_amount, waste_percent)
  VALUES
    (1101, 401, 2, 301, 'material', 168, 'sqft', 4, 672.00, NULL),
    (1102, 401, NULL, NULL, 'labor', NULL, NULL, NULL, 928.00, NULL),
    (1103, 402, 3, 302, 'material', 420, 'sqft', 7.5, 3150.00, NULL),
    (1104, 402, NULL, NULL, 'labor', NULL, NULL, NULL, 1800.00, NULL),
    (1105, 403, 6, 303, 'material', 315, 'sqft', 4.25, 1338.75, NULL),
    (1106, 403, NULL, NULL, 'labor', NULL, NULL, NULL, 1261.25, NULL),
    (1107, 404, 3, 304, 'material', 945, 'sqft', 7.5, 7087.50, NULL),
    (1108, 404, 3, 305, 'material', 315, 'sqft', 7.5, 2362.50, NULL),
    (1109, 404, NULL, NULL, 'labor', NULL, NULL, NULL, 2400.00, NULL),
    (1110, 405, 4, 306, 'material', 420, 'sqft', 6.25, 2625.00, NULL),
    (1111, 405, NULL, NULL, 'labor', NULL, NULL, NULL, 1200.00, NULL),
    (1112, 406, 5, 307, 'material', 472.5, 'sqft', 3.25, 1535.63, NULL),
    (1113, 406, NULL, NULL, 'labor', NULL, NULL, NULL, 1401.62, NULL),
    (1114, 407, 6, 308, 'material', 315, 'sqft', 4.25, 1338.75, NULL),
    (1115, 407, NULL, NULL, 'labor', NULL, NULL, NULL, 1100.00, NULL),
    (1116, 408, 7, 309, 'material', 630, 'sqft', 3.95, 2488.50, NULL),
    (1117, 408, 7, 310, 'material', 157.5, 'sqft', 3.95, 622.13, NULL),
    (1118, 408, NULL, NULL, 'labor', NULL, NULL, NULL, 1657.87, NULL),
    (1119, 409, 4, 311, 'material', 1260, 'sqft', 6.25, 7875.00, NULL),
    (1120, 409, NULL, NULL, 'labor', NULL, NULL, NULL, 2125.00, NULL),
    (1121, 410, 5, 312, 'material', 315, 'sqft', 3.25, 1023.75, NULL),
    (1122, 410, NULL, NULL, 'labor', NULL, NULL, NULL, 776.25, NULL),
    (1123, 411, 6, 313, 'material', 1365, 'sqft', 4.25, 5801.25, NULL),
    (1124, 411, NULL, NULL, 'labor', NULL, NULL, NULL, 2198.75, NULL),
    (1125, 412, 6, 314, 'material', 105, 'sqft', 4.25, 446.25, NULL),
    (1126, 412, NULL, NULL, 'labor', NULL, NULL, NULL, 253.75, NULL),
    (1127, 413, 6, 315, 'material', 105, 'sqft', 4.25, 446.25, NULL),
    (1128, 413, NULL, NULL, 'labor', NULL, NULL, NULL, 253.75, NULL),
    (1129, 414, 6, 316, 'material', 105, 'sqft', 4.25, 446.25, NULL),
    (1130, 414, NULL, NULL, 'labor', NULL, NULL, NULL, 253.75, NULL),
    (1131, 415, 7, 317, 'material', 100, 'sqft', 4, 400.00, NULL),
    (1132, 415, NULL, NULL, 'labor', NULL, NULL, NULL, 200.00, NULL),
    (1133, 416, 7, 318, 'material', 100, 'sqft', 4, 400.00, NULL),
    (1134, 416, NULL, NULL, 'labor', NULL, NULL, NULL, 200.00, NULL),
    (1135, 417, 7, 319, 'material', 100, 'sqft', 4, 400.00, NULL),
    (1136, 417, NULL, NULL, 'labor', NULL, NULL, NULL, 200.00, NULL);

  INSERT INTO negotiation_events (event_id, request_id, quote_id, event_type, actor_role, created_date, message)
  VALUES
    (1001, 201, 401, 'reply', 'anna', DATE_ADD(@demo_t, INTERVAL -1 DAY), 'Quote available for review.'),
    (1002, 202, 402, 'reply', 'anna', DATE_ADD(@demo_t, INTERVAL -1 DAY), 'Quote available for review.'),
    (1003, 203, 403, 'reply', 'anna', DATE_ADD(@demo_t, INTERVAL -1 DAY), 'Quote available for review.');

  INSERT INTO installation_orders (order_id, request_id, accepted_quote_id, create_date, service_address, agreed_price, scheduled_start_at, scheduled_end_at, status, actual_installation_date, completed_date, completion_note)
  VALUES
    (501, 204, 404, DATE_ADD(@demo_t, INTERVAL -38 DAY), '102 Demo Lane, Raleigh, NC 27601', 11850.00, DATE_ADD(@demo_t, INTERVAL -36 DAY), DATE_ADD(@demo_t, INTERVAL -31 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -36 DAY)), DATE_ADD(@demo_t, INTERVAL -31 DAY), 'Historical demo installation'),
    (502, 205, 405, DATE_ADD(@demo_t, INTERVAL -68 DAY), '102 Demo Lane, Raleigh, NC 27601', 3825.00, DATE_ADD(@demo_t, INTERVAL -66 DAY), DATE_ADD(@demo_t, INTERVAL -61 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -66 DAY)), DATE_ADD(@demo_t, INTERVAL -61 DAY), 'Historical demo installation'),
    (503, 206, 406, DATE_ADD(@demo_t, INTERVAL -58 DAY), '104 Demo Lane, Raleigh, NC 27601', 2937.25, DATE_ADD(@demo_t, INTERVAL -56 DAY), DATE_ADD(@demo_t, INTERVAL -51 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -56 DAY)), DATE_ADD(@demo_t, INTERVAL -51 DAY), 'Historical demo installation'),
    (504, 207, 407, DATE_ADD(@demo_t, INTERVAL -78 DAY), '104 Demo Lane, Raleigh, NC 27601', 2438.75, DATE_ADD(@demo_t, INTERVAL -76 DAY), DATE_ADD(@demo_t, INTERVAL -71 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -76 DAY)), DATE_ADD(@demo_t, INTERVAL -71 DAY), 'Historical demo installation'),
    (505, 208, 408, DATE_ADD(@demo_t, INTERVAL -2 DAY), '105 Demo Lane, Raleigh, NC 27601', 4768.50, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'scheduled', NULL, NULL, NULL),
    (506, 209, 409, DATE_ADD(@demo_t, INTERVAL -48 DAY), '106 Demo Lane, Raleigh, NC 27601', 10000.00, DATE_ADD(@demo_t, INTERVAL -46 DAY), DATE_ADD(@demo_t, INTERVAL -41 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -46 DAY)), DATE_ADD(@demo_t, INTERVAL -41 DAY), 'Historical demo installation'),
    (507, 210, 410, DATE_ADD(@demo_t, INTERVAL -53 DAY), '106 Demo Lane, Raleigh, NC 27601', 1800.00, DATE_ADD(@demo_t, INTERVAL -51 DAY), DATE_ADD(@demo_t, INTERVAL -46 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -51 DAY)), DATE_ADD(@demo_t, INTERVAL -46 DAY), 'Historical demo installation'),
    (508, 211, 411, DATE_ADD(@demo_t, INTERVAL -2 DAY), '106 Demo Lane, Raleigh, NC 27601', 8000.00, DATE_ADD(@demo_t, INTERVAL 1 DAY), DATE_ADD(@demo_t, INTERVAL 2 DAY), 'scheduled', NULL, NULL, NULL),
    (509, 212, 412, DATE_ADD(@demo_t, INTERVAL -17 DAY), '107 Demo Lane, Raleigh, NC 27601', 700.00, DATE_ADD(@demo_t, INTERVAL -15 DAY), DATE_ADD(@demo_t, INTERVAL -10 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -15 DAY)), DATE_ADD(@demo_t, INTERVAL -10 DAY), 'Historical demo installation'),
    (510, 213, 413, DATE_ADD(@demo_t, INTERVAL -18 DAY), '107 Demo Lane, Raleigh, NC 27601', 700.00, DATE_ADD(@demo_t, INTERVAL -16 DAY), DATE_ADD(@demo_t, INTERVAL -11 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -16 DAY)), DATE_ADD(@demo_t, INTERVAL -11 DAY), 'Historical demo installation'),
    (511, 214, 414, DATE_ADD(@demo_t, INTERVAL -19 DAY), '107 Demo Lane, Raleigh, NC 27601', 700.00, DATE_ADD(@demo_t, INTERVAL -17 DAY), DATE_ADD(@demo_t, INTERVAL -12 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -17 DAY)), DATE_ADD(@demo_t, INTERVAL -12 DAY), 'Historical demo installation'),
    (512, 215, 415, DATE_ADD(@demo_t, INTERVAL -14 DAY), '105 Demo Lane, Raleigh, NC 27601', 600.00, DATE_ADD(@demo_t, INTERVAL -12 DAY), DATE_ADD(@demo_t, INTERVAL -7 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -12 DAY)), DATE_ADD(@demo_t, INTERVAL -7 DAY), 'Historical demo installation'),
    (513, 216, 416, DATE_ADD(@demo_t, INTERVAL -15 DAY), '105 Demo Lane, Raleigh, NC 27601', 600.00, DATE_ADD(@demo_t, INTERVAL -13 DAY), DATE_ADD(@demo_t, INTERVAL -8 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -13 DAY)), DATE_ADD(@demo_t, INTERVAL -8 DAY), 'Historical demo installation'),
    (514, 217, 417, DATE_ADD(@demo_t, INTERVAL -16 DAY), '105 Demo Lane, Raleigh, NC 27601', 600.00, DATE_ADD(@demo_t, INTERVAL -14 DAY), DATE_ADD(@demo_t, INTERVAL -9 DAY), 'completed', DATE(DATE_ADD(@demo_t, INTERVAL -14 DAY)), DATE_ADD(@demo_t, INTERVAL -9 DAY), 'Historical demo installation');

  INSERT INTO order_items (order_item_id, order_id, request_id, room_id, product_id, estimated_quantity, actual_quantity_used, quantity_unit, installed_area_sqft, agreed_unit_price)
  VALUES
    (901, 501, 204, 304, 3, 945, 1039.5, 'sqft', 900, 7.5),
    (902, 501, 204, 305, 3, 315, 330.75, 'sqft', 300, 7.5),
    (903, 502, 205, 306, 4, 420, 420, 'sqft', 400, 6.25),
    (904, 503, 206, 307, 5, 472.5, 520, 'sqft', 450, 3.25),
    (905, 504, 207, 308, 6, 315, 315, 'sqft', 300, 4.25),
    (906, 505, 208, 309, 7, 630, NULL, 'sqft', NULL, 3.95),
    (907, 505, 208, 310, 7, 157.5, NULL, 'sqft', NULL, 3.95),
    (908, 506, 209, 311, 4, 1260, 1260, 'sqft', 1200, 6.25),
    (909, 507, 210, 312, 5, 315, 315, 'sqft', 300, 3.25),
    (910, 508, 211, 313, 6, 1365, NULL, 'sqft', NULL, 4.25),
    (911, 509, 212, 314, 6, 105, 105, 'sqft', 100, 4.25),
    (912, 510, 213, 315, 6, 105, 105, 'sqft', 100, 4.25),
    (913, 511, 214, 316, 6, 105, 105, 'sqft', 100, 4.25),
    (914, 512, 215, 317, 7, 100, 109, 'sqft', 90, 4),
    (915, 513, 216, 318, 7, 100, 110, 'sqft', 90, 4),
    (916, 514, 217, 319, 7, 100, 111, 'sqft', 90, 4);

  INSERT INTO bills (bill_id, order_id, issued_at, status)
  VALUES
    (601, 501, DATE_ADD(@demo_t, INTERVAL -30 DAY), 'paid'),
    (602, 502, DATE_ADD(@demo_t, INTERVAL -60 DAY), 'paid'),
    (603, 503, DATE_ADD(@demo_t, INTERVAL -50 DAY), 'unpaid'),
    (604, 504, DATE_ADD(@demo_t, INTERVAL -70 DAY), 'unpaid'),
    (605, 506, DATE_ADD(@demo_t, INTERVAL -40 DAY), 'paid'),
    (606, 507, DATE_ADD(@demo_t, INTERVAL -45 DAY), 'paid'),
    (607, 509, DATE_ADD(@demo_t, INTERVAL -9 DAY), 'unpaid'),
    (608, 510, DATE_ADD(@demo_t, INTERVAL -10 DAY), 'unpaid'),
    (609, 511, DATE_ADD(@demo_t, INTERVAL -11 DAY), 'unpaid'),
    (610, 512, DATE_ADD(@demo_t, INTERVAL -6 DAY), 'unpaid'),
    (611, 513, DATE_ADD(@demo_t, INTERVAL -7 DAY), 'unpaid'),
    (612, 514, DATE_ADD(@demo_t, INTERVAL -8 DAY), 'unpaid');

  INSERT INTO bill_versions (bill_version_id, bill_id, version_number, created_at, total_amount)
  VALUES
    (701, 601, 1, DATE_ADD(@demo_t, INTERVAL -30 DAY), 11850.00),
    (702, 602, 1, DATE_ADD(@demo_t, INTERVAL -60 DAY), 3825.00),
    (703, 603, 1, DATE_ADD(@demo_t, INTERVAL -50 DAY), 2937.25),
    (704, 604, 1, DATE_ADD(@demo_t, INTERVAL -70 DAY), 2438.75),
    (705, 605, 1, DATE_ADD(@demo_t, INTERVAL -40 DAY), 10000.00),
    (706, 606, 1, DATE_ADD(@demo_t, INTERVAL -45 DAY), 1800.00),
    (707, 607, 1, DATE_ADD(@demo_t, INTERVAL -9 DAY), 700.00),
    (708, 608, 1, DATE_ADD(@demo_t, INTERVAL -10 DAY), 700.00),
    (709, 609, 1, DATE_ADD(@demo_t, INTERVAL -11 DAY), 700.00),
    (710, 610, 1, DATE_ADD(@demo_t, INTERVAL -6 DAY), 600.00),
    (711, 611, 1, DATE_ADD(@demo_t, INTERVAL -7 DAY), 600.00),
    (712, 612, 1, DATE_ADD(@demo_t, INTERVAL -8 DAY), 600.00);

  INSERT INTO bill_items (bill_version_id, item_type, description, line_amount)
  VALUES
    (701, 'base_charge', 'Materials and labor from quote 404', 11850.00),
    (702, 'base_charge', 'Materials and labor from quote 405', 3825.00),
    (703, 'base_charge', 'Materials and labor from quote 406', 2937.25),
    (704, 'base_charge', 'Materials and labor from quote 407', 2438.75),
    (705, 'base_charge', 'Materials and labor from quote 409', 10000.00),
    (706, 'base_charge', 'Materials and labor from quote 410', 1800.00),
    (707, 'base_charge', 'Materials and labor from quote 412', 700.00),
    (708, 'base_charge', 'Materials and labor from quote 413', 700.00),
    (709, 'base_charge', 'Materials and labor from quote 414', 700.00),
    (710, 'base_charge', 'Materials and labor from quote 415', 600.00),
    (711, 'base_charge', 'Materials and labor from quote 416', 600.00),
    (712, 'base_charge', 'Materials and labor from quote 417', 600.00);

  INSERT INTO payments (payment_id, bill_id, bill_version_id, paid_at, amount_paid)
  VALUES
    (801, 601, 701, DATE_ADD(DATE_ADD(@demo_t, INTERVAL -30 DAY), INTERVAL 6 HOUR), 11850.00),
    (802, 602, 702, DATE_ADD(DATE_ADD(@demo_t, INTERVAL -60 DAY), INTERVAL 9 HOUR), 3825.00),
    (805, 605, 705, DATE_ADD(DATE_ADD(@demo_t, INTERVAL -40 DAY), INTERVAL 24 HOUR), 10000.00),
    (806, 606, 706, DATE_ADD(DATE_ADD(@demo_t, INTERVAL -45 DAY), INTERVAL 25 HOUR), 1800.00);

  COMMIT;
END$$
DELIMITER ;

CALL project2_demo_seed();
DROP PROCEDURE project2_demo_seed;

SELECT DATABASE() AS seeded_database, @demo_t AS seed_anchor;

SELECT 'clients' AS check_name, COUNT(*) AS actual, 7 AS expected FROM clients;

SELECT 'project_requests' AS check_name, COUNT(*) AS actual, 17 AS expected FROM project_requests;

SELECT 'quotes' AS check_name, COUNT(*) AS actual, 17 AS expected FROM quotes;

SELECT 'installation_orders' AS check_name, COUNT(*) AS actual, 14 AS expected FROM installation_orders;

SELECT 'bills' AS check_name, COUNT(*) AS actual, 12 AS expected FROM bills;

SELECT 'payments' AS check_name, COUNT(*) AS actual, 4 AS expected FROM payments;
