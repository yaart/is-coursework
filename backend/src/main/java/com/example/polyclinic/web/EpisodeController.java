package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.EpisodeService;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/episodes")
public class EpisodeController {
    private final EpisodeService episodes;

    public EpisodeController(EpisodeService episodes) {
        this.episodes = episodes;
    }

    @GetMapping("/patient/{patientId}")
    public List<Map<String, Object>> patientEpisodes(@PathVariable Long patientId,
                                                     @AuthenticationPrincipal UserPrincipal user) {
        return episodes.list(patientId, user);
    }

    @PostMapping
    public Map<String, Object> create(@Valid @RequestBody Requests.CreateEpisode request,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return episodes.create(request, user);
    }

    @GetMapping("/{episodeId}")
    public Map<String, Object> get(@PathVariable Long episodeId,
                                   @AuthenticationPrincipal UserPrincipal user) {
        return episodes.get(episodeId, user);
    }

    @GetMapping("/{episodeId}/summary")
    public JsonNode summary(@PathVariable Long episodeId,
                            @AuthenticationPrincipal UserPrincipal user) {
        return episodes.summary(episodeId, user);
    }

    @PostMapping("/{episodeId}/close")
    public Map<String, Object> close(@PathVariable Long episodeId,
                                     @RequestParam(defaultValue = "false") boolean confirm,
                                     @AuthenticationPrincipal UserPrincipal user) {
        return episodes.setStatus(episodeId, "closed", confirm, user);
    }

    @PostMapping("/{episodeId}/reopen")
    public Map<String, Object> reopen(@PathVariable Long episodeId,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return episodes.setStatus(episodeId, "active", true, user);
    }

    @GetMapping("/{episodeId}/actions")
    public List<Map<String, Object>> actions(@PathVariable Long episodeId,
                                             @AuthenticationPrincipal UserPrincipal user) {
        return episodes.actions(episodeId, user);
    }

    @PostMapping("/{episodeId}/actions")
    public Map<String, Object> createAction(@PathVariable Long episodeId,
                                            @Valid @RequestBody Requests.CareAction request,
                                            @AuthenticationPrincipal UserPrincipal user) {
        return episodes.createAction(episodeId, request, user);
    }

    @PostMapping("/actions/{actionId}/cancel")
    public Map<String, Object> cancelAction(@PathVariable Long actionId,
                                            @AuthenticationPrincipal UserPrincipal user) {
        return episodes.cancelAction(actionId, user);
    }

    @GetMapping("/{episodeId}/appointments")
    public List<Map<String, Object>> appointments(@PathVariable Long episodeId,
                                                  @AuthenticationPrincipal UserPrincipal user) {
        return episodes.appointments(episodeId, user);
    }

    @GetMapping("/{episodeId}/study-results")
    public List<Map<String, Object>> studyResults(@PathVariable Long episodeId,
                                                  @AuthenticationPrincipal UserPrincipal user) {
        return episodes.studyResults(episodeId, user);
    }
}
