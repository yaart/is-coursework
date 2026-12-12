package com.example.polyclinic.service;

import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class NotificationService {
    private final JdbcTemplate jdbc;

    public NotificationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> list(UserPrincipal user, boolean archived) {
        return jdbc.queryForList("""
                SELECT id, kind, title, message, link, is_read AS "read",
                       created_at AS "createdAt", archived_at AS "archivedAt"
                FROM clinic.notifications
                WHERE user_id = ? AND (archived_at IS NULL) = ?
                ORDER BY created_at DESC
                LIMIT 200
                """, user.getUserId(), !archived);
    }

    public Map<String, Object> markRead(Long notificationId, UserPrincipal user) {
        int updated = jdbc.update("""
                UPDATE clinic.notifications SET is_read = true
                WHERE id = ? AND user_id = ? AND archived_at IS NULL
                """, notificationId, user.getUserId());
        if (updated == 0) throw ApiException.notFound("Уведомление не найдено");
        return Map.of("notificationId", notificationId, "read", true);
    }

    public Map<String, Object> markAllRead(UserPrincipal user) {
        int updated = jdbc.update("""
                UPDATE clinic.notifications SET is_read = true
                WHERE user_id = ? AND NOT is_read AND archived_at IS NULL
                """, user.getUserId());
        return Map.of("updated", updated);
    }

    public Long unreadCount(UserPrincipal user) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM clinic.notifications
                WHERE user_id = ? AND NOT is_read AND archived_at IS NULL
                """, Long.class, user.getUserId());
    }

    public Map<String, Object> archive(Long notificationId, UserPrincipal user) {
        int updated = jdbc.update("""
                UPDATE clinic.notifications SET archived_at = now()
                WHERE id = ? AND user_id = ? AND archived_at IS NULL
                """, notificationId, user.getUserId());
        if (updated == 0) throw ApiException.notFound("Активное уведомление не найдено");
        return Map.of("notificationId", notificationId, "archived", true);
    }

    public Map<String, Object> restore(Long notificationId, UserPrincipal user) {
        int updated = jdbc.update("""
                UPDATE clinic.notifications SET archived_at = NULL
                WHERE id = ? AND user_id = ? AND archived_at IS NOT NULL
                """, notificationId, user.getUserId());
        if (updated == 0) throw ApiException.notFound("Уведомление в архиве не найдено");
        return Map.of("notificationId", notificationId, "archived", false);
    }

    public Map<String, Object> delete(Long notificationId, UserPrincipal user) {
        int deleted = jdbc.update("""
                DELETE FROM clinic.notifications WHERE id = ? AND user_id = ?
                """, notificationId, user.getUserId());
        if (deleted == 0) throw ApiException.notFound("Уведомление не найдено");
        return Map.of("notificationId", notificationId, "deleted", true);
    }

    public Map<String, Object> clearArchive(UserPrincipal user) {
        int deleted = jdbc.update("""
                DELETE FROM clinic.notifications
                WHERE user_id = ? AND archived_at IS NOT NULL
                """, user.getUserId());
        return Map.of("deleted", deleted);
    }
}
