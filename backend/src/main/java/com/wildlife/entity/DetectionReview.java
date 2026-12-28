package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** Confirm or Wrong Species on one detection (FR-DET-007, 008), by the Executive Admin. */
@Entity
@Table(name = "detection_reviews")
@Getter
@Setter
@NoArgsConstructor
public class DetectionReview {
    @Id
    @Column(name = "detection_id", length = 140)
    private String detectionId;

    @Column(name = "station_id", nullable = false, length = 64) private String stationId;
    @Column(name = "forest_id", nullable = false, length = 64) private String forestId;
    @Column(nullable = false, length = 16) private String status;
    @Column(nullable = false, length = 80) private String species;
    @Column(name = "original_species", length = 80) private String originalSpecies;
    @Column(name = "reviewed_by", nullable = false, length = 64) private String reviewedBy;
    @Column(name = "reviewed_at", nullable = false) private Instant reviewedAt;
}
