package com.wildlife.controller;

import com.wildlife.entity.DetectionReview;
import com.wildlife.entity.DeviceRecord;
import com.wildlife.service.FleetService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** Forests, base station placement, device lifecycle and detection reviews (see FleetService). */
@RestController
@RequestMapping("/api/fleet")
public class FleetController {
    private final FleetService fleet;

    public FleetController(FleetService fleet) { this.fleet = fleet; }

    @GetMapping("/forests")
    public ResponseEntity<List<FleetService.ForestView>> forests(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(fleet.listForests(principal.getName()));
    }

    @PostMapping("/forests")
    public ResponseEntity<FleetService.ForestView> createForest(Authentication principal, @RequestBody FleetService.ForestFields fields) {
        return ResponseEntity.status(HttpStatus.CREATED).body(fleet.createForest(principal.getName(), fields));
    }

    @PatchMapping("/forests/{forestId}")
    public FleetService.ForestView updateForest(Authentication principal, @PathVariable String forestId, @RequestBody FleetService.ForestFields fields) {
        return fleet.updateForest(principal.getName(), forestId, fields);
    }

    @GetMapping("/stations/forests")
    public ResponseEntity<Map<String, String>> placements(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(fleet.placements(principal.getName()));
    }

    @PutMapping("/stations/{stationId}/forest")
    public Map<String, String> moveStation(Authentication principal, @PathVariable String stationId, @RequestBody FleetService.Move move) {
        return fleet.moveStation(principal.getName(), stationId, move);
    }

    @GetMapping("/devices")
    public ResponseEntity<List<DeviceRecord>> devices(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(fleet.listDevices(principal.getName()));
    }

    @PutMapping("/devices")
    public DeviceRecord setDevice(Authentication principal, @RequestBody FleetService.DeviceChange change) {
        return fleet.setDevice(principal.getName(), change);
    }

    @GetMapping("/reviews")
    public ResponseEntity<List<DetectionReview>> reviews(Authentication principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(fleet.listReviews(principal.getName()));
    }

    @PutMapping("/reviews/{detectionId}")
    public DetectionReview review(Authentication principal, @PathVariable String detectionId, @RequestBody FleetService.Review request) {
        return fleet.review(principal.getName(), detectionId, request);
    }
}
