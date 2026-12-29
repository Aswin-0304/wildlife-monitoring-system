package com.wildlife.repository;

import com.wildlife.entity.Detection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.time.LocalDateTime;
import java.util.List;

public interface DetectionRepository extends JpaRepository<Detection, Long> {

    @Query("SELECT d FROM Detection d WHERE (d.archived IS NULL OR d.archived = false) AND " +
           "(:species IS NULL OR LOWER(d.species) LIKE LOWER(CONCAT('%', :species, '%'))) " +
           "AND (:from IS NULL OR d.detectedAt >= :from) " +
           "AND (:to IS NULL OR d.detectedAt < :to) " +
           "ORDER BY d.detectedAt DESC")
    List<Detection> search(@Param("species") String species,
                           @Param("from") LocalDateTime from,
                           @Param("to") LocalDateTime to);

    @org.springframework.data.jpa.repository.Modifying
    @Query("update Detection d set d.archived = true where d.detectedAt < :before and (d.archived is null or d.archived = false)")
    int archiveOlderThan(@Param("before") LocalDateTime before);

    @org.springframework.data.jpa.repository.Modifying
    @Query("delete from Detection d where d.detectedAt < :before")
    int deleteOlderThan(@Param("before") LocalDateTime before);
}
