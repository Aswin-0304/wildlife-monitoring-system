package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** A forest (SRS FR-FOR-001). The Executive Admin creates and edits forests; accounts and base stations are assigned to them. */
@Entity
@Table(name = "forests")
@Getter
@Setter
@NoArgsConstructor
public class Forest {
    @Id
    @Column(length = 64)
    private String id;

    @Column(nullable = false, unique = true, length = 120) private String name;
    @Column(length = 120) private String region;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;
    @Column(name = "updated_by", length = 64) private String updatedBy;
}
