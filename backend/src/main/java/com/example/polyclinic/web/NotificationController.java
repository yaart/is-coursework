package com.example.polyclinic.web;

import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.NotificationService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {
    private final NotificationService notifications;

    public NotificationController(NotificationService notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    public List<Map<String, Object>> list(
            @RequestParam(defaultValue = "false") boolean archived,
            @AuthenticationPrincipal UserPrincipal user) {
        return notifications.list(user, archived);
    }

    @GetMapping("/unread-count")
    public Map<String, Object> unreadCount(@AuthenticationPrincipal UserPrincipal user) {
        return Map.of("count", notifications.unreadCount(user));
    }

    @PostMapping("/{notificationId}/read")
    public Map<String, Object> read(@PathVariable Long notificationId,
                                    @AuthenticationPrincipal UserPrincipal user) {
        return notifications.markRead(notificationId, user);
    }

    @PostMapping("/read-all")
    public Map<String, Object> readAll(@AuthenticationPrincipal UserPrincipal user) {
        return notifications.markAllRead(user);
    }

    @PostMapping("/{notificationId}/archive")
    public Map<String, Object> archive(@PathVariable Long notificationId,
                                       @AuthenticationPrincipal UserPrincipal user) {
        return notifications.archive(notificationId, user);
    }

    @PostMapping("/{notificationId}/restore")
    public Map<String, Object> restore(@PathVariable Long notificationId,
                                       @AuthenticationPrincipal UserPrincipal user) {
        return notifications.restore(notificationId, user);
    }

    @DeleteMapping("/{notificationId}")
    public Map<String, Object> delete(@PathVariable Long notificationId,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return notifications.delete(notificationId, user);
    }

    @DeleteMapping("/archived")
    public Map<String, Object> clearArchive(@AuthenticationPrincipal UserPrincipal user) {
        return notifications.clearArchive(user);
    }
}
