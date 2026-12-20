package com.wildlife.repository;

import com.wildlife.entity.AuditEntry;
import org.springframework.data.jpa.repository.JpaRepository;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface AuditEntryRepository extends JpaRepository<AuditEntry, Long> {
    @Query("select e from AuditEntry e where e.archived is null or e.archived = false order by e.at desc")
    List<AuditEntry> findCurrent(Pageable page);

    default List<AuditEntry> findTop200ByOrderByAtDesc() { return findCurrent(PageRequest.of(0, 200)); }

    @Modifying
    @Query("update AuditEntry e set e.archived = true where e.at < :before and (e.archived is null or e.archived = false)")
    int archiveOlderThan(@Param("before") Instant before);

    @Modifying
    @Query("delete from AuditEntry e where e.at < :before")
    int deleteOlderThan(@Param("before") Instant before);
}
