\set ON_ERROR_STOP on
SET search_path = clinic, public;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;

UPDATE users SET must_change_password = false WHERE must_change_password IS NULL;
