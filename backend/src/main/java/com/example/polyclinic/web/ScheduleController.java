package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.ScheduleService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/schedules")
@PreAuthorize("hasRole('ADMIN')")
public class ScheduleController {
    private final ScheduleService schedules;

    public ScheduleController(ScheduleService schedules) {
        this.schedules = schedules;
    }

    @GetMapping
    public List<Map<String, Object>> list(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Long doctorId,
            @AuthenticationPrincipal UserPrincipal user) {
        return schedules.list(from, to, doctorId, user);
    }

    @GetMapping("/{scheduleId}")
    public Map<String, Object> get(@PathVariable Long scheduleId,
                                   @AuthenticationPrincipal UserPrincipal user) {
        return schedules.get(scheduleId, user);
    }

    @GetMapping("/{scheduleId}/slots")
    public List<Map<String, Object>> slots(@PathVariable Long scheduleId,
                                           @AuthenticationPrincipal UserPrincipal user) {
        return schedules.slots(scheduleId, user);
    }

    @PostMapping
    public Map<String, Object> create(@Valid @RequestBody Requests.CreateSchedule request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return schedules.create(request, user);
    }

    @PutMapping("/{scheduleId}")
    public Map<String, Object> update(@PathVariable Long scheduleId,
                                      @Valid @RequestBody Requests.CreateSchedule request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return schedules.update(scheduleId, request, user);
    }

    @DeleteMapping("/{scheduleId}")
    public Map<String, Object> delete(@PathVariable Long scheduleId,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return schedules.delete(scheduleId, user);
    }

    @PutMapping("/{scheduleId}/quotas")
    public Map<String, Object> quotas(@PathVariable Long scheduleId,
                                      @Valid @RequestBody Requests.UpdateQuotas request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return schedules.updateQuotas(scheduleId, request, user);
    }
}
