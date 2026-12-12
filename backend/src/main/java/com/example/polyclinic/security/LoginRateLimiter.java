package com.example.polyclinic.security;

import com.example.polyclinic.exception.RateLimitException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

@Service
public class LoginRateLimiter {
    private final int maxFailures;
    private final Duration window;
    private final Map<String, Deque<Instant>> failures = new HashMap<>();

    public LoginRateLimiter(@Value("${app.login.max-failures:5}") int maxFailures,
                            @Value("${app.login.window-minutes:15}") long windowMinutes) {
        if (maxFailures < 1 || windowMinutes < 1) {
            throw new IllegalStateException("Login rate-limit settings must be positive");
        }
        this.maxFailures = maxFailures;
        this.window = Duration.ofMinutes(windowMinutes);
    }

    public synchronized void check(String key) {
        Deque<Instant> attempts = failures.get(key);
        if (attempts == null) {
            return;
        }
        Instant cutoff = Instant.now().minus(window);
        while (!attempts.isEmpty() && attempts.peekFirst().isBefore(cutoff)) {
            attempts.removeFirst();
        }
        if (attempts.isEmpty()) {
            failures.remove(key);
            return;
        }
        if (attempts.size() >= maxFailures) {
            long retryAfter = Math.max(1, Duration.between(Instant.now(), attempts.peekFirst().plus(window)).toSeconds());
            throw new RateLimitException(retryAfter, "Слишком много неудачных попыток входа. Повторите позже.");
        }
    }

    public synchronized void success(String key) {
        failures.remove(key);
    }

    public synchronized void failure(String key) {
        Deque<Instant> attempts = failures.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        Instant cutoff = Instant.now().minus(window);
        while (!attempts.isEmpty() && attempts.peekFirst().isBefore(cutoff)) {
            attempts.removeFirst();
        }
        attempts.addLast(Instant.now());
        if (attempts.size() > maxFailures * 4) {
            while (attempts.size() > maxFailures) {
                attempts.removeFirst();
            }
        }
        if (failures.size() > 10_000) {
            failures.entrySet().removeIf(entry -> entry.getValue().isEmpty()
                    || entry.getValue().peekLast().isBefore(cutoff));
        }
    }
}
