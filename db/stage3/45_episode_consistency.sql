\set ON_ERROR_STOP on
SET search_path = clinic, public;

UPDATE episodes e SET status = 'active'
WHERE e.status = 'closed'
  AND EXISTS (
      SELECT 1 FROM appointments a
      WHERE a.episode_id = e.id
        AND a.status IN ('planned', 'held')
        AND a.ends_at > clock_timestamp()
  );
