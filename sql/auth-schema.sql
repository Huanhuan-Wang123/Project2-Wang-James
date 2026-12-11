-- Run in your EXISTING project database. Do not recreate the business tables.
CREATE TABLE IF NOT EXISTS auth_accounts (
  account_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  password_hash VARCHAR(255) CHARACTER SET ascii NOT NULL,
  role VARCHAR(12) NOT NULL,
  client_id INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id),
  UNIQUE KEY auth_username (username),
  UNIQUE KEY auth_client (client_id),
  CONSTRAINT auth_account_client_fk FOREIGN KEY (client_id) REFERENCES clients (client_id),
  CONSTRAINT auth_role_check CHECK ((role = 'anna' AND client_id IS NULL) OR (role = 'client' AND client_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Each session belongs to an account and has its own expiry and CSRF token.
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account_id INT UNSIGNED NOT NULL,
  csrf_token CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  PRIMARY KEY (token_hash),
  KEY auth_session_expiry (expires_at),
  CONSTRAINT auth_session_account_fk FOREIGN KEY (account_id) REFERENCES auth_accounts (account_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
