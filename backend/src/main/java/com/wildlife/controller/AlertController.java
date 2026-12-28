package com.wildlife.controller;

import com.wildlife.entity.Alert;
import com.wildlife.service.AlertService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/alerts")
public class AlertController {
    private final AlertService service;

    public AlertController(AlertService service) { this.service = service; }

    @GetMapping
    public List<Alert> list(Authentication principal) { return service.findAll(principal.getName()); }

    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    public Alert create(Authentication principal, @Valid @RequestBody Alert a) { return service.create(principal.getName(), a); }

    // Body: { "status": "RESOLVED" }
    @PutMapping("/{id}")
    public Alert updateStatus(Authentication principal, @PathVariable Long id, @RequestBody Map<String, String> body) {
        return service.updateStatus(principal.getName(), id, body.get("status"));
    }
}
