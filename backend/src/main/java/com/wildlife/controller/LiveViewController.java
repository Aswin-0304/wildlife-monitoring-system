package com.wildlife.controller;

import com.wildlife.service.LiveViewService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** Opening, keeping and ending a live video view (see LiveViewService). */
@RestController
@RequestMapping("/api/live-views")
public class LiveViewController {
    private final LiveViewService views;

    public LiveViewController(LiveViewService views) { this.views = views; }

    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    public LiveViewService.Opened start(Authentication principal, @RequestBody LiveViewService.Start request) { return views.start(principal.getName(), request); }

    @PutMapping("/{id}")
    public LiveViewService.Opened keep(Authentication principal, @PathVariable String id) { return views.keep(principal.getName(), id); }

    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void end(Authentication principal, @PathVariable String id, @RequestParam(required = false) String reason) { views.end(principal.getName(), id, reason); }
}
