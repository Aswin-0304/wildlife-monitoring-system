package com.wildlife.repository;

import com.wildlife.entity.Alert;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.time.LocalDateTime;
import java.util.List;

public interface AlertRepository extends JpaRepository<Alert, Long> {
    /** Newest first, without the archived ones. */
    @Query("select a from Alert a where a.archived is null or a.archived = false order by a.createdAt desc")
    List<Alert> findCurrent();

    @Modifying
    @Query("update Alert a set a.archived = true where a.createdAt < :before and (a.archived is null or a.archived = false)")
    int archiveOlderThan(@Param("before") LocalDateTime before);

    @Modifying
    @Query("delete from Alert a where a.createdAt < :before")
    int deleteOlderThan(@Param("before") LocalDateTime before);
}
