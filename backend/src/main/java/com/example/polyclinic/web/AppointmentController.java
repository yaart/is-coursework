package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.AppointmentService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/appointments")
public class AppointmentController {
    private final AppointmentService appointments;

    public AppointmentController(AppointmentService appointments) {
        this.appointments = appointments;
    }

    @GetMapping
    public List<Map<String, Object>> list(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long patientId,
            @RequestParam(required = false) Long doctorId,
            @AuthenticationPrincipal UserPrincipal user) {
        return appointments.list(user, from, to, status, patientId, doctorId);
    }

    @GetMapping("/{appointmentId}")
    public Map<String, Object> get(@PathVariable Long appointmentId,
                                   @AuthenticationPrincipal UserPrincipal user) {
        return appointments.get(appointmentId, user);
    }

    @PostMapping
    public Map<String, Object> book(@Valid @RequestBody Requests.BookAppointment request,
                                    @AuthenticationPrincipal UserPrincipal user) {
        return appointments.book(request, user);
    }

    @PostMapping("/{appointmentId}/cancel")
    public Map<String, Object> cancel(@PathVariable Long appointmentId,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return appointments.cancel(appointmentId, user);
    }

    @PostMapping("/{appointmentId}/move")
    public Map<String, Object> move(@PathVariable Long appointmentId,
                                    @Valid @RequestBody Requests.MoveAppointment request,
                                    @AuthenticationPrincipal UserPrincipal user) {
        return appointments.move(appointmentId, request, user);
    }

    @PostMapping("/{appointmentId}/complete")
    public Map<String, Object> complete(@PathVariable Long appointmentId,
                                        @Valid @RequestBody Requests.CompleteAppointment request,
                                        @AuthenticationPrincipal UserPrincipal user) {
        return appointments.complete(appointmentId, request, user);
    }

    @PostMapping("/{appointmentId}/no-show")
    public Map<String, Object> noShow(@PathVariable Long appointmentId,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return appointments.noShow(appointmentId, user);
    }

    @GetMapping("/{appointmentId}/notes")
    public Map<String, Object> notes(@PathVariable Long appointmentId,
                                     @AuthenticationPrincipal UserPrincipal user) {
        return appointments.notes(appointmentId, user);
    }

    @PostMapping("/notes/{noteId}/addenda")
    public Map<String, Object> addendum(@PathVariable Long noteId,
                                        @Valid @RequestBody Requests.Addendum request,
                                        @AuthenticationPrincipal UserPrincipal user) {
        return appointments.addAddendum(noteId, request, user);
    }

    @PostMapping("/study-results")
    public Map<String, Object> studyResult(@Valid @RequestBody Requests.StudyResult request,
                                           @AuthenticationPrincipal UserPrincipal user) {
        return appointments.addStudyResult(request, user);
    }
}
