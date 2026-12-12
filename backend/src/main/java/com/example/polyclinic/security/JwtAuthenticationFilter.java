package com.example.polyclinic.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Map;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {
    private final JwtService jwtService;
    private final UserDirectory users;
    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(JwtService jwtService, UserDirectory users, ObjectMapper objectMapper) {
        this.jwtService = jwtService;
        this.users = users;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(7).trim();
        try {
            JwtService.ParsedToken parsed = jwtService.parse(token);
            UserPrincipal principal = users.load(parsed.userId());
            if (principal == null) {
                writeError(response, 401, "Пользователь не найден");
                return;
            }
            if (principal.isBlocked()) {
                writeError(response, 403, "Учётная запись заблокирована");
                return;
            }
            if (parsed.tokenVersion() != principal.getTokenVersion()) {
                writeError(response, 401, "Сессия завершена. Войдите снова");
                return;
            }
            if (principal.isMustChangePassword() && !passwordChangeAllowed(request)) {
                writeError(response, 403,
                        "Сначала смените временный пароль",
                        "PASSWORD_CHANGE_REQUIRED");
                return;
            }
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
            SecurityContextHolder.getContext().setAuthentication(authentication);
        } catch (Exception ex) {
            writeError(response, 401, "Сессия истекла или токен недействителен");
            return;
        }

        filterChain.doFilter(request, response);
    }

    private boolean passwordChangeAllowed(HttpServletRequest request) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) return true;
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return "/api/auth/me".equals(path)
                || "/api/auth/password".equals(path)
                || "/api/auth/logout".equals(path);
    }

    private void writeError(HttpServletResponse response, int status, String message) throws IOException {
        writeError(response, status, message, "UNAUTHORIZED");
    }

    private void writeError(HttpServletResponse response, int status, String message, String code)
            throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getWriter(), Map.of(
                "error", message,
                "code", code,
                "status", status
        ));
    }
}
