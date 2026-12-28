package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * The lifecycle state of one field device (FR-REG-002): placed, blocked, unblocked, removed or replaced. The key is
 * "stationId/deviceId" for a known device and "new/deviceId" for one that registered and still needs a place.
 */
@Entity
@Table(name = "device_records")
@Getter
@Setter
@NoArgsConstructor
public class DeviceRecord {
    @Id
    @Column(name = "device_key", length = 140)
    private String key;

    @Column(name = "device_id", nullable = false, length = 64) private String deviceId;
    @Column(name = "station_id", nullable = false, length = 64) private String stationId;
    /** The forest of the device's base station: who may see and change this record. */
    @Column(name = "site_forest", nullable = false, length = 64) private String siteForest;
    /** The forest the device was placed in; null while a new device waits for a place. */
    @Column(name = "forest_id", length = 64) private String forestId;
    @Column(length = 16) private String product;
    @Column(nullable = false, length = 16) private String registry;
    @Column(name = "replaced_by", length = 64) private String replacedBy;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;
    @Column(name = "updated_by", length = 64) private String updatedBy;
}
