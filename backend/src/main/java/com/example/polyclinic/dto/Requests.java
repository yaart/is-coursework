package com.example.polyclinic.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Past;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;

public final class Requests {
    private Requests() {
    }

    public record Login(
            @NotBlank(message = "укажите логин") String login,
            @NotBlank(message = "укажите пароль") String password) {
    }

    public record RegisterPatient(
            @NotBlank(message = "укажите логин")
            @Size(min = 3, max = 64, message = "логин должен быть от 3 до 64 символов") String login,
            @NotBlank(message = "укажите пароль")
            @Size(min = 8, max = 72, message = "пароль должен быть от 8 до 72 символов") String password,
            @NotBlank(message = "укажите ФИО") @Size(max = 200) String fullName,
            @NotNull(message = "укажите дату рождения") @Past(message = "дата рождения должна быть в прошлом") LocalDate birthDate,
            @NotBlank(message = "укажите полис ОМС")
            @Pattern(regexp = "\\d{16}", message = "полис ОМС должен состоять из 16 цифр") String omsNumber) {
    }

    public record CreatePatient(
            @NotBlank(message = "укажите логин")
            @Size(min = 3, max = 64, message = "логин должен быть от 3 до 64 символов") String login,
            @NotBlank(message = "укажите ФИО") @Size(max = 200) String fullName,
            @NotNull(message = "укажите дату рождения") @Past(message = "дата рождения должна быть в прошлом") LocalDate birthDate,
            @NotBlank(message = "укажите полис ОМС")
            @Pattern(regexp = "\\d{16}", message = "полис ОМС должен состоять из 16 цифр") String omsNumber) {
    }

    public record ChangePassword(
            @NotBlank(message = "укажите текущий пароль") String currentPassword,
            @NotBlank(message = "укажите новый пароль")
            @Size(min = 8, max = 72, message = "пароль должен быть от 8 до 72 символов") String newPassword) {
    }

    public record BookAppointment(
            Long patientId,
            @NotNull(message = "выберите слот") Long slotId,
            @NotBlank(message = "укажите тип записи") String bookingType,
            Long careActionId) {
    }

    public record MoveAppointment(@NotNull(message = "выберите новый слот") Long slotId) {
    }

    public record CompleteAppointment(
            Long episodeId,
            @NotBlank(message = "заполните жалобы") String complaints,
            @NotBlank(message = "заполните результаты осмотра") String examination,
            @NotBlank(message = "укажите диагноз") String diagnosis,
            @NotBlank(message = "укажите рекомендации") String recommendations) {
    }

    public record Addendum(@NotBlank(message = "введите текст дополнения") String content) {
    }

    public record StudyResult(
            @NotNull(message = "выберите назначение") Long careActionId,
            @NotBlank(message = "введите результат") String resultText) {
    }

    public record CreateEpisode(
            @NotNull(message = "выберите пациента") Long patientId,
            @NotBlank(message = "укажите название эпизода") String title) {
    }

    public record CareAction(
            @NotBlank(message = "укажите вид назначения") String kind,
            Long targetSpecialtyId,
            @NotBlank(message = "укажите название") String title) {
    }

    public record WaitlistEntry(
            Long patientId,
            @NotNull(message = "выберите специальность") Long specialtyId,
            @NotBlank(message = "укажите тип записи") String bookingType,
            Long careActionId,
            @NotNull(message = "укажите начало удобного периода") OffsetDateTime preferredFrom,
            @NotNull(message = "укажите конец удобного периода") OffsetDateTime preferredUntil) {
    }

    public record QuestionInput(
            String key,
            @NotBlank(message = "введите текст вопроса") String text,
            @NotBlank(message = "укажите тип вопроса") String type,
            List<String> options,
            Boolean required,
            String helpText,
            String dependsOnKey,
            String dependsOnValue) {
    }

    public record SaveQuestionnaire(
            @NotBlank(message = "укажите название опросника") String title,
            String description,
            @NotEmpty(message = "добавьте хотя бы один вопрос") List<@Valid QuestionInput> questions) {
    }

    public record Answer(
            @NotNull(message = "укажите вопрос") Long questionId,
            String answerText) {
    }

    public record SubmitQuestionnaire(
            @NotEmpty(message = "ответьте хотя бы на один вопрос") List<@Valid Answer> answers) {
    }

    public record CreateUser(
            @NotBlank(message = "укажите логин") @Size(min = 3, max = 64) String login,
            @Size(min = 8, max = 72) String password,
            @NotBlank(message = "укажите роль") String role,
            @NotBlank(message = "укажите ФИО") String fullName,
            @Past(message = "дата рождения должна быть в прошлом") LocalDate birthDate,
            @Pattern(regexp = "\\d{16}", message = "полис ОМС должен состоять из 16 цифр") String omsNumber,
            List<Long> specialtyIds) {
    }

    public record UpdateUser(
            @Size(min = 3, max = 64) String login,
            @Size(min = 8, max = 72) String password,
            String fullName,
            Boolean blocked) {
    }

    public record UpdatePatient(
            @NotBlank(message = "укажите ФИО") String fullName,
            @NotNull(message = "укажите дату рождения") @Past(message = "дата рождения должна быть в прошлом") LocalDate birthDate,
            @NotBlank(message = "укажите полис ОМС")
            @Pattern(regexp = "\\d{16}", message = "полис ОМС должен состоять из 16 цифр") String omsNumber) {
    }

    public record ScheduleBreak(
            @NotNull(message = "укажите начало перерыва") LocalTime start,
            @NotNull(message = "укажите конец перерыва") LocalTime end) {
    }

    public record CreateSchedule(
            @NotNull(message = "выберите врача") Long doctorId,
            @NotNull(message = "выберите специальность") Long specialtyId,
            @NotNull(message = "укажите дату") LocalDate workDate,
            @NotNull(message = "укажите начало работы") LocalTime startTime,
            @NotNull(message = "укажите конец работы") LocalTime endTime,
            @NotNull(message = "укажите длительность приёма")
            @Min(value = 5, message = "минимум 5 минут")
            @Max(value = 240, message = "максимум 240 минут") Integer slotMinutes,
            OffsetDateTime releaseAt,
            List<@Valid ScheduleBreak> breaks,
            @NotNull(message = "укажите квоту самозаписи") @Min(0) Integer selfQuota,
            @NotNull(message = "укажите квоту по направлениям") @Min(0) Integer referralQuota,
            @NotNull(message = "укажите квоту повторных приёмов") @Min(0) Integer followupQuota) {
    }

    public record UpdateQuotas(
            @NotNull(message = "укажите квоту самозаписи") @Min(0) Integer selfQuota,
            @NotNull(message = "укажите квоту по направлениям") @Min(0) Integer referralQuota,
            @NotNull(message = "укажите квоту повторных приёмов") @Min(0) Integer followupQuota) {
    }

    public record Specialty(
            @NotBlank(message = "укажите название специальности") String name,
            Boolean selfBookingAllowed) {
    }

    public record SystemSettings(
            @NotNull(message = "укажите срок резерва")
            @Min(value = 1, message = "минимум 1 минута")
            @Max(value = 1440, message = "максимум 1440 минут") Integer holdMinutes,
            @NotNull(message = "укажите срок неактивности эпизода")
            @Min(value = 1, message = "минимум 1 день")
            @Max(value = 3650, message = "максимум 3650 дней") Integer inactivityDays) {
    }

    public record Block(Boolean blocked) {
    }
}
