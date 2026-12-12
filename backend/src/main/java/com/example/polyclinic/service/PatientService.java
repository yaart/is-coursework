package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
public class PatientService {
    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final AuditService audit;

    public PatientService(JdbcTemplate jdbc, AccessService access, AuditService audit) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    public List<Map<String, Object>> list(String search, UserPrincipal user) {
        if (!user.isStaff() && !user.isDoctor()) {
            throw ApiException.forbidden("Список пациентов доступен сотрудникам");
        }
        String doctorScope = user.isDoctor() ? """
                AND (
                    EXISTS (
                        SELECT 1
                        FROM clinic.appointments a
                        JOIN clinic.time_slots t ON t.id = a.slot_id
                        JOIN clinic.doctor_schedules ds ON ds.id = t.schedule_id
                        WHERE a.patient_id = pd.patient_id AND ds.doctor_id = ?
                          AND a.status IN ('planned', 'completed')
                    )
                    OR EXISTS (
                        SELECT 1
                        FROM clinic.care_actions c
                        JOIN clinic.episodes e ON e.id = c.episode_id
                        WHERE e.patient_id = pd.patient_id AND c.created_by_doctor_id = ?
                          AND c.status <> 'cancelled'
                    )
                )
                """ : "";
        String query = """
                SELECT pd.patient_id AS "patientId", pd.user_id AS "userId", pd.full_name AS "fullName",
                       pd.birth_date AS "birthDate", pd.oms_number AS "omsNumber", pd.login,
                       pd.is_blocked AS "blocked", pd.created_at AS "createdAt"
                FROM clinic.patient_directory pd
                WHERE (?::text IS NULL OR lower(pd.full_name) LIKE lower('%' || ? || '%')
                       OR pd.login ILIKE '%' || ? || '%' OR pd.oms_number LIKE '%' || ? || '%')
                """ + doctorScope + " ORDER BY pd.full_name LIMIT 200";
        String q = search == null || search.isBlank() ? null : search.trim();
        if (user.isDoctor()) {
            return jdbc.queryForList(query, q, q, q, q, user.getDoctorId(), user.getDoctorId());
        }
        return jdbc.queryForList(query, q, q, q, q);
    }

    public Map<String, Object> get(Long patientId, UserPrincipal user) {
        access.requirePatientAccess(patientId, user);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT p.id AS "patientId", p.user_id AS "userId", p.full_name AS "fullName",
                       p.birth_date AS "birthDate", p.oms_number AS "omsNumber", u.login,
                       u.is_blocked AS "blocked", u.created_at AS "createdAt"
                FROM clinic.patients p
                JOIN clinic.users u ON u.id = p.user_id
                WHERE p.id = ?
                """, patientId);
        if (rows.isEmpty()) throw ApiException.notFound("Пациент не найден");
        audit.log("READ", "patients", patientId, "Просмотр карточки пациента");
        return rows.get(0);
    }

    @Transactional
    public Map<String, Object> update(Long patientId, Requests.UpdatePatient request, UserPrincipal user) {
        access.requireStaff(user);
        List<Map<String, Object>> before = jdbc.queryForList("""
                SELECT full_name AS "fullName", birth_date::text AS "birthDate",
                       oms_number AS "omsNumber"
                FROM clinic.patients WHERE id = ?
                """, patientId);
        if (before.isEmpty()) throw ApiException.notFound("Пациент не найден");

        String fullName = request.fullName().trim();
        try {
            jdbc.update("""
                    UPDATE clinic.patients
                    SET full_name = ?, birth_date = ?, oms_number = ?
                    WHERE id = ?
                    """, fullName, request.birthDate(), request.omsNumber(), patientId);
        } catch (DuplicateKeyException ex) {
            throw ApiException.conflict("Полис ОМС уже зарегистрирован за другим пациентом");
        }
        jdbc.update("""
                UPDATE clinic.users
                   SET display_name = ?
                 WHERE id = (SELECT user_id FROM clinic.patients WHERE id = ?)
                """, fullName, patientId);

        Map<String, Object> previous = before.get(0);
        List<String> changed = new java.util.ArrayList<>();
        if (!fullName.equals(previous.get("fullName"))) changed.add("ФИО");
        if (!request.birthDate().toString().equals(previous.get("birthDate"))) changed.add("дата рождения");
        if (!request.omsNumber().equals(previous.get("omsNumber"))) changed.add("полис ОМС");
        audit.log("UPDATE", "patients", patientId,
                changed.isEmpty()
                        ? "Демографические данные подтверждены без изменений"
                        : "Изменены демографические данные: " + String.join(", ", changed));
        return get(patientId, user);
    }

    public List<Map<String, Object>> duplicates(String fullName, java.time.LocalDate birthDate,
                                                String omsNumber, UserPrincipal user) {
        access.requireStaff(user);
        String normalized = normalizeName(fullName);
        String oms = omsNumber == null || omsNumber.isBlank() ? null : omsNumber.trim();
        return jdbc.queryForList("""
                SELECT p.id AS "patientId", p.full_name AS "fullName", p.birth_date AS "birthDate",
                       p.oms_number AS "omsNumber", u.login,
                       CASE
                           WHEN regexp_replace(lower(replace(trim(p.full_name), 'ё', 'е')), '\\s+', ' ', 'g') = ?
                                AND p.birth_date = ? THEN 'ФИО и дата рождения'
                           ELSE 'полис ОМС'
                       END AS "matchReason"
                FROM clinic.patients p
                JOIN clinic.users u ON u.id = p.user_id
                WHERE (regexp_replace(lower(replace(trim(p.full_name), 'ё', 'е')), '\\s+', ' ', 'g') = ?
                       AND p.birth_date = ?)
                   OR (?::text IS NOT NULL AND p.oms_number = ?)
                ORDER BY p.full_name
                """, normalized, birthDate, normalized, birthDate, oms, oms);
    }

    private String normalizeName(String value) {
        if (value == null) return "";
        return value.trim().toLowerCase().replace('ё', 'е').replaceAll("\\s+", " ");
    }
}
