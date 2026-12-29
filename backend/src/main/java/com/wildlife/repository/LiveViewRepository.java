package com.wildlife.repository;

import com.wildlife.entity.LiveView;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface LiveViewRepository extends JpaRepository<LiveView, String> {
    List<LiveView> findByExpiresAtBefore(Instant time);

    /** 1 for whoever removes the row, 0 for anyone later, so the end of a view is recorded exactly once. */
    @Modifying
    @Query("delete from LiveView v where v.id = :id")
    int close(@Param("id") String id);
}
