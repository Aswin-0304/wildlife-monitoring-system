package com.wildlife.repository;

import com.wildlife.entity.Alert;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface AlertRepository extends JpaRepository<Alert, Long> {
    long countByStatus(String status);

    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("delete from Alert a where a.createdAt < :before")
    int deleteOlderThan(@org.springframework.data.repository.query.Param("before") java.time.LocalDateTime before);
    List<Alert> findAllByOrderByCreatedAtDesc();
    List<Alert> findTop5ByOrderByCreatedAtDesc();
}
