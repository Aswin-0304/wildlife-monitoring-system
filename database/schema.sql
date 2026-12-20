-- Reference schema. Spring Data JPA (ddl-auto=update) creates these tables automatically.
CREATE DATABASE IF NOT EXISTS wildlife;
USE wildlife;

CREATE TABLE IF NOT EXISTS cameras (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  camera_name VARCHAR(100) NOT NULL,
  location VARCHAR(255),
  status VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS detections (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  species VARCHAR(100) NOT NULL,
  confidence DOUBLE,
  location VARCHAR(255),
  detected_at DATETIME(6) NOT NULL,
  camera_id BIGINT
);

CREATE TABLE IF NOT EXISTS alerts (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  detection_id BIGINT,
  alert_type VARCHAR(255) NOT NULL,
  status VARCHAR(50),
  created_at DATETIME(6)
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
  locked_until TIMESTAMP(6)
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
  archived BOOLEAN
);

-- Global Admin Settings: a single row (id = 1), edited only by an Executive Admin.
CREATE TABLE IF NOT EXISTS admin_settings (
  id BIGINT PRIMARY KEY,
  organisation_name VARCHAR(120) NOT NULL,
  timezone VARCHAR(64) NOT NULL,
  language VARCHAR(16) NOT NULL,
  date_format VARCHAR(16) NOT NULL,
  time_format VARCHAR(8) NOT NULL,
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

CREATE TABLE IF NOT EXISTS revoked_jwts (
  token_id VARCHAR(36) PRIMARY KEY,
  expires_at TIMESTAMP(6) NOT NULL
);
