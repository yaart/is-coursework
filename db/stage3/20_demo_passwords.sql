\set ON_ERROR_STOP on
SET search_path = clinic, public;

UPDATE users
   SET password_hash = '$2a$10$jkfSYe2uYkgkm9/kTT7PU.ZhSJcgCsoVtDhRNvN.HbclyeHsqGkHq'
 WHERE password_hash = 'DEMO_ONLY_NOT_A_VALID_PASSWORD_HASH';

UPDATE users u
   SET display_name = d.full_name
  FROM doctors d
 WHERE d.user_id = u.id AND u.display_name IS NULL;
