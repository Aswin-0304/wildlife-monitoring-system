package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Global Admin Settings (SRS section 3.9, FR-SET-003 to 007): one row for the whole company, edited only by an Executive Admin.
 * Site operational settings (sensitivity, fence power…) are per Base Station and are not stored here (FR-SET-002).
 */
@Entity
@Table(name = "admin_settings")
@Getter
@Setter
@NoArgsConstructor
public class AdminSettings {
    public static final long SINGLETON_ID = 1L;

    @Id
    private Long id = SINGLETON_ID;

    // General (FR-SET-003)
    // Not offered for now; the column stays so existing databases keep working.
    @Column(name = "organisation_name", nullable = false, length = 120) private String organisationName = "ZOVIVE";
    @Column(nullable = false, length = 64) private String timezone = "Asia/Kolkata";
    @Column(nullable = false, length = 16) private String language = "en-IN";
    @Column(name = "date_format", nullable = false, length = 16) private String dateFormat = "DD/MM/YYYY";
    @Column(name = "time_format", nullable = false, length = 8) private String timeFormat = "24h";
    // The name shown for the Ranger role everywhere. Only the wording changes: the role, its rights and its data stay the same.
    // Nullable so databases made before this column keep working; empty means "Ranger".
    @Column(name = "ranger_title", length = 40) private String rangerTitle;
    // The same for the Forest Admin role; empty means "Forest Admin".
    @Column(name = "forest_admin_title", length = 40) private String forestAdminTitle;

    // In-application notifications (FR-SET-004)
    @Column(name = "new_alert_notifications", nullable = false) private boolean newAlertNotifications = true;
    @Column(name = "critical_alerts_only", nullable = false) private boolean criticalAlertsOnly = false;

    // Retention in days and automatic archiving (FR-SET-005, 006)
    @Column(name = "event_retention_days", nullable = false) private int eventRetentionDays = 365;
    @Column(name = "alert_retention_days", nullable = false) private int alertRetentionDays = 365;
    @Column(name = "repair_retention_days", nullable = false) private int repairRetentionDays = 730;
    @Column(name = "audit_retention_days", nullable = false) private int auditRetentionDays = 1095;
    @Column(name = "automatic_archiving", nullable = false) private boolean automaticArchiving = true;

    // Security (FR-SET-007, enforced per NFR-SEC-001 to 003)
    @Column(name = "session_timeout_minutes", nullable = false) private int sessionTimeoutMinutes = 30;
    @Column(name = "max_login_attempts", nullable = false) private int maxLoginAttempts = 5;
    @Column(name = "lockout_minutes", nullable = false) private int lockoutMinutes = 15;

    @Column(name = "updated_at") private Instant updatedAt;
    @Column(name = "updated_by", length = 64) private String updatedBy;
}
