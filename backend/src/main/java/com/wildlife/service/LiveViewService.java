package com.wildlife.service;

import com.wildlife.entity.*;
import com.wildlife.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * The record of who watched which camera, when and for how long (SRS FR-AUD-012). The server keeps the times itself and
 * takes the forest from its own station list, so a browser can neither make up a view nor hide how long it lasted. A view
 * whose page disappeared without a word is ended here when its time runs out.
 */
@Service
public class LiveViewService {
    private static final String ID = "[A-Za-z0-9._-]{1,64}";
    private static final int USUAL_MINUTES = 5, MAX_MINUTES = 60;
    private static final Duration GRACE = Duration.ofSeconds(30);
    private static final Map<String, String> REASONS = Map.of("stopped", "stopped by the viewer", "unattended", "nobody chose to keep watching",
            "closed", "the page was closed", "offline", "the base station went offline", "failed", "the video failed");

    private final LiveViewRepository views;
    private final StationPlacementRepository placements;
    private final RecordAccess access;
    private final AuditEntryRepository audit;

    public LiveViewService(LiveViewRepository views, StationPlacementRepository placements, RecordAccess access, AuditEntryRepository audit) {
        this.views = views;
        this.placements = placements;
        this.access = access;
        this.audit = audit;
    }

    @Transactional
    public Opened start(String username, Start request) {
        UserAccount actor = access.reader(username);
        String station = id(request.stationId(), "base station"), camera = id(request.cameraId(), "camera");
        String forest = placements.findById(station).map(StationPlacement::getForestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "This base station has not been assigned to a forest yet. Ask the Executive Admin."));
        if (!access.sees(actor, forest)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this base station.");
        int minutes = request.minutes() == null ? USUAL_MINUTES : Math.max(1, Math.min(MAX_MINUTES, request.minutes()));
        Instant now = Instant.now();
        LiveView view = new LiveView();
        view.setId(UUID.randomUUID().toString());
        view.setUsername(actor.getUsername()); view.setActorRole(actor.getRole().name());
        view.setStationId(station); view.setCameraId(camera); view.setForestId(forest);
        view.setStartedAt(now); view.setMinutes(minutes); view.setExpiresAt(now.plus(Duration.ofMinutes(minutes)));
        views.save(view);
        record(view, "LIVE_VIEW_STARTED", "Started live video of " + camera + " at " + station, true, now);
        return new Opened(view.getId(), view.getExpiresAt());
    }

    /** Keep watching: the time starts again. */
    @Transactional
    public Opened keep(String username, String viewId) {
        LiveView view = views.findById(viewId).filter(row -> row.getUsername().equalsIgnoreCase(username))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This live view has ended."));
        view.setExpiresAt(Instant.now().plus(Duration.ofMinutes(view.getMinutes())));
        return new Opened(view.getId(), view.getExpiresAt());
    }

    /** Ending a view that has already ended changes nothing. */
    @Transactional
    public void end(String username, String viewId, String reason) {
        views.findById(viewId).filter(row -> row.getUsername().equalsIgnoreCase(username))
                .ifPresent(view -> finish(view, Instant.now(), REASONS.getOrDefault(reason, REASONS.get("stopped")), !"failed".equals(reason)));
    }

    /** Views whose page went away without saying so (computer off, connection lost). */
    @Scheduled(initialDelay = 30_000, fixedDelay = 30_000)
    @Transactional
    public void endAbandoned() {
        views.findByExpiresAtBefore(Instant.now().minus(GRACE)).forEach(view -> finish(view, view.getExpiresAt(), "the time ran out without an answer from the page", true));
    }

    private void finish(LiveView view, Instant at, String why, boolean success) {
        if (views.close(view.getId()) == 0) return;
        long seconds = Math.max(1, Duration.between(view.getStartedAt(), at).toSeconds());
        record(view, "LIVE_VIEW_ENDED", "Live video of " + view.getCameraId() + " at " + view.getStationId() + " ended after " + seconds + " s: " + why, success, at);
    }

    private void record(LiveView view, String action, String details, boolean success, Instant at) {
        AuditEntry entry = new AuditEntry();
        entry.setAt(at);
        entry.setActor(view.getUsername());
        entry.setActorRole(view.getActorRole());
        entry.setAction(action);
        String target = view.getStationId() + "/" + view.getCameraId();
        entry.setTarget(target.length() > 64 ? target.substring(0, 64) : target);
        entry.setDetails(details);
        entry.setResult(success ? "SUCCESS" : "FAILURE");
        entry.setForests(view.getForestId());
        audit.save(entry);
    }

    private static String id(String value, String what) {
        String clean = value == null ? "" : value.trim();
        if (!clean.matches(ID)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name the " + what + ".");
        return clean;
    }

    public record Start(String stationId, String cameraId, Integer minutes) { }
    public record Opened(String id, Instant expiresAt) { }
}
