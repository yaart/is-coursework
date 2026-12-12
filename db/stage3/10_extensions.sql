\set ON_ERROR_STOP on
SET search_path = clinic, public;

ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS actor_user_id bigint;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS details text;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'audit_log_actor_user_id_fkey'
          AND conrelid = 'clinic.audit_log'::regclass
    ) THEN
        ALTER TABLE clinic.audit_log
            ADD CONSTRAINT audit_log_actor_user_id_fkey
            FOREIGN KEY (actor_user_id) REFERENCES clinic.users(id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS audit_actor_history
    ON audit_log(actor_user_id, created_at DESC);

ALTER TABLE questionnaires ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE questionnaires ADD COLUMN IF NOT EXISTS published_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE questions ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'text';
ALTER TABLE questions ADD COLUMN IF NOT EXISTS options jsonb;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS is_required boolean NOT NULL DEFAULT false;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS help_text text;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS depends_on_question_id bigint;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS depends_on_value text;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'questions_question_type_check'
          AND conrelid = 'clinic.questions'::regclass
    ) THEN
        ALTER TABLE clinic.questions
            ADD CONSTRAINT questions_question_type_check
            CHECK (question_type IN ('text', 'single_choice', 'multiple_choice', 'boolean', 'number'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'questions_options_check'
          AND conrelid = 'clinic.questions'::regclass
    ) THEN
        ALTER TABLE clinic.questions
            ADD CONSTRAINT questions_options_check
            CHECK (
                question_type NOT IN ('single_choice', 'multiple_choice')
                OR (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) >= 2)
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'questions_depends_fk'
          AND conrelid = 'clinic.questions'::regclass
    ) THEN
        ALTER TABLE clinic.questions
            ADD CONSTRAINT questions_depends_fk
            FOREIGN KEY (depends_on_question_id, questionnaire_id)
            REFERENCES clinic.questions(id, questionnaire_id)
            DEFERRABLE INITIALLY DEFERRED;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'questions_depends_not_self'
          AND conrelid = 'clinic.questions'::regclass
    ) THEN
        ALTER TABLE clinic.questions
            ADD CONSTRAINT questions_depends_not_self
            CHECK (depends_on_question_id IS NULL OR depends_on_question_id <> id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS waitlist_patient
    ON waitlist_entries(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS care_actions_target
    ON care_actions(target_specialty_id, status);

CREATE OR REPLACE VIEW appointment_details AS
SELECT
    a.id,
    a.patient_id,
    p.user_id                         AS patient_user_id,
    p.full_name                       AS patient_name,
    p.birth_date,
    p.oms_number,
    a.slot_id,
    t.schedule_id,
    t.starts_at,
    t.ends_at,
    ds.doctor_id,
    d.user_id                         AS doctor_user_id,
    d.full_name                       AS doctor_name,
    ds.specialty_id,
    s.name                            AS specialty_name,
    a.booking_type,
    a.status,
    a.episode_id,
    a.care_action_id,
    a.created_by_user_id,
    a.created_at,
    n.id                              AS medical_note_id,
    qs.id                             AS questionnaire_submission_id
FROM appointments a
JOIN patients p              ON p.id = a.patient_id
JOIN time_slots t            ON t.id = a.slot_id
JOIN doctor_schedules ds     ON ds.id = t.schedule_id
JOIN doctors d               ON d.id = ds.doctor_id
JOIN specialties s           ON s.id = ds.specialty_id
LEFT JOIN medical_notes n    ON n.appointment_id = a.id
LEFT JOIN questionnaire_submissions qs ON qs.appointment_id = a.id;

CREATE OR REPLACE VIEW patient_directory AS
SELECT p.id AS patient_id, p.user_id, p.full_name, p.birth_date, p.oms_number,
       u.login, u.is_blocked, u.created_at
FROM patients p
JOIN users u ON u.id = p.user_id;

CREATE OR REPLACE VIEW doctor_directory AS
SELECT d.id AS doctor_id, d.user_id, d.full_name, u.login, u.is_blocked, u.created_at,
       COALESCE(string_agg(DISTINCT s.name, ', ' ORDER BY s.name), '') AS specialty_names,
       COALESCE(string_agg(DISTINCT s.id::text, ',' ORDER BY s.id::text), '') AS specialty_ids
FROM doctors d
JOIN users u ON u.id = d.user_id
LEFT JOIN doctor_specialties ds ON ds.doctor_id = d.id
LEFT JOIN specialties s ON s.id = ds.specialty_id
GROUP BY d.id, d.user_id, d.full_name, u.login, u.is_blocked, u.created_at;

CREATE OR REPLACE VIEW care_action_details AS
SELECT c.id, c.episode_id, c.created_by_doctor_id, c.target_specialty_id,
       st.name AS target_specialty_name, c.kind, c.title, c.status,
       d.full_name AS created_by_doctor_name,
       e.patient_id, p.full_name AS patient_name
FROM care_actions c
JOIN doctors d ON d.id = c.created_by_doctor_id
JOIN episodes e ON e.id = c.episode_id
JOIN patients p ON p.id = e.patient_id
LEFT JOIN specialties st ON st.id = c.target_specialty_id;

CREATE OR REPLACE VIEW episode_details AS
SELECT e.id, e.patient_id, p.full_name AS patient_name, e.title, e.status,
       e.opened_at, e.last_activity_at,
       (SELECT count(*) FROM appointments a WHERE a.episode_id = e.id) AS appointment_count,
       (SELECT count(*) FROM care_actions c WHERE c.episode_id = e.id AND c.status IN ('assigned', 'booked')) AS open_action_count,
       (SELECT count(*) FROM appointments a WHERE a.episode_id = e.id AND a.status IN ('planned', 'held') AND a.ends_at > clock_timestamp()) AS future_appointment_count
FROM episodes e
JOIN patients p ON p.id = e.patient_id;

CREATE OR REPLACE VIEW waitlist_details AS
SELECT w.id, w.patient_id, p.full_name AS patient_name, w.specialty_id, s.name AS specialty_name,
       w.care_action_id, w.booking_type, w.preferred_from, w.preferred_until, w.status, w.created_at,
       CASE WHEN w.status = 'waiting' THEN (
           SELECT count(*) FROM waitlist_entries w2
           WHERE w2.status = 'waiting' AND w2.specialty_id = w.specialty_id
             AND (w2.created_at, w2.id) <= (w.created_at, w.id)
       ) END AS queue_position
FROM waitlist_entries w
JOIN patients p ON p.id = w.patient_id
JOIN specialties s ON s.id = w.specialty_id;

CREATE OR REPLACE VIEW hold_details AS
SELECT h.id AS hold_id, h.waitlist_entry_id, h.appointment_id, h.expires_at, h.status AS hold_status,
       a.patient_id, p.full_name AS patient_name, a.slot_id, a.status AS appointment_status,
       t.starts_at, t.ends_at, ds.doctor_id, d.full_name AS doctor_name,
       ds.specialty_id, s.name AS specialty_name
FROM slot_holds h
JOIN appointments a ON a.id = h.appointment_id
JOIN patients p ON p.id = a.patient_id
JOIN time_slots t ON t.id = a.slot_id
JOIN doctor_schedules ds ON ds.id = t.schedule_id
JOIN doctors d ON d.id = ds.doctor_id
JOIN specialties s ON s.id = ds.specialty_id;

CREATE OR REPLACE PROCEDURE mark_no_show(p_appointment bigint)
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(742031, 2);
    UPDATE appointments
       SET status = 'no_show'
     WHERE id = p_appointment AND status = 'planned';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Planned appointment not found';
    END IF;
END $$;
