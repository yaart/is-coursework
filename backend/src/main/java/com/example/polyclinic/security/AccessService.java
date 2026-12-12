package com.example.polyclinic.security;

import com.example.polyclinic.exception.ApiException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
public class AccessService {
    private final JdbcTemplate jdbc;

    public AccessService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void requireStaff(UserPrincipal user) {
        if (!user.isStaff()) {
            throw ApiException.forbidden("Операция доступна сотруднику регистратуры или администратору");
        }
    }

    public void requireAdmin(UserPrincipal user) {
        if (!user.isAdmin()) {
            throw ApiException.forbidden("Операция доступна только администратору");
        }
    }

    public Long requireDoctorId(UserPrincipal user) {
        if (!user.isDoctor() || user.getDoctorId() == null) {
            throw ApiException.forbidden("Операция доступна только врачу");
        }
        return user.getDoctorId();
    }

    public void requirePatientAccess(Long patientId, UserPrincipal user) {
        if (patientId == null) throw ApiException.badRequest("Не указан пациент");
        if (user.isPatient()) {
            if (!patientId.equals(user.getPatientId())) {
                throw ApiException.forbidden("Можно просматривать только собственные данные");
            }
            return;
        }
        if (user.isStaff()) {
            return;
        }
        if (user.isDoctor()) {
            if (!canDoctorAccessPatient(user.getDoctorId(), patientId)) {
                throw ApiException.forbidden("У врача нет доступа к этому пациенту");
            }
            return;
        }
        throw ApiException.forbidden("Недостаточно прав");
    }

    public void requireMedicalPatientAccess(Long patientId, UserPrincipal user) {
        if (patientId == null) throw ApiException.badRequest("Не указан пациент");
        if (user.isPatient()) {
            if (!patientId.equals(user.getPatientId())) {
                throw ApiException.forbidden("Можно просматривать только собственные медицинские данные");
            }
            return;
        }
        if (user.isDoctor()) {
            if (!canDoctorAccessPatient(user.getDoctorId(), patientId)) {
                throw ApiException.forbidden("У врача нет доступа к медицинским данным этого пациента");
            }
            return;
        }
        throw ApiException.forbidden("Медицинские данные доступны только врачу и самому пациенту");
    }

    public boolean canDoctorAccessPatient(Long doctorId, Long patientId) {
        if (doctorId == null || patientId == null) return false;
        Boolean exists = jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM clinic.appointments a
                    JOIN clinic.time_slots t ON t.id = a.slot_id
                    JOIN clinic.doctor_schedules ds ON ds.id = t.schedule_id
                    WHERE a.patient_id = ? AND ds.doctor_id = ?
                      AND a.status IN ('planned', 'completed')
                    UNION ALL
                    SELECT 1
                    FROM clinic.care_actions c
                    JOIN clinic.episodes e ON e.id = c.episode_id
                    WHERE e.patient_id = ? AND c.created_by_doctor_id = ?
                      AND c.status <> 'cancelled'
                )
                """, Boolean.class, patientId, doctorId, patientId, doctorId);
        return Boolean.TRUE.equals(exists);
    }

    public void requireAppointmentAccess(Map<String, Object> appointment, UserPrincipal user) {
        Long patientId = asLong(appointment.get("patientId"));
        Long doctorId = asLong(appointment.get("doctorId"));
        if (user.isPatient()) {
            if (patientId == null || !patientId.equals(user.getPatientId())) {
                throw ApiException.forbidden("Это не ваша запись");
            }
            return;
        }
        if (user.isDoctor()) {
            if (doctorId == null || !doctorId.equals(user.getDoctorId())) {
                throw ApiException.forbidden("Запись относится к другому врачу");
            }
            return;
        }
        if (!user.isStaff()) {
            throw ApiException.forbidden("Недостаточно прав");
        }
    }

    public void requireMedicalAppointmentAccess(Map<String, Object> appointment, UserPrincipal user) {
        if (user.isPatient()) {
            Long patientId = asLong(appointment.get("patientId"));
            if (patientId == null || !patientId.equals(user.getPatientId())) {
                throw ApiException.forbidden("Это не ваша запись");
            }
            return;
        }
        if (user.isDoctor()) {
            Long doctorId = asLong(appointment.get("doctorId"));
            if (doctorId == null || !doctorId.equals(user.getDoctorId())) {
                throw ApiException.forbidden("Запись относится к другому врачу");
            }
            return;
        }
        throw ApiException.forbidden("Медицинские данные доступны только врачу и пациенту");
    }

    public void requireAppointmentDoctor(Map<String, Object> appointment, UserPrincipal user) {
        Long doctorId = requireDoctorId(user);
        if (!doctorId.equals(asLong(appointment.get("doctorId")))) {
            throw ApiException.forbidden("Приём ведёт другой врач");
        }
    }

    public Long requireEpisodeAccess(Long episodeId, UserPrincipal user) {
        Long patientId = jdbc.query("SELECT patient_id FROM clinic.episodes WHERE id = ?",
                rs -> rs.next() ? rs.getLong(1) : null, episodeId);
        if (patientId == null) throw ApiException.notFound("Эпизод не найден");
        requireMedicalPatientAccess(patientId, user);
        return patientId;
    }

    public Long asLong(Object value) {
        if (value == null) return null;
        if (value instanceof Number n) return n.longValue();
        return Long.valueOf(value.toString());
    }
}
