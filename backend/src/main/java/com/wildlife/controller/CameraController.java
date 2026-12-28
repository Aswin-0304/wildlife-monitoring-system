package com.wildlife.controller;

import com.wildlife.entity.Camera;
import com.wildlife.service.CameraService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/cameras")
public class CameraController {
    private final CameraService service;

    public CameraController(CameraService service) { this.service = service; }

    @GetMapping
    public List<Camera> list(Authentication principal) { return service.findAll(principal.getName()); }

    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    public Camera create(Authentication principal, @Valid @RequestBody Camera c) { return service.create(principal.getName(), c); }

    @PutMapping("/{id}")
    public Camera update(Authentication principal, @PathVariable Long id, @Valid @RequestBody Camera c) { return service.update(principal.getName(), id, c); }

    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication principal, @PathVariable Long id) { service.delete(principal.getName(), id); }
}
