package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** A live video view that is open now. The row goes when the view ends; the Audit Log keeps the record. */
@Entity
@Table(name = "live_views", indexes = @Index(name = "ix_live_views_expires", columnList = "expires_at"))
@Getter
@Setter
@NoArgsConstructor
public class LiveView {
    @Id
    @Column(length = 36)
    private String id;
    @Column(nullable = false, length = 64) private String username;
    @Column(name = "actor_role", nullable = false, length = 32) private String actorRole;
    @Column(name = "station_id", nullable = false, length = 64) private String stationId;
    @Column(name = "camera_id", nullable = false, length = 64) private String cameraId;
    @Column(name = "forest_id", nullable = false, length = 64) private String forestId;
    @Column(name = "started_at", nullable = false) private Instant startedAt;
    /** The view ends by itself at this time unless the viewer chooses to keep watching. */
    @Column(name = "expires_at", nullable = false) private Instant expiresAt;
    @Column(nullable = false) private int minutes;
}
