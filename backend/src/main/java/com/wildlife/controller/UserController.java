package com.wildlife.controller;

import com.wildlife.entity.AuditEntry;
import com.wildlife.service.UserManagementService;
import com.wildlife.service.UserManagementService.Changes;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Account management for every role; what each caller may do is decided in UserManagementService. */
@RestController
@RequestMapping("/api/users")
public class UserController {
    private final UserManagementService service;

    public UserController(UserManagementService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<UserManagementService.Directory> list(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(principal.getName()));
    }

    @PostMapping
    public ResponseEntity<UserManagementService.UserView> create(Authentication principal, @RequestBody Changes request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(principal.getName(), request));
    }

    @PatchMapping("/{id}")
    public UserManagementService.UserView update(Authentication principal, @PathVariable long id, @RequestBody Changes request) {
        return service.update(principal.getName(), id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Authentication principal, @PathVariable long id, @RequestParam(required = false) String reason) {
        service.delete(principal.getName(), id, reason);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/me/password")
    public ResponseEntity<Void> changeOwnPassword(Authentication principal, @RequestBody PasswordChange request) {
        service.changeOwnPassword(principal.getName(), request.current(), request.next());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/forest-admin-assignments")
    public UserManagementService.UserView assign(Authentication principal, @RequestBody Assignment request) {
        return service.assignForestAdmin(principal.getName(), request.identifier(), request.forests(), request.reason());
    }

    @GetMapping("/audit")
    public ResponseEntity<List<AuditEntry>> audit(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.audit(principal.getName()));
    }

    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> refused(org.springframework.web.server.ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).cacheControl(CacheControl.noStore()).body(Map.of("message", String.valueOf(error.getReason())));
    }

    public record PasswordChange(String current, String next) { }
    public record Assignment(String identifier, List<String> forests, String reason) { }
}
