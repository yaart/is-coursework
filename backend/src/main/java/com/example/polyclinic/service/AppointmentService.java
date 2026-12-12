package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class AppointmentService {
    private static final String DETAILS_SELECT = """
            SELECT id AS "appointmentId", patient_id AS "patientId", patient_user_id AS "patientUserId",
                   patient_name AS "patientName", birth_date AS "birthDate", oms_number AS "omsNumber",
                   slot_id AS "slotId", starts_at AS "startsAt", ends_at AS "endsAt",
                   doctor_id AS "doctorId", doctor_user_id AS "doctorUserId", doctor_name AS "doctorName",
                   specialty_id AS "specialtyId", specialty_name AS "specialtyName",
                   booking_type AS "bookingType", status, episode_id AS "episodeId",
                   care_action_id AS "careActionId", created_by_user_id AS "createdByUserId",
                   created_at AS "createdAt", medical_note_id AS "medicalNoteId",
                   questionnaire_submission_id AS "questionnaireSubmissionId"
            FROM clinic.appointment_details
            """;

    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final DbRoutines routines;
    private final AuditService audit;
    private final CatalogService catalog;
    private final WaitlistService waitlist;

    public AppointmentService(JdbcTemplate jdbc, AccessService access, DbRoutines routines,
                              AuditService audit, CatalogService catalog, WaitlistService waitlist) {
        this.jdbc = jdbc;
        this.access = access;
        this.routines = routines;
        this.audit = audit;
        this.catalog = catalog;
        this.waitlist = waitlist;
    }

    public Map<String, Object> details(Long appointmentId) {
        List<Map<String, Object>> rows = jdbc.queryForList(DETAILS_SELECT + " WHERE id = ?", appointmentId);
        if (rows.isEmpty()) throw ApiException.notFound("Запись не найдена");
        return rows.get(0);
    }

    public Map<String, Object> get(Long appointmentId, UserPrincipal user) {
        Map<String, Object> appointment = details(appointmentId);
        access.requireAppointmentAccess(appointment, user);
        audit.log("READ", "appointments", appointmentId, "Просмотр записи на приём");
        return appointment;
    }

    public List<Map<String, Object>> list(UserPrincipal user, OffsetDateTime from, OffsetDateTime to,
                                          String status, Long patientId, Long doctorId) {
        StringBuilder sql = new StringBuilder(DETAILS_SELECT).append(" WHERE 1 = 1");
        List<Object> args = new ArrayList<>();

        if (user.isPatient()) {
            sql.append(" AND patient_id = ?");
            args.add(user.getPatientId());
        } else if (user.isDoctor()) {
            sql.append(" AND doctor_id = ?");
            args.add(user.getDoctorId());
        } else {
            if (patientId != null) {
                sql.append(" AND patient_id = ?");
                args.add(patientId);
            }
            if (doctorId != null) {
                sql.append(" AND doctor_id = ?");
                args.add(doctorId);
            }
        }
        if (from != null) {
            sql.append(" AND starts_at >= ?");
            args.add(from);
        }
        if (to != null) {
            sql.append(" AND starts_at < ?");
            args.add(to);
        }
        if (status != null && !status.isBlank()) {
            sql.append(" AND status = ?");
            args.add(status);
        }
        sql.append(" ORDER BY starts_at DESC LIMIT 500");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    @Transactional
    public Map<String, Object> book(Requests.BookAppointment request, UserPrincipal user) {
        String type = catalog.normalizeType(request.bookingType());
        Long patientId = resolvePatient(request.patientId(), user);
        List<Map<String, Object>> slots = jdbc.queryForList("""
                SELECT t.id AS "slotId", ds.doctor_id AS "doctorId", ds.specialty_id AS "specialtyId",
                       t.starts_at AS "startsAt", s.name AS "specialtyName", s.self_booking_allowed AS "selfAllowed"
                FROM clinic.time_slots t
                JOIN clinic.doctor_schedules ds ON ds.id = t.schedule_id
                JOIN clinic.specialties s ON s.id = ds.specialty_id
                WHERE t.id = ?
                """, request.slotId());
        if (slots.isEmpty()) throw ApiException.notFound("Слот не найден");
        Map<String, Object> slot = slots.get(0);
        if ("self".equals(type) && !Boolean.TRUE.equals(slot.get("selfAllowed"))) {
            throw ApiException.badRequest("Для этой специальности требуется направление");
        }
        if (!"self".equals(type)) {
            if (request.careActionId() == null) {
                throw ApiException.badRequest("Выберите направление или назначение повторного приёма");
            }
            Long matches = jdbc.queryForObject("""
                    SELECT count(*) FROM clinic.care_action_details
                    WHERE id = ? AND patient_id = ? AND kind = ? AND status = 'assigned'
                      AND target_specialty_id = ?
                    """, Long.class, request.careActionId(), patientId, type, slot.get("specialtyId"));
            if (matches == null || matches == 0) {
                throw ApiException.badRequest("Направление не подходит пациенту или специальности");
            }
        } else if (request.careActionId() != null) {
            throw ApiException.badRequest("Для самостоятельной записи направление не указывается");
        }
        Long appointmentId;
        try {
            appointmentId = routines.bookAppointment(patientId, request.slotId(), type, user.getUserId(),
                    request.careActionId(), false);
        } catch (org.springframework.dao.DataAccessException ex) {
            throw ex;
        }
        audit.log("CREATE", "appointments", appointmentId, "Запись на приём, тип " + type);
        return details(appointmentId);
    }

    @Transactional
    public Map<String, Object> cancel(Long appointmentId, UserPrincipal user) {
        Map<String, Object> appointment = details(appointmentId);
        access.requireAppointmentAccess(appointment, user);
        if (!"planned".equals(appointment.get("status"))) {
            throw ApiException.conflict("Отменить можно только запланированный приём");
        }
        Long slotId = access.asLong(appointment.get("slotId"));
        routines.cancelAppointment(appointmentId);
        audit.log("CANCEL", "appointments", appointmentId, "Отмена записи");
        AfterCommit.run(() -> waitlist.offerFreedSlot(slotId, user.getUserId()));
        return details(appointmentId);
    }

    @Transactional
    public Map<String, Object> move(Long appointmentId, Requests.MoveAppointment request, UserPrincipal user) {
        Map<String, Object> appointment = details(appointmentId);
        access.requireAppointmentAccess(appointment, user);
        if (!"planned".equals(appointment.get("status"))) {
            throw ApiException.conflict("Перенести можно только запланированный приём");
        }
        Long oldSlotId = access.asLong(appointment.get("slotId"));
        Long newAppointmentId = routines.moveAppointment(appointmentId, request.slotId(), user.getUserId());
        audit.log("MOVE", "appointments", newAppointmentId, "Перенос с записи " + appointmentId);
        AfterCommit.run(() -> waitlist.offerFreedSlot(oldSlotId, user.getUserId()));
        return details(newAppointmentId);
    }

    @Transactional
    public Map<String, Object> complete(Long appointmentId, Requests.CompleteAppointment request, UserPrincipal user) {
        Map<String, Object> appointment = details(appointmentId);
        access.requireAppointmentDoctor(appointment, user);
        if (!"planned".equals(appointment.get("status"))) {
            throw ApiException.conflict("Завершить можно только запланированный приём");
        }
        Long patientId = access.asLong(appointment.get("patientId"));
        String bookingType = String.valueOf(appointment.get("bookingType"));
        Long appointmentEpisodeId = access.asLong(appointment.get("episodeId"));
        Long episodeId;
        if ("self".equals(bookingType)) {
            if (request.episodeId() != null) {
                episodeId = requireOpenEpisode(request.episodeId(), patientId);
            } else if (appointmentEpisodeId != null) {
                episodeId = requireOpenEpisode(appointmentEpisodeId, patientId);
            } else {
                episodeId = jdbc.queryForObject("""
                        INSERT INTO clinic.episodes(patient_id, title)
                        VALUES (?, ?)
                        RETURNING id
                        """, Long.class, patientId, "Эпизод от " + java.time.LocalDate.now());
                audit.log("CREATE", "episodes", episodeId, "Эпизод создан при завершении приёма");
            }
        } else {
            Long careActionId = access.asLong(appointment.get("careActionId"));
            if (careActionId == null) {
                throw ApiException.conflict("У записи нет связанного направления или назначения");
            }
            Long linkedEpisodeId = jdbc.queryForObject("""
                    SELECT episode_id FROM clinic.care_actions WHERE id = ?
                    """, Long.class, careActionId);
            if (linkedEpisodeId == null) {
                throw ApiException.conflict("Направление не связано с эпизодом");
            }
            if (appointmentEpisodeId != null && !appointmentEpisodeId.equals(linkedEpisodeId)) {
                throw ApiException.conflict("Запись не согласована с эпизодом направления");
            }
            if (request.episodeId() != null && !request.episodeId().equals(linkedEpisodeId)) {
                throw ApiException.badRequest(
                        "Для записи по направлению или повторному приёму эпизод задаётся назначением");
            }
            episodeId = requireOpenEpisode(linkedEpisodeId, patientId);
        }
        routines.completeAppointment(appointmentId, episodeId, user.getDoctorId(),
                request.complaints(), request.examination(), request.diagnosis(), request.recommendations());
        audit.log("COMPLETE", "appointments", appointmentId, "Приём завершён");
        return details(appointmentId);
    }

    private Long requireOpenEpisode(Long episodeId, Long patientId) {
        List<Map<String, Object>> episodes = jdbc.queryForList("""
                SELECT id, patient_id, status FROM clinic.episodes WHERE id = ?
                """, episodeId);
        if (episodes.isEmpty()) throw ApiException.notFound("Эпизод не найден");
        if (!patientId.equals(access.asLong(episodes.get(0).get("patient_id")))) {
            throw ApiException.badRequest("Эпизод относится к другому пациенту");
        }
        if ("closed".equals(episodes.get(0).get("status"))) {
            throw ApiException.badRequest("Нельзя завершить приём в закрытом эпизоде");
        }
        return episodeId;
    }

    @Transactional
    public Map<String, Object> noShow(Long appointmentId, UserPrincipal user) {
        Map<String, Object> appointment = details(appointmentId);
        if (user.isDoctor()) {
            access.requireAppointmentDoctor(appointment, user);
        } else {
            access.requireStaff(user);
        }
        if (!"planned".equals(appointment.get("status"))) {
            throw ApiException.conflict("Отметить неявку можно только для запланированного приёма");
        }
        routines.markNoShow(appointmentId);
        audit.log("NO_SHOW", "appointments", appointmentId, "Отмечена неявка");
        return details(appointmentId);
    }

    public Map<String, Object> notes(Long appointmentId, UserPrincipal user) {
        Map<String, Object> appointment = details(appointmentId);
        access.requireMedicalAppointmentAccess(appointment, user);
        List<Map<String, Object>> notes = jdbc.queryForList("""
                SELECT n.id, n.complaints, n.examination, n.diagnosis, n.recommendations,
                       n.author_doctor_id AS "authorDoctorId", d.full_name AS "authorName",
                       a.id AS "appointmentId"
                FROM clinic.medical_notes n
                JOIN clinic.doctors d ON d.id = n.author_doctor_id
                JOIN clinic.appointments a ON a.id = n.appointment_id
                WHERE n.appointment_id = ?
                """, appointmentId);
        for (Map<String, Object> note : notes) {
            note.put("addenda", jdbc.queryForList("""
                    SELECT x.id, x.content, x.created_at AS "createdAt", d.full_name AS "authorName"
                    FROM clinic.note_addenda x
                    JOIN clinic.doctors d ON d.id = x.doctor_id
                    WHERE x.medical_note_id = ?
                    ORDER BY x.created_at
                    """, note.get("id")));
        }
        audit.log("READ", "medical_notes", access.asLong(appointment.get("medicalNoteId")),
                "Просмотр медицинской записи приёма " + appointmentId);
        return Map.of("appointment", appointment, "notes", notes);
    }

    @Transactional
    public Map<String, Object> addAddendum(Long noteId, Requests.Addendum request, UserPrincipal user) {
        Long doctorId = access.requireDoctorId(user);
        List<Map<String, Object>> notes = jdbc.queryForList("""
                SELECT n.id, n.appointment_id, d.doctor_id AS "appointmentDoctorId"
                FROM clinic.medical_notes n
                JOIN clinic.appointments a ON a.id = n.appointment_id
                JOIN clinic.time_slots t ON t.id = a.slot_id
                JOIN clinic.doctor_schedules d ON d.id = t.schedule_id
                WHERE n.id = ?
                """, noteId);
        if (notes.isEmpty()) throw ApiException.notFound("Медицинская запись не найдена");
        Map<String, Object> note = notes.get(0);
        if (!doctorId.equals(access.asLong(note.get("appointmentDoctorId")))) {
            throw ApiException.forbidden("Дополнение может добавить только автор приёма");
        }
        jdbc.update("""
                INSERT INTO clinic.note_addenda(medical_note_id, doctor_id, content)
                VALUES (?, ?, ?)
                """, noteId, doctorId, request.content().trim());
        audit.log("CREATE", "note_addenda", noteId, "Добавлено дополнение к медицинской записи");
        return Map.of("noteId", noteId, "message", "Дополнение добавлено");
    }

    @Transactional
    public Map<String, Object> addStudyResult(Requests.StudyResult request, UserPrincipal user) {
        Long doctorId = access.requireDoctorId(user);
        List<Map<String, Object>> actions = jdbc.queryForList("""
                SELECT id, episode_id AS "episodeId", patient_id AS "patientId", kind, status
                FROM clinic.care_action_details WHERE id = ?
                """, request.careActionId());
        if (actions.isEmpty()) throw ApiException.notFound("Назначение не найдено");
        Map<String, Object> action = actions.get(0);
        if (!"study".equals(action.get("kind"))) {
            throw ApiException.badRequest("Результат можно внести только для исследования");
        }
        access.requireMedicalPatientAccess(access.asLong(action.get("patientId")), user);
        if (!List.of("assigned", "booked").contains(String.valueOf(action.get("status")))) {
            throw ApiException.conflict("Исследование уже завершено или отменено");
        }
        jdbc.update("""
                INSERT INTO clinic.study_results(care_action_id, entered_by_doctor_id, result_text)
                VALUES (?, ?, ?)
                """, request.careActionId(), doctorId, request.resultText().trim());
        jdbc.update("UPDATE clinic.care_actions SET status = 'completed' WHERE id = ?", request.careActionId());
        audit.log("CREATE", "study_results", request.careActionId(), "Внесён результат исследования");
        return Map.of("careActionId", request.careActionId(), "message", "Результат исследования сохранён");
    }

    private Long resolvePatient(Long requestedPatientId, UserPrincipal user) {
        if (user.isPatient()) {
            if (requestedPatientId != null && !requestedPatientId.equals(user.getPatientId())) {
                throw ApiException.forbidden("Можно записывать только себя");
            }
            return user.getPatientId();
        }
        if (requestedPatientId == null) {
            throw ApiException.badRequest("Выберите пациента");
        }
        access.requirePatientAccess(requestedPatientId, user);
        return requestedPatientId;
    }
}
