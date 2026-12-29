package com.wildlife.service;

import com.wildlife.entity.Alert;
import com.wildlife.entity.UserAccount;
import com.wildlife.repository.AlertRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

/** Stored alerts, limited to the caller's forests (see RecordAccess). */
@Service
public class AlertService {
    private static final Set<String> VALID = Set.of(Alert.NEW, Alert.UNDER_REVIEW, Alert.RESOLVED);
    private final AlertRepository repo;
    private final RecordAccess access;

    public AlertService(AlertRepository repo, RecordAccess access) { this.repo = repo; this.access = access; }

    @Transactional(readOnly = true)
    public List<Alert> findAll(String username) {
        UserAccount actor = access.reader(username);
        return repo.findCurrent().stream().filter(row -> access.sees(actor, row.getForestId())).toList();
    }

    @Transactional
    public Alert create(String username, Alert a) {
        UserAccount actor = access.editor(username);
        a.setId(null);
        a.setForestId(access.target(actor, a.getForestId()));
        a.setStatus(Alert.NEW);
        a.setCreatedAt(LocalDateTime.now());
        Alert saved = repo.save(a);
        access.record(actor, "ALERT_CREATED", saved.getForestId(), "alert " + saved.getId(), "Added alert " + saved.getAlertType());
        return saved;
    }

    @Transactional
    public Alert updateStatus(String username, Long id, String status) {
        UserAccount actor = access.editor(username);
        if (status == null || !VALID.contains(status))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status must be NEW, UNDER_REVIEW or RESOLVED");
        Alert a = repo.findById(id).filter(row -> !Boolean.TRUE.equals(row.getArchived()) && access.sees(actor, row.getForestId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Alert not found"));
        access.record(actor, "ALERT_UPDATED", a.getForestId(), "alert " + id, "Alert status " + a.getStatus() + " → " + status);
        a.setStatus(status);
        return repo.save(a);
    }
}
