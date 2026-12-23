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

    /** Renames the RANGER or FOREST_ADMIN role for the whole company. Body: {"title": "Forest Guard"}. Executive Admin only. */
    @PutMapping("/role-names/{role}")
    public SettingsService.Workspace renameRole(Authentication principal, @PathVariable String role, @RequestBody Map<String, String> request) {
        return settings.renameRole(principal.getName(), role, request == null ? null : request.get("title"));
    }

    /** The Ranger role's name in one forest; an empty title goes back to the company name. Forest Admin (own forests) or Executive Admin. */
    @PutMapping("/forest-role-names/{forestId}")
    public SettingsService.Workspace renameForestRanger(Authentication principal, @PathVariable String forestId, @RequestBody Map<String, String> request) {
        return settings.renameForestRanger(principal.getName(), forestId, request == null ? null : request.get("title"));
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
