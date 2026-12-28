package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** The forest a base station was moved to by the Executive Admin (FR-USR-020). Sample stations get a row at start. */
@Entity
@Table(name = "station_placements")
@Getter
@Setter
@NoArgsConstructor
public class StationPlacement {
    @Id
    @Column(name = "station_id", length = 64)
    private String stationId;

    @Column(name = "forest_id", nullable = false, length = 64) private String forestId;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;
    @Column(name = "updated_by", length = 64) private String updatedBy;
}
