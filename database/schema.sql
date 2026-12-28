-- Reference schema. Spring Data JPA (ddl-auto=update) creates these tables automatically.
CREATE DATABASE IF NOT EXISTS wildlife;
USE wildlife;

CREATE TABLE IF NOT EXISTS cameras (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  camera_name VARCHAR(100) NOT NULL,
  location VARCHAR(255),
  status VARCHAR(50),
  forest_id VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS detections (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  species VARCHAR(100) NOT NULL,
  confidence DOUBLE,
  location VARCHAR(255),
  detected_at DATETIME(6) NOT NULL,
  camera_id BIGINT,
  forest_id VARCHAR(64)                    -- empty: shown to the Executive Admin only
);

CREATE TABLE IF NOT EXISTS alerts (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  detection_id BIGINT,
  alert_type VARCHAR(255) NOT NULL,
  status VARCHAR(50),
  created_at DATETIME(6),
  forest_id VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  full_name VARCHAR(120),
  phone VARCHAR(32),
  user_role VARCHAR(32) NOT NULL,          -- SUPER_ADMIN, EXECUTIVE_ADMIN, FOREST_ADMIN or RANGER
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  last_sign_in_at TIMESTAMP(6),
  session_version INT,
  failed_sign_ins INT,
  locked_until TIMESTAMP(6),
  password_reset_requested_at TIMESTAMP(6)
);

CREATE TABLE IF NOT EXISTS user_forests (
  user_id BIGINT NOT NULL,
  forest_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, forest_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id BIGINT NOT NULL,
  permission VARCHAR(32) NOT NULL,         -- VERIFY_DETECTIONS, FLAG_NODES, MANAGE_REPAIRS or SITE_SETTINGS
  PRIMARY KEY (user_id, permission),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS audit_entries (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  at TIMESTAMP(6) NOT NULL,
  actor VARCHAR(64) NOT NULL,
  actor_role VARCHAR(32),
  action VARCHAR(48) NOT NULL,
  target VARCHAR(64),
  target_role VARCHAR(32),
  details VARCHAR(1000),
  maker_comment VARCHAR(500),
  result VARCHAR(16) NOT NULL,
  forests VARCHAR(400),
  archived BOOLEAN,
  INDEX ix_audit_at (at)
);

-- Global Admin Settings: a single row (id = 1), edited only by an Executive Admin.
CREATE TABLE IF NOT EXISTS admin_settings (
  id BIGINT PRIMARY KEY,
  timezone VARCHAR(64) NOT NULL,
  language VARCHAR(16) NOT NULL,
  date_format VARCHAR(16) NOT NULL,
  time_format VARCHAR(8) NOT NULL,
  ranger_title VARCHAR(40),
  forest_admin_title VARCHAR(40),
  new_alert_notifications BOOLEAN NOT NULL,
  critical_alerts_only BOOLEAN NOT NULL,
  event_retention_days INT NOT NULL,
  alert_retention_days INT NOT NULL,
  repair_retention_days INT NOT NULL,
  audit_retention_days INT NOT NULL,
  automatic_archiving BOOLEAN NOT NULL,
  session_timeout_minutes INT NOT NULL,
  max_login_attempts INT NOT NULL,
  lockout_minutes INT NOT NULL,
  updated_at TIMESTAMP(6),
  updated_by VARCHAR(64)
);

-- The Ranger role's own name in one forest.
CREATE TABLE IF NOT EXISTS forest_role_names (
  forest_id VARCHAR(64) PRIMARY KEY,
  ranger_title VARCHAR(40) NOT NULL,
  updated_at TIMESTAMP(6),
  updated_by VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS forests (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  region VARCHAR(120),
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  updated_by VARCHAR(64)
);

-- The forest each base station belongs to.
CREATE TABLE IF NOT EXISTS station_placements (
  station_id VARCHAR(64) PRIMARY KEY,
  forest_id VARCHAR(64) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  updated_by VARCHAR(64)
);

-- Device lifecycle; the key is "stationId/deviceId", or "new/deviceId" while a device waits for a place.
CREATE TABLE IF NOT EXISTS device_records (
  device_key VARCHAR(140) PRIMARY KEY,
  device_id VARCHAR(64) NOT NULL,
  station_id VARCHAR(64) NOT NULL,
  site_forest VARCHAR(64) NOT NULL,
  forest_id VARCHAR(64),
  product VARCHAR(16),
  registry VARCHAR(16) NOT NULL,           -- new, active, blocked, removed or replaced
  replaced_by VARCHAR(64),
  updated_at TIMESTAMP(6) NOT NULL,
  updated_by VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS detection_reviews (
  detection_id VARCHAR(140) PRIMARY KEY,
  station_id VARCHAR(64) NOT NULL,
  forest_id VARCHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL,             -- confirmed or corrected
  species VARCHAR(80) NOT NULL,
  original_species VARCHAR(80),
  reviewed_by VARCHAR(64) NOT NULL,
  reviewed_at TIMESTAMP(6) NOT NULL
);

CREATE TABLE IF NOT EXISTS revoked_jwts (
  token_id VARCHAR(36) PRIMARY KEY,
  expires_at TIMESTAMP(6) NOT NULL
);
