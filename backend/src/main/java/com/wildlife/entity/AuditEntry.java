package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** SRS FR-AUD-002/004/007: who did what to which account, when, the result, and the reason they gave. Never edited. */
@Entity
@Table(name = "audit_entries", indexes = @Index(name = "ix_audit_at", columnList = "at"))
@Getter
@Setter
@NoArgsConstructor
public class AuditEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, updatable = false)
    private Instant at;

    @Column(name = "actor", nullable = false, length = 64, updatable = false)
    private String actor;

    @Column(name = "actor_role", length = 32, updatable = false)
    private String actorRole;

    @Column(nullable = false, length = 48, updatable = false)
    private String action;

    @Column(name = "target", length = 64, updatable = false)
    private String target;

    @Column(name = "target_role", length = 32, updatable = false)
    private String targetRole;

    /** Plain-language description of what changed. */
    @Column(length = 1000, updatable = false)
    private String details;

    @Column(name = "maker_comment", length = 500, updatable = false)
    private String makerComment;

    @Column(nullable = false, length = 16, updatable = false)
    private String result = "SUCCESS";

    /** Forests the entry belongs to, comma separated, for forest-scoped reading (FR-AUD-011). Empty: company-wide. */
    @Column(name = "forests", length = 400, updatable = false)
    private String forests;

    // Set by the retention job when automatic archiving is on (SRS FR-RET-001, FR-SET-006); archived entries are kept but not listed.
    @Column(name = "archived")
    private Boolean archived;
}
