package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.AuthService;
import com.example.polyclinic.service.PatientService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/patients")
public class PatientController {
    private final PatientService patients;
    private final AuthService authService;

    public PatientController(PatientService patients, AuthService authService) {
        this.patients = patients;
        this.authService = authService;
    }

    @GetMapping
    public List<Map<String, Object>> list(@RequestParam(required = false) String search,
                                          @AuthenticationPrincipal UserPrincipal user) {
        return patients.list(search, user);
    }

    @GetMapping("/{patientId}")
    public Map<String, Object> get(@PathVariable Long patientId, @AuthenticationPrincipal UserPrincipal user) {
        return patients.get(patientId, user);
    }

    @PatchMapping("/{patientId}")
    public Map<String, Object> update(@PathVariable Long patientId,
                                      @Valid @RequestBody Requests.UpdatePatient request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return patients.update(patientId, request, user);
    }

    @GetMapping("/duplicates")
    public List<Map<String, Object>> duplicates(@RequestParam String fullName,
                                                @RequestParam LocalDate birthDate,
                                                @RequestParam(required = false) String omsNumber,
                                                @AuthenticationPrincipal UserPrincipal user) {
        return patients.duplicates(fullName, birthDate, omsNumber, user);
    }

    @PostMapping
    public Map<String, Object> create(@Valid @RequestBody Requests.CreatePatient request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        if (!user.isStaff()) {
            throw com.example.polyclinic.exception.ApiException.forbidden("Создавать пациентов может сотрудник регистратуры");
        }
        return authService.registerByStaff(request, user);
    }
}
