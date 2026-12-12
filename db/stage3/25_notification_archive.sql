\set ON_ERROR_STOP on
SET search_path = clinic, public;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS notifications_user_archive
    ON notifications(user_id, archived_at, created_at DESC);

COMMENT ON COLUMN notifications.archived_at IS
    'Момент перемещения уведомления в архив; NULL — активное уведомление';
