package com.wildlife.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;

/** SRS DAT-009: name, email, phone, role, status, assigned forests, granted Ranger permissions, last sign-in. */
@Entity
@Table(name = "users", uniqueConstraints = {
        @UniqueConstraint(name = "uk_users_username", columnNames = "username"),
        @UniqueConstraint(name = "uk_users_email", columnNames = "email")
})
@Getter
@Setter
@NoArgsConstructor
public class UserAccount {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 64)
    private String username;

    @Column(name = "full_name", length = 120)
    private String fullName;

    @Column(nullable = false, length = 254)
    private String email;

    @Column(length = 32)
    private String phone;

    @JsonIgnore
    @Column(name = "password_hash", nullable = false, length = 100)
    private String passwordHash;

    // Stored as text, never as a database enum, so a new role never needs a column change.
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "user_role", nullable = false, length = 32)
    private UserRole role;

    @Column(nullable = false)
    private boolean enabled = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "last_sign_in_at")
    private Instant lastSignInAt;

    /** Every session carries this number; raising it ends them all (deactivation, password reset). Null counts as 0. */
    @Column(name = "session_version")
    private Integer sessionVersion;

    // Sign-in lockout (SRS NFR-SEC-001, 002): counts failures until the configured maximum, then locks until lockedUntil.
    @Column(name = "failed_sign_ins")
    private Integer failedSignIns;

    @Column(name = "locked_until")
    private Instant lockedUntil;

    /** Set when the person asks for a new password on the sign-in page (FR-USR-006); cleared when an admin sets one. */
    @Column(name = "password_reset_requested_at")
    private Instant passwordResetRequestedAt;

    public int currentFailedSignIns() { return failedSignIns == null ? 0 : failedSignIns; }

    public int currentSessionVersion() { return sessionVersion == null ? 0 : sessionVersion; }
    public void endAllSessions() { sessionVersion = currentSessionVersion() + 1; }

    /** Forest identifiers from the data provider. Empty for the Super Admin and the Executive Admin, who are not limited. */
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_forests", joinColumns = @JoinColumn(name = "user_id"))
    @Column(name = "forest_id", nullable = false, length = 64)
    private Set<String> forests = new LinkedHashSet<>();

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "user_permissions", joinColumns = @JoinColumn(name = "user_id"))
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "permission", nullable = false, length = 32)
    private Set<RangerPermission> permissions = new LinkedHashSet<>();

    @PrePersist
    void setCreatedAt() {
        if (createdAt == null) createdAt = Instant.now();
    }
}
