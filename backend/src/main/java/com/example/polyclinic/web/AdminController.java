package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.AdminService;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {
    private final AdminService admin;

    public AdminController(AdminService admin) {
        this.admin = admin;
    }

    @GetMapping("/users")
    public List<Map<String, Object>> users(@AuthenticationPrincipal UserPrincipal user) {
        return admin.listUsers(user);
    }

    @PostMapping("/users")
    public Map<String, Object> createUser(@Valid @RequestBody Requests.CreateUser request,
                                          @AuthenticationPrincipal UserPrincipal user) {
        return admin.createUser(request, user);
    }

    @PatchMapping("/users/{userId}")
    public Map<String, Object> updateUser(@PathVariable Long userId,
                                          @Valid @RequestBody Requests.UpdateUser request,
                                          @AuthenticationPrincipal UserPrincipal user) {
        return admin.updateUser(userId, request, user);
    }

    @GetMapping("/audit")
    public List<Map<String, Object>> audit(@RequestParam(required = false) Long entityId,
                                           @RequestParam(required = false) String entityType,
                                           @AuthenticationPrincipal UserPrincipal user) {
        return admin.audit(entityId, entityType, user);
    }

    @GetMapping("/settings")
    public Map<String, Object> settings(@AuthenticationPrincipal UserPrincipal user) {
        return admin.settings(user);
    }

    @PutMapping("/settings")
    public Map<String, Object> updateSettings(@Valid @RequestBody Requests.SystemSettings request,
                                              @AuthenticationPrincipal UserPrincipal user) {
        return admin.updateSettings(request, user);
    }

    @PostMapping("/specialties")
    public Map<String, Object> createSpecialty(@Valid @RequestBody Requests.Specialty request,
                                               @AuthenticationPrincipal UserPrincipal user) {
        return admin.createSpecialty(request, user);
    }

    @PatchMapping("/specialties/{specialtyId}")
    public Map<String, Object> updateSpecialty(@PathVariable Long specialtyId,
                                               @Valid @RequestBody Requests.Specialty request,
                                               @AuthenticationPrincipal UserPrincipal user) {
        return admin.updateSpecialty(specialtyId, request, user);
    }
}
