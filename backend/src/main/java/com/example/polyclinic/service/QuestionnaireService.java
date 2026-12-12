package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class QuestionnaireService {
    private final JdbcTemplate jdbc;
    private final AccessService access;
    private final AuditService audit;
    private final ObjectMapper objectMapper;

    public QuestionnaireService(JdbcTemplate jdbc, AccessService access, AuditService audit, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> activeForDoctor(Long doctorId) {
        List<Map<String, Object>> questionnaires = jdbc.queryForList("""
                SELECT id, doctor_id AS "doctorId", version, title, description,
                       is_active AS "active", published_at AS "publishedAt"
                FROM clinic.questionnaires
                WHERE doctor_id = ? AND is_active
                """, doctorId);
        Map<String, Object> result = new LinkedHashMap<>();
        if (questionnaires.isEmpty()) {
            result.put("questionnaire", null);
            result.put("questions", List.of());
            return result;
        }
        Map<String, Object> questionnaire = questionnaires.get(0);
        result.put("questionnaire", questionnaire);
        result.put("questions", questions(((Number) questionnaire.get("id")).longValue()));
        return result;
    }

    @Transactional
    public Map<String, Object> save(Long doctorId, Requests.SaveQuestionnaire request, UserPrincipal user) {
        if (!user.isDoctor() || !doctorId.equals(user.getDoctorId())) {
            throw ApiException.forbidden("Опросник может изменить только его врач");
        }
        validateQuestions(request.questions());
        Integer nextVersion = jdbc.queryForObject("""
                SELECT COALESCE(MAX(version), 0) + 1 FROM clinic.questionnaires WHERE doctor_id = ?
                """, Integer.class, doctorId);
        jdbc.update("UPDATE clinic.questionnaires SET is_active = false WHERE doctor_id = ? AND is_active", doctorId);
        Long questionnaireId = insertQuestionnaire(doctorId, nextVersion, request.title().trim(), request.description());
        Map<String, Long> keyToId = new LinkedHashMap<>();
        Map<String, Integer> keyToIndex = new HashMap<>();
        List<Requests.QuestionInput> inputs = request.questions();
        for (int i = 0; i < inputs.size(); i++) {
            Requests.QuestionInput q = inputs.get(i);
            String key = key(q, i);
            if (keyToId.containsKey(key)) throw ApiException.badRequest("Ключи вопросов должны быть уникальны: " + key);
            Long id = insertQuestion(questionnaireId, i + 1, q);
            keyToId.put(key, id);
            keyToIndex.put(key, i);
        }
        for (int i = 0; i < inputs.size(); i++) {
            Requests.QuestionInput q = inputs.get(i);
            if (q.dependsOnKey() == null || q.dependsOnKey().isBlank()) continue;
            Long parentId = keyToId.get(q.dependsOnKey());
            Integer parentIndex = keyToIndex.get(q.dependsOnKey());
            if (parentId == null || parentIndex == null) {
                throw ApiException.badRequest("Условие вопроса ссылается на неизвестный вопрос");
            }
            if (parentIndex >= i) {
                throw ApiException.badRequest("Условие может ссылаться только на предыдущий вопрос");
            }
            jdbc.update("""
                    UPDATE clinic.questions
                    SET depends_on_question_id = ?, depends_on_value = ?
                    WHERE id = ?
                    """, parentId, q.dependsOnValue() == null ? "" : q.dependsOnValue(), keyToId.get(key(q, i)));
        }
        audit.log("CREATE", "questionnaires", questionnaireId, "Опубликована версия опросника " + nextVersion);
        return activeForDoctor(doctorId);
    }

    public Map<String, Object> forAppointment(Long appointmentId, UserPrincipal user) {
        Map<String, Object> appointment = appointment(appointmentId);
        access.requireMedicalAppointmentAccess(appointment, user);
        Long doctorId = access.asLong(appointment.get("doctorId"));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("appointment", appointment);
        result.put("canSubmit", false);
        result.put("submission", null);
        result.put("answers", List.of());

        List<Map<String, Object>> submissions = jdbc.queryForList("""
                SELECT id, questionnaire_id AS "questionnaireId", submitted_at AS "submittedAt"
                FROM clinic.questionnaire_submissions
                WHERE appointment_id = ?
                """, appointmentId);

        Map<String, Object> questionnaire;
        List<Map<String, Object>> questions;
        if (!submissions.isEmpty()) {
            Map<String, Object> submission = submissions.get(0);
            questionnaire = questionnaireById(access.asLong(submission.get("questionnaireId")));
            questions = questionnaire == null ? List.of()
                    : questions(((Number) questionnaire.get("id")).longValue());
            if (questionnaire == null) {
                Map<String, Object> active = activeForDoctor(doctorId);
                questionnaire = (Map<String, Object>) active.get("questionnaire");
                questions = (List<Map<String, Object>>) active.get("questions");
            }
            result.put("submission", submission);
            result.put("answers", jdbc.queryForList("""
                    SELECT a.question_id AS "questionId", a.answer_text AS "answerText",
                           q.question_text AS "questionText", q.question_type AS "questionType"
                    FROM clinic.questionnaire_answers a
                    JOIN clinic.questions q ON q.id = a.question_id
                    WHERE a.submission_id = ?
                    ORDER BY q.position
                    """, submission.get("id")));
            audit.log("READ", "questionnaire_submissions", access.asLong(submission.get("id")),
                    "Просмотр ответов на опросник");
        } else {
            Map<String, Object> active = activeForDoctor(doctorId);
            questionnaire = (Map<String, Object>) active.get("questionnaire");
            questions = (List<Map<String, Object>>) active.get("questions");
            if (questionnaire != null && user.isPatient() && "planned".equals(appointment.get("status"))) {
                result.put("canSubmit", true);
            }
        }
        result.put("questionnaire", questionnaire);
        result.put("questions", questions);
        return result;
    }

    @Transactional
    public Map<String, Object> submit(Long appointmentId, Requests.SubmitQuestionnaire request, UserPrincipal user) {
        if (!user.isPatient()) throw ApiException.forbidden("Опросник заполняет пациент");
        Map<String, Object> appointment = appointment(appointmentId);
        if (!user.getPatientId().equals(access.asLong(appointment.get("patientId")))) {
            throw ApiException.forbidden("Это не ваша запись");
        }
        if (!"planned".equals(appointment.get("status"))) {
            throw ApiException.conflict("Опросник можно заполнить только до завершения приёма");
        }
        Long doctorId = access.asLong(appointment.get("doctorId"));
        Map<String, Object> active = activeForDoctor(doctorId);
        Map<String, Object> questionnaire = (Map<String, Object>) active.get("questionnaire");
        if (questionnaire == null) throw ApiException.conflict("Врач ещё не опубликовал опросник");
        Long questionnaireId = ((Number) questionnaire.get("id")).longValue();
        Long existing = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.questionnaire_submissions WHERE appointment_id = ?
                """, Long.class, appointmentId);
        if (existing != null && existing > 0) {
            throw ApiException.conflict("Опросник уже заполнен");
        }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> questions = (List<Map<String, Object>>) active.get("questions");
        Map<Long, Map<String, Object>> byId = new LinkedHashMap<>();
        for (Map<String, Object> q : questions) {
            byId.put(((Number) q.get("id")).longValue(), q);
        }
        Map<Long, String> rawAnswers = new LinkedHashMap<>();
        for (Requests.Answer answer : request.answers()) {
            if (!byId.containsKey(answer.questionId())) {
                throw ApiException.badRequest("Ответ относится к вопросу другого опросника");
            }
            if (rawAnswers.containsKey(answer.questionId())) {
                throw ApiException.badRequest("На один вопрос дан более одного ответа");
            }
            rawAnswers.put(answer.questionId(), answer.answerText());
        }
        Map<Long, String> normalized = new LinkedHashMap<>();
        Set<Long> visible = new LinkedHashSet<>();
        for (Map<String, Object> q : questions) {
            Long qid = ((Number) q.get("id")).longValue();
            Long parentId = q.get("dependsOnQuestionId") == null ? null
                    : ((Number) q.get("dependsOnQuestionId")).longValue();
            boolean isVisible = parentId == null
                    || (visible.contains(parentId) && conditionMatches(byId.get(parentId), normalized.get(parentId),
                    String.valueOf(q.get("dependsOnValue"))));
            if (!isVisible) {
                if (rawAnswers.containsKey(qid) && notBlank(rawAnswers.get(qid))) {
                    throw ApiException.badRequest("Ответ дан на скрытый вопрос: " + q.get("text"));
                }
                continue;
            }
            visible.add(qid);
            String value = rawAnswers.get(qid);
            boolean required = Boolean.TRUE.equals(q.get("required"));
            if (!notBlank(value)) {
                if (required) throw ApiException.badRequest("Ответьте на обязательный вопрос: " + q.get("text"));
                continue;
            }
            normalized.put(qid, validateAnswer(q, value.trim()));
        }
        Long submissionId = jdbc.queryForObject("""
                INSERT INTO clinic.questionnaire_submissions(appointment_id, questionnaire_id)
                VALUES (?, ?) RETURNING id
                """, Long.class, appointmentId, questionnaireId);
        List<Object[]> batch = new ArrayList<>();
        for (Map.Entry<Long, String> entry : normalized.entrySet()) {
            batch.add(new Object[]{submissionId, entry.getKey(), questionnaireId, entry.getValue()});
        }
        if (!batch.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO clinic.questionnaire_answers(submission_id, question_id, questionnaire_id, answer_text)
                    VALUES (?, ?, ?, ?)
                    """, batch);
        }
        jdbc.update("""
                INSERT INTO clinic.notifications(user_id, kind, title, message, link)
                SELECT d.user_id, 'questionnaire', 'Заполнен опросник', ?, 'dashboard'
                FROM clinic.doctors d WHERE d.id = ?
                """, "Пациент заполнил предварительный опросник к приёму №" + appointmentId, doctorId);
        audit.log("SUBMIT", "questionnaire_submissions", submissionId,
                "Пациент заполнил опросник к приёму " + appointmentId);
        return forAppointment(appointmentId, user);
    }

    public List<Map<String, Object>> submissionsForDoctor(Long doctorId, UserPrincipal user) {
        if (!user.isDoctor() || !doctorId.equals(user.getDoctorId())) {
            throw ApiException.forbidden("Можно просматривать только свои опросники");
        }
        return jdbc.queryForList("""
                SELECT qs.id AS "submissionId", qs.appointment_id AS "appointmentId",
                       qs.questionnaire_id AS "questionnaireId", qs.submitted_at AS "submittedAt",
                       a.patient_name AS "patientName", a.patient_id AS "patientId",
                       a.starts_at AS "startsAt", q.title AS "questionnaireTitle", q.version
                FROM clinic.questionnaire_submissions qs
                JOIN clinic.appointment_details a ON a.id = qs.appointment_id
                JOIN clinic.questionnaires q ON q.id = qs.questionnaire_id
                WHERE a.doctor_id = ?
                ORDER BY qs.submitted_at DESC
                LIMIT 200
                """, doctorId);
    }

    private Map<String, Object> appointment(Long appointmentId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id AS "appointmentId", patient_id AS "patientId", patient_name AS "patientName",
                       doctor_id AS "doctorId", doctor_name AS "doctorName", status,
                       booking_type AS "bookingType", starts_at AS "startsAt", episode_id AS "episodeId"
                FROM clinic.appointment_details WHERE id = ?
                """, appointmentId);
        if (rows.isEmpty()) throw ApiException.notFound("Запись не найдена");
        return rows.get(0);
    }

    private Long insertQuestionnaire(Long doctorId, Integer version, String title, String description) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement("""
                    INSERT INTO clinic.questionnaires(doctor_id, version, title, description, is_active)
                    VALUES (?, ?, ?, ?, true)
                    """, new String[]{"id"});
            ps.setLong(1, doctorId);
            ps.setInt(2, version);
            ps.setString(3, title);
            ps.setString(4, description);
            return ps;
        }, keyHolder);
        Number key = keyHolder.getKey();
        if (key == null) throw ApiException.badRequest("Не удалось создать опросник");
        return key.longValue();
    }

    private Long insertQuestion(Long questionnaireId, int position, Requests.QuestionInput q) {
        String type = q.type() == null ? "" : q.type().trim();
        if (!List.of("text", "single_choice", "multiple_choice", "boolean", "number").contains(type)) {
            throw ApiException.badRequest("Неизвестный тип вопроса: " + q.type());
        }
        String optionsJson = null;
        if (List.of("single_choice", "multiple_choice").contains(type)) {
            List<String> options = q.options() == null ? List.of() : q.options().stream()
                    .filter(o -> o != null && !o.isBlank()).map(String::trim).distinct().toList();
            if (options.size() < 2) throw ApiException.badRequest("Для выбора нужно минимум два варианта ответа");
            try {
                optionsJson = objectMapper.writeValueAsString(options);
            } catch (Exception ex) {
                throw ApiException.badRequest("Не удалось сохранить варианты ответа");
            }
        }
        final String options = optionsJson;
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement("""
                    INSERT INTO clinic.questions(questionnaire_id, position, question_text, question_type,
                                                 options, is_required, help_text)
                    VALUES (?, ?, ?, ?, ?::jsonb, ?, ?)
                    """, new String[]{"id"});
            ps.setLong(1, questionnaireId);
            ps.setInt(2, position);
            ps.setString(3, q.text().trim());
            ps.setString(4, type);
            ps.setString(5, options);
            ps.setBoolean(6, Boolean.TRUE.equals(q.required()));
            ps.setString(7, q.helpText());
            return ps;
        }, keyHolder);
        Number key = keyHolder.getKey();
        if (key == null) throw ApiException.badRequest("Не удалось сохранить вопрос");
        return key.longValue();
    }

    private Map<String, Object> questionnaireById(Long questionnaireId) {
        if (questionnaireId == null) return null;
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, doctor_id AS "doctorId", version, title, description,
                       is_active AS "active", published_at AS "publishedAt"
                FROM clinic.questionnaires WHERE id = ?
                """, questionnaireId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private List<Map<String, Object>> questions(Long questionnaireId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, position, question_text AS "text", question_type AS "type",
                       options::text AS "optionsJson", is_required AS "required", help_text AS "helpText",
                       depends_on_question_id AS "dependsOnQuestionId", depends_on_value AS "dependsOnValue"
                FROM clinic.questions WHERE questionnaire_id = ? ORDER BY position
                """, questionnaireId);
        for (Map<String, Object> row : rows) {
            String json = (String) row.remove("optionsJson");
            if (json != null) {
                try {
                    row.put("options", objectMapper.readTree(json));
                } catch (Exception ex) {
                    row.put("options", List.of());
                }
            } else {
                row.put("options", List.of());
            }
        }
        return rows;
    }

    private void validateQuestions(List<Requests.QuestionInput> questions) {
        Set<String> keys = new LinkedHashSet<>();
        for (int i = 0; i < questions.size(); i++) {
            Requests.QuestionInput q = questions.get(i);
            String key = key(q, i);
            if (!keys.add(key)) throw ApiException.badRequest("Ключи вопросов должны быть уникальны");
            String type = q.type() == null ? "" : q.type().trim();
            if (!List.of("text", "single_choice", "multiple_choice", "boolean", "number").contains(type)) {
                throw ApiException.badRequest("Неизвестный тип вопроса: " + q.type());
            }
            if (List.of("single_choice", "multiple_choice").contains(type)) {
                long distinct = q.options() == null ? 0 : q.options().stream()
                        .filter(o -> o != null && !o.isBlank()).map(String::trim).distinct().count();
                if (distinct < 2) throw ApiException.badRequest("Для выбора нужно минимум два варианта ответа");
            }
        }
    }

    private String key(Requests.QuestionInput q, int index) {
        return q.key() == null || q.key().isBlank() ? "q" + (index + 1) : q.key().trim();
    }

    private boolean conditionMatches(Map<String, Object> parent, String answer, String expected) {
        if (parent == null || answer == null) return false;
        String type = String.valueOf(parent.get("type"));
        if ("multiple_choice".equals(type)) {
            try {
                List<String> values = objectMapper.readValue(answer, new TypeReference<List<String>>() {
                });
                return values.contains(expected);
            } catch (Exception ex) {
                return false;
            }
        }
        return answer.equals(expected);
    }

    private String validateAnswer(Map<String, Object> question, String value) {
        String type = String.valueOf(question.get("type"));
        if (value.length() > 5000) throw ApiException.badRequest("Ответ слишком длинный");
        switch (type) {
            case "number" -> {
                try {
                    new BigDecimal(value.replace(',', '.'));
                } catch (NumberFormatException ex) {
                    throw ApiException.badRequest("Вопрос «" + question.get("text") + "» требует число");
                }
                return value.replace(',', '.');
            }
            case "boolean" -> {
                if (!List.of("true", "false", "1", "0", "да", "нет").contains(value.toLowerCase())) {
                    throw ApiException.badRequest("Вопрос «" + question.get("text") + "» требует ответ да/нет");
                }
                return switch (value.toLowerCase()) {
                    case "true", "1", "да" -> "true";
                    default -> "false";
                };
            }
            case "single_choice" -> {
                List<String> options = options(question);
                if (!options.contains(value)) {
                    throw ApiException.badRequest("Выберите вариант из списка для вопроса «" + question.get("text") + "»");
                }
                return value;
            }
            case "multiple_choice" -> {
                List<String> options = options(question);
                List<String> selected;
                try {
                    selected = objectMapper.readValue(value, new TypeReference<List<String>>() {
                    });
                } catch (Exception ex) {
                    throw ApiException.badRequest("Некорректный формат множественного выбора");
                }
                if (selected.isEmpty() || !options.containsAll(selected)) {
                    throw ApiException.badRequest("Выберите допустимые варианты ответа");
                }
                try {
                    return objectMapper.writeValueAsString(selected);
                } catch (Exception ex) {
                    throw ApiException.badRequest("Не удалось сохранить ответ");
                }
            }
            default -> {
                return value;
            }
        }
    }

    private List<String> options(Map<String, Object> question) {
        Object raw = question.get("options");
        if (raw instanceof JsonNode node) {
            List<String> values = new ArrayList<>();
            node.forEach(v -> values.add(v.asText()));
            return values;
        }
        return List.of();
    }

    private boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }
}
