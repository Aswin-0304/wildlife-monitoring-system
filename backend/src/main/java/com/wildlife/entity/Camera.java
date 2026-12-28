package com.wildlife.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "cameras")
@Getter @Setter @NoArgsConstructor
public class Camera {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @NotBlank
    private String cameraName;
    private String location;
    // ACTIVE or INACTIVE
    private String status = "ACTIVE";
    /** The forest this record belongs to. Records made before this column have none: only the Executive Admin sees them. */
    @Column(name = "forest_id", length = 64)
    private String forestId;
}
