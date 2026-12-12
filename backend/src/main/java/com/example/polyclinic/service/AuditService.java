package com.example.polyclinic.service;

import com.example.polyclinic.security.CurrentUser;
import com.example.polyclinic.security.UserPrincipal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class AuditService {
    private static final Logger log = LoggerFactory.getLogger(AuditService.class);
    private final JdbcTemplate jdbc;

    public AuditService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void log(String action, String entityType, Long entityId, String details) {
        UserPrincipal user = CurrentUser.getOrNull();
        logAs(user == null ? null : user.getUserId(), user == null ? "system" : user.getLogin(),
                action, entityType, entityId, details);
    }

    public void logAs(Long actorUserId, String actorLogin, String action,
                      String entityType, Long entityId, String details) {
        try {
            String safeDetails = details == null ? null : details.substring(0, Math.min(details.length(), 2000));
            jdbc.update("""
                    INSERT INTO clinic.audit_log(actor_user_id, db_actor, action, entity_type, entity_id, details)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, actorUserId, actorLogin == null ? "system" : actorLogin, action, entityType, entityId, safeDetails);
        } catch (Exception ex) {
            log.warn("Audit write failed: {} {} {}", action, entityType, entityId, ex);
        }
    }
}
