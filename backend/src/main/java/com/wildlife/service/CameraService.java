package com.wildlife.service;

import com.wildlife.entity.Camera;
import com.wildlife.entity.UserAccount;
import com.wildlife.repository.CameraRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

/** Stored camera records, limited to the caller's forests (see RecordAccess). */
@Service
public class CameraService {
    private final CameraRepository repo;
    private final RecordAccess access;

    public CameraService(CameraRepository repo, RecordAccess access) { this.repo = repo; this.access = access; }

    @Transactional(readOnly = true)
    public List<Camera> findAll(String username) {
        UserAccount actor = access.reader(username);
        return repo.findAll().stream().filter(row -> access.sees(actor, row.getForestId())).toList();
    }

    @Transactional
    public Camera create(String username, Camera c) {
        UserAccount actor = access.editor(username);
        c.setId(null);
        c.setForestId(access.target(actor, c.getForestId()));
        Camera saved = repo.save(c);
        access.record(actor, "CAMERA_CREATED", saved.getForestId(), "camera " + saved.getId(), "Added camera " + saved.getCameraName());
        return saved;
    }

    @Transactional
    public Camera update(String username, Long id, Camera c) {
        UserAccount actor = access.editor(username);
        Camera existing = find(actor, id);
        if (c.getForestId() != null) existing.setForestId(access.target(actor, c.getForestId()));
        existing.setCameraName(c.getCameraName());
        existing.setLocation(c.getLocation());
        existing.setStatus(c.getStatus());
        access.record(actor, "CAMERA_UPDATED", existing.getForestId(), "camera " + id, "Camera is now " + existing.getCameraName() + ", " + existing.getStatus());
        return repo.save(existing);
    }

    @Transactional
    public void delete(String username, Long id) {
        UserAccount actor = access.editor(username);
        Camera existing = find(actor, id);
        access.record(actor, "CAMERA_DELETED", existing.getForestId(), "camera " + id, "Deleted camera " + existing.getCameraName());
        repo.delete(existing);
    }

    private Camera find(UserAccount actor, Long id) {
        return repo.findById(id).filter(row -> access.sees(actor, row.getForestId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Camera not found"));
    }
}
