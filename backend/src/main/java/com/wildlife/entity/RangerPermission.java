package com.wildlife.entity;

/** The optional actions a Forest Admin may grant a Ranger: the "Granted" cells of the SRS section 2.2 matrix. */
public enum RangerPermission {
    VERIFY_DETECTIONS,
    FLAG_NODES,
    MANAGE_REPAIRS,
    SITE_SETTINGS
}
