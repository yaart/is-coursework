package com.example.polyclinic.security;

import com.example.polyclinic.exception.ApiException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class CurrentUser {
    private CurrentUser() {
    }

    public static UserPrincipal get() {
        UserPrincipal principal = getOrNull();
        if (principal == null) {
            throw ApiException.unauthorized("Требуется авторизация");
        }
        return principal;
    }

    public static UserPrincipal getOrNull() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof UserPrincipal principal) {
            return principal;
        }
        return null;
    }
}
