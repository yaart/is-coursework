package com.example.polyclinic.security;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

public class UserPrincipal implements UserDetails {
    private final Long userId;
    private final String login;
    private final String role;
    private final Long patientId;
    private final Long doctorId;
    private final String fullName;
    private final boolean blocked;
    private final int tokenVersion;
    private final boolean mustChangePassword;

    public UserPrincipal(Long userId, String login, String role, Long patientId, Long doctorId,
                         String fullName, boolean blocked, int tokenVersion, boolean mustChangePassword) {
        this.userId = userId;
        this.login = login;
        this.role = role;
        this.patientId = patientId;
        this.doctorId = doctorId;
        this.fullName = fullName;
        this.blocked = blocked;
        this.tokenVersion = tokenVersion;
        this.mustChangePassword = mustChangePassword;
    }

    public Long getUserId() {
        return userId;
    }

    public String getLogin() {
        return login;
    }

    public String getRole() {
        return role;
    }

    public Long getPatientId() {
        return patientId;
    }

    public Long getDoctorId() {
        return doctorId;
    }

    public String getFullName() {
        return fullName;
    }

    public boolean isBlocked() {
        return blocked;
    }

    public int getTokenVersion() {
        return tokenVersion;
    }

    public boolean isMustChangePassword() {
        return mustChangePassword;
    }

    public boolean isPatient() {
        return "patient".equals(role);
    }

    public boolean isDoctor() {
        return "doctor".equals(role);
    }

    public boolean isRegistrar() {
        return "registrar".equals(role);
    }

    public boolean isAdmin() {
        return "admin".equals(role);
    }

    public boolean isStaff() {
        return isRegistrar() || isAdmin();
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role.toUpperCase()));
    }

    @Override
    public String getPassword() {
        return "";
    }

    @Override
    public String getUsername() {
        return login;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return !blocked;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return !blocked;
    }
}
