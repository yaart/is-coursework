package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
public class EpisodeService {
    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final DbRoutines routines;
    private final AuditService audit;
    private final ObjectMapper objectMapper;

    public EpisodeService(JdbcTemplate jdbc, AccessService access, DbRoutines routines,
                          AuditService audit, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.access = access;
        this.routines = routines;
        this.audit = audit;
        this.objectMapper = objectMapper;
    }

    public List<Map<String, Object>> list(Long patientId, UserPrincipal user) {
        access.requireMedicalPatientAccess(patientId, user);
        return jdbc.queryForList("""
                SELECT id, patient_id AS "patientId", patient_name AS "patientName", title, status,
                       opened_at AS "openedAt", last_activity_at AS "lastActivityAt",
                       appointment_count AS "appointmentCount", open_action_count AS "openActionCount",
                       future_appointment_count AS "futureAppointmentCount"
                FROM clinic.episode_details
                WHERE patient_id = ?
                ORDER BY opened_at DESC
                """, patientId);
    }

    public Map<String, Object> get(Long episodeId, UserPrincipal user) {
        access.requireEpisodeAccess(episodeId, user);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, patient_id AS "patientId", patient_name AS "patientName", title, status,
                       opened_at AS "openedAt", last_activity_at AS "lastActivityAt",
                       appointment_count AS "appointmentCount", open_action_count AS "openActionCount",
                       future_appointment_count AS "futureAppointmentCount"
                FROM clinic.episode_details WHERE id = ?
                """, episodeId);
        if (rows.isEmpty()) throw ApiException.notFound("Эпизод не найден");
        return rows.get(0);
    }

    @Transactional
    public Map<String, Object> create(Requests.CreateEpisode request, UserPrincipal user) {
        access.requireDoctorId(user);
        access.requireMedicalPatientAccess(request.patientId(), user);
        Long id = jdbc.queryForObject("""
                INSERT INTO clinic.episodes(patient_id, title) VALUES (?, ?) RETURNING id
                """, Long.class, request.patientId(), request.title().trim());
        audit.log("CREATE", "episodes", id, "Создан эпизод заболевания");
        return get(id, user);
    }

    public JsonNode summary(Long episodeId, UserPrincipal user) {
        Map<String, Object> episode = get(episodeId, user);
        audit.log("READ", "episodes", episodeId, "Просмотр сводки эпизода");
        try {
            String json = routines.episodeSummary(episodeId);
            JsonNode node = objectMapper.readTree(json);
            return node;
        } catch (Exception ex) {
            throw new ApiException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR,
                    "Не удалось сформировать сводку эпизода", "SUMMARY_ERROR");
        }
    }

    @Transactional
    public Map<String, Object> setStatus(Long episodeId, String status, boolean confirmUnfinished, UserPrincipal user) {
        access.requireDoctorId(user);
        access.requireEpisodeAccess(episodeId, user);
        if (!List.of("active", "closed").contains(status)) {
            throw ApiException.badRequest("Неизвестный статус эпизода");
        }
        routines.setEpisodeStatus(episodeId, status, confirmUnfinished);
        audit.log("STATUS", "episodes", episodeId, "Статус эпизода: " + status);
        return get(episodeId, user);
    }

    public List<Map<String, Object>> actions(Long episodeId, UserPrincipal user) {
        access.requireEpisodeAccess(episodeId, user);
        return jdbc.queryForList("""
                SELECT id, episode_id AS "episodeId", created_by_doctor_id AS "createdByDoctorId",
                       target_specialty_id AS "targetSpecialtyId", target_specialty_name AS "targetSpecialtyName",
                       kind, title, status, created_by_doctor_name AS "createdByDoctorName",
                       patient_id AS "patientId", patient_name AS "patientName"
                FROM clinic.care_action_details
                WHERE episode_id = ?
                ORDER BY id DESC
                """, episodeId);
    }

    @Transactional
    public Map<String, Object> createAction(Long episodeId, Requests.CareAction request, UserPrincipal user) {
        Long doctorId = access.requireDoctorId(user);
        Long patientId = access.requireEpisodeAccess(episodeId, user);
        String kind = request.kind() == null ? "" : request.kind().trim();
        if (!List.of("referral", "followup", "study").contains(kind)) {
            throw ApiException.badRequest("Неизвестный вид назначения");
        }
        if (!"study".equals(kind) && request.targetSpecialtyId() == null) {
            throw ApiException.badRequest("Выберите специальность для консультации или повторного приёма");
        }
        if (request.targetSpecialtyId() != null) {
            Long exists = jdbc.queryForObject("SELECT count(*) FROM clinic.specialties WHERE id = ?",
                    Long.class, request.targetSpecialtyId());
            if (exists == null || exists == 0) throw ApiException.notFound("Специальность не найдена");
        }
        Long id = jdbc.queryForObject("""
                INSERT INTO clinic.care_actions(episode_id, created_by_doctor_id, target_specialty_id, kind, title)
                VALUES (?, ?, ?::bigint, ?, ?)
                RETURNING id
                """, Long.class, episodeId, doctorId, request.targetSpecialtyId(), kind, request.title().trim());
        jdbc.update("""
                INSERT INTO clinic.notifications(user_id, kind, title, message, link)
                SELECT p.user_id, 'care_action', 'Новое назначение', ?, 'episodes'
                FROM clinic.patients p WHERE p.id = ?
                """, "Вам назначено: " + request.title().trim() + ". Откройте эпизод, чтобы записаться.", patientId);
        audit.log("CREATE", "care_actions", id, "Создано назначение: " + request.title());
        return actions(episodeId, user).stream()
                .filter(a -> id.equals(access.asLong(a.get("id"))))
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("Назначение не найдено"));
    }

    @Transactional
    public Map<String, Object> cancelAction(Long actionId, UserPrincipal user) {
        Long doctorId = access.requireDoctorId(user);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, episode_id AS "episodeId", patient_id AS "patientId", status
                FROM clinic.care_action_details WHERE id = ?
                """, actionId);
        if (rows.isEmpty()) throw ApiException.notFound("Назначение не найдено");
        Map<String, Object> action = rows.get(0);
        access.requireMedicalPatientAccess(access.asLong(action.get("patientId")), user);
        if (!"assigned".equals(action.get("status"))) {
            throw ApiException.conflict("Отменить можно только неназначенное мероприятие");
        }
        Long active = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.appointments
                WHERE care_action_id = ? AND status IN ('held', 'planned', 'completed')
                """, Long.class, actionId);
        if (active != null && active > 0) {
            throw ApiException.conflict("Сначала отмените связанный приём");
        }
        jdbc.update("UPDATE clinic.care_actions SET status = 'cancelled' WHERE id = ?", actionId);
        audit.log("CANCEL", "care_actions", actionId, "Назначение отменено врачом " + doctorId);
        return Map.of("actionId", actionId, "status", "cancelled");
    }

    public List<Map<String, Object>> appointments(Long episodeId, UserPrincipal user) {
        access.requireEpisodeAccess(episodeId, user);
        return jdbc.queryForList("""
                SELECT id AS "appointmentId", patient_id AS "patientId", patient_name AS "patientName",
                       slot_id AS "slotId", starts_at AS "startsAt", ends_at AS "endsAt",
                       doctor_id AS "doctorId", doctor_name AS "doctorName",
                       specialty_name AS "specialtyName", booking_type AS "bookingType",
                       status, medical_note_id AS "medicalNoteId"
                FROM clinic.appointment_details
                WHERE episode_id = ?
                ORDER BY starts_at
                """, episodeId);
    }

    public List<Map<String, Object>> studyResults(Long episodeId, UserPrincipal user) {
        access.requireEpisodeAccess(episodeId, user);
        return jdbc.queryForList("""
                SELECT r.id, r.care_action_id AS "careActionId", r.result_text AS "resultText",
                       r.performed_at AS "performedAt", d.full_name AS "enteredBy"
                FROM clinic.study_results r
                JOIN clinic.care_actions c ON c.id = r.care_action_id
                JOIN clinic.doctors d ON d.id = r.entered_by_doctor_id
                WHERE c.episode_id = ?
                ORDER BY r.performed_at
                """, episodeId);
    }
}
