package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.QuestionnaireService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/questionnaires")
public class QuestionnaireController {
    private final QuestionnaireService questionnaires;

    public QuestionnaireController(QuestionnaireService questionnaires) {
        this.questionnaires = questionnaires;
    }

    @GetMapping("/doctor/{doctorId}")
    public Map<String, Object> active(@PathVariable Long doctorId) {
        return questionnaires.activeForDoctor(doctorId);
    }

    @PostMapping("/doctor/{doctorId}")
    public Map<String, Object> save(@PathVariable Long doctorId,
                                    @Valid @RequestBody Requests.SaveQuestionnaire request,
                                    @AuthenticationPrincipal UserPrincipal user) {
        return questionnaires.save(doctorId, request, user);
    }

    @GetMapping("/doctor/{doctorId}/submissions")
    public List<Map<String, Object>> submissions(@PathVariable Long doctorId,
                                                 @AuthenticationPrincipal UserPrincipal user) {
        return questionnaires.submissionsForDoctor(doctorId, user);
    }

    @GetMapping("/appointment/{appointmentId}")
    public Map<String, Object> forAppointment(@PathVariable Long appointmentId,
                                              @AuthenticationPrincipal UserPrincipal user) {
        return questionnaires.forAppointment(appointmentId, user);
    }

    @PostMapping("/appointment/{appointmentId}/submit")
    public Map<String, Object> submit(@PathVariable Long appointmentId,
                                      @Valid @RequestBody Requests.SubmitQuestionnaire request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return questionnaires.submit(appointmentId, request, user);
    }
}
