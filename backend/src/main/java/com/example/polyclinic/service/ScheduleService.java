package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class ScheduleService {
    private static final ZoneId CLINIC_ZONE = ZoneId.of("Europe/Moscow");

    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final AuditService audit;
    private final DbRoutines routines;

    public ScheduleService(JdbcTemplate jdbc, AccessService access, AuditService audit, DbRoutines routines) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.routines = routines;
    }

    public List<Map<String, Object>> list(LocalDate from, LocalDate to, Long doctorId, UserPrincipal user) {
        access.requireAdmin(user);
        LocalDate start = from == null ? LocalDate.now() : from;
        LocalDate end = to == null ? LocalDate.now().plusDays(30) : to;
        StringBuilder sql = new StringBuilder("""
                SELECT ds.id AS "scheduleId", ds.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       ds.specialty_id AS "specialtyId", s.name AS "specialtyName", ds.work_date AS "workDate",
                       ds.start_time AS "startTime", ds.end_time AS "endTime", ds.slot_minutes AS "slotMinutes",
                       ds.release_at AS "releaseAt",
                       (SELECT count(*) FROM clinic.time_slots t WHERE t.schedule_id = ds.id) AS "slotCount",
                       (SELECT count(*) FROM clinic.appointments a
                          JOIN clinic.time_slots t ON t.id = a.slot_id
                         WHERE t.schedule_id = ds.id AND a.status <> 'cancelled') AS "occupied"
                FROM clinic.doctor_schedules ds
                JOIN clinic.doctors d ON d.id = ds.doctor_id
                JOIN clinic.specialties s ON s.id = ds.specialty_id
                WHERE ds.work_date BETWEEN ? AND ?
                """);
        List<Object> args = new ArrayList<>(List.of(start, end));
        if (doctorId != null) {
            sql.append(" AND ds.doctor_id = ?");
            args.add(doctorId);
        }
        sql.append(" ORDER BY ds.work_date, d.full_name");
        List<Map<String, Object>> rows = jdbc.queryForList(sql.toString(), args.toArray());
        for (Map<String, Object> row : rows) {
            row.put("quotas", quotas(((Number) row.get("scheduleId")).longValue()));
        }
        return rows;
    }

    public List<Map<String, Object>> slots(Long scheduleId, UserPrincipal user) {
        access.requireAdmin(user);
        return jdbc.queryForList("""
                SELECT t.id AS "slotId", t.starts_at AS "startsAt", t.ends_at AS "endsAt",
                       a.id AS "appointmentId", a.status, p.full_name AS "patientName"
                FROM clinic.time_slots t
                LEFT JOIN clinic.appointments a ON a.slot_id = t.id AND a.status <> 'cancelled'
                LEFT JOIN clinic.patients p ON p.id = a.patient_id
                WHERE t.schedule_id = ?
                ORDER BY t.starts_at
                """, scheduleId);
    }

    public Map<String, Object> get(Long scheduleId, UserPrincipal user) {
        access.requireAdmin(user);
        return find(scheduleId);
    }

    @Transactional
    public Map<String, Object> create(Requests.CreateSchedule request, UserPrincipal user) {
        access.requireAdmin(user);
        validateBase(request);
        List<LocalDateTime> generated = generateGrid(request.workDate(), request.startTime(), request.endTime(),
                request.slotMinutes(), request.breaks());
        if (generated.isEmpty()) throw ApiException.badRequest("В указанном интервале нет ни одного слота");
        int expected = generated.size();
        if (request.selfQuota() + request.referralQuota() + request.followupQuota() != expected) {
            throw ApiException.badRequest("Сумма квот должна равняться числу слотов: " + expected);
        }
        Long doctorSpecialty = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.doctor_specialties WHERE doctor_id = ? AND specialty_id = ?
                """, Long.class, request.doctorId(), request.specialtyId());
        if (doctorSpecialty == null || doctorSpecialty == 0) {
            throw ApiException.badRequest("У врача нет выбранной специальности");
        }
        Long duplicate = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.doctor_schedules WHERE doctor_id = ? AND work_date = ?
                """, Long.class, request.doctorId(), request.workDate());
        if (duplicate != null && duplicate > 0) {
            throw ApiException.conflict("У врача уже есть расписание на эту дату");
        }
        OffsetDateTime releaseAt = request.releaseAt() == null
                ? request.workDate().atStartOfDay(CLINIC_ZONE).minusDays(1).toOffsetDateTime()
                : request.releaseAt();
        Long id = jdbc.queryForObject("""
                INSERT INTO clinic.doctor_schedules(doctor_id, specialty_id, work_date, start_time, end_time,
                                                    slot_minutes, release_at)
                VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, request.doctorId(), request.specialtyId(), request.workDate(),
                request.startTime(), request.endTime(), request.slotMinutes(), releaseAt);
        insertBreaks(id, request.breaks());
        routines.generateSlots(id);
        Long actual = jdbc.queryForObject("SELECT count(*) FROM clinic.time_slots WHERE schedule_id = ?",
                Long.class, id);
        if (actual == null || actual != expected) {
            throw ApiException.badRequest("Число слотов не совпало с расчётом, проверьте перерывы");
        }
        insertQuotas(id, request.selfQuota(), request.referralQuota(), request.followupQuota());
        audit.log("CREATE", "doctor_schedules", id, "Создано расписание на " + request.workDate());
        return find(id);
    }

    @Transactional
    public Map<String, Object> update(Long scheduleId, Requests.CreateSchedule request, UserPrincipal user) {
        access.requireAdmin(user);
        validateBase(request);
        Map<String, Object> existing = schedule(scheduleId);
        Long appointments = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.appointments a
                JOIN clinic.time_slots t ON t.id = a.slot_id
                WHERE t.schedule_id = ?
                """, Long.class, scheduleId);
        if (appointments != null && appointments > 0) {
            throw ApiException.conflict("Расписание с историей приёмов нельзя изменить. Создайте новый день.");
        }
        List<LocalDateTime> generated = generateGrid(request.workDate(), request.startTime(), request.endTime(),
                request.slotMinutes(), request.breaks());
        if (generated.isEmpty()) throw ApiException.badRequest("В указанном интервале нет ни одного слота");
        int expected = generated.size();
        if (request.selfQuota() + request.referralQuota() + request.followupQuota() != expected) {
            throw ApiException.badRequest("Сумма квот должна равняться числу слотов: " + expected);
        }
        OffsetDateTime releaseAt = request.releaseAt() == null
                ? request.workDate().atStartOfDay(CLINIC_ZONE).minusDays(1).toOffsetDateTime()
                : request.releaseAt();
        jdbc.update("DELETE FROM clinic.time_slots WHERE schedule_id = ?", scheduleId);
        jdbc.update("DELETE FROM clinic.schedule_breaks WHERE schedule_id = ?", scheduleId);
        jdbc.update("DELETE FROM clinic.daily_quotas WHERE schedule_id = ?", scheduleId);
        jdbc.update("""
                UPDATE clinic.doctor_schedules
                SET doctor_id = ?, specialty_id = ?, work_date = ?, start_time = ?, end_time = ?,
                    slot_minutes = ?, release_at = ?
                WHERE id = ?
                """, request.doctorId(), request.specialtyId(), request.workDate(), request.startTime(),
                request.endTime(), request.slotMinutes(), releaseAt, scheduleId);
        insertBreaks(scheduleId, request.breaks());
        routines.generateSlots(scheduleId);
        insertQuotas(scheduleId, request.selfQuota(), request.referralQuota(), request.followupQuota());
        audit.log("UPDATE", "doctor_schedules", scheduleId, "Изменено расписание на " + request.workDate());
        return find(scheduleId);
    }

    @Transactional
    public Map<String, Object> delete(Long scheduleId, UserPrincipal user) {
        access.requireAdmin(user);
        schedule(scheduleId);
        Long appointments = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.appointments a
                JOIN clinic.time_slots t ON t.id = a.slot_id
                WHERE t.schedule_id = ?
                """, Long.class, scheduleId);
        if (appointments != null && appointments > 0) {
            throw ApiException.conflict("Нельзя удалить расписание с историей приёмов");
        }
        jdbc.update("DELETE FROM clinic.time_slots WHERE schedule_id = ?", scheduleId);
        jdbc.update("DELETE FROM clinic.schedule_breaks WHERE schedule_id = ?", scheduleId);
        jdbc.update("DELETE FROM clinic.daily_quotas WHERE schedule_id = ?", scheduleId);
        jdbc.update("DELETE FROM clinic.doctor_schedules WHERE id = ?", scheduleId);
        audit.log("DELETE", "doctor_schedules", scheduleId, "Удалено расписание");
        return Map.of("scheduleId", scheduleId, "deleted", true);
    }

    @Transactional
    public Map<String, Object> updateQuotas(Long scheduleId, Requests.UpdateQuotas request, UserPrincipal user) {
        access.requireAdmin(user);
        schedule(scheduleId);
        Long count = jdbc.queryForObject("SELECT count(*) FROM clinic.time_slots WHERE schedule_id = ?",
                Long.class, scheduleId);
        long total = (long) request.selfQuota() + request.referralQuota() + request.followupQuota();
        if (count == null || total != count) {
            throw ApiException.badRequest("Сумма квот должна равняться числу слотов: " + count);
        }
        insertQuotas(scheduleId, request.selfQuota(), request.referralQuota(), request.followupQuota());
        audit.log("UPDATE", "daily_quotas", scheduleId, "Обновлены квоты расписания");
        return find(scheduleId);
    }

    private Map<String, Object> find(Long scheduleId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT ds.id AS "scheduleId", ds.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       ds.specialty_id AS "specialtyId", s.name AS "specialtyName", ds.work_date AS "workDate",
                       ds.start_time AS "startTime", ds.end_time AS "endTime", ds.slot_minutes AS "slotMinutes",
                       ds.release_at AS "releaseAt",
                       (SELECT count(*) FROM clinic.time_slots t WHERE t.schedule_id = ds.id) AS "slotCount"
                FROM clinic.doctor_schedules ds
                JOIN clinic.doctors d ON d.id = ds.doctor_id
                JOIN clinic.specialties s ON s.id = ds.specialty_id
                WHERE ds.id = ?
                """, scheduleId);
        if (rows.isEmpty()) throw ApiException.notFound("Расписание не найдено");
        Map<String, Object> row = rows.get(0);
        row.put("quotas", quotas(scheduleId));
        row.put("breaks", jdbc.queryForList("""
                SELECT start_time AS "start", end_time AS "end"
                FROM clinic.schedule_breaks WHERE schedule_id = ? ORDER BY start_time
                """, scheduleId));
        return row;
    }

    private Map<String, Object> schedule(Long scheduleId) {
        return find(scheduleId);
    }

    private List<Map<String, Object>> quotas(Long scheduleId) {
        return jdbc.queryForList("""
                SELECT booking_type AS "bookingType", slot_limit AS "slotLimit"
                FROM clinic.daily_quotas WHERE schedule_id = ? ORDER BY booking_type
                """, scheduleId);
    }

    private void insertQuotas(Long scheduleId, int self, int referral, int followup) {
        jdbc.update("""
                INSERT INTO clinic.daily_quotas(schedule_id, booking_type, slot_limit)
                VALUES (?, 'self', ?), (?, 'referral', ?), (?, 'followup', ?)
                ON CONFLICT (schedule_id, booking_type) DO UPDATE SET slot_limit = EXCLUDED.slot_limit
                """, scheduleId, self, scheduleId, referral, scheduleId, followup);
    }

    private void insertBreaks(Long scheduleId, List<Requests.ScheduleBreak> breaks) {
        if (breaks == null) return;
        for (Requests.ScheduleBreak b : breaks) {
            if (!b.end().isAfter(b.start())) {
                throw ApiException.badRequest("Перерыв должен заканчиваться позже начала");
            }
            jdbc.update("""
                    INSERT INTO clinic.schedule_breaks(schedule_id, start_time, end_time) VALUES (?, ?, ?)
                    """, scheduleId, b.start(), b.end());
        }
    }

    private void validateBase(Requests.CreateSchedule request) {
        if (!request.endTime().isAfter(request.startTime())) {
            throw ApiException.badRequest("Конец рабочего дня должен быть позже начала");
        }
        if (request.slotMinutes() < 5 || request.slotMinutes() > 240) {
            throw ApiException.badRequest("Длительность приёма должна быть от 5 до 240 минут");
        }
        if (request.breaks() != null) {
            for (Requests.ScheduleBreak b : request.breaks()) {
                if (b.start().isBefore(request.startTime()) || b.end().isAfter(request.endTime())) {
                    throw ApiException.badRequest("Перерыв выходит за пределы рабочего дня");
                }
            }
        }
    }

    private List<LocalDateTime> generateGrid(LocalDate date, LocalTime start, LocalTime end, int minutes,
                                             List<Requests.ScheduleBreak> breaks) {
        List<LocalDateTime> result = new ArrayList<>();
        LocalDateTime t = LocalDateTime.of(date, start);
        LocalDateTime finish = LocalDateTime.of(date, end);
        while (!t.plusMinutes(minutes).isAfter(finish)) {
            LocalDateTime slotEnd = t.plusMinutes(minutes);
            boolean overlaps = false;
            if (breaks != null) {
                for (Requests.ScheduleBreak b : breaks) {
                    LocalDateTime breakStart = LocalDateTime.of(date, b.start());
                    LocalDateTime breakEnd = LocalDateTime.of(date, b.end());
                    if (t.isBefore(breakEnd) && slotEnd.isAfter(breakStart)) {
                        overlaps = true;
                        break;
                    }
                }
            }
            if (!overlaps) result.add(t);
            t = t.plusMinutes(minutes);
        }
        return result;
    }
}
