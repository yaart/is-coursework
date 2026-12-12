package com.example.polyclinic.security;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class UserDirectory {
    private final JdbcTemplate jdbc;

    public UserDirectory(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public UserPrincipal load(Long userId) {
        if (userId == null) return null;
        return one("""
                SELECT u.id, u.login, u.role, u.is_blocked, u.token_version,
                       u.must_change_password,
                       p.id AS patient_id, d.id AS doctor_id,
                       COALESCE(NULLIF(u.display_name, ''), p.full_name, d.full_name, u.login) AS display_name
                FROM clinic.users u
                LEFT JOIN clinic.patients p ON p.user_id = u.id
                LEFT JOIN clinic.doctors d ON d.user_id = u.id
                WHERE u.id = ?
                """, userId);
    }

    public UserPrincipal findByLogin(String login) {
        return one("""
                SELECT u.id, u.login, u.role, u.is_blocked, u.token_version,
                       u.must_change_password,
                       p.id AS patient_id, d.id AS doctor_id,
                       COALESCE(NULLIF(u.display_name, ''), p.full_name, d.full_name, u.login) AS display_name
                FROM clinic.users u
                LEFT JOIN clinic.patients p ON p.user_id = u.id
                LEFT JOIN clinic.doctors d ON d.user_id = u.id
                WHERE u.login = ?
                """, login);
    }

    private UserPrincipal one(String sql, Object arg) {
        List<UserPrincipal> rows = jdbc.query(sql, (rs, i) -> new UserPrincipal(
                rs.getLong("id"),
                rs.getString("login"),
                rs.getString("role"),
                (Long) rs.getObject("patient_id", Long.class),
                (Long) rs.getObject("doctor_id", Long.class),
                rs.getString("display_name"),
                rs.getBoolean("is_blocked"),
                rs.getInt("token_version"),
                rs.getBoolean("must_change_password")
        ), arg);
        return rows.isEmpty() ? null : rows.get(0);
    }
}
