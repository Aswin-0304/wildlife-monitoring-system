package com.wildlife.service;

import com.wildlife.entity.AdminSettings;
import com.wildlife.entity.AuditEntry;
import com.wildlife.entity.ForestRoleName;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.AdminSettingsRepository;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.ForestRoleNameRepository;
import com.wildlife.repository.UserAccountRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Consumer;
import java.util.function.Supplier;

/** Global Admin Settings: read by every signed-in role that needs them, changed only by an Executive Admin (FR-SET-012). */
@Service
public class SettingsService {
    public static final List<String> LANGUAGES = List.of("en-IN", "en-GB", "en-US", "hi-IN", "ta-IN", "kn-IN", "ml-IN");
    public static final List<String> DATE_FORMATS = List.of("DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "D MMM YYYY");
    public static final List<String> TIME_FORMATS = List.of("24h", "12h");
    public static final String DEFAULT_RANGER_TITLE = "Ranger";
    public static final String DEFAULT_FOREST_ADMIN_TITLE = "Forest Admin";
    private static final String FOREST_ID = "[A-Za-z0-9._-]{1,64}";
    // Letters (any language), spaces, dots, apostrophes and dashes; starts with a letter.
    private static final java.util.regex.Pattern TITLE = java.util.regex.Pattern.compile("\\p{L}[\\p{L} .'-]{1,39}");
    // A new name may not be mistaken for one of the fixed roles.
    private static final Set<String> FIXED_ROLE_NAMES = Set.of("super admin", "executive admin", "admin");
    // Ranges the cloud accepts (FR-SET-009). Audit history is kept at least a year, as live-video views must be (FR-RET-002).
    public static final Map<String, int[]> RANGES = Map.of(
            "eventRetentionDays", new int[]{30, 3650}, "alertRetentionDays", new int[]{30, 3650},
            "repairRetentionDays", new int[]{90, 3650}, "auditRetentionDays", new int[]{365, 3650},
            "sessionTimeoutMinutes", new int[]{5, 480}, "maxLoginAttempts", new int[]{3, 10}, "lockoutMinutes", new int[]{5, 1440});

    private final AdminSettingsRepository repository;
    private final UserAccountRepository users;
    private final AuditEntryRepository audit;
    private final ForestRoleNameRepository forestNames;
    private volatile AdminSettings cached;

    public SettingsService(AdminSettingsRepository repository, UserAccountRepository users, AuditEntryRepository audit, ForestRoleNameRepository forestNames) {
        this.repository = repository;
        this.users = users;
        this.audit = audit;
        this.forestNames = forestNames;
    }

    /** The current settings; the defaults until an Executive Admin first saves. Cached, as the security checks read it on every request. */
    public AdminSettings current() {
        AdminSettings value = cached;
        if (value == null) cached = value = repository.findById(AdminSettings.SINGLETON_ID).orElseGet(AdminSettings::new);
        return value;
    }

    /** Drops the cached copy, so the next read comes from the database (used by tests that reset it). */
    public void forget() { cached = null; }

    public Full read(String username) {
        executiveAdmin(username);
        return Full.from(current());
    }

    /** What every signed-in screen needs: time zone and formats, alert preferences and the idle timeout. */
    public Workspace workspace() {
        AdminSettings s = current();
        return new Workspace(s.getTimezone(), s.getLanguage(), s.getDateFormat(), s.getTimeFormat(),
                s.isNewAlertNotifications(), s.isCriticalAlertsOnly(), s.getSessionTimeoutMinutes(), rangerTitle(s), forestAdminTitle(s),
                forestRangerTitles());
    }

    private static String rangerTitle(AdminSettings s) { return orDefault(s.getRangerTitle(), DEFAULT_RANGER_TITLE); }
    private static String forestAdminTitle(AdminSettings s) { return orDefault(s.getForestAdminTitle(), DEFAULT_FOREST_ADMIN_TITLE); }
    private static String orDefault(String value, String fallback) { return value == null || value.isBlank() ? fallback : value; }

    private Map<String, String> forestRangerTitles() {
        Map<String, String> names = new TreeMap<>();
        forestNames.findAll().forEach(row -> names.put(row.getForestId(), row.getRangerTitle()));
        return names;
    }

    /** Tidies spaces and checks a role name; {@code taken} holds names of the other roles it may not copy (lower case). */
    private static String cleanTitle(String requested, Set<String> taken) {
        String title = requested == null ? "" : requested.strip().replaceAll("\\s+", " ");
        if (!TITLE.matcher(title).matches())
            throw new InvalidSettings(Map.of("title", "Use 2 to 40 letters, spaces, dots, apostrophes or dashes, starting with a letter."));
        String lower = title.toLowerCase(Locale.ROOT);
        if (FIXED_ROLE_NAMES.contains(lower) || taken.contains(lower))
            throw new InvalidSettings(Map.of("title", "That is the name of another role. Choose a different name."));
        return title;
    }

    private void record(UserAccount actor, String target, String details, String forest) {
        AuditEntry entry = new AuditEntry();
        entry.setAt(Instant.now());
        entry.setActor(actor.getUsername());
        entry.setActorRole(actor.getRole().name());
        entry.setAction("ROLE_RENAMED");
        entry.setTarget(target);
        entry.setDetails(details);
        entry.setForests(forest);
        audit.save(entry);
    }

    /** Renames the Ranger or Forest Admin role for the whole company (Executive Admin only). Only the wording changes. */
    @Transactional
    public Workspace renameRole(String username, String role, String requested) {
        UserAccount actor = executiveAdmin(username);
        boolean ranger = "RANGER".equals(role);
        if (!ranger && !"FOREST_ADMIN".equals(role)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Only the Ranger and Forest Admin roles can be renamed.");
        AdminSettings s = repository.findById(AdminSettings.SINGLETON_ID).orElseGet(AdminSettings::new);
        Set<String> taken = new HashSet<>();
        if (ranger) { taken.add(DEFAULT_FOREST_ADMIN_TITLE.toLowerCase(Locale.ROOT)); taken.add(forestAdminTitle(s).toLowerCase(Locale.ROOT)); }
        else { taken.add(DEFAULT_RANGER_TITLE.toLowerCase(Locale.ROOT)); taken.add(rangerTitle(s).toLowerCase(Locale.ROOT));
            forestNames.findAll().forEach(row -> taken.add(row.getRangerTitle().toLowerCase(Locale.ROOT))); }
        String title = cleanTitle(requested, taken);
        String before = ranger ? rangerTitle(s) : forestAdminTitle(s);
        if (before.equals(title)) return workspace();
        if (ranger) s.setRangerTitle(title); else s.setForestAdminTitle(title);
        s.setUpdatedAt(Instant.now());
        s.setUpdatedBy(actor.getUsername());
        cached = repository.save(s);
        record(actor, (ranger ? "Ranger" : "Forest Admin") + " role", "Role name: " + before + " → " + title, null);
        return workspace();
    }

    /**
     * The Ranger role's name in one forest. A Forest Admin sets it for its own forests, the Executive Admin for any forest.
     * An empty title removes the forest's own name, so the company name applies again.
     */
    @Transactional
    public Workspace renameForestRanger(String username, String forestId, String requested) {
        UserAccount actor = users.findByUsernameIgnoreCase(username).filter(UserAccount::isEnabled)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Your account is not active."));
        if (forestId == null || !forestId.matches(FOREST_ID)) throw new InvalidSettings(Map.of("forest", "The forest is not valid."));
        boolean allowed = actor.getRole() == UserRole.EXECUTIVE_ADMIN || (actor.getRole() == UserRole.FOREST_ADMIN && actor.getForests().contains(forestId));
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only rename the Ranger role in your own forests.");

        AdminSettings s = current();
        String before = forestNames.findById(forestId).map(ForestRoleName::getRangerTitle).orElse(rangerTitle(s));
        if (requested == null || requested.isBlank()) {
            if (forestNames.existsById(forestId)) {
                forestNames.deleteById(forestId);
                record(actor, "Ranger role in " + forestId, "Role name: " + before + " → " + rangerTitle(s) + " (company name)", forestId);
            }
            return workspace();
        }
        String title = cleanTitle(requested, new HashSet<>(List.of(DEFAULT_FOREST_ADMIN_TITLE.toLowerCase(Locale.ROOT), forestAdminTitle(s).toLowerCase(Locale.ROOT))));
        if (before.equals(title) && forestNames.existsById(forestId)) return workspace();
        ForestRoleName row = forestNames.findById(forestId).orElseGet(() -> { ForestRoleName fresh = new ForestRoleName(); fresh.setForestId(forestId); return fresh; });
        row.setRangerTitle(title);
        row.setUpdatedAt(Instant.now());
        row.setUpdatedBy(actor.getUsername());
        forestNames.save(row);
        record(actor, "Ranger role in " + forestId, "Role name: " + before + " → " + title, forestId);
        return workspace();
    }

    /** Validates everything first and changes nothing if any value is wrong; saves and records the changed values. */
    @Transactional
    public Full update(String username, Full request) {
        UserAccount actor = executiveAdmin(username);
        Map<String, String> problems = new LinkedHashMap<>();
        try { if (request.timezone() == null) throw new DateTimeException("missing"); ZoneId.of(request.timezone()); }
        catch (DateTimeException failure) { problems.put("timezone", "Choose a time zone from the list."); }
        if (!LANGUAGES.contains(request.language())) problems.put("language", "Choose a language from the list.");
        if (!DATE_FORMATS.contains(request.dateFormat())) problems.put("dateFormat", "Choose a date format from the list.");
        if (!TIME_FORMATS.contains(request.timeFormat())) problems.put("timeFormat", "Choose 24-hour or 12-hour.");
        Map<String, Integer> numbers = request.numbers();
        RANGES.forEach((field, range) -> {
            Integer value = numbers.get(field);
            if (value == null || value < range[0] || value > range[1]) problems.put(field, "Enter a whole number from " + range[0] + " to " + range[1] + ".");
        });
        if (request.newAlertNotifications() == null || request.criticalAlertsOnly() == null || request.automaticArchiving() == null)
            problems.put("form", "Every setting needs a value.");
        if (!problems.isEmpty()) throw new InvalidSettings(problems);

        AdminSettings s = repository.findById(AdminSettings.SINGLETON_ID).orElseGet(AdminSettings::new);
        List<String> changed = new ArrayList<>();
        change(changed, "Time zone", s::getTimezone, s::setTimezone, request.timezone());
        change(changed, "Language", s::getLanguage, s::setLanguage, request.language());
        change(changed, "Date format", s::getDateFormat, s::setDateFormat, request.dateFormat());
        change(changed, "Time format", s::getTimeFormat, s::setTimeFormat, request.timeFormat());
        change(changed, "New-alert notifications", s::isNewAlertNotifications, s::setNewAlertNotifications, request.newAlertNotifications());
        change(changed, "Critical alerts only", s::isCriticalAlertsOnly, s::setCriticalAlertsOnly, request.criticalAlertsOnly());
        change(changed, "Event retention (days)", s::getEventRetentionDays, s::setEventRetentionDays, request.eventRetentionDays());
        change(changed, "Alert retention (days)", s::getAlertRetentionDays, s::setAlertRetentionDays, request.alertRetentionDays());
        change(changed, "Repair retention (days)", s::getRepairRetentionDays, s::setRepairRetentionDays, request.repairRetentionDays());
        change(changed, "Audit log retention (days)", s::getAuditRetentionDays, s::setAuditRetentionDays, request.auditRetentionDays());
        change(changed, "Automatic archiving", s::isAutomaticArchiving, s::setAutomaticArchiving, request.automaticArchiving());
        change(changed, "Session timeout (minutes)", s::getSessionTimeoutMinutes, s::setSessionTimeoutMinutes, request.sessionTimeoutMinutes());
        change(changed, "Maximum sign-in attempts", s::getMaxLoginAttempts, s::setMaxLoginAttempts, request.maxLoginAttempts());
        change(changed, "Lockout duration (minutes)", s::getLockoutMinutes, s::setLockoutMinutes, request.lockoutMinutes());
        if (changed.isEmpty()) return Full.from(s);
        s.setUpdatedAt(Instant.now());
        s.setUpdatedBy(actor.getUsername());
        cached = repository.save(s);

        // Logged under the common Audit Log rules; routine saves ask for no maker comment (SRS 3.9, Save Changes).
        AuditEntry entry = new AuditEntry();
        entry.setAt(Instant.now());
        entry.setActor(actor.getUsername());
        entry.setActorRole(actor.getRole().name());
        entry.setAction("SETTINGS_UPDATED");
        entry.setTarget("Admin Settings");
        String details = String.join("; ", changed);
        entry.setDetails(details.length() > 1000 ? details.substring(0, 1000) : details);
        audit.save(entry);
        return Full.from(cached);
    }

    private static <T> void change(List<String> changed, String label, Supplier<T> get, Consumer<T> set, T value) {
        if (Objects.equals(get.get(), value)) return;
        changed.add(label + ": " + get.get() + " → " + value);
        set.accept(value);
    }

    private UserAccount executiveAdmin(String username) {
        UserAccount actor = users.findByUsernameIgnoreCase(username).filter(UserAccount::isEnabled)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Your account is not active."));
        if (actor.getRole() != UserRole.EXECUTIVE_ADMIN)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only an Executive Admin can open Admin Settings.");
        return actor;
    }

    public static class InvalidSettings extends RuntimeException {
        public final Map<String, String> problems;
        InvalidSettings(Map<String, String> problems) { super("Some settings are not valid."); this.problems = problems; }
    }

    public record Workspace(String timezone, String language, String dateFormat, String timeFormat,
                            boolean newAlertNotifications, boolean criticalAlertsOnly, int sessionTimeoutMinutes,
                            String rangerTitle, String forestAdminTitle, Map<String, String> forestRangerTitles) { }

    public record Full(String timezone, String language, String dateFormat, String timeFormat,
                       Boolean newAlertNotifications, Boolean criticalAlertsOnly,
                       Integer eventRetentionDays, Integer alertRetentionDays, Integer repairRetentionDays, Integer auditRetentionDays, Boolean automaticArchiving,
                       Integer sessionTimeoutMinutes, Integer maxLoginAttempts, Integer lockoutMinutes, Instant updatedAt, String updatedBy) {
        static Full from(AdminSettings s) {
            return new Full(s.getTimezone(), s.getLanguage(), s.getDateFormat(), s.getTimeFormat(),
                    s.isNewAlertNotifications(), s.isCriticalAlertsOnly(), s.getEventRetentionDays(), s.getAlertRetentionDays(),
                    s.getRepairRetentionDays(), s.getAuditRetentionDays(), s.isAutomaticArchiving(), s.getSessionTimeoutMinutes(),
                    s.getMaxLoginAttempts(), s.getLockoutMinutes(), s.getUpdatedAt(), s.getUpdatedBy());
        }
        Map<String, Integer> numbers() {
            Map<String, Integer> values = new HashMap<>();
            values.put("eventRetentionDays", eventRetentionDays); values.put("alertRetentionDays", alertRetentionDays);
            values.put("repairRetentionDays", repairRetentionDays); values.put("auditRetentionDays", auditRetentionDays);
            values.put("sessionTimeoutMinutes", sessionTimeoutMinutes); values.put("maxLoginAttempts", maxLoginAttempts);
            values.put("lockoutMinutes", lockoutMinutes);
            return values;
        }
    }
}
