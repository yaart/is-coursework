\set ON_ERROR_STOP on
SET search_path = clinic, public;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'system';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link text;

CREATE INDEX IF NOT EXISTS notifications_user_created
    ON notifications(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION appointment_effects() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    info record;
    when_text text;
BEGIN
    IF NEW.care_action_id IS NOT NULL THEN
        UPDATE care_actions
           SET status = CASE
                   WHEN NEW.status IN ('cancelled', 'no_show') THEN 'assigned'
                   WHEN NEW.status = 'completed' THEN 'completed'
                   ELSE 'booked'
               END
         WHERE id = NEW.care_action_id;
    END IF;
    IF NEW.episode_id IS NOT NULL THEN
        UPDATE episodes SET last_activity_at = clock_timestamp() WHERE id = NEW.episode_id;
    END IF;

    SELECT p.user_id AS patient_user_id,
           p.full_name AS patient_name,
           d.user_id AS doctor_user_id,
           d.full_name AS doctor_name,
           s.name AS specialty_name,
           t.starts_at
      INTO info
      FROM patients p
      JOIN time_slots t ON t.id = NEW.slot_id
      JOIN doctor_schedules ds ON ds.id = t.schedule_id
      JOIN doctors d ON d.id = ds.doctor_id
      JOIN specialties s ON s.id = ds.specialty_id
     WHERE p.id = NEW.patient_id;

    when_text := to_char(info.starts_at AT TIME ZONE 'Europe/Moscow', 'DD.MM.YYYY, HH24:MI');

    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'held' THEN
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.patient_user_id, 'waitlist_offer', 'Предложен слот',
                    format('Освободился слот: %s, %s, %s. Подтвердите его в листе ожидания.',
                           info.specialty_name, info.doctor_name, when_text),
                    'waitlist');
        ELSE
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.patient_user_id, 'appointment', 'Запись на приём',
                    format('Вы записаны на приём: %s, %s, %s.',
                           info.specialty_name, info.doctor_name, when_text),
                    'appointments');
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.doctor_user_id, 'appointment_new', 'Новая запись',
                    format('Новая запись: %s, %s.', info.patient_name, when_text),
                    'dashboard');
        END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status = 'cancelled' THEN
            IF OLD.status = 'held' THEN
                INSERT INTO notifications(user_id, kind, title, message, link)
                VALUES (info.patient_user_id, 'waitlist_offer', 'Предложение закрыто',
                        format('Предложение слота больше не действует: %s, %s, %s.',
                               info.specialty_name, info.doctor_name, when_text),
                        'waitlist');
            ELSE
                INSERT INTO notifications(user_id, kind, title, message, link)
                VALUES (info.patient_user_id, 'appointment', 'Запись отменена',
                        format('Запись отменена: %s, %s, %s.',
                               info.specialty_name, info.doctor_name, when_text),
                        'appointments');
                INSERT INTO notifications(user_id, kind, title, message, link)
                VALUES (info.doctor_user_id, 'appointment_cancelled', 'Пациент отменил запись',
                        format('%s отменил(а) запись на %s.', info.patient_name, when_text),
                        'dashboard');
            END IF;
        ELSIF NEW.status = 'completed' THEN
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.patient_user_id, 'appointment', 'Приём завершён',
                    format('Приём завершён: %s, %s, %s. Заключение доступно в эпизоде.',
                           info.specialty_name, info.doctor_name, when_text),
                    'episodes');
        ELSIF NEW.status = 'no_show' THEN
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.patient_user_id, 'appointment', 'Отмечена неявка',
                    format('Отмечена неявка: %s, %s, %s.',
                           info.specialty_name, info.doctor_name, when_text),
                    'appointments');
        ELSIF NEW.status = 'planned' AND OLD.status = 'held' THEN
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.patient_user_id, 'appointment', 'Слот подтверждён',
                    format('Запись подтверждена: %s, %s, %s.',
                           info.specialty_name, info.doctor_name, when_text),
                    'appointments');
        ELSIF NEW.status = 'planned' THEN
            INSERT INTO notifications(user_id, kind, title, message, link)
            VALUES (info.patient_user_id, 'appointment', 'Запись изменена',
                    format('Запись перенесена: %s, %s, %s.',
                           info.specialty_name, info.doctor_name, when_text),
                    'appointments');
        END IF;
    END IF;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS appointment_effects ON appointments;
CREATE TRIGGER appointment_effects AFTER INSERT OR UPDATE ON appointments
    FOR EACH ROW EXECUTE FUNCTION appointment_effects();

UPDATE notifications n
   SET kind = CASE WHEN m.old_status = 'held' THEN 'waitlist_offer' ELSE 'appointment' END,
       title = CASE
           WHEN m.old_status = 'held' THEN 'Предложен слот'
           WHEN m.old_status = 'completed' THEN 'Приём завершён'
           WHEN m.old_status = 'cancelled' THEN 'Запись отменена'
           WHEN m.old_status = 'no_show' THEN 'Отмечена неявка'
           ELSE 'Запись на приём'
       END,
       link = CASE
           WHEN m.old_status = 'held' THEN 'waitlist'
           WHEN m.old_status = 'completed' THEN 'episodes'
           ELSE 'appointments'
       END,
       message = format(
           'Запись к %s (%s) на %s: %s.',
           d.full_name,
           s.name,
           to_char(t.starts_at AT TIME ZONE 'Europe/Moscow', 'DD.MM.YYYY, HH24:MI'),
           CASE m.old_status
               WHEN 'held' THEN 'слот предложен и ждёт подтверждения'
               WHEN 'completed' THEN 'приём завершён'
               WHEN 'cancelled' THEN 'запись отменена'
               WHEN 'no_show' THEN 'отмечена неявка'
               ELSE 'запись активна'
           END)
  FROM (
        SELECT id,
               (regexp_match(message, '^Appointment ([0-9]+): ([a-z_]+)$'))[1]::bigint AS appointment_id,
               (regexp_match(message, '^Appointment ([0-9]+): ([a-z_]+)$'))[2] AS old_status
          FROM notifications
         WHERE message ~ '^Appointment [0-9]+: '
       ) m
  JOIN appointments a ON a.id = m.appointment_id
  JOIN time_slots t ON t.id = a.slot_id
  JOIN doctor_schedules ds ON ds.id = t.schedule_id
  JOIN doctors d ON d.id = ds.doctor_id
  JOIN specialties s ON s.id = ds.specialty_id
 WHERE n.id = m.id;

UPDATE notifications
   SET kind = 'questionnaire',
       title = 'Заполнен опросник',
       link = 'questionnaires'
 WHERE message LIKE 'Пациент заполнил предварительный опросник%'
   AND (title IS NULL OR kind = 'system');

UPDATE notifications
   SET message = regexp_replace(message,
           '^Запись к (.*) \((.*)\) на (.*)$',
           'Запись: \1, \2, \3')
 WHERE message LIKE 'Запись к %';

UPDATE notifications SET message = regexp_replace(message,
    '^Вам предложен слот к (.*) \((.*)\) на (.*)\. Подтвердите его в листе ожидания\.$',
    'Освободился слот: \2, \1, \3. Подтвердите его в листе ожидания.')
 WHERE message LIKE 'Вам предложен слот к %';
UPDATE notifications SET message = regexp_replace(message,
    '^Вы записаны к (.*) \((.*)\) на (.*)\.$',
    'Вы записаны на приём: \2, \1, \3.')
 WHERE message LIKE 'Вы записаны к %';
UPDATE notifications SET message = regexp_replace(message,
    '^Предложение слота к (.*) на (.*) больше не действует\.$',
    'Предложение слота больше не действует: \1, \2.')
 WHERE message LIKE 'Предложение слота к %';
UPDATE notifications SET message = regexp_replace(message,
    '^Приём у (.*) \((.*)\) завершён\. Заключение доступно в эпизоде\.$',
    'Приём завершён: \2, \1. Заключение доступно в эпизоде.')
 WHERE message LIKE 'Приём у %';
UPDATE notifications SET message = regexp_replace(message,
    '^По записи к (.*) на (.*) отмечена неявка\.$',
    'Отмечена неявка: \1, \2.')
 WHERE message LIKE 'По записи к %';
UPDATE notifications SET message = regexp_replace(message,
    '^Вы подтвердили запись к (.*) \((.*)\) на (.*)\.$',
    'Запись подтверждена: \2, \1, \3.')
 WHERE message LIKE 'Вы подтвердили запись к %';
UPDATE notifications SET message = regexp_replace(message,
    '^Запись к (.*) перенесена на (.*)\.$',
    'Запись перенесена: \1, \2.')
 WHERE message LIKE 'Запись к % перенесена%';
