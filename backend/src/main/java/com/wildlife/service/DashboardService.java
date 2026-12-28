package com.wildlife.service;

import com.wildlife.entity.Alert;
import com.wildlife.entity.Camera;
import com.wildlife.entity.Detection;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Totals of the records the caller may see, so the numbers never reveal another forest. */
@Service
public class DashboardService {
    private final DetectionService detections;
    private final AlertService alerts;
    private final CameraService cameras;

    public DashboardService(DetectionService d, AlertService a, CameraService c) {
        this.detections = d; this.alerts = a; this.cameras = c;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> stats(String username) {
        List<Detection> found = detections.search(username, null, null, null);   // newest first
        List<Alert> raised = alerts.findAll(username);                            // newest first
        List<Camera> known = cameras.findAll(username);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("totalDetections", found.size());
        m.put("totalAlerts", raised.size());
        m.put("resolvedAlerts", raised.stream().filter(a -> Alert.RESOLVED.equals(a.getStatus())).count());
        m.put("activeCameras", known.stream().filter(c -> "ACTIVE".equals(c.getStatus())).count());
        m.put("speciesCounts", found.stream().collect(Collectors.groupingBy(Detection::getSpecies, Collectors.counting())).entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .map(row -> Map.<String, Object>of("species", row.getKey(), "count", row.getValue())).toList());
        m.put("recentDetections", found.stream().limit(5).toList());
        m.put("recentAlerts", raised.stream().limit(5).toList());
        return m;
    }
}
