\set ON_ERROR_STOP on
BEGIN;
\ir 10_extensions.sql
\ir 15_notifications.sql
\ir 25_notification_archive.sql
\ir 30_password_policy.sql
\ir 20_demo_passwords.sql
\ir 45_episode_consistency.sql
COMMIT;
