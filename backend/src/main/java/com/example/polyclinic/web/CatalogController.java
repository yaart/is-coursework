package com.example.polyclinic.web;

import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.CatalogService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/catalog")
public class CatalogController {
    private final CatalogService catalog;

    public CatalogController(CatalogService catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/specialties")
    public List<Map<String, Object>> specialties() {
        return catalog.specialties();
    }

    @GetMapping("/doctors")
    public List<Map<String, Object>> doctors(@RequestParam(required = false) Long specialtyId) {
        return catalog.doctors(specialtyId);
    }

    @GetMapping("/doctors/{doctorId}")
    public Map<String, Object> doctor(@PathVariable Long doctorId) {
        return catalog.doctor(doctorId);
    }

    @GetMapping("/doctors/{doctorId}/specialties")
    public List<Map<String, Object>> doctorSpecialties(@PathVariable Long doctorId) {
        return catalog.specialtiesForDoctor(doctorId);
    }

    @GetMapping("/slots")
    public List<Map<String, Object>> slots(
            @RequestParam Long specialtyId,
            @RequestParam(required = false) Long doctorId,
            @RequestParam(defaultValue = "self") String bookingType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime until,
            @RequestParam(required = false) Long careActionId,
            @RequestParam(required = false) Long patientId,
            @AuthenticationPrincipal UserPrincipal user) {
        return catalog.availableSlots(specialtyId, doctorId, bookingType, from, until, careActionId, patientId, user);
    }

    @GetMapping("/care-actions")
    public List<Map<String, Object>> careActions(
            @RequestParam(required = false) Long patientId,
            @RequestParam(required = false) String kind,
            @RequestParam(required = false) Long specialtyId,
            @AuthenticationPrincipal UserPrincipal user) {
        Long target = patientId;
        if (user.isPatient()) target = user.getPatientId();
        if (target == null) throw com.example.polyclinic.exception.ApiException.badRequest("Выберите пациента");
        return catalog.careActions(target, kind, specialtyId, user);
    }
}
