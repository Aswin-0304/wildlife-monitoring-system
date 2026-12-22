package com.wildlife.service;

import com.wildlife.entity.AuditEntry;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.UserAccountRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Forgot password (SRS FR-USR-006). The approved recovery process for now: the request reaches the person's own
 * administrator, who sees it on the Users page and sets a new password. No email is sent. The answer is the same whether or
 * not the account exists, so the form cannot be used to find out who has an account (FR-USR-005).
 */
@Service
public class PasswordResetService {
    private static final Duration REPEAT = Duration.ofMinutes(15);
    private final UserAccountRepository users;
    private final AuditEntryRepository audit;

    public PasswordResetService(UserAccountRepository users, AuditEntryRepository audit) {
        this.users = users;
        this.audit = audit;
    }

    @Transactional
    public void request(String identifier) {
        if (identifier == null || identifier.isBlank() || identifier.length() > 254) return;
        String value = identifier.trim();
        users.findByUsernameIgnoreCaseOrEmailIgnoreCase(value, value).filter(account -> account.isEnabled()).ifPresent(account -> {
            Instant now = Instant.now(), last = account.getPasswordResetRequestedAt();
            if (last != null && last.plus(REPEAT).isAfter(now)) return;   // already asked recently: nothing new to record
            account.setPasswordResetRequestedAt(now);
            users.save(account);
            AuditEntry entry = new AuditEntry();
            entry.setAt(now);
            entry.setActor(account.getUsername());
            entry.setActorRole(account.getRole().name());
            entry.setAction("PASSWORD_RESET_REQUESTED");
            entry.setTarget(account.getUsername());
            entry.setTargetRole(account.getRole().name());
            entry.setDetails("Asked for a new password from the sign-in page");
            entry.setForests(account.getForests().isEmpty() ? null : String.join(",", account.getForests().stream().sorted().toList()));
            audit.save(entry);
        });
    }
}
