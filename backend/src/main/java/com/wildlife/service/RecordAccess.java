package com.wildlife.service;

import com.wildlife.entity.AuditEntry;
import com.wildlife.entity.UserAccount;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.ForestRepository;
import com.wildlife.repository.UserAccountRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

import static com.wildlife.entity.UserRole.*;

/**
 * Who may see and change the stored detections, cameras and alerts (NFR-SEC-004). The Executive Admin works in every
 * forest, a Forest Admin in its own forests, and a Ranger only reads the records of its own forests. A record without a
 * forest is shown to the Executive Admin only. Every change is written to the Audit Log.
 */
@Component
public class RecordAccess {
    private final UserAccountRepository users;
    private final ForestRepository forests;
    private final AuditEntryRepository audit;

    public RecordAccess(UserAccountRepository users, ForestRepository forests, AuditEntryRepository audit) {
        this.users = users;
        this.forests = forests;
        this.audit = audit;
    }

    public UserAccount reader(String username) {
        UserAccount actor = users.findByUsernameIgnoreCase(username).filter(UserAccount::isEnabled).orElseThrow(() -> denied("Your account is not active."));
        if (actor.getRole() == SUPER_ADMIN) throw denied("The Super Admin manages Executive Admin accounts only.");
        return actor;
    }

    public UserAccount editor(String username) {
        UserAccount actor = reader(username);
        if (actor.getRole() == RANGER) throw denied("Your role can view these records but not change them.");
        return actor;
    }

    /** Changing what a camera saw, or deleting it, is for the Executive Admin only (as with Confirm and Wrong Species). */
    public UserAccount executive(String username) {
        UserAccount actor = reader(username);
        if (actor.getRole() != EXECUTIVE_ADMIN) throw denied("Only the Executive Admin can change or delete a detection.");
        return actor;
    }

    public boolean sees(UserAccount actor, String forestId) {
        return actor.getRole() == EXECUTIVE_ADMIN || (forestId != null && actor.getForests().contains(forestId));
    }

    /** The forest a new or changed record is put in: a real one, and for a Forest Admin one of its own. */
    public String target(UserAccount actor, String requested) {
        String forest = requested == null || requested.isBlank() ? null : requested.trim();
        if (forest == null) {
            if (actor.getRole() == EXECUTIVE_ADMIN) return null;
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name the forest of this record.");
        }
        if (!sees(actor, forest)) throw denied("That forest is not assigned to you.");
        if (!forests.existsById(forest)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That forest does not exist.");
        return forest;
    }

    public void record(UserAccount actor, String action, String forestId, String target, String details) {
        AuditEntry entry = new AuditEntry();
        entry.setAt(Instant.now());
        entry.setActor(actor.getUsername());
        entry.setActorRole(actor.getRole().name());
        entry.setAction(action);
        entry.setTarget(target);
        entry.setDetails(details.length() > 1000 ? details.substring(0, 1000) : details);
        entry.setForests(forestId);
        audit.save(entry);
    }

    private static ResponseStatusException denied(String message) { return new ResponseStatusException(HttpStatus.FORBIDDEN, message); }
}
