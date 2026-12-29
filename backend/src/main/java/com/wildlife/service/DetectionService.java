package com.wildlife.service;

import com.wildlife.entity.Detection;
import com.wildlife.entity.UserAccount;
import com.wildlife.repository.DetectionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDate;
import java.util.List;

/** Stored detections, limited to the caller's forests (see RecordAccess). */
@Service
public class DetectionService {
    private final DetectionRepository repo;
    private final RecordAccess access;

    public DetectionService(DetectionRepository repo, RecordAccess access) { this.repo = repo; this.access = access; }

    @Transactional(readOnly = true)
    public List<Detection> search(String username, String species, LocalDate from, LocalDate to) {
        UserAccount actor = access.reader(username);
        String s = (species == null || species.isBlank()) ? null : species.trim();
        return repo.search(s,
                from == null ? null : from.atStartOfDay(),
                to == null ? null : to.plusDays(1).atStartOfDay()).stream().filter(row -> access.sees(actor, row.getForestId())).toList();
    }

    @Transactional
    public Detection create(String username, Detection d) {
        UserAccount actor = access.editor(username);
        d.setId(null);
        d.setForestId(access.target(actor, d.getForestId()));
        Detection saved = repo.save(d);
        access.record(actor, "DETECTION_CREATED", saved.getForestId(), "detection " + saved.getId(), "Added detection of " + saved.getSpecies());
        return saved;
    }

    @Transactional
    public Detection update(String username, Long id, Detection d) {
        UserAccount actor = access.executive(username);
        Detection existing = find(actor, id);
        String before = existing.getSpecies() + ", " + existing.getConfidence() + "%, " + existing.getDetectedAt();
        if (d.getForestId() != null) existing.setForestId(access.target(actor, d.getForestId()));
        // What the camera model reported is kept the first time the species is changed.
        if (existing.getOriginalSpecies() == null && !existing.getSpecies().equals(d.getSpecies())) existing.setOriginalSpecies(existing.getSpecies());
        existing.setSpecies(d.getSpecies());
        existing.setConfidence(d.getConfidence());
        existing.setLocation(d.getLocation());
        existing.setDetectedAt(d.getDetectedAt());
        existing.setCameraId(d.getCameraId());
        access.record(actor, "DETECTION_UPDATED", existing.getForestId(), "detection " + id,
                "Was " + before + "; now " + existing.getSpecies() + ", " + existing.getConfidence() + "%, " + existing.getDetectedAt());
        return repo.save(existing);
    }

    @Transactional
    public void delete(String username, Long id) {
        UserAccount actor = access.executive(username);
        Detection existing = find(actor, id);
        access.record(actor, "DETECTION_DELETED", existing.getForestId(), "detection " + id, "Deleted detection of " + existing.getSpecies() + " at " + existing.getDetectedAt());
        repo.delete(existing);
    }

    // A record of another forest looks the same as one that does not exist.
    private Detection find(UserAccount actor, Long id) {
        return repo.findById(id).filter(row -> !Boolean.TRUE.equals(row.getArchived()) && access.sees(actor, row.getForestId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Detection not found"));
    }
}
