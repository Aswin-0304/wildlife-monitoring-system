package com.wildlife.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.time.LocalDateTime;

@Entity
@Table(name = "alerts")
@Getter @Setter @NoArgsConstructor
public class Alert {
    public static final String NEW = "NEW", UNDER_REVIEW = "UNDER_REVIEW", RESOLVED = "RESOLVED";

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long detectionId;
    @NotBlank
    private String alertType;
    private String status = NEW;
    private LocalDateTime createdAt = LocalDateTime.now();
    /** The forest this record belongs to. Records made before this column have none: only the Executive Admin sees them. */
    @Column(name = "forest_id", length = 64)
    private String forestId;
    /** Set by the retention job when automatic archiving is on; archived records are kept but no longer listed. */
    @JsonIgnore
    private Boolean archived;
}
