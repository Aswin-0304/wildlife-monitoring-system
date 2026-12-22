package com.wildlife.controller;

import com.wildlife.entity.AuditEntry;
import com.wildlife.service.AuditService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;

/** The Audit Log (SRS FR-AUD). Entries are never edited or deleted through the API (FR-RET-003, 004). */
@RestController
@RequestMapping("/api/audit")
public class AuditController {
    private final AuditService service;

    public AuditController(AuditService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<AuditService.Page> list(Authentication principal, @RequestParam(required = false) String q, @RequestParam(required = false) String action,
                                                  @RequestParam(required = false) String forest,
                                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
                                                  @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
                                                  @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(principal.getName(), new AuditService.Query(q, action, forest, from, to, page, size)));
    }

    @PostMapping("/activity")
    public ResponseEntity<AuditEntry> activity(Authentication principal, @RequestBody AuditService.Activity request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.activity(principal.getName(), request));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> refused(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).cacheControl(CacheControl.noStore()).body(Map.of("message", String.valueOf(error.getReason())));
    }
}
