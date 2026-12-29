package com.wildlife.service;

import com.wildlife.entity.AuditEntry;
import com.wildlife.entity.RangerPermission;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.UserAccountRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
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
 * Operational actions on station data (node flags, repairs, site settings) are
 * reported here by the screens while that data comes from the data provider, which will record them itself once connected.
 * The server always sets who and when, and checks the action against the SRS 2.2 matrix and the actor's forests.
 */
@Service
public class AuditService {
    private static final int MAX_PAGE = 100;
    private static final char ESCAPE = '!';
    private static final Sort NEWEST = Sort.by(Sort.Direction.DESC, "at", "id");
    private static final List<String> SEARCHED = List.of("actor", "target", "details", "makerComment", "action");

    /** Each operational action the screens report, the roles allowed it, and the Ranger permission that also allows it (null: none). */
    private record Rule(Set<UserRole> roles, RangerPermission granted, boolean companyWide) { }
    private static final Set<UserRole> ADMINS = EnumSet.of(EXECUTIVE_ADMIN, FOREST_ADMIN);
    // Forest, device and detection-review changes are recorded by FleetService and live video by LiveViewService, so they cannot be reported from here.
    private static final Map<String, Rule> ACTIONS = Map.ofEntries(
            Map.entry("NODE_FLAGGED", new Rule(ADMINS, RangerPermission.FLAG_NODES, false)),
            Map.entry("REPAIR_CREATED", new Rule(ADMINS, RangerPermission.MANAGE_REPAIRS, false)),
            Map.entry("REPAIR_UPDATED", new Rule(ADMINS, RangerPermission.MANAGE_REPAIRS, false)),
            Map.entry("TECHNICIAN_ASSIGNED", new Rule(ADMINS, null, false)),
            Map.entry("SITE_SETTINGS_CHANGED", new Rule(ADMINS, RangerPermission.SITE_SETTINGS, false)));

    private final AuditEntryRepository audit;
    private final UserAccountRepository users;
    private final EntityManager database;

    public AuditService(AuditEntryRepository audit, UserAccountRepository users, EntityManager database) {
        this.audit = audit;
        this.database = database;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public Page list(String actorName, Query query) {
        UserAccount actor = actor(actorName);
        if (actor.getRole() == RANGER) throw denied("Your role cannot view the Audit Log.");
        String words = text(query.q()), action = text(query.action()), forest = text(query.forest());
        int size = Math.max(1, Math.min(MAX_PAGE, query.size() == null ? 25 : query.size())), page = Math.max(0, query.page() == null ? 0 : query.page());
        Specification<AuditEntry> wanted = visibleTo(actor);
        if (action != null) wanted = wanted.and((entry, q, cb) -> cb.equal(entry.get("action"), action));
        if (forest != null) wanted = wanted.and((entry, q, cb) -> inForest(entry, cb, forest));
        if (query.from() != null) wanted = wanted.and((entry, q, cb) -> cb.greaterThanOrEqualTo(entry.get("at"), query.from()));
        if (query.to() != null) wanted = wanted.and((entry, q, cb) -> cb.lessThan(entry.get("at"), query.to()));
        if (words != null) wanted = wanted.and((entry, q, cb) -> cb.or(SEARCHED.stream()
                .map(field -> cb.like(cb.lower(entry.get(field)), "%" + literal(words.toLowerCase(Locale.ROOT)) + "%", ESCAPE)).toArray(Predicate[]::new)));
        var found = audit.findAll(wanted, PageRequest.of(page, size, NEWEST));
        return new Page(found.getContent(), found.getTotalElements(), page, size, actionsSeenBy(actor));
    }

    /** The newest account changes this person may see, for the Users page. */
    @Transactional(readOnly = true)
    public List<AuditEntry> newest(UserAccount actor, int count) {
        return audit.findAll(visibleTo(actor), PageRequest.of(0, count, NEWEST)).getContent();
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

    /** Current entries of this person's share of the log. The database applies it, so every entry is searched, however old. */
    private static Specification<AuditEntry> visibleTo(UserAccount actor) {
        return (entry, q, cb) -> {
            Predicate current = cb.or(cb.isNull(entry.get("archived")), cb.isFalse(entry.get("archived")));
            Predicate executiveEvent = cb.equal(entry.get("targetRole"), EXECUTIVE_ADMIN.name());
            Predicate otherEvent = cb.or(cb.isNull(entry.get("targetRole")), cb.notEqual(entry.get("targetRole"), EXECUTIVE_ADMIN.name()));
            return switch (actor.getRole()) {
                case SUPER_ADMIN -> cb.and(current, executiveEvent);
                case EXECUTIVE_ADMIN -> cb.and(current, otherEvent);
                case FOREST_ADMIN -> cb.and(current, otherEvent, cb.or(actor.getForests().stream().map(forest -> inForest(entry, cb, forest)).toArray(Predicate[]::new)));
                case RANGER -> cb.disjunction();
            };
        };
    }

    /** `forests` holds several ids, comma separated; the commas around it keep F-1 from matching F-10. */
    private static Predicate inForest(Root<AuditEntry> entry, CriteriaBuilder cb, String forest) {
        return cb.like(cb.concat(cb.concat(",", entry.<String>get("forests")), ","), "%," + literal(forest) + ",%", ESCAPE);
    }

    private static String literal(String words) { return words.replace("!", "!!").replace("%", "!%").replace("_", "!_"); }

    private List<String> actionsSeenBy(UserAccount actor) {
        CriteriaBuilder cb = database.getCriteriaBuilder();
        CriteriaQuery<String> query = cb.createQuery(String.class);
        Root<AuditEntry> entry = query.from(AuditEntry.class);
        query.select(entry.get("action")).distinct(true).where(visibleTo(actor).toPredicate(entry, query, cb)).orderBy(cb.asc(entry.get("action")));
        return database.createQuery(query).getResultList();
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
    public record Page(List<AuditEntry> entries, long total, int page, int size, List<String> actions) { }
    public record Activity(String action, String forest, String target, String details, String comment, String result) { }
}
