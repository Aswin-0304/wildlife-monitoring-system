package com.wildlife.repository;

import com.wildlife.entity.AuditEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;

/** Read through AuditService, which limits every search to what the reader's role may see. */
public interface AuditEntryRepository extends JpaRepository<AuditEntry, Long>, JpaSpecificationExecutor<AuditEntry> {
    @Modifying
    @Query("update AuditEntry e set e.archived = true where e.at < :before and (e.archived is null or e.archived = false)")
    int archiveOlderThan(@Param("before") Instant before);

    @Modifying
    @Query("delete from AuditEntry e where e.at < :before")
    int deleteOlderThan(@Param("before") Instant before);
}
