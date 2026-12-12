package com.example.polyclinic.service;

import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.PreparedStatement;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

@Service
public class DbRoutines {
    private final JdbcTemplate jdbc;

    public DbRoutines(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Long registerPatient(String login, String passwordHash, String fullName,
                                LocalDate birthDate, String omsNumber) {
        return jdbc.queryForObject(
                "SELECT clinic.register_patient(?, ?, ?, ?, ?)",
                Long.class, login, passwordHash, fullName, birthDate, omsNumber);
    }

    public Long bookAppointment(Long patientId, Long slotId, String bookingType,
                                Long actorUserId, Long careActionId, boolean held) {
        return jdbc.queryForObject("""
                SELECT clinic.book_appointment(?, ?, ?, ?, ?::bigint, ?)
                """, Long.class, patientId, slotId, bookingType, actorUserId, careActionId, held);
    }

    public void cancelAppointment(Long appointmentId) {
        call("CALL clinic.cancel_appointment(?)", appointmentId);
    }

    public void completeAppointment(Long appointmentId, Long episodeId, Long doctorId,
                                    String complaints, String examination, String diagnosis, String recommendations) {
        call("CALL clinic.complete_appointment(?, ?, ?, ?, ?, ?, ?)",
                appointmentId, episodeId, doctorId, complaints, examination, diagnosis, recommendations);
    }

    public Long moveAppointment(Long appointmentId, Long newSlotId, Long actorUserId) {
        return jdbc.queryForObject("SELECT clinic.move_appointment(?, ?, ?)",
                Long.class, appointmentId, newSlotId, actorUserId);
    }

    public Long offerSlot(Long slotId, Long actorUserId) {
        return jdbc.queryForObject("SELECT clinic.offer_slot(?, ?)",
                Long.class, slotId, actorUserId);
    }

    public Long confirmHold(Long holdId, Long patientId) {
        return jdbc.queryForObject("SELECT clinic.confirm_hold(?, ?)",
                Long.class, holdId, patientId);
    }

    public void declineHold(Long holdId, Long patientId) {
        call("CALL clinic.decline_hold(?, ?)", holdId, patientId);
    }

    public void expireHolds() {
        call("CALL clinic.expire_holds()");
    }

    public void closeInactiveEpisodes() {
        call("CALL clinic.close_inactive_episodes()");
    }

    public void setEpisodeStatus(Long episodeId, String status, boolean confirmUnfinished) {
        call("CALL clinic.set_episode_status(?, ?, ?)", episodeId, status, confirmUnfinished);
    }

    public void markNoShow(Long appointmentId) {
        call("CALL clinic.mark_no_show(?)", appointmentId);
    }

    public void generateSlots(Long scheduleId) {
        call("CALL clinic.generate_slots(?)", scheduleId);
    }

    public String episodeSummary(Long episodeId) {
        Object result = jdbc.queryForObject("SELECT clinic.episode_summary(?)", Object.class, episodeId);
        return result == null ? "{}" : result.toString();
    }

    public List<Map<String, Object>> availableSlots(Long patientId, Long specialtyId, String bookingType,
                                                     OffsetDateTime from, OffsetDateTime until,
                                                     Long careActionId) {
        return jdbc.queryForList("""
                SELECT slot_id, doctor_id, starts_at, ends_at
                FROM clinic.available_slots(?, ?, ?, ?, ?, ?::bigint)
                """, patientId, specialtyId, bookingType, from, until, careActionId);
    }

    private void call(String sql, Object... args) {
        jdbc.execute((ConnectionCallback<Void>) connection -> {
            try (PreparedStatement ps = connection.prepareStatement(sql)) {
                for (int i = 0; i < args.length; i++) {
                    ps.setObject(i + 1, args[i]);
                }
                ps.execute();
            }
            return null;
        });
    }
}
