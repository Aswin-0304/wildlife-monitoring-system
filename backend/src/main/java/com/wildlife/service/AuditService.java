package com.wildlife.service;

import com.wildlife.entity.AuditEntry;
import com.wildlife.entity.RangerPermission;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.UserAccountRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

import static com.wildlife.entity.UserRole.*;

/**
 * The Audit Log page (SRS FR-AUD-001 to 012).
 * Reading is scoped on the server: a Super Admin sees only Executive Admin account events, an Executive Admin everything
 * else, a Forest Admin only entries of its own forests (FR-AUD-010, 011). Rangers see none.
 * Operational actions on station data (live video, detection reviews, repairs, devices, site settings, forests) are
 * reported here by the screens while that data comes from the data provider, which will record them itself once connected.
 * The server always sets who and when, and checks the action against the SRS 2.2 matrix and the actor's forests.
 */
@Service
public class AuditService {
    private static final int SCAN = 5000, MAX_PAGE = 100;

    /** Each operational action, the roles allowed it, and the Ranger permission that also allows it (null: none). */
    private record Rule(Set<UserRole> roles, RangerPermission granted, boolean companyWide) { }
    private static final Set<UserRole> OPERATIONAL = EnumSet.of(EXECUTIVE_ADMIN, FOREST_ADMIN, RANGER), ADMINS = EnumSet.of(EXECUTIVE_ADMIN, FOREST_ADMIN);
    private static final Map<String, Rule> ACTIONS = Map.ofEntries(
            Map.entry("LIVE_VIEW_STARTED", new Rule(OPERATIONAL, null, false)),
            Map.entry("LIVE_VIEW_ENDED", new Rule(OPERATIONAL, null, false)),
            Map.entry("DETECTION_CONFIRMED", new Rule(ADMINS, RangerPermission.VERIFY_DETECTIONS, false)),
            Map.entry("DETECTION_CORRECTED", new Rule(ADMINS, RangerPermission.VERIFY_DETECTIONS, false)),
            Map.entry("NODE_FLAGGED", new Rule(ADMINS, RangerPermission.FLAG_NODES, false)),
            Map.entry("REPAIR_CREATED", new Rule(ADMINS, RangerPermission.MANAGE_REPAIRS, false)),
            Map.entry("REPAIR_UPDATED", new Rule(ADMINS, RangerPermission.MANAGE_REPAIRS, false)),
            Map.entry("TECHNICIAN_ASSIGNED", new Rule(ADMINS, null, false)),
            Map.entry("DEVICE_ASSIGNED", new Rule(ADMINS, null, false)),
            Map.entry("DEVICE_BLOCKED", new Rule(ADMINS, null, false)),
            Map.entry("DEVICE_UNBLOCKED", new Rule(ADMINS, null, false)),
            Map.entry("DEVICE_REMOVED", new Rule(ADMINS, null, false)),
            Map.entry("DEVICE_REPLACED", new Rule(ADMINS, null, false)),
            Map.entry("SITE_SETTINGS_CHANGED", new Rule(ADMINS, RangerPermission.SITE_SETTINGS, false)),
            Map.entry("FOREST_CREATED", new Rule(EnumSet.of(EXECUTIVE_ADMIN), null, true)),
            Map.entry("FOREST_UPDATED", new Rule(EnumSet.of(EXECUTIVE_ADMIN), null, true)),
            Map.entry("STATION_FOREST_CHANGED", new Rule(EnumSet.of(EXECUTIVE_ADMIN), null, false)));

    private final AuditEntryRepository audit;
    private final UserAccountRepository users;

    public AuditService(AuditEntryRepository audit, UserAccountRepository users) {
        this.audit = audit;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public Page list(String actorName, Query query) {
        UserAccount actor = actor(actorName);
        if (actor.getRole() == RANGER) throw denied("Your role cannot view the Audit Log.");
        String words = text(query.q()), action = text(query.action()), forest = text(query.forest());
        Instant from = query.from(), to = query.to();
        List<AuditEntry> matching = audit.findCurrent(PageRequest.of(0, SCAN)).stream()
                .filter(entry -> visible(actor, entry))
                .filter(entry -> action == null || action.equals(entry.getAction()))
                .filter(entry -> forest == null || forestsOf(entry).contains(forest))
                .filter(entry -> from == null || !entry.getAt().isBefore(from))
                .filter(entry -> to == null || entry.getAt().isBefore(to))
                .filter(entry -> words == null || String.join(" ", Objects.toString(entry.getActor(), ""), Objects.toString(entry.getTarget(), ""),
                        Objects.toString(entry.getDetails(), ""), Objects.toString(entry.getMakerComment(), ""), entry.getAction()).toLowerCase(Locale.ROOT).contains(words.toLowerCase(Locale.ROOT)))
                .toList();
        int size = Math.max(1, Math.min(MAX_PAGE, query.size() == null ? 25 : query.size())), page = Math.max(0, query.page() == null ? 0 : query.page());
        int start = Math.min(matching.size(), page * size);
        List<String> actions = audit.findCurrent(PageRequest.of(0, SCAN)).stream().filter(entry -> visible(actor, entry)).map(AuditEntry::getAction).distinct().sorted().toList();
        return new Page(matching.subList(start, Math.min(matching.size(), start + size)), matching.size(), page, size, actions);
    }

    /** Records an operational action reported by the screens. */
    @Transactional
    public AuditEntry activity(String actorName, Activity request) {
        UserAccount actor = actor(actorName);
        String action = text(request.action());
        Rule rule = action == null ? null : ACTIONS.get(action);
        if (rule == null) throw bad("Unknown action.");
        boolean allowed = rule.roles().contains(actor.getRole()) || (actor.getRole() == RANGER && rule.granted() != null && actor.getPermissions().contains(rule.granted()));
        if (!allowed) throw denied("Your role cannot do this.");
        String forest = text(request.forest());
        if (!rule.companyWide()) {
            if (forest == null || !forest.matches("[A-Za-z0-9._-]{1,64}")) throw bad("Name the forest this happened in.");
            if (actor.getRole() != EXECUTIVE_ADMIN && !actor.getForests().contains(forest)) throw denied("That forest is not assigned to you.");
        }
        String result = "FAILURE".equals(request.result()) ? "FAILURE" : "SUCCESS";
        AuditEntry entry = new AuditEntry();
        entry.setAt(Instant.now());
        entry.setActor(actor.getUsername());
        entry.setActorRole(actor.getRole().name());
        entry.setAction(action);
        entry.setTarget(cut(text(request.target()), 64));
        entry.setDetails(cut(text(request.details()), 1000));
        entry.setMakerComment(cut(text(request.comment()), 500));
        entry.setResult(result);
        entry.setForests(forest);
        return audit.save(entry);
    }

    private static boolean visible(UserAccount actor, AuditEntry entry) {
        boolean executiveEvent = EXECUTIVE_ADMIN.name().equals(entry.getTargetRole());
        return switch (actor.getRole()) {
            case SUPER_ADMIN -> executiveEvent;
            case EXECUTIVE_ADMIN -> !executiveEvent;
            case FOREST_ADMIN -> !executiveEvent && forestsOf(entry).stream().anyMatch(actor.getForests()::contains);
            case RANGER -> false;
        };
    }

    private static List<String> forestsOf(AuditEntry entry) {
        return entry.getForests() == null || entry.getForests().isBlank() ? List.of() : List.of(entry.getForests().split(","));
    }

    private UserAccount actor(String username) {
        UserAccount actor = users.findByUsernameIgnoreCase(username).orElseThrow(() -> denied("Your account could not be found."));
        if (!actor.isEnabled()) throw denied("Your account is not active.");
        return actor;
    }

    private static String text(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static String cut(String value, int max) { return value == null || value.length() <= max ? value : value.substring(0, max); }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException denied(String message) { return new ResponseStatusException(HttpStatus.FORBIDDEN, message); }

    public record Query(String q, String action, String forest, Instant from, Instant to, Integer page, Integer size) { }
    public record Page(List<AuditEntry> entries, int total, int page, int size, List<String> actions) { }
    public record Activity(String action, String forest, String target, String details, String comment, String result) { }
}
