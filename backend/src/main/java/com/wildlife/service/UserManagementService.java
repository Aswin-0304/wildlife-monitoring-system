package com.wildlife.service;

import com.wildlife.entity.AuditEntry;
import com.wildlife.entity.RangerPermission;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.UserAccountRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

import static com.wildlife.entity.UserRole.*;

/**
 * The account hierarchy of SRS section 2.2, FR-USR-014 to 023 and FR-ACC-001, enforced here whatever the screens show
 * (FR-USR-011/012):
 * <ul>
 *   <li>Super Admin: creates, views, edits, deactivates and deletes Executive Admins, and nothing else.</li>
 *   <li>Executive Admin: creates, views, edits and deactivates Forest Admins and Rangers in every forest.</li>
 *   <li>Forest Admin: creates, views, edits and deactivates Rangers in its own forests, grants them permissions, and adds
 *       its own forests to existing Forest Admins. It cannot create, edit or deactivate a Forest Admin.</li>
 *   <li>Ranger: manages no accounts.</li>
 * </ul>
 * The SRS keeps the history of subordinate accounts ("deactivate ... without deleting history"), so a Forest Admin or
 * Ranger can only be deleted while it has never signed in, for example when it was created by mistake. Every change is
 * written to the Audit Log.
 */
@Service
public class UserManagementService {
    private static final String NAME = "[A-Za-z0-9._-]{3,64}";
    private static final String FOREST = "[A-Za-z0-9._-]{1,64}";

    private final UserAccountRepository users;
    private final AuditEntryRepository audit;
    private final PasswordEncoder passwordEncoder;
    private final com.wildlife.repository.ForestRepository forestRecords;

    public UserManagementService(UserAccountRepository users, AuditEntryRepository audit, PasswordEncoder passwordEncoder, com.wildlife.repository.ForestRepository forestRecords) {
        this.forestRecords = forestRecords;
        this.users = users;
        this.audit = audit;
        this.passwordEncoder = passwordEncoder;
    }

    /** Roles an actor may create and edit. */
    static Set<UserRole> manages(UserRole actor) {
        return switch (actor) {
            case SUPER_ADMIN -> EnumSet.of(EXECUTIVE_ADMIN);
            case EXECUTIVE_ADMIN -> EnumSet.of(FOREST_ADMIN, RANGER);
            case FOREST_ADMIN -> EnumSet.of(RANGER);
            case RANGER -> EnumSet.noneOf(UserRole.class);
        };
    }

    private static boolean shares(UserAccount actor, UserAccount target) {
        return target.getForests().stream().anyMatch(actor.getForests()::contains);
    }

    /** Whom an actor can see in the list: the accounts it manages, and for a Forest Admin the Forest Admins of its forests. */
    private static boolean sees(UserAccount actor, UserAccount target) {
        if (actor.getId().equals(target.getId())) return false;
        return switch (actor.getRole()) {
            case SUPER_ADMIN -> target.getRole() == EXECUTIVE_ADMIN;
            case EXECUTIVE_ADMIN -> target.getRole() == FOREST_ADMIN || target.getRole() == RANGER;
            case FOREST_ADMIN -> (target.getRole() == RANGER || target.getRole() == FOREST_ADMIN) && shares(actor, target);
            case RANGER -> false;
        };
    }

    private static boolean canEdit(UserAccount actor, UserAccount target) {
        if (!sees(actor, target) || !manages(actor.getRole()).contains(target.getRole())) return false;
        return actor.getRole() != FOREST_ADMIN || shares(actor, target);
    }

    private static boolean canDelete(UserAccount actor, UserAccount target) {
        return canEdit(actor, target) && (target.getRole() == EXECUTIVE_ADMIN || target.getLastSignInAt() == null);
    }

    @Transactional(readOnly = true)
    public Directory list(String actorName) {
        UserAccount actor = actor(actorName);
        List<UserView> rows = users.findAllByOrderByCreatedAtAsc().stream().filter(target -> sees(actor, target)).map(target -> view(actor, target)).toList();
        return new Directory(rows, manages(actor.getRole()).stream().map(Enum::name).toList(),
                actor.getRole() == FOREST_ADMIN ? List.copyOf(actor.getForests()) : null,
                actor.getRole() == FOREST_ADMIN, actor.getRole() == EXECUTIVE_ADMIN || actor.getRole() == FOREST_ADMIN);
    }

    @Transactional
    public UserView create(String actorName, Changes request) {
        UserAccount actor = actor(actorName);
        UserRole role = parseRole(request.role());
        if (!manages(actor.getRole()).contains(role)) throw denied("Your role cannot create " + label(role) + " accounts.");
        UserAccount account = new UserAccount();
        account.setRole(role);
        account.setEnabled(true);
        applyDetails(account, request, true);
        account.setPasswordHash(passwordEncoder.encode(password(request.password(), true)));
        account.setForests(new LinkedHashSet<>(allowedForests(actor, role, request.forests(), Set.of(), Set.of())));
        account.setPermissions(permissions(actor, role, request.permissions()));
        users.save(account);
        record(actor, "ACCOUNT_CREATED", account, "Created " + label(role) + " account" + forestsText(account), request.reason());
        return view(actor, account);
    }

    @Transactional
    public UserView update(String actorName, long id, Changes request) {
        UserAccount actor = actor(actorName), account = target(actor, id);
        if (!canEdit(actor, account)) throw denied("You cannot edit this account.");
        if (request.role() != null && parseRole(request.role()) != account.getRole()) throw bad("An account's role cannot be changed. Create a new account instead.");
        List<String> changes = new ArrayList<>();
        changes.addAll(applyDetails(account, request, false));
        if (StringUtils.hasText(request.password())) {
            account.setPasswordHash(passwordEncoder.encode(password(request.password(), true)));
            account.endAllSessions();
            account.setPasswordResetRequestedAt(null);
            changes.add("set a new password");
        }
        if (request.forests() != null) {
            // A Forest Admin changes only its own forests; the account keeps any others it has.
            Set<String> kept = account.getForests().stream().filter(forest -> actor.getRole() == FOREST_ADMIN && !actor.getForests().contains(forest)).collect(Collectors.toSet());
            Set<String> next = new LinkedHashSet<>(kept);
            next.addAll(allowedForests(actor, account.getRole(), request.forests(), kept, account.getForests()));
            if (!next.equals(account.getForests())) {
                changes.add("forests " + String.join(", ", sorted(account.getForests())) + " → " + String.join(", ", sorted(next)));
                account.setForests(next);
            }
        }
        if (request.permissions() != null) {
            Set<RangerPermission> next = permissions(actor, account.getRole(), request.permissions());
            if (!next.equals(account.getPermissions())) {
                changes.add("permissions " + names(account.getPermissions()) + " → " + names(next));
                account.setPermissions(next);
            }
        }
        if (request.active() != null && request.active() != account.isEnabled()) {
            account.setEnabled(request.active());
            if (!request.active()) account.endAllSessions();
            changes.add(request.active() ? "reactivated the account" : "deactivated the account and ended its sessions");
        }
        if (changes.isEmpty()) return view(actor, account);
        users.save(account);
        String action = request.active() != null && changes.size() == 1 && changes.get(0).contains("activated") ? (request.active() ? "ACCOUNT_REACTIVATED" : "ACCOUNT_DEACTIVATED") : "ACCOUNT_UPDATED";
        record(actor, action, account, capitalise(String.join("; ", changes)), request.reason());
        return view(actor, account);
    }

    /** FR-USR-020: a Forest Admin adds its own forests to an existing Forest Admin it names exactly. */
    @Transactional
    public UserView assignForestAdmin(String actorName, String identifier, List<String> forests, String reason) {
        UserAccount actor = actor(actorName);
        if (actor.getRole() != FOREST_ADMIN) throw denied("Only a Forest Admin assigns existing Forest Admins this way. An Executive Admin edits the account.");
        UserAccount account = StringUtils.hasText(identifier) ? users.findByUsernameIgnoreCaseOrEmailIgnoreCase(identifier.trim(), identifier.trim()).orElse(null) : null;
        // The same answer whether the account is missing or is not a Forest Admin, so the directory cannot be probed.
        if (account == null || account.getRole() != FOREST_ADMIN || account.getId().equals(actor.getId())) throw notFound("No other Forest Admin has that username or email.");
        Set<String> added = new LinkedHashSet<>(allowedForests(actor, FOREST_ADMIN, forests, Set.of(), account.getForests()));
        if (added.isEmpty()) throw bad("Choose at least one of your forests.");
        added.removeAll(account.getForests());
        if (added.isEmpty()) return view(actor, account);
        account.getForests().addAll(added);
        users.save(account);
        record(actor, "FOREST_ADMIN_ASSIGNED", account, "Assigned to " + String.join(", ", sorted(added)), reason);
        return view(actor, account);
    }

    @Transactional
    public void delete(String actorName, long id, String reason) {
        UserAccount actor = actor(actorName), account = target(actor, id);
        if (!canEdit(actor, account)) throw denied("You cannot delete this account.");
        if (!canDelete(actor, account)) throw new ResponseStatusException(HttpStatus.CONFLICT, "This account has already been used, so its history is kept. Deactivate it instead.");
        record(actor, "ACCOUNT_DELETED", account, "Deleted " + label(account.getRole()) + " account " + account.getUsername() + " (" + account.getEmail() + ")", reason);
        users.delete(account);
    }

    @Transactional(readOnly = true)
    public List<AuditEntry> audit(String actorName) {
        UserAccount actor = actor(actorName);
        if (actor.getRole() != EXECUTIVE_ADMIN && actor.getRole() != SUPER_ADMIN) throw denied("Your role cannot view the account history.");
        // A Super Admin sees only the history of Executive Admin accounts (FR-AUD-010).
        return audit.findTop200ByOrderByAtDesc().stream()
                .filter(entry -> actor.getRole() == EXECUTIVE_ADMIN ? !EXECUTIVE_ADMIN.name().equals(entry.getTargetRole()) : EXECUTIVE_ADMIN.name().equals(entry.getTargetRole()))
                .toList();
    }

    // ---- details ----

    private List<String> applyDetails(UserAccount account, Changes request, boolean creating) {
        List<String> changes = new ArrayList<>();
        if (creating || request.username() != null) {
            String username = trim(request.username());
            if (username == null || !username.matches(NAME)) throw bad("Username must be 3–64 letters, numbers, dots, underscores or hyphens.");
            if (!username.equalsIgnoreCase(account.getUsername())) {
                users.findByUsernameIgnoreCaseOrEmailIgnoreCase(username, username).filter(other -> !other.getId().equals(account.getId()))
                        .ifPresent(other -> { throw conflict("That username is already in use."); });
                if (!creating) changes.add("username " + account.getUsername() + " → " + username);
                account.setUsername(username);
            }
        }
        if (creating || request.email() != null) {
            String email = trim(request.email());
            email = email == null ? null : email.toLowerCase(Locale.ROOT);
            if (email == null || email.length() > 254 || !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) throw bad("Enter a valid email address.");
            if (!email.equalsIgnoreCase(account.getEmail())) {
                final String wanted = email;
                users.findByUsernameIgnoreCaseOrEmailIgnoreCase(wanted, wanted).filter(other -> !other.getId().equals(account.getId()))
                        .ifPresent(other -> { throw conflict("That email address is already in use."); });
                if (!creating) changes.add("email " + account.getEmail() + " → " + email);
                account.setEmail(email);
            }
        }
        if (creating || request.fullName() != null) {
            String name = trim(request.fullName());
            if (name != null && name.length() > 120) throw bad("Name must be 120 characters or fewer.");
            if (!Objects.equals(name, account.getFullName())) {
                if (!creating) changes.add("name changed");
                account.setFullName(name);
            }
        }
        if (creating || request.phone() != null) {
            String phone = trim(request.phone());
            if (phone != null && !phone.matches("\\+?[0-9 ()-]{6,32}")) throw bad("Enter a phone number of digits, spaces, brackets or dashes, with an optional + at the start.");
            if (!Objects.equals(phone, account.getPhone())) {
                if (!creating) changes.add("phone changed");
                account.setPhone(phone);
            }
        }
        return changes;
    }

    /** Forest Admins and Rangers need at least one forest; a Forest Admin may only hand out its own (FR-USR-014/018). */
    private List<String> allowedForests(UserAccount actor, UserRole role, List<String> wanted, Set<String> kept, Set<String> already) {
        if (role == SUPER_ADMIN || role == EXECUTIVE_ADMIN) {
            if (wanted != null && !wanted.isEmpty()) throw bad(label(role) + " accounts are not limited to forests.");
            return List.of();
        }
        List<String> forests = wanted == null ? List.of() : wanted.stream().map(String::trim).distinct().toList();
        for (String forest : forests) {
            if (!forest.matches(FOREST)) throw bad("A forest identifier is not valid.");
            if (actor.getRole() == FOREST_ADMIN && !actor.getForests().contains(forest)) throw denied("You can only assign your own forests.");
            // One the account already has stays valid, so an older account can still be edited.
            if (!already.contains(forest) && !forestRecords.existsById(forest)) throw bad("The forest " + forest + " does not exist.");
        }
        if (forests.isEmpty() && kept.isEmpty()) throw bad("Choose at least one forest.");
        return forests;
    }

    private static Set<RangerPermission> permissions(UserAccount actor, UserRole role, List<String> wanted) {
        if (wanted == null || wanted.isEmpty()) return new LinkedHashSet<>();
        if (role != RANGER) throw bad("Extra permissions are only granted to Rangers.");
        if (actor.getRole() != EXECUTIVE_ADMIN && actor.getRole() != FOREST_ADMIN) throw denied("Your role cannot grant permissions.");
        Set<RangerPermission> result = new LinkedHashSet<>();
        for (String name : wanted) {
            try { result.add(RangerPermission.valueOf(name)); } catch (IllegalArgumentException e) { throw bad("Unknown permission: " + name); }
        }
        return result;
    }

    private static String password(String value, boolean required) {
        if (!StringUtils.hasText(value)) { if (required) throw bad("Enter a password of at least 16 characters."); return null; }
        int bytes = value.getBytes(StandardCharsets.UTF_8).length;
        if (value.length() < 16 || bytes > 72) throw bad("The password must be at least 16 characters and at most 72 bytes.");
        return value;
    }

    /** Any signed-in account changes its own password, proving it knows the current one. */
    @Transactional
    public void changeOwnPassword(String username, String current, String next) {
        UserAccount account = actor(username);
        if (!StringUtils.hasText(current) || !passwordEncoder.matches(current, account.getPasswordHash())) throw bad("The current password is not correct.");
        if (current.equals(next)) throw bad("Choose a new password that is different from the current one.");
        account.setPasswordHash(passwordEncoder.encode(password(next, true)));
        account.endAllSessions();   // every signed-in device, this one included, signs in again with the new password
        account.setPasswordResetRequestedAt(null);
        record(account, "PASSWORD_CHANGED", account, "changed their own password", null);
    }

    // ---- views and helpers ----

    private UserView view(UserAccount actor, UserAccount target) {
        boolean editable = canEdit(actor, target);
        return new UserView(target.getId(), target.getUsername(), target.getFullName(), target.getEmail(), target.getPhone(), target.getRole().name(),
                target.isEnabled() ? "ACTIVE" : "INACTIVE", sorted(target.getForests()), names(target.getPermissions()), target.getLastSignInAt(), target.getCreatedAt(),
                editable, editable && canDelete(actor, target), actor.getRole() == FOREST_ADMIN && target.getRole() == FOREST_ADMIN,
                editable ? target.getPasswordResetRequestedAt() : null);
    }

    private void record(UserAccount actor, String action, UserAccount target, String details, String reason) {
        AuditEntry entry = new AuditEntry();
        entry.setAt(Instant.now());
        entry.setActor(actor.getUsername());
        entry.setActorRole(actor.getRole().name());
        entry.setAction(action);
        entry.setTarget(target.getUsername());
        entry.setTargetRole(target.getRole().name());
        entry.setDetails(details.length() > 1000 ? details.substring(0, 1000) : details);
        entry.setForests(target.getForests().isEmpty() ? null : String.join(",", sorted(target.getForests())));
        String comment = trim(reason);
        entry.setMakerComment(comment == null ? null : comment.length() > 500 ? comment.substring(0, 500) : comment);
        audit.save(entry);
    }

    private UserAccount actor(String username) {
        UserAccount actor = users.findByUsernameIgnoreCase(username).orElseThrow(() -> denied("Your account could not be found."));
        if (!actor.isEnabled()) throw denied("Your account is not active.");
        return actor;
    }

    private UserAccount target(UserAccount actor, long id) {
        // An account outside the actor's view looks the same as one that does not exist.
        return users.findById(id).filter(target -> sees(actor, target)).orElseThrow(() -> notFound("Account not found."));
    }

    private static UserRole parseRole(String value) {
        try { return UserRole.valueOf(String.valueOf(value)); } catch (IllegalArgumentException e) { throw bad("Choose a role."); }
    }

    static String label(UserRole role) {
        return switch (role) { case SUPER_ADMIN -> "Super Admin"; case EXECUTIVE_ADMIN -> "Executive Admin"; case FOREST_ADMIN -> "Forest Admin"; case RANGER -> "Ranger"; };
    }
    private static String forestsText(UserAccount account) { return account.getForests().isEmpty() ? "" : " for " + String.join(", ", sorted(account.getForests())); }
    private static List<String> sorted(Collection<String> values) { return values.stream().sorted().toList(); }
    private static List<String> names(Set<RangerPermission> values) { return values.stream().map(Enum::name).sorted().toList(); }
    private static String trim(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static String capitalise(String text) { return text.isEmpty() ? text : Character.toUpperCase(text.charAt(0)) + text.substring(1); }
    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException denied(String message) { return new ResponseStatusException(HttpStatus.FORBIDDEN, message); }
    private static ResponseStatusException notFound(String message) { return new ResponseStatusException(HttpStatus.NOT_FOUND, message); }
    private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }

    /** null fields are left unchanged on edit. */
    public record Changes(String username, String fullName, String email, String phone, String role, String password,
                          List<String> forests, List<String> permissions, Boolean active, String reason) { }

    public record UserView(Long id, String username, String fullName, String email, String phone, String role, String status,
                           List<String> forests, List<String> permissions, Instant lastSignInAt, Instant createdAt,
                           boolean canEdit, boolean canDelete, boolean canAssignForests, Instant passwordResetRequestedAt) { }

    /** The list plus what the caller may do: roles it can create, forests it can hand out (null = any), and so on. */
    public record Directory(List<UserView> users, List<String> creatableRoles, List<String> assignableForests,
                            boolean canAssignForestAdmins, boolean canGrantPermissions) { }
}
