package com.example.polyclinic.service;

import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

@Service
public class CatalogService {
    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final DbRoutines routines;

    public CatalogService(JdbcTemplate jdbc, AccessService access, DbRoutines routines) {
        this.jdbc = jdbc;
        this.access = access;
        this.routines = routines;
    }

    public List<Map<String, Object>> specialties() {
        return jdbc.queryForList("""
                SELECT id, name, self_booking_allowed AS "selfBookingAllowed"
                FROM clinic.specialties
                ORDER BY name
                """);
    }

    public List<Map<String, Object>> doctors(Long specialtyId) {
        return jdbc.queryForList("""
                SELECT d.id AS "doctorId", d.user_id AS "userId", d.full_name AS "fullName", u.login,
                       COALESCE(string_agg(DISTINCT s.name, ', ' ORDER BY s.name), '') AS "specialtyNames",
                       COALESCE(string_agg(DISTINCT s.id::text, ',' ORDER BY s.id::text), '') AS "specialtyIds"
                FROM clinic.doctors d
                JOIN clinic.users u ON u.id = d.user_id
                LEFT JOIN clinic.doctor_specialties ds ON ds.doctor_id = d.id
                LEFT JOIN clinic.specialties s ON s.id = ds.specialty_id
                WHERE (?::bigint IS NULL OR EXISTS (
                    SELECT 1 FROM clinic.doctor_specialties ds2
                    WHERE ds2.doctor_id = d.id AND ds2.specialty_id = ?
                ))
                GROUP BY d.id, d.user_id, d.full_name, u.login
                ORDER BY d.full_name
                """, specialtyId, specialtyId);
    }

    public Map<String, Object> doctor(Long doctorId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT doctor_id AS "doctorId", user_id AS "userId", full_name AS "fullName", login,
                       specialty_names AS "specialtyNames", specialty_ids AS "specialtyIds"
                FROM clinic.doctor_directory
                WHERE doctor_id = ?
                """, doctorId);
        if (rows.isEmpty()) throw ApiException.notFound("Врач не найден");
        return rows.get(0);
    }

    public List<Map<String, Object>> availableSlots(Long specialtyId, Long doctorId, String bookingType,
                                                     OffsetDateTime from, OffsetDateTime until,
                                                     Long careActionId, Long requestedPatientId, UserPrincipal user) {
        if (specialtyId == null) throw ApiException.badRequest("Выберите специальность");
        String type = normalizeType(bookingType);
        Long patientId = resolvePatient(requestedPatientId, user);
        OffsetDateTime start = from == null ? OffsetDateTime.now() : from;
        OffsetDateTime end = until == null ? start.plusDays(30) : until;
        if (!end.isAfter(start)) throw ApiException.badRequest("Некорректный период поиска слотов");
        if ("self".equals(type) && careActionId != null) {
            throw ApiException.badRequest("Для самостоятельной записи направление не указывается");
        }
        if (!"self".equals(type) && careActionId == null) {
            throw ApiException.badRequest("Для записи по направлению выберите назначение");
        }
        return jdbc.queryForList("""
                SELECT s.slot_id AS "slotId", s.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       s.starts_at AS "startsAt", s.ends_at AS "endsAt"
                FROM clinic.available_slots(?, ?, ?, ?, ?, ?::bigint) s
                JOIN clinic.doctors d ON d.id = s.doctor_id
                WHERE (?::bigint IS NULL OR s.doctor_id = ?)
                ORDER BY s.starts_at, s.doctor_id
                """, patientId, specialtyId, type, start, end, careActionId, doctorId, doctorId);
    }

    public List<Map<String, Object>> careActions(Long patientId, String kind, Long specialtyId, UserPrincipal user) {
        access.requirePatientAccess(patientId, user);
        String k = kind == null || kind.isBlank() ? null : kind.trim();
        return jdbc.queryForList("""
                SELECT c.id AS "actionId", c.episode_id AS "episodeId", c.kind, c.title, c.status,
                       c.target_specialty_id AS "targetSpecialtyId", c.target_specialty_name AS "targetSpecialtyName",
                       e.title AS "episodeTitle", e.status AS "episodeStatus"
                FROM clinic.care_action_details c
                JOIN clinic.episodes e ON e.id = c.episode_id
                WHERE c.patient_id = ? AND c.status = 'assigned'
                  AND (?::text IS NULL OR c.kind = ?)
                  AND (?::bigint IS NULL OR c.target_specialty_id = ?)
                ORDER BY c.id DESC
                """, patientId, k, k, specialtyId, specialtyId);
    }

    public List<Map<String, Object>> specialtiesForDoctor(Long doctorId) {
        return jdbc.queryForList("""
                SELECT s.id, s.name, s.self_booking_allowed AS "selfBookingAllowed"
                FROM clinic.doctor_specialties ds
                JOIN clinic.specialties s ON s.id = ds.specialty_id
                WHERE ds.doctor_id = ?
                ORDER BY s.name
                """, doctorId);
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

    public String normalizeType(String bookingType) {
        if (bookingType == null) throw ApiException.badRequest("Укажите тип записи");
        String type = bookingType.trim();
        if (!List.of("self", "referral", "followup").contains(type)) {
            throw ApiException.badRequest("Неизвестный тип записи");
        }
        return type;
    }
}
