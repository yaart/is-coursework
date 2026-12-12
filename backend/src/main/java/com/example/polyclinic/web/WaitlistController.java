package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.WaitlistService;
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
@RequestMapping("/api/waitlist")
public class WaitlistController {
    private final WaitlistService waitlist;

    public WaitlistController(WaitlistService waitlist) {
        this.waitlist = waitlist;
    }

    @GetMapping
    public List<Map<String, Object>> list(@RequestParam(required = false) String status,
                                          @RequestParam(required = false) Long specialtyId,
                                          @AuthenticationPrincipal UserPrincipal user) {
        return waitlist.list(user, status, specialtyId);
    }

    @PostMapping
    public Map<String, Object> join(@Valid @RequestBody Requests.WaitlistEntry request,
                                    @AuthenticationPrincipal UserPrincipal user) {
        return waitlist.join(request, user);
    }

    @PostMapping("/{waitlistId}/cancel")
    public Map<String, Object> cancel(@PathVariable Long waitlistId,
                                      @AuthenticationPrincipal UserPrincipal user) {
        return waitlist.cancel(waitlistId, user);
    }

    @GetMapping("/offers")
    public List<Map<String, Object>> offers(@AuthenticationPrincipal UserPrincipal user) {
        return waitlist.offers(user);
    }

    @PostMapping("/holds/{holdId}/confirm")
    public Map<String, Object> confirm(@PathVariable Long holdId,
                                       @AuthenticationPrincipal UserPrincipal user) {
        return waitlist.confirm(holdId, user);
    }

    @PostMapping("/holds/{holdId}/decline")
    public Map<String, Object> decline(@PathVariable Long holdId,
                                       @AuthenticationPrincipal UserPrincipal user) {
        return waitlist.decline(holdId, user);
    }

    @PostMapping("/offer-slot/{slotId}")
    public Map<String, Object> offer(@PathVariable Long slotId,
                                     @AuthenticationPrincipal UserPrincipal user) {
        return waitlist.offerSlot(slotId, user);
    }
}
