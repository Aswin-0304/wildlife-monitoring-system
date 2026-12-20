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
 * Applies the Admin Settings retention to the records this API keeps (SRS FR-RET-001): audit entries older than the audit
 * retention are archived when automatic archiving is on, otherwise deleted. Never earlier than a year (FR-RET-002), which
 * the settings already enforce. Events, alerts and repairs come from the data provider, which reads the same periods
 * when it is connected (they are part of GET /api/settings).
 */
@Component
public class RetentionJob {
    private static final Logger log = LoggerFactory.getLogger(RetentionJob.class);
    private final SettingsService settings;
    private final AuditEntryRepository audit;

    public RetentionJob(SettingsService settings, AuditEntryRepository audit) {
        this.settings = settings;
        this.audit = audit;
    }

    @Scheduled(initialDelay = 60_000, fixedDelay = 21_600_000)   // shortly after start, then every 6 hours
    @Transactional
    public void apply() {
        AdminSettings rules = settings.current();
        Instant before = Instant.now().minus(Duration.ofDays(Math.max(365, rules.getAuditRetentionDays())));
        int count = rules.isAutomaticArchiving() ? audit.archiveOlderThan(before) : audit.deleteOlderThan(before);
        if (count > 0) log.info("{} {} audit entries older than {} days", rules.isAutomaticArchiving() ? "Archived" : "Deleted", count, rules.getAuditRetentionDays());
    }
}
