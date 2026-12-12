package com.example.polyclinic.exception;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> handleApi(ApiException ex) {
        return body(ex.getStatus(), ex.getMessage(), ex.getCode());
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<Map<String, Object>> handleRateLimit(RateLimitException ex) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("Retry-After", String.valueOf(ex.getRetryAfterSeconds()));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", ex.getMessage());
        body.put("code", "RATE_LIMITED");
        body.put("status", HttpStatus.TOO_MANY_REQUESTS.value());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).headers(headers).body(body);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidation(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(this::fieldMessage)
                .distinct()
                .collect(Collectors.joining("; "));
        return body(HttpStatus.BAD_REQUEST, message.isBlank() ? "Проверьте заполнение полей" : message, "VALIDATION_ERROR");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException ex) {
        return body(HttpStatus.BAD_REQUEST, "Некорректный формат данных запроса", "BAD_JSON");
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> handleDenied(AccessDeniedException ex) {
        return body(HttpStatus.FORBIDDEN, "Недостаточно прав для выполнения операции", "FORBIDDEN");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNoResource(NoResourceFoundException ex) {
        return body(HttpStatus.NOT_FOUND, "Ресурс не найден", "NOT_FOUND");
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String, Object>> handleDatabase(DataAccessException ex) {
        String raw = rootMessage(ex);
        String friendly = translate(raw);
        if (friendly == null) {
            log.error("Database operation failed: {}", raw);
            return body(HttpStatus.BAD_REQUEST,
                    "Не удалось выполнить операцию. Проверьте данные и попробуйте ещё раз.", "DATABASE_ERROR");
        }
        return body(HttpStatus.BAD_REQUEST, friendly, "DATABASE_RULE");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleOther(Exception ex) {
        log.error("Unhandled error", ex);
        return body(HttpStatus.INTERNAL_SERVER_ERROR, "Внутренняя ошибка сервера", "INTERNAL_ERROR");
    }

    private ResponseEntity<Map<String, Object>> body(HttpStatus status, String message, String code) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", message);
        body.put("code", code);
        body.put("status", status.value());
        return ResponseEntity.status(status).body(body);
    }

    private String fieldMessage(FieldError error) {
        return error.getField() + ": " + (error.getDefaultMessage() == null ? "некорректное значение" : error.getDefaultMessage());
    }

    private String rootMessage(Throwable ex) {
        Throwable cause = ex;
        while (cause.getCause() != null) {
            cause = cause.getCause();
        }
        return cause.getMessage() == null ? ex.getMessage() : cause.getMessage();
    }

    private String translate(String raw) {
        if (raw == null) return null;
        String m = raw;
        if (m.contains("duplicate key") && m.contains("patients_oms_number_key")) return "Полис ОМС уже зарегистрирован";
        if (m.contains("duplicate key") && m.contains("users_login_key")) return "Такой логин уже занят";
        if (m.contains("duplicate key") && m.contains("appointment_occupied_slot")) return "Этот слот уже занят";
        if (m.contains("duplicate key") && m.contains("appointment_active_action")) return "Направление уже использовано для записи";
        if (m.contains("duplicate key") && m.contains("one_active_questionnaire")) return "У врача уже есть активный опросник";
        if (m.contains("exclusion_violation") || m.contains("conflicting key value violates exclusion")) {
            if (m.contains("appointments") || m.contains("patient_id")) return "У пациента уже есть приём в это время";
            return "Интервалы пересекаются";
        }
        if (m.contains("Daily quota exhausted")) return "Квота на этот тип записи на выбранный день исчерпана";
        if (m.contains("Referral required")) return "Для этой специальности требуется направление";
        if (m.contains("Slot is in the past")) return "Нельзя записаться на прошедшее время";
        if (m.contains("Action is not available")) return "Направление уже использовано или отменено";
        if (m.contains("Invalid referral patient, kind or specialty")) return "Направление не подходит этому пациенту или специальности";
        if (m.contains("Planned appointment not found")) return "Запись не найдена или уже не может быть изменена";
        if (m.contains("Offer expired")) return "Срок предложения истёк";
        if (m.contains("Offer belongs to another patient")) return "Это предложение относится к другому пациенту";
        if (m.contains("Explicit confirmation required for unfinished episode")) {
            return "В эпизоде есть незавершённые мероприятия или будущие приёмы. Подтвердите закрытие явно.";
        }
        if (m.contains("Schedule already has slots")) return "Расписание уже сгенерировано";
        if (m.contains("Schedule with appointment history is immutable")) return "Расписание с историей приёмов нельзя изменить";
        if (m.contains("Terminal appointment is immutable")) return "Завершённую, отменённую запись или неявку нельзя изменить";
        if (m.contains("Completion requires episode and medical note")) return "Для завершения приёма нужны эпизод и медицинская запись";
        if (m.contains("Only a planned appointment note may be edited")) return "Медицинскую запись можно изменить только до завершения приёма";
        if (m.contains("Cannot reassign episode after writing a note")) return "Нельзя сменить эпизод после создания медицинской записи";
        if (m.contains("Used questionnaire is immutable")) return "Использованный опросник неизменяем. Опубликуйте новую версию.";
        if (m.contains("Questionnaire belongs to another doctor")) return "Опросник относится к другому врачу";
        if (m.contains("Invalid profile role or birth date")) return "Дата рождения или роль профиля заполнены неверно";
        if (m.contains("Daily quota exceeded")) return "Квота не может быть меньше уже занятого количества";
        if (m.contains("Three quotas must sum")) return "Сумма трёх квот должна равняться числу слотов";
        if (m.contains("Invalid break or slot overlaps break")) return "Перерыв или слот выходит за пределы рабочего дня";
        if (m.contains("Slot outside schedule or invalid duration")) return "Слот не соответствует расписанию";
        if (m.contains("Actor is blocked or missing")) return "Учётная запись заблокирована";
        if (m.contains("Hold and appointment mismatch")) return "Резерв и запись не согласованы";
        if (m.contains("Invalid medical note or addendum")) return "Медицинская запись или дополнение заполнены неверно";
        return null;
    }
}
