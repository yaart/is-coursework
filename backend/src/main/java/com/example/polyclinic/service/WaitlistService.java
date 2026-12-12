package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class WaitlistService {
    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final DbRoutines routines;
    private final AuditService audit;
    private final CatalogService catalog;

    public WaitlistService(JdbcTemplate jdbc, AccessService access, DbRoutines routines,
                           AuditService audit, CatalogService catalog) {
        this.jdbc = jdbc;
        this.access = access;
        this.routines = routines;
        this.audit = audit;
        this.catalog = catalog;
    }

    @Transactional
    public Map<String, Object> join(Requests.WaitlistEntry request, UserPrincipal user) {
        String type = catalog.normalizeType(request.bookingType());
        Long patientId = resolvePatient(request.patientId(), user);
        if (request.preferredFrom() == null || request.preferredUntil() == null
                || !request.preferredUntil().isAfter(request.preferredFrom())) {
            throw ApiException.badRequest("Укажите корректный период ожидания");
        }
        if (request.preferredUntil().isBefore(OffsetDateTime.now())) {
            throw ApiException.badRequest("Период ожидания уже закончился");
        }
        List<Map<String, Object>> specialties = jdbc.queryForList("""
                SELECT id, self_booking_allowed AS "selfBookingAllowed"
                FROM clinic.specialties WHERE id = ?
                """, request.specialtyId());
        if (specialties.isEmpty()) throw ApiException.notFound("Специальность не найдена");
        boolean selfAllowed = Boolean.TRUE.equals(specialties.get(0).get("selfBookingAllowed"));
        if ("self".equals(type) && !selfAllowed) {
            throw ApiException.badRequest("Для этой специальности требуется направление");
        }
        if ("self".equals(type) && request.careActionId() != null) {
            throw ApiException.badRequest("Для самостоятельного ожидания направление не указывается");
        }
        if (!"self".equals(type)) {
            if (request.careActionId() == null) {
                throw ApiException.badRequest("Выберите направление или назначение повторного приёма");
            }
            Long matches = jdbc.queryForObject("""
                    SELECT count(*) FROM clinic.care_action_details
                    WHERE id = ? AND patient_id = ? AND kind = ? AND status = 'assigned'
                      AND target_specialty_id = ?
                    """, Long.class, request.careActionId(), patientId, type, request.specialtyId());
            if (matches == null || matches == 0) {
                throw ApiException.badRequest("Направление не подходит специальности или уже использовано");
            }
        }
        Long id = jdbc.queryForObject("""
                INSERT INTO clinic.waitlist_entries(patient_id, specialty_id, care_action_id, booking_type,
                                                    preferred_from, preferred_until)
                VALUES (?, ?, ?::bigint, ?, ?, ?)
                RETURNING id
                """, Long.class, patientId, request.specialtyId(), request.careActionId(), type,
                request.preferredFrom(), request.preferredUntil());
        audit.log("CREATE", "waitlist_entries", id, "Пациент добавлен в лист ожидания");
        return one(id);
    }

    public List<Map<String, Object>> list(UserPrincipal user, String status, Long specialtyId) {
        StringBuilder sql = new StringBuilder("""
                SELECT id, patient_id AS "patientId", patient_name AS "patientName",
                       specialty_id AS "specialtyId", specialty_name AS "specialtyName",
                       care_action_id AS "careActionId", booking_type AS "bookingType",
                       preferred_from AS "preferredFrom", preferred_until AS "preferredUntil",
                       status, created_at AS "createdAt", queue_position AS "queuePosition"
                FROM clinic.waitlist_details WHERE 1 = 1
                """);
        List<Object> args = new ArrayList<>();
        if (user.isPatient()) {
            sql.append(" AND patient_id = ?");
            args.add(user.getPatientId());
        } else if (user.isDoctor()) {
            sql.append(" AND specialty_id IN (SELECT specialty_id FROM clinic.doctor_specialties WHERE doctor_id = ?)");
            args.add(user.getDoctorId());
        } else if (!user.isStaff()) {
            throw ApiException.forbidden("Недостаточно прав");
        }
        if (status != null && !status.isBlank()) {
            sql.append(" AND status = ?");
            args.add(status);
        }
        if (specialtyId != null) {
            sql.append(" AND specialty_id = ?");
            args.add(specialtyId);
        }
        sql.append(" ORDER BY created_at, id LIMIT 500");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    public List<Map<String, Object>> offers(UserPrincipal user) {
        if (!user.isPatient()) return List.of();
        return jdbc.queryForList("""
                SELECT hold_id AS "holdId", waitlist_entry_id AS "waitlistEntryId",
                       appointment_id AS "appointmentId", expires_at AS "expiresAt",
                       hold_status AS "holdStatus", patient_id AS "patientId",
                       patient_name AS "patientName", slot_id AS "slotId", appointment_status AS "appointmentStatus",
                       starts_at AS "startsAt", ends_at AS "endsAt", doctor_id AS "doctorId",
                       doctor_name AS "doctorName", specialty_id AS "specialtyId", specialty_name AS "specialtyName"
                FROM clinic.hold_details
                WHERE patient_id = ? AND hold_status = 'active' AND appointment_status = 'held'
                  AND expires_at > clock_timestamp()
                ORDER BY expires_at
                """, user.getPatientId());
    }

    @Transactional
    public Map<String, Object> confirm(Long holdId, UserPrincipal user) {
        if (!user.isPatient()) throw ApiException.forbidden("Подтвердить предложение может пациент");
        Map<String, Object> hold = hold(holdId);
        if (!user.getPatientId().equals(access.asLong(hold.get("patientId")))) {
            throw ApiException.forbidden("Предложение относится к другому пациенту");
        }
        routines.confirmHold(holdId, user.getPatientId());
        audit.log("CONFIRM", "slot_holds", holdId, "Пациент подтвердил предложенный слот");
        return hold(holdId);
    }

    @Transactional
    public Map<String, Object> decline(Long holdId, UserPrincipal user) {
        if (!user.isPatient()) throw ApiException.forbidden("Отклонить предложение может пациент");
        Map<String, Object> hold = hold(holdId);
        if (!user.getPatientId().equals(access.asLong(hold.get("patientId")))) {
            throw ApiException.forbidden("Предложение относится к другому пациенту");
        }
        Long slotId = access.asLong(hold.get("slotId"));
        routines.declineHold(holdId, user.getPatientId());
        audit.log("DECLINE", "slot_holds", holdId, "Пациент отклонил предложенный слот");
        AfterCommit.run(() -> offerFreedSlot(slotId, user.getUserId()));
        return Map.of("holdId", holdId, "message", "Предложение отклонено, слот передан следующему пациенту");
    }

    @Transactional
    public Map<String, Object> cancel(Long waitlistId, UserPrincipal user) {
        Map<String, Object> entry = one(waitlistId);
        if (user.isPatient() && !user.getPatientId().equals(access.asLong(entry.get("patientId")))) {
            throw ApiException.forbidden("Заявка относится к другому пациенту");
        }
        if (!user.isPatient() && !user.isStaff()) {
            throw ApiException.forbidden("Недостаточно прав");
        }
        if (!"waiting".equals(entry.get("status"))) {
            throw ApiException.conflict("Отменить можно только заявку в состоянии ожидания");
        }
        jdbc.update("UPDATE clinic.waitlist_entries SET status = 'cancelled' WHERE id = ?", waitlistId);
        audit.log("CANCEL", "waitlist_entries", waitlistId, "Заявка листа ожидания отменена");
        return Map.of("waitlistId", waitlistId, "message", "Заявка отменена");
    }

    @Transactional
    public Map<String, Object> offerSlot(Long slotId, UserPrincipal user) {
        access.requireStaff(user);
        Long holdId = routines.offerSlot(slotId, user.getUserId());
        if (holdId == null) {
            return Map.of("offered", false, "message", "Подходящих пациентов в листе ожидания нет");
        }
        audit.log("OFFER", "slot_holds", holdId, "Слот предложен пациенту из листа ожидания");
        return Map.of("offered", true, "holdId", holdId, "hold", hold(holdId));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void offerFreedSlot(Long slotId, Long actorUserId) {
        if (slotId == null || actorUserId == null) return;
        try {
            Long holdId = routines.offerSlot(slotId, actorUserId);
            if (holdId != null) {
                audit.logAs(actorUserId, "system", "OFFER", "slot_holds", holdId,
                        "Автоматическое предложение освободившегося слота");
            }
        } catch (Exception ignored) {
        }
    }

    private Map<String, Object> one(Long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, patient_id AS "patientId", patient_name AS "patientName",
                       specialty_id AS "specialtyId", specialty_name AS "specialtyName",
                       care_action_id AS "careActionId", booking_type AS "bookingType",
                       preferred_from AS "preferredFrom", preferred_until AS "preferredUntil",
                       status, created_at AS "createdAt", queue_position AS "queuePosition"
                FROM clinic.waitlist_details WHERE id = ?
                """, id);
        if (rows.isEmpty()) throw ApiException.notFound("Заявка листа ожидания не найдена");
        return rows.get(0);
    }

    private Map<String, Object> hold(Long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT hold_id AS "holdId", waitlist_entry_id AS "waitlistEntryId",
                       appointment_id AS "appointmentId", expires_at AS "expiresAt",
                       hold_status AS "holdStatus", patient_id AS "patientId",
                       patient_name AS "patientName", slot_id AS "slotId", appointment_status AS "appointmentStatus",
                       starts_at AS "startsAt", ends_at AS "endsAt", doctor_id AS "doctorId",
                       doctor_name AS "doctorName", specialty_id AS "specialtyId", specialty_name AS "specialtyName"
                FROM clinic.hold_details WHERE hold_id = ?
                """, id);
        if (rows.isEmpty()) throw ApiException.notFound("Предложение не найдено");
        return rows.get(0);
    }

    private Long resolvePatient(Long requestedPatientId, UserPrincipal user) {
        if (user.isPatient()) {
            if (requestedPatientId != null && !requestedPatientId.equals(user.getPatientId())) {
                throw ApiException.forbidden("Можно создать заявку только для себя");
            }
            return user.getPatientId();
        }
        access.requireStaff(user);
        if (requestedPatientId == null) throw ApiException.badRequest("Выберите пациента");
        return requestedPatientId;
    }
}
