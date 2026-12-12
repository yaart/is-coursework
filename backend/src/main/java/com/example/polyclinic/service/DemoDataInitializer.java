package com.example.polyclinic.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Component
public class DemoDataInitializer implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(DemoDataInitializer.class);
    private static final String PLACEHOLDER = "DEMO_ONLY_NOT_A_VALID_PASSWORD_HASH";

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final String demoPassword;

    public DemoDataInitializer(JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                               @Value("${app.demo.password:demo123}") String demoPassword) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.demoPassword = demoPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        String usersTable = jdbc.queryForObject("SELECT to_regclass('clinic.users')::text", String.class);
        if (usersTable == null) {
            throw new IllegalStateException("""
                    Схема clinic не найдена. Установите базу:
                    psql "$POSTGRES_URL" -f db/install.sql
                    """);
        }
        List<String> extensionColumn = jdbc.queryForList("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'clinic' AND table_name = 'questions' AND column_name = 'question_type'
                """, String.class);
        if (extensionColumn.isEmpty()) {
            throw new IllegalStateException("Не применена миграция db/stage3/10_extensions.sql");
        }

        jdbc.update("""
                UPDATE clinic.users SET display_name = 'Администратор'
                WHERE login = 'admin' AND (display_name IS NULL OR display_name = '')
                """);
        jdbc.update("""
                UPDATE clinic.users SET display_name = 'Сотрудник регистратуры'
                WHERE login = 'registrar' AND (display_name IS NULL OR display_name = '')
                """);

        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM clinic.users WHERE password_hash = ? ORDER BY id", Long.class, PLACEHOLDER);
        for (Long id : ids) {
            jdbc.update("UPDATE clinic.users SET password_hash = ? WHERE id = ?",
                    passwordEncoder.encode(demoPassword), id);
        }
        if (!ids.isEmpty()) {
            log.info("Demo password hashes initialized for {} accounts.", ids.size());
            log.info("Demo logins: admin, doctor1, doctor2, registrar, patient1..patient12");
        }
    }
}
