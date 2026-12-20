package com.wildlife.controller;

import com.wildlife.service.SettingsService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/** Global Admin Settings (SRS FR-SET-001 to 012). The service refuses every role but Executive Admin for the full settings. */
@RestController
@RequestMapping("/api/settings")
public class SettingsController {
    private final SettingsService settings;

    public SettingsController(SettingsService settings) { this.settings = settings; }

    @GetMapping
    public ResponseEntity<SettingsService.Full> read(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(settings.read(principal.getName()));
    }

    @PutMapping
    public SettingsService.Full update(Authentication principal, @RequestBody SettingsService.Full request) {
        return settings.update(principal.getName(), request);
    }

    @GetMapping("/workspace")
    public ResponseEntity<SettingsService.Workspace> workspace() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(settings.workspace());
    }

    @ExceptionHandler(SettingsService.InvalidSettings.class)
    public ResponseEntity<Map<String, Object>> invalid(SettingsService.InvalidSettings failure) {
        return ResponseEntity.badRequest().body(Map.of("message", "Some settings are not valid. Nothing was saved.", "problems", failure.problems));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> refused(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason() == null ? "Request refused." : failure.getReason()));
    }
}
