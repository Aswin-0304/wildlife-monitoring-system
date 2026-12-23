package com.wildlife.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** The Ranger role's name in one forest, set by that forest's Forest Admin or the Executive Admin. Forests without a row use the company name. */
@Entity
@Table(name = "forest_role_names")
@Getter
@Setter
@NoArgsConstructor
public class ForestRoleName {
    @Id
    @Column(name = "forest_id", length = 64)
    private String forestId;

    @Column(name = "ranger_title", nullable = false, length = 40) private String rangerTitle;
    @Column(name = "updated_at") private Instant updatedAt;
    @Column(name = "updated_by", length = 64) private String updatedBy;
}
