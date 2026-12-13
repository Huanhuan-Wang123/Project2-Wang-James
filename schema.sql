-- Project 2 schema for MySQL 8.0.16+.
-- Select an empty project database before running this file.
-- Monetary values are in USD. DATETIME values use one application-wide time zone.
-- payment_method_ref is an opaque payment reference, such as a demo payment token.
-- total_requested_area_sqft is derived with SUM(request_rooms.area_sqft).
-- Validate room and item minimum counts inside the transaction that creates their parent.
-- Enforce the five-photo limit with photo_slot (assign distinct slots 1 through 5).
-- Accept the quote and create the order and its items in one transaction.
-- Initialize order items from accepted material quote lines where available.
-- Require a material estimate for every requested room before saving or accepting a quote.
-- Issue bills only for completed orders. Insert revisions as new versions with their own line items.
-- On successful payment, validate the payable version and full amount and update bills.status in one transaction.

-- Client records and flooring catalog. Login tables are in sql/auth-schema.sql.
CREATE TABLE clients (
    client_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    address VARCHAR(255) NOT NULL,
    phone_number VARCHAR(32) NOT NULL,
    email VARCHAR(254) NOT NULL,
    payment_method_ref VARCHAR(180) NOT NULL,
    PRIMARY KEY (client_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE products (
    product_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_name VARCHAR(160) NOT NULL,
    flooring_type VARCHAR(70) NOT NULL,
    manufacturer VARCHAR(110) NOT NULL,
    material VARCHAR(110) NOT NULL,
    color VARCHAR(80) NOT NULL,
    unit_price DECIMAL(12,4) NOT NULL,
    pricing_unit VARCHAR(30) NOT NULL,
    product_dimensions VARCHAR(100),
    coverage_sqft_per_box DECIMAL(12,3),
    description TEXT,
    PRIMARY KEY (product_id),
    CHECK (unit_price >= 0),
    CHECK (coverage_sqft_per_box > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Requests, individual rooms, and photo slots. The room rows supply the area total.
CREATE TABLE project_requests (
    request_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    client_id INT UNSIGNED NOT NULL,
    service_address VARCHAR(255) NOT NULL,
    preferred_start_date DATE NOT NULL,
    preferred_end_date DATE,
    proposed_budget DECIMAL(12,2) NOT NULL,
    notes TEXT,
    PRIMARY KEY (request_id),
    FOREIGN KEY (client_id) REFERENCES clients (client_id),
    CHECK (preferred_end_date >= preferred_start_date),
    CHECK (proposed_budget >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE request_rooms (
    room_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    room_name VARCHAR(100) NOT NULL,
    length_ft DECIMAL(10,3),
    width_ft DECIMAL(10,3),
    area_sqft DECIMAL(12,3) NOT NULL,
    current_floor_type VARCHAR(80),
    removal_required BOOLEAN NOT NULL,
    installation_preference VARCHAR(100),
    PRIMARY KEY (room_id),
    UNIQUE (request_id, room_id),
    FOREIGN KEY (request_id) REFERENCES project_requests (request_id),
    FOREIGN KEY (product_id) REFERENCES products (product_id),
    CHECK ((length_ft IS NULL AND width_ft IS NULL) OR (length_ft IS NOT NULL AND width_ft IS NOT NULL AND length_ft > 0 AND width_ft > 0 AND area_sqft = ROUND(length_ft * width_ft, 3))),
    CHECK (area_sqft > 0),
    CHECK (removal_required IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE project_photos (
    photo_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id INT UNSIGNED NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    photo_slot TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (photo_id),
    UNIQUE (request_id, photo_slot),
    FOREIGN KEY (request_id) REFERENCES project_requests (request_id),
    CHECK (photo_slot BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Quote versions, line items, and negotiation history.
CREATE TABLE quotes (
    quote_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id INT UNSIGNED NOT NULL,
    quote_at DATETIME NOT NULL,
    estimated_material_cost DECIMAL(12,2) NOT NULL,
    estimated_labor_cost DECIMAL(12,2) NOT NULL,
    other_charges_or_discount DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_quoted_price DECIMAL(12,2) NOT NULL,
    proposed_start_date DATETIME NOT NULL,
    proposed_end_date DATETIME,
    note TEXT,
    accepted_at DATETIME,
    accepted_request_id INT UNSIGNED GENERATED ALWAYS AS (CASE WHEN accepted_at IS NOT NULL THEN request_id ELSE NULL END) STORED,
    PRIMARY KEY (quote_id),
    UNIQUE (request_id, quote_id),
    UNIQUE (accepted_request_id),
    FOREIGN KEY (request_id) REFERENCES project_requests (request_id),
    CHECK (estimated_material_cost >= 0 AND estimated_labor_cost >= 0 AND total_quoted_price >= 0),
    CHECK (total_quoted_price = estimated_material_cost + estimated_labor_cost + other_charges_or_discount),
    CHECK (proposed_end_date >= proposed_start_date),
    CHECK (accepted_at >= quote_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE quote_items (
    quote_item_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    quote_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED,
    room_id INT UNSIGNED NULL,
    item_type VARCHAR(24) NOT NULL,
    quantity DECIMAL(12,3),
    quantity_unit VARCHAR(30),
    unit_price DECIMAL(12,4),
    line_amount DECIMAL(12,2) NOT NULL,
    waste_percent DECIMAL(5,2),
    PRIMARY KEY (quote_item_id),
    FOREIGN KEY (quote_id) REFERENCES quotes (quote_id),
    FOREIGN KEY (product_id) REFERENCES products (product_id),
    FOREIGN KEY (room_id) REFERENCES request_rooms (room_id),
    CHECK (item_type IN ('material', 'removal', 'labor', 'underlayment', 'trim_baseboard', 'stairs', 'delivery', 'other_charge', 'discount')),
    CHECK (item_type <> 'material' OR (product_id IS NOT NULL AND quantity IS NOT NULL AND quantity_unit IS NOT NULL AND unit_price IS NOT NULL)),
    CHECK (quantity > 0 AND unit_price >= 0),
    CHECK (waste_percent IS NULL OR (item_type = 'material' AND waste_percent BETWEEN 0 AND 100)),
    CHECK ((item_type = 'discount' AND line_amount <= 0) OR (item_type <> 'discount' AND line_amount >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE negotiation_events (
    event_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id INT UNSIGNED NOT NULL,
    quote_id INT UNSIGNED,
    event_type VARCHAR(25) NOT NULL,
    actor_role VARCHAR(12) NOT NULL,
    created_date DATETIME NOT NULL,
    message TEXT,
    PRIMARY KEY (event_id),
    FOREIGN KEY (request_id) REFERENCES project_requests (request_id),
    FOREIGN KEY (request_id, quote_id) REFERENCES quotes (request_id, quote_id),
    CHECK (event_type IN ('counteroffer', 'reply', 'request_rejected', 'quote_rejected', 'request_canceled')),
    CHECK (actor_role IN ('client', 'anna')),
    CHECK (event_type <> 'request_rejected' OR (message IS NOT NULL AND CHAR_LENGTH(TRIM(message)) > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Accepted orders and per-room material estimates and usage.
CREATE TABLE installation_orders (
    order_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id INT UNSIGNED NOT NULL,
    accepted_quote_id INT UNSIGNED NOT NULL,
    create_date DATETIME NOT NULL,
    service_address VARCHAR(255) NOT NULL,
    agreed_price DECIMAL(12,2) NOT NULL,
    scheduled_start_at DATETIME NOT NULL,
    scheduled_end_at DATETIME,
    status VARCHAR(18) NOT NULL DEFAULT 'scheduled',
    actual_installation_date DATE,
    completed_date DATETIME,
    completion_note TEXT,
    PRIMARY KEY (order_id),
    UNIQUE (request_id),
    UNIQUE (accepted_quote_id),
    UNIQUE (request_id, order_id),
    FOREIGN KEY (request_id, accepted_quote_id) REFERENCES quotes (request_id, quote_id),
    CHECK (agreed_price >= 0),
    CHECK (scheduled_end_at >= scheduled_start_at),
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'canceled')),
    CHECK (status <> 'completed' OR completed_date IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE order_items (
    order_item_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    request_id INT UNSIGNED NOT NULL,
    room_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    estimated_quantity DECIMAL(12,3) NOT NULL,
    actual_quantity_used DECIMAL(12,3),
    quantity_unit VARCHAR(30) NOT NULL,
    installed_area_sqft DECIMAL(12,3),
    agreed_unit_price DECIMAL(12,4) NOT NULL,
    PRIMARY KEY (order_item_id),
    FOREIGN KEY (request_id, order_id) REFERENCES installation_orders (request_id, order_id),
    FOREIGN KEY (request_id, room_id) REFERENCES request_rooms (request_id, room_id),
    FOREIGN KEY (product_id) REFERENCES products (product_id),
    CHECK (estimated_quantity > 0 AND agreed_unit_price >= 0),
    CHECK (actual_quantity_used >= 0 AND installed_area_sqft >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One bill per order, with versioned items, dispute history, and a settlement record.
CREATE TABLE bills (
    bill_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    issued_at DATETIME NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'unpaid',
    PRIMARY KEY (bill_id),
    UNIQUE (order_id),
    FOREIGN KEY (order_id) REFERENCES installation_orders (order_id),
    CHECK (status IN ('unpaid', 'disputed', 'paid'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE bill_versions (
    bill_version_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    bill_id INT UNSIGNED NOT NULL,
    version_number INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL,
    total_amount DECIMAL(12,2) NOT NULL,
    PRIMARY KEY (bill_version_id),
    UNIQUE (bill_id, version_number),
    UNIQUE (bill_id, bill_version_id),
    FOREIGN KEY (bill_id) REFERENCES bills (bill_id),
    CHECK (version_number >= 1 AND total_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE bill_items (
    bill_item_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    bill_version_id INT UNSIGNED NOT NULL,
    item_type VARCHAR(24) NOT NULL,
    description TEXT,
    line_amount DECIMAL(12,2) NOT NULL,
    PRIMARY KEY (bill_item_id),
    FOREIGN KEY (bill_version_id) REFERENCES bill_versions (bill_version_id),
    CHECK (item_type IN ('base_charge', 'additional_material', 'subfloor_repair', 'additional_labor', 'upgrade', 'discount', 'credit', 'other_charge')),
    CHECK ((item_type IN ('discount', 'credit') AND line_amount <= 0) OR (item_type NOT IN ('discount', 'credit') AND line_amount >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE bill_events (
    bill_event_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    bill_version_id INT UNSIGNED NOT NULL,
    event_type VARCHAR(12) NOT NULL,
    actor_role VARCHAR(12) NOT NULL,
    created_at DATETIME NOT NULL,
    message TEXT NOT NULL,
    PRIMARY KEY (bill_event_id),
    FOREIGN KEY (bill_version_id) REFERENCES bill_versions (bill_version_id),
    CHECK (event_type IN ('dispute', 'reply', 'revision')),
    CHECK (actor_role IN ('client', 'anna')),
    CHECK (CHAR_LENGTH(TRIM(message)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE payments (
    payment_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    bill_id INT UNSIGNED NOT NULL,
    bill_version_id INT UNSIGNED NOT NULL,
    paid_at DATETIME NOT NULL,
    amount_paid DECIMAL(12,2) NOT NULL,
    PRIMARY KEY (payment_id),
    UNIQUE (bill_id),
    FOREIGN KEY (bill_id, bill_version_id) REFERENCES bill_versions (bill_id, bill_version_id),
    CHECK (amount_paid >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
