package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
public class AdminService {
    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final PasswordEncoder passwordEncoder;
    private final AuthService authService;
    private final AuditService audit;

    public AdminService(JdbcTemplate jdbc, AccessService access, PasswordEncoder passwordEncoder,
                        AuthService authService, AuditService audit) {
        this.jdbc = jdbc;
        this.access = access;
        this.passwordEncoder = passwordEncoder;
        this.authService = authService;
        this.audit = audit;
    }

    public List<Map<String, Object>> listUsers(UserPrincipal user) {
        access.requireAdmin(user);
        return jdbc.queryForList("""
                SELECT u.id AS "userId", u.login, u.role, u.is_blocked AS "blocked",
                       u.must_change_password AS "mustChangePassword",
                       u.created_at AS "createdAt",
                       COALESCE(NULLIF(u.display_name, ''), p.full_name, d.full_name, u.login) AS "fullName",
                       p.id AS "patientId", d.id AS "doctorId",
                       p.birth_date AS "birthDate", p.oms_number AS "omsNumber",
                       COALESCE(string_agg(DISTINCT s.name, ', ' ORDER BY s.name), '') AS "specialtyNames",
                       COALESCE(string_agg(DISTINCT s.id::text, ',' ORDER BY s.id::text), '') AS "specialtyIds"
                FROM clinic.users u
                LEFT JOIN clinic.patients p ON p.user_id = u.id
                LEFT JOIN clinic.doctors d ON d.user_id = u.id
                LEFT JOIN clinic.doctor_specialties ds ON ds.doctor_id = d.id
                LEFT JOIN clinic.specialties s ON s.id = ds.specialty_id
                GROUP BY u.id, u.login, u.role, u.is_blocked, u.must_change_password, u.created_at,
                         p.id, p.full_name, d.id, d.full_name, p.birth_date, p.oms_number
                ORDER BY u.id
                """);
    }

    @Transactional
    public Map<String, Object> createUser(Requests.CreateUser request, UserPrincipal actor) {
        access.requireAdmin(actor);
        String role = request.role() == null ? "" : request.role().trim();
        if ("patient".equals(role)) {
            if (request.birthDate() == null || request.omsNumber() == null) {
                throw ApiException.badRequest("Для пациента нужны дата рождения и полис ОМС");
            }
            Map<String, Object> registered = authService.registerByStaff(new Requests.CreatePatient(
                    request.login(), request.fullName(), request.birthDate(), request.omsNumber()), actor);
            Map<String, Object> user = (Map<String, Object>) registered.get("user");
            Map<String, Object> result = new java.util.LinkedHashMap<>(
                    findUser(((Number) user.get("userId")).longValue()));
            result.put("temporaryPassword", registered.get("temporaryPassword"));
            return result;
        }
        if (!List.of("doctor", "registrar", "admin").contains(role)) {
            throw ApiException.badRequest("Неизвестная роль");
        }
        if (request.password() == null || request.password().isBlank()) {
            throw ApiException.badRequest("Для этой роли укажите пароль");
        }
        if (jdbc.queryForObject("SELECT count(*) FROM clinic.users WHERE login = ?", Long.class,
                request.login().trim()) > 0) {
            throw ApiException.conflict("Такой логин уже занят");
        }
        Long userId = jdbc.queryForObject("""
                INSERT INTO clinic.users(login, password_hash, role, display_name)
                VALUES (?, ?, ?, ?) RETURNING id
                """, Long.class, request.login().trim(), passwordEncoder.encode(request.password()), role,
                request.fullName().trim());
        if ("doctor".equals(role)) {
            Long doctorId = jdbc.queryForObject("""
                    INSERT INTO clinic.doctors(user_id, full_name) VALUES (?, ?) RETURNING id
                    """, Long.class, userId, request.fullName().trim());
            if (request.specialtyIds() == null || request.specialtyIds().isEmpty()) {
                throw ApiException.badRequest("Выберите хотя бы одну специальность врача");
            }
            for (Long specialtyId : request.specialtyIds().stream().distinct().toList()) {
                Long exists = jdbc.queryForObject("SELECT count(*) FROM clinic.specialties WHERE id = ?",
                        Long.class, specialtyId);
                if (exists == null || exists == 0) throw ApiException.notFound("Специальность не найдена");
                jdbc.update("INSERT INTO clinic.doctor_specialties(doctor_id, specialty_id) VALUES (?, ?)",
                        doctorId, specialtyId);
            }
        }
        audit.log("CREATE", "users", userId, "Создан пользователь с ролью " + role);
        return findUser(userId);
    }

    @Transactional
    public Map<String, Object> updateUser(Long userId, Requests.UpdateUser request, UserPrincipal actor) {
        access.requireAdmin(actor);
        Map<String, Object> existing = findUser(userId);
        if (Boolean.TRUE.equals(request.blocked()) && userId.equals(actor.getUserId())) {
            throw ApiException.badRequest("Нельзя заблокировать собственную учётную запись");
        }
        if (request.login() != null && !request.login().isBlank()) {
            Long duplicate = jdbc.queryForObject("""
                    SELECT count(*) FROM clinic.users WHERE login = ? AND id <> ?
                    """, Long.class, request.login().trim(), userId);
            if (duplicate != null && duplicate > 0) throw ApiException.conflict("Такой логин уже занят");
            jdbc.update("UPDATE clinic.users SET login = ? WHERE id = ?", request.login().trim(), userId);
        }
        boolean passwordReset = false;
        if (request.password() != null && !request.password().isBlank()) {
            jdbc.update("""
                    UPDATE clinic.users
                    SET password_hash = ?, must_change_password = true,
                        token_version = token_version + 1
                    WHERE id = ?
                    """, passwordEncoder.encode(request.password()), userId);
            passwordReset = true;
        }
        if (request.fullName() != null && !request.fullName().isBlank()) {
            jdbc.update("UPDATE clinic.users SET display_name = ? WHERE id = ?", request.fullName().trim(), userId);
            if (existing.get("doctorId") != null) {
                jdbc.update("UPDATE clinic.doctors SET full_name = ? WHERE id = ?",
                        request.fullName().trim(), existing.get("doctorId"));
            }
        }
        if (request.blocked() != null) {
            jdbc.update("""
                    UPDATE clinic.users
                    SET is_blocked = ?, token_version = token_version + 1
                    WHERE id = ?
                    """, request.blocked(), userId);
        }
        audit.log("UPDATE", "users", userId,
                passwordReset ? "Изменена учётная запись, сброшен пароль" : "Изменена учётная запись");
        return findUser(userId);
    }

    public List<Map<String, Object>> audit(Long entityId, String entityType, UserPrincipal user) {
        access.requireAdmin(user);
        StringBuilder sql = new StringBuilder("""
                SELECT a.id, a.created_at AS "createdAt", a.action, a.entity_type AS "entityType",
                       a.entity_id AS "entityId", a.db_actor AS "dbActor", a.details,
                       u.login AS "actorLogin", COALESCE(NULLIF(u.display_name, ''), u.login) AS "actorName"
                FROM clinic.audit_log a
                LEFT JOIN clinic.users u ON u.id = a.actor_user_id
                WHERE 1 = 1
                """);
        java.util.List<Object> args = new java.util.ArrayList<>();
        if (entityType != null && !entityType.isBlank()) {
            sql.append(" AND a.entity_type = ?");
            args.add(entityType);
        }
        if (entityId != null) {
            sql.append(" AND a.entity_id = ?");
            args.add(entityId);
        }
        sql.append(" ORDER BY a.created_at DESC LIMIT 300");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    public Map<String, Object> settings(UserPrincipal user) {
        access.requireAdmin(user);
        return jdbc.queryForMap("""
                SELECT hold_minutes AS "holdMinutes", inactivity_days AS "inactivityDays"
                FROM clinic.system_settings
                """);
    }

    @Transactional
    public Map<String, Object> updateSettings(Requests.SystemSettings request, UserPrincipal actor) {
        access.requireAdmin(actor);
        jdbc.update("""
                UPDATE clinic.system_settings
                SET hold_minutes = ?, inactivity_days = ?
                """, request.holdMinutes(), request.inactivityDays());
        audit.log("UPDATE", "system_settings", null,
                "Резерв слота: " + request.holdMinutes() + " мин; закрытие эпизода: "
                        + request.inactivityDays() + " дн.");
        return settings(actor);
    }

    public Map<String, Object> createSpecialty(Requests.Specialty request, UserPrincipal user) {
        access.requireAdmin(user);
        Long id = jdbc.queryForObject("""
                INSERT INTO clinic.specialties(name, self_booking_allowed) VALUES (?, ?) RETURNING id
                """, Long.class, request.name().trim(), Boolean.TRUE.equals(request.selfBookingAllowed()));
        audit.log("CREATE", "specialties", id, "Создана специальность " + request.name());
        return Map.of("id", id, "name", request.name().trim(),
                "selfBookingAllowed", Boolean.TRUE.equals(request.selfBookingAllowed()));
    }

    public Map<String, Object> updateSpecialty(Long id, Requests.Specialty request, UserPrincipal user) {
        access.requireAdmin(user);
        int updated = jdbc.update("""
                UPDATE clinic.specialties SET name = ?, self_booking_allowed = ? WHERE id = ?
                """, request.name().trim(), Boolean.TRUE.equals(request.selfBookingAllowed()), id);
        if (updated == 0) throw ApiException.notFound("Специальность не найдена");
        audit.log("UPDATE", "specialties", id, "Изменена специальность " + request.name());
        return Map.of("id", id, "name", request.name().trim(),
                "selfBookingAllowed", Boolean.TRUE.equals(request.selfBookingAllowed()));
    }

    private Map<String, Object> findUser(Long userId) {
        return listUsersInternal(userId);
    }

    private Map<String, Object> listUsersInternal(Long userId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT u.id AS "userId", u.login, u.role, u.is_blocked AS "blocked",
                       u.must_change_password AS "mustChangePassword",
                       u.created_at AS "createdAt",
                       COALESCE(NULLIF(u.display_name, ''), p.full_name, d.full_name, u.login) AS "fullName",
                       p.id AS "patientId", d.id AS "doctorId",
                       p.birth_date AS "birthDate", p.oms_number AS "omsNumber",
                       COALESCE(string_agg(DISTINCT s.name, ', ' ORDER BY s.name), '') AS "specialtyNames",
                       COALESCE(string_agg(DISTINCT s.id::text, ',' ORDER BY s.id::text), '') AS "specialtyIds"
                FROM clinic.users u
                LEFT JOIN clinic.patients p ON p.user_id = u.id
                LEFT JOIN clinic.doctors d ON d.user_id = u.id
                LEFT JOIN clinic.doctor_specialties ds ON ds.doctor_id = d.id
                LEFT JOIN clinic.specialties s ON s.id = ds.specialty_id
                WHERE u.id = ?
                GROUP BY u.id, u.login, u.role, u.is_blocked, u.must_change_password, u.created_at,
                         p.id, p.full_name, d.id, d.full_name, p.birth_date, p.oms_number
                """, userId);
        if (rows.isEmpty()) throw ApiException.notFound("Пользователь не найден");
        return rows.get(0);
    }
}
