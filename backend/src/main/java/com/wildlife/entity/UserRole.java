package com.wildlife.entity;

/** The four roles of SRS section 2.2, from the top of the hierarchy down. */
public enum UserRole {
    /** Looks after Executive Admin accounts only: no forest, operational, settings or video access. */
    SUPER_ADMIN,
    /** Controls the whole company: every forest, station, setting and account below it. */
    EXECUTIVE_ADMIN,
    /** Runs the forests assigned to it and the Rangers in them. */
    FOREST_ADMIN,
    /** Monitors the forests assigned to it; does more only where a Forest Admin grants it. */
    RANGER
}
