package com.example.polyclinic.service;

import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class AnalyticsService {
    private static final ZoneId CLINIC_ZONE = ZoneId.of("Europe/Moscow");
    private final JdbcTemplate jdbc;
    private final AccessService access;

    public AnalyticsService(JdbcTemplate jdbc, AccessService access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    public Map<String, Object> overview(LocalDate from, LocalDate to, Long doctorId, Long specialtyId,
                                        UserPrincipal user) {
        access.requireAdmin(user);
        LocalDate startDate = from == null ? LocalDate.now().minusDays(30) : from;
        LocalDate endDate = to == null ? LocalDate.now().plusDays(30) : to;
        if (endDate.isBefore(startDate)) {
            throw new com.example.polyclinic.exception.ApiException(
                    org.springframework.http.HttpStatus.BAD_REQUEST, "Дата начала больше даты окончания");
        }
        OffsetDateTime start = startDate.atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
        OffsetDateTime end = endDate.plusDays(1).atStartOfDay(CLINIC_ZONE).toOffsetDateTime();

        StringBuilder filter = new StringBuilder(" WHERE starts_at >= ? AND starts_at < ?");
        List<Object> args = new ArrayList<>(List.of(start, end));
        if (doctorId != null) {
            filter.append(" AND doctor_id = ?");
            args.add(doctorId);
        }
        if (specialtyId != null) {
            filter.append(" AND specialty_id = ?");
            args.add(specialtyId);
        }

        Map<String, Object> totals = jdbc.queryForMap("""
                SELECT count(*) AS total,
                       count(*) FILTER (WHERE status = 'planned') AS planned,
                       count(*) FILTER (WHERE status = 'completed') AS completed,
                       count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
                       count(*) FILTER (WHERE status = 'no_show') AS no_show,
                       count(DISTINCT patient_id) AS patients,
                       round(100.0 * count(*) FILTER (WHERE status = 'no_show') / nullif(count(*), 0), 2) AS no_show_rate,
                       round(100.0 * count(*) FILTER (WHERE status = 'cancelled') / nullif(count(*), 0), 2) AS cancel_rate,
                       round(avg(EXTRACT(EPOCH FROM (starts_at - created_at)) / 60.0)
                             FILTER (WHERE status IN ('planned', 'completed')), 1) AS mean_wait_minutes
                FROM clinic.appointment_details
                """ + filter, args.toArray());

        StringBuilder wlFilter = new StringBuilder(" WHERE created_at >= ? AND created_at < ?");
        List<Object> wlArgs = new ArrayList<>(List.of(start, end));
        if (specialtyId != null) {
            wlFilter.append(" AND specialty_id = ?");
            wlArgs.add(specialtyId);
        }
        Map<String, Object> waitlist = jdbc.queryForMap("""
                SELECT count(*) FILTER (WHERE status = 'waiting') AS waiting,
                       count(*) FILTER (WHERE status = 'offered') AS offered,
                       count(*) FILTER (WHERE status = 'accepted') AS accepted,
                       count(*) FILTER (WHERE status = 'expired') AS expired,
                       count(*) FILTER (WHERE status = 'cancelled') AS cancelled
                FROM clinic.waitlist_details
                """ + wlFilter, wlArgs.toArray());

        Long activeHolds = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.slot_holds
                WHERE status = 'active' AND expires_at > clock_timestamp()
                """, Long.class);
        Long unfinished = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.care_actions WHERE status IN ('assigned', 'booked')
                """, Long.class);

        List<Map<String, Object>> bySpecialty = jdbc.queryForList("""
                SELECT specialty_id AS "specialtyId", specialty_name AS "specialtyName",
                       count(*) AS total,
                       count(*) FILTER (WHERE status = 'completed') AS completed,
                       count(*) FILTER (WHERE status = 'no_show') AS "noShow",
                       count(*) FILTER (WHERE status = 'cancelled') AS cancelled
                FROM clinic.appointment_details
                """ + filter + """
                 GROUP BY specialty_id, specialty_name
                 ORDER BY total DESC
                """, args.toArray());

        List<Map<String, Object>> doctorStats = doctorStatistics(startDate, endDate);
        List<Map<String, Object>> quotas = quotas(startDate, endDate, doctorId);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("period", Map.of("from", startDate, "to", endDate));
        result.put("totals", camelize(totals));
        result.put("waitlist", camelize(waitlist));
        result.put("activeHolds", activeHolds);
        result.put("unfinishedActions", unfinished);
        result.put("bySpecialty", bySpecialty);
        result.put("doctors", doctorStats);
        result.put("quotas", quotas);
        return result;
    }

    public List<Map<String, Object>> doctorStatistics(LocalDate from, LocalDate to) {
        if (from == null) from = LocalDate.now().minusDays(30);
        if (to == null) to = LocalDate.now().plusDays(30);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT st.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       st.slots, st.occupied, st.cancelled, st.no_show AS "noShow",
                       st.load_percent AS "loadPercent", st.mean_wait::text AS "meanWait"
                FROM clinic.doctor_statistics(?, ?) st
                JOIN clinic.doctors d ON d.id = st.doctor_id
                ORDER BY st.load_percent DESC NULLS LAST
                """, from, to);
        return rows;
    }

    public List<Map<String, Object>> quotas(LocalDate from, LocalDate to, Long doctorId) {
        if (from == null) from = LocalDate.now().minusDays(30);
        if (to == null) to = LocalDate.now().plusDays(30);
        StringBuilder sql = new StringBuilder("""
                SELECT q.schedule_id AS "scheduleId", q.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       q.work_date AS "workDate", q.booking_type AS "bookingType", q.slot_limit AS "slotLimit",
                       q.released, q.occupied, q.held
                FROM clinic.quota_statistics q
                JOIN clinic.doctors d ON d.id = q.doctor_id
                WHERE q.work_date BETWEEN ? AND ?
                """);
        List<Object> args = new ArrayList<>(List.of(from, to));
        if (doctorId != null) {
            sql.append(" AND q.doctor_id = ?");
            args.add(doctorId);
        }
        sql.append(" ORDER BY q.work_date, d.full_name");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    private Map<String, Object> camelize(Map<String, Object> source) {
        Map<String, Object> result = new LinkedHashMap<>();
        source.forEach((key, value) -> result.put(toCamel(key), value));
        return result;
    }

    private String toCamel(String key) {
        StringBuilder out = new StringBuilder();
        boolean upper = false;
        for (char c : key.toCharArray()) {
            if (c == '_') {
                upper = true;
            } else if (upper) {
                out.append(Character.toUpperCase(c));
                upper = false;
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }
}
