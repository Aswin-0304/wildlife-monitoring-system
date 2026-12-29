package com.wildlife.service;

import com.wildlife.entity.*;
import com.wildlife.repository.*;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

import static com.wildlife.entity.UserRole.*;

/**
 * Forests, base station placement, device lifecycle and detection reviews, kept on the server so every user sees the same
 * records (SRS FR-FOR-001, FR-USR-020, FR-REG-002, FR-DET-007 and 008). Every change is checked here, whatever the
 * screens show, and written to the Audit Log.
 *
 * <p>Development backend: the base stations themselves still come from the data provider (sample data for now), so a
 * forest of each station is kept here (station_placements). Only the Executive Admin may name the forest of a station that
 * has no row yet; everyone else is checked against the forest on record, never against what the request says.
 */
@Service
public class FleetService {
    private static final Set<String> DEVICE_STATES = Set.of("active", "blocked", "removed", "replaced");
    private static final Map<String, String> DEVICE_AUDIT = Map.of("active", "DEVICE_UNBLOCKED", "blocked", "DEVICE_BLOCKED", "removed", "DEVICE_REMOVED", "replaced", "DEVICE_REPLACED");
    private static final String ID = "[A-Za-z0-9._-]{1,64}";

    private final ForestRepository forests;
    private final StationPlacementRepository placements;
    private final DeviceRecordRepository devices;
    private final DetectionReviewRepository reviews;
    private final UserAccountRepository users;
    private final AuditEntryRepository audit;

    public FleetService(ForestRepository forests, StationPlacementRepository placements, DeviceRecordRepository devices,
                        DetectionReviewRepository reviews, UserAccountRepository users, AuditEntryRepository audit) {
        this.forests = forests;
        this.placements = placements;
        this.devices = devices;
        this.reviews = reviews;
        this.users = users;
        this.audit = audit;
    }

    /** The sample forests the development data uses, created once when there are none. */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seedSamples() {
        seedSampleForests();
        // The original forest of each sample station (frontend mockSource.js), unless it was already moved.
        String[][] stations = {{"SAMPLE-A1", "F-A"}, {"SAMPLE-A2", "F-A"}, {"SAMPLE-B1", "F-B"}, {"SAMPLE-B2", "F-B"}, {"SAMPLE-C1", "F-C"}, {"SAMPLE-C2", "F-C"}};
        for (String[] row : stations) {
            if (placements.existsById(row[0]) || !forests.existsById(row[1])) continue;
            StationPlacement placement = new StationPlacement();
            placement.setStationId(row[0]); placement.setForestId(row[1]); placement.setUpdatedAt(Instant.now()); placement.setUpdatedBy("system");
            placements.save(placement);
        }
    }

    private void seedSampleForests() {
        if (forests.count() > 0) return;
        Instant now = Instant.now();
        for (String[] row : new String[][]{{"F-A", "Sample Forest A", "North range"}, {"F-B", "Sample Forest B", "South range"}, {"F-C", "Sample Forest C", "West range"}}) {
            Forest forest = new Forest();
            forest.setId(row[0]); forest.setName(row[1]); forest.setRegion(row[2]);
            forest.setCreatedAt(now); forest.setUpdatedAt(now); forest.setUpdatedBy("system");
            forests.save(forest);
        }
    }

    // ---- forests ----

    @Transactional(readOnly = true)
    public List<ForestView> listForests(String actorName) {
        UserAccount actor = actor(actorName);
        return forests.findAll().stream().filter(forest -> actor.getRole() == EXECUTIVE_ADMIN || actor.getForests().contains(forest.getId()))
                .sorted(Comparator.comparing(Forest::getName, String.CASE_INSENSITIVE_ORDER)).map(ForestView::of).toList();
    }

    @Transactional
    public ForestView createForest(String actorName, ForestFields fields) {
        UserAccount actor = executive(actorName);
        String name = name(fields), region = optional(fields.region(), 120);
        if (forests.findAll().stream().anyMatch(other -> other.getName().equalsIgnoreCase(name))) throw bad("A forest with this name exists.");
        int next = forests.findAll().size() + 1;
        while (forests.existsById("F-N" + next)) next++;
        Forest forest = new Forest();
        forest.setId("F-N" + next); forest.setName(name); forest.setRegion(region);
        Instant now = Instant.now();
        forest.setCreatedAt(now); forest.setUpdatedAt(now); forest.setUpdatedBy(actor.getUsername());
        forests.save(forest);
        record(actor, "FOREST_CREATED", forest.getId(), forest.getId(), "Created forest " + name + (region == null ? "" : " (" + region + ")"));
        return ForestView.of(forest);
    }

    @Transactional
    public ForestView updateForest(String actorName, String forestId, ForestFields fields) {
        UserAccount actor = executive(actorName);
        Forest forest = forests.findById(forestId).orElseThrow(() -> notFound("Forest not found."));
        String name = name(fields), region = optional(fields.region(), 120);
        if (forests.findAll().stream().anyMatch(other -> other != forest && !other.getId().equals(forestId) && other.getName().equalsIgnoreCase(name))) throw bad("A forest with this name exists.");
        String before = forest.getName() + (forest.getRegion() == null ? "" : " (" + forest.getRegion() + ")");
        forest.setName(name); forest.setRegion(region); forest.setUpdatedAt(Instant.now()); forest.setUpdatedBy(actor.getUsername());
        record(actor, "FOREST_UPDATED", forestId, forestId, "Forest " + before + " is now " + name + (region == null ? "" : " (" + region + ")"));
        return ForestView.of(forest);
    }

    // ---- base station placement ----

    /** Base station to forest, for the stations of the caller's forests only (NFR-SEC-004). */
    @Transactional(readOnly = true)
    public Map<String, String> placements(String actorName) {
        UserAccount actor = actor(actorName);
        Map<String, String> map = new TreeMap<>();
        placements.findAll().stream().filter(row -> sees(actor, row.getForestId())).forEach(row -> map.put(row.getStationId(), row.getForestId()));
        return map;
    }

    @Transactional
    public Map<String, String> moveStation(String actorName, String stationId, Move move) {
        UserAccount actor = executive(actorName);
        String station = id(stationId, "base station"), to = id(move.forestId(), "forest"), from = optional(move.fromForestId(), 64);
        Forest forest = forests.findById(to).orElseThrow(() -> notFound("Forest not found."));
        StationPlacement row = placements.findById(station).orElseGet(StationPlacement::new);
        row.setStationId(station); row.setForestId(to); row.setUpdatedAt(Instant.now()); row.setUpdatedBy(actor.getUsername());
        placements.save(row);
        // Its devices and detection reviews go with it, so the new forest's people see them and the old forest's do not.
        devices.findByStationId(station).forEach(device -> { device.setSiteForest(to); if (device.getForestId() != null) device.setForestId(to); });
        reviews.findByStationId(station).forEach(review -> review.setForestId(to));
        record(actor, "STATION_FOREST_CHANGED", to + (from != null && !from.equals(to) ? "," + from : ""), station, "Moved " + station + " to " + forest.getName());
        return Map.of("stationId", station, "forestId", to);
    }

    // ---- devices ----

    @Transactional(readOnly = true)
    public List<DeviceRecord> listDevices(String actorName) {
        UserAccount actor = actor(actorName);
        return devices.findAll().stream().filter(row -> sees(actor, row.getSiteForest())).sorted(Comparator.comparing(DeviceRecord::getKey)).toList();
    }

    /** Block, unblock, remove or replace a device, or place a new one ("active" on a "new/…" key). */
    @Transactional
    public DeviceRecord setDevice(String actorName, DeviceChange change) {
        UserAccount actor = actor(actorName);
        String key = text(change.key()), station = id(change.stationId(), "base station"), site = siteForest(actor, station, change.forestId());
        String registry = text(change.registry()), product = optional(change.product(), 16);
        if (key == null || !key.matches("(new|" + ID + ")/" + ID)) throw bad("Name the device.");
        if (!DEVICE_STATES.contains(registry)) throw bad("Choose block, unblock, remove or replace.");
        if (product != null && !Set.of("vision", "fence").contains(product)) throw bad("Unknown product.");
        if (!(actor.getRole() == EXECUTIVE_ADMIN || (actor.getRole() == FOREST_ADMIN && actor.getForests().contains(site))))
            throw denied("Only the Executive Admin and this forest's Forest Admins can change devices.");
        boolean fresh = key.startsWith("new/");
        String deviceId = key.substring(key.indexOf('/') + 1);
        if (!fresh && !key.startsWith(station + "/")) throw bad("The device is not at that base station.");
        DeviceRecord known = devices.findById(key).orElse(null);
        // Once placed, a device that came in as new is blocked, replaced and removed like any other.
        boolean waiting = fresh && (known == null || "new".equals(known.getRegistry()));
        if (waiting && !Set.of("active", "removed").contains(registry)) throw bad("Place the new device in a forest first.");
        if (known != null && !known.getStationId().equals(station)) throw bad("The device is not at that base station.");
        if (known != null && Set.of("removed", "replaced").contains(known.getRegistry()))
            throw bad("This device was " + known.getRegistry() + ", which cannot be undone. It has to register again.");
        String replacedBy = null;
        if ("replaced".equals(registry)) {
            replacedBy = text(change.replacedBy());
            if (replacedBy == null || !replacedBy.matches("[A-Za-z0-9-]{3,24}")) throw bad("Use 3 to 24 letters, numbers or dashes for the new device.");
            if (replacedBy.equalsIgnoreCase(deviceId) || devices.existsById(station + "/" + replacedBy) || devices.existsById("new/" + replacedBy)) throw bad("That device already exists at this station.");
        }
        Instant now = Instant.now();
        DeviceRecord row = known != null ? known : new DeviceRecord();
        row.setKey(key); row.setDeviceId(deviceId); row.setStationId(station); row.setSiteForest(site);
        row.setProduct(product != null ? product : row.getProduct());
        row.setRegistry(registry); row.setReplacedBy(replacedBy);
        row.setForestId(waiting && "active".equals(registry) ? site : row.getForestId());
        row.setUpdatedAt(now); row.setUpdatedBy(actor.getUsername());
        devices.save(row);
        if (replacedBy != null) {
            // The new device then registers through the base station and waits for a place (FR-REG-001).
            DeviceRecord fresher = new DeviceRecord();
            fresher.setKey("new/" + replacedBy); fresher.setDeviceId(replacedBy); fresher.setStationId(station); fresher.setSiteForest(site);
            fresher.setProduct(row.getProduct()); fresher.setRegistry("new"); fresher.setUpdatedAt(now); fresher.setUpdatedBy(actor.getUsername());
            devices.save(fresher);
        }
        String action = waiting && "active".equals(registry) ? "DEVICE_ASSIGNED" : DEVICE_AUDIT.get(registry);
        String words = switch (action) {
            case "DEVICE_ASSIGNED" -> "Placed new device " + deviceId + " at " + station;
            case "DEVICE_REPLACED" -> "Replaced " + deviceId + " at " + station + " by " + replacedBy;
            case "DEVICE_UNBLOCKED" -> "Unblocked " + deviceId + " at " + station;
            case "DEVICE_BLOCKED" -> "Blocked " + deviceId + " at " + station;
            default -> "Removed " + deviceId + " at " + station;
        };
        record(actor, action, site, station + "/" + deviceId, words);
        return row;
    }

    // ---- detection reviews ----

    @Transactional(readOnly = true)
    public List<DetectionReview> listReviews(String actorName) {
        UserAccount actor = actor(actorName);
        return reviews.findAll().stream().filter(row -> sees(actor, row.getForestId())).toList();
    }

    /** Confirm or Wrong Species: the Executive Admin only (user decision, 2026-12-26). */
    @Transactional
    public DetectionReview review(String actorName, String detectionId, Review request) {
        UserAccount actor = executive(actorName);
        String detection = text(detectionId), station = id(request.stationId(), "base station"), forest = siteForest(actor, station, request.forestId());
        if (detection == null || !detection.matches("[A-Za-z0-9._/-]{1,140}")) throw bad("Name the detection.");
        String original = optional(request.originalSpecies(), 80), action = text(request.action());
        String species;
        if ("confirm".equals(action)) species = original == null ? "Unknown" : original;
        else if ("correct".equals(action)) {
            species = optional(request.species(), 80);
            if (species == null) throw bad("Choose the right species.");
            if (species.equalsIgnoreCase(original)) throw bad("Choose a different species.");
        } else throw bad("Choose Confirm or Wrong Species.");
        DetectionReview row = reviews.findById(detection).orElseGet(DetectionReview::new);
        row.setDetectionId(detection); row.setStationId(station); row.setForestId(forest);
        row.setStatus("confirm".equals(action) ? "confirmed" : "corrected"); row.setSpecies(species); row.setOriginalSpecies(original);
        row.setReviewedBy(actor.getUsername()); row.setReviewedAt(Instant.now());
        reviews.save(row);
        record(actor, "confirm".equals(action) ? "DETECTION_CONFIRMED" : "DETECTION_CORRECTED", forest, detection,
                "confirm".equals(action) ? "Confirmed " + species + " at " + station : "Corrected " + original + " to " + species + " at " + station);
        return row;
    }

    // ---- helpers ----

    /** The forest a station is in, from the server's own record. Only the Executive Admin may name it when there is none. */
    private String siteForest(UserAccount actor, String station, String claimed) {
        return placements.findById(station).map(StationPlacement::getForestId).orElseGet(() -> {
            if (actor.getRole() != EXECUTIVE_ADMIN) throw denied("This base station has not been assigned to a forest yet. Ask the Executive Admin.");
            return id(claimed, "forest");
        });
    }

    private static boolean sees(UserAccount actor, String forest) {
        return actor.getRole() == EXECUTIVE_ADMIN || actor.getForests().contains(forest);
    }

    private void record(UserAccount actor, String action, String forests, String target, String details) {
        AuditEntry entry = new AuditEntry();
        entry.setAt(Instant.now());
        entry.setActor(actor.getUsername());
        entry.setActorRole(actor.getRole().name());
        entry.setAction(action);
        entry.setTarget(target.length() > 64 ? target.substring(0, 64) : target);
        entry.setDetails(details.length() > 1000 ? details.substring(0, 1000) : details);
        entry.setResult("SUCCESS");
        entry.setForests(forests);
        audit.save(entry);
    }

    private UserAccount actor(String username) {
        UserAccount actor = users.findByUsernameIgnoreCase(username).orElseThrow(() -> denied("Your account could not be found."));
        if (!actor.isEnabled()) throw denied("Your account is not active.");
        if (actor.getRole() == SUPER_ADMIN) throw denied("The Super Admin manages Executive Admin accounts only.");
        return actor;
    }

    private UserAccount executive(String username) {
        UserAccount actor = actor(username);
        if (actor.getRole() != EXECUTIVE_ADMIN) throw denied("Only the Executive Admin can do this.");
        return actor;
    }

    private static String name(ForestFields fields) {
        String name = optional(fields == null ? null : fields.name(), 120);
        if (name == null) throw bad("Enter a forest name.");
        return name;
    }

    private static String id(String value, String what) {
        String clean = text(value);
        if (clean == null || !clean.matches(ID)) throw bad("Name the " + what + ".");
        return clean;
    }

    private static String optional(String value, int max) {
        String clean = text(value);
        if (clean != null && clean.length() > max) throw bad("Use at most " + max + " characters.");
        return clean;
    }

    private static String text(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException denied(String message) { return new ResponseStatusException(HttpStatus.FORBIDDEN, message); }
    private static ResponseStatusException notFound(String message) { return new ResponseStatusException(HttpStatus.NOT_FOUND, message); }

    public record ForestFields(String name, String region) { }
    public record ForestView(String id, String name, String region, Instant updatedAt) {
        static ForestView of(Forest forest) { return new ForestView(forest.getId(), forest.getName(), forest.getRegion(), forest.getUpdatedAt()); }
    }
    public record Move(String forestId, String fromForestId) { }
    public record DeviceChange(String key, String stationId, String forestId, String product, String registry, String replacedBy) { }
    public record Review(String stationId, String forestId, String action, String species, String originalSpecies) { }
}
