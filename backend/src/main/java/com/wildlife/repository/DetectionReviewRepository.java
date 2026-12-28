package com.wildlife.repository;

import com.wildlife.entity.DetectionReview;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DetectionReviewRepository extends JpaRepository<DetectionReview, String> {
    java.util.List<DetectionReview> findByStationId(String stationId);
}
