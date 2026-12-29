package com.wildlife.config;

import com.wildlife.entity.AdminSettings;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.service.SettingsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Applies the Admin Settings retention to the records this API keeps (SRS FR-RET-001): records older than
 * their period are archived when automatic archiving is on, otherwise deleted. Audit entries never earlier than a year (FR-RET-002), which
 * the settings already enforce. Station
 * data and repairs from the data provider follow the same periods there (they are part of GET /api/settings).
 */
@Component
public class RetentionJob {
    private static final Logger log = LoggerFactory.getLogger(RetentionJob.class);
    private final SettingsService settings;
    private final AuditEntryRepository audit;
    private final com.wildlife.repository.AlertRepository alerts;
    private final com.wildlife.repository.DetectionRepository detections;

    public RetentionJob(SettingsService settings, AuditEntryRepository audit, com.wildlife.repository.AlertRepository alerts, com.wildlife.repository.DetectionRepository detections) {
        this.settings = settings;
        this.audit = audit;
        this.alerts = alerts;
        this.detections = detections;
    }

    @Scheduled(initialDelay = 60_000, fixedDelay = 21_600_000)   // shortly after start, then every 6 hours
    @Transactional
    public void apply() {
        AdminSettings rules = settings.current();
        Instant before = Instant.now().minus(Duration.ofDays(Math.max(365, rules.getAuditRetentionDays())));
        int count = rules.isAutomaticArchiving() ? audit.archiveOlderThan(before) : audit.deleteOlderThan(before);
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        java.time.LocalDateTime alertsBefore = now.minusDays(rules.getAlertRetentionDays()), eventsBefore = now.minusDays(rules.getEventRetentionDays());
        boolean archive = rules.isAutomaticArchiving();
        int oldAlerts = archive ? alerts.archiveOlderThan(alertsBefore) : alerts.deleteOlderThan(alertsBefore);
        int oldEvents = archive ? detections.archiveOlderThan(eventsBefore) : detections.deleteOlderThan(eventsBefore);
        if (oldAlerts + oldEvents > 0) log.info("{} {} alerts and {} detection events past their retention", archive ? "Archived" : "Deleted", oldAlerts, oldEvents);
        if (count > 0) log.info("{} {} audit entries older than {} days", archive ? "Archived" : "Deleted", count, rules.getAuditRetentionDays());
    }
}
