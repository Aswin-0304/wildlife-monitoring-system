package com.wildlife;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.*;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Map;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Forests, station moves, device lifecycle and detection reviews are saved on the server and checked there (FleetService). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FleetIntegrationTest {
    static final String PASSWORD = "A-Strong-Test-Password-2026";

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("app.security.jwt-secret", () -> "test-secret-test-secret-test-secret-0123456789");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserAccountRepository users;
    @Autowired AuditEntryRepository audit;
    @Autowired ForestRepository forests;
    @Autowired StationPlacementRepository placements;
    @Autowired DeviceRecordRepository devices;
    @Autowired DetectionReviewRepository reviews;
    @Autowired PasswordEncoder encoder;
    @Autowired com.wildlife.service.FleetService fleet;
    @Autowired DetectionRepository detections;
    @Autowired CameraRepository cameras;
    @Autowired AlertRepository alerts;
    @Autowired AdminSettingsRepository settingsRows;
    @Autowired com.wildlife.service.SettingsService settings;
    @Autowired com.wildlife.config.SettingsColumnMigration settingsMigration;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    @BeforeEach
    void reset() {
        audit.deleteAll(); users.deleteAll(); placements.deleteAll(); devices.deleteAll(); reviews.deleteAll();
        fleet.seedSamples();
        for (var role : UserRole.values()) create(role.name().toLowerCase().replace('_', '-'), role, "F-A");
        create("forest-admin-b", UserRole.FOREST_ADMIN, "F-B");
    }

    @Test
    void onlyTheExecutiveAdminCreatesAndEditsForestsAndEveryoneElseSeesOnlyTheirOwn() throws Exception {
        String body = mapper.writeValueAsString(Map.of("name", "Test Forest X", "region", "East range"));
        call("forest-admin", post("/api/fleet/forests"), body).andExpect(status().isForbidden());
        call("ranger", post("/api/fleet/forests"), body).andExpect(status().isForbidden());
        call("super-admin", post("/api/fleet/forests"), body).andExpect(status().isForbidden());
        String id = mapper.readTree(call("executive-admin", post("/api/fleet/forests"), body).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString()).get("id").asText();
        call("executive-admin", post("/api/fleet/forests"), body).andExpect(status().isBadRequest());   // same name
        call("executive-admin", patch("/api/fleet/forests/" + id), mapper.writeValueAsString(Map.of("name", "Test Forest Y"))).andExpect(status().isOk());
        call("executive-admin", get("/api/fleet/forests")).andExpect(jsonPath("$[*].name", hasItems("Sample Forest A", "Test Forest Y")));
        call("forest-admin", get("/api/fleet/forests")).andExpect(jsonPath("$[*].id", contains("F-A")));
        assertTrue(audit.findAll().stream().anyMatch(entry -> "FOREST_CREATED".equals(entry.getAction())));
        assertTrue(audit.findAll().stream().anyMatch(entry -> "FOREST_UPDATED".equals(entry.getAction())));
    }

    @Test
    void deviceActionsAreSavedForEveryoneAndAllowedOnlyToAdminsOfThatForest() throws Exception {
        String block = device("SAMPLE-A1/VN-01", "F-A", "blocked", null);
        call("ranger", put("/api/fleet/devices"), block).andExpect(status().isForbidden());
        call("forest-admin-b", put("/api/fleet/devices"), block).andExpect(status().isForbidden());
        call("forest-admin", put("/api/fleet/devices"), block).andExpect(status().isOk()).andExpect(jsonPath("$.registry").value("blocked"));
        // Saved on the server: another account in the forest sees it, an account of another forest does not.
        call("ranger", get("/api/fleet/devices")).andExpect(jsonPath("$[0].key").value("SAMPLE-A1/VN-01")).andExpect(jsonPath("$[0].registry").value("blocked"));
        call("forest-admin-b", get("/api/fleet/devices")).andExpect(jsonPath("$", hasSize(0)));
        call("executive-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "replaced", "VN-09")).andExpect(status().isOk());
        assertEquals("new", devices.findById("new/VN-09").orElseThrow().getRegistry());
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-02", "F-A", "made-up", null)).andExpect(status().isBadRequest());
        assertTrue(audit.findAll().stream().anyMatch(entry -> "DEVICE_BLOCKED".equals(entry.getAction()) && "F-A".equals(entry.getForests())));
        assertTrue(audit.findAll().stream().anyMatch(entry -> "DEVICE_REPLACED".equals(entry.getAction())));
    }

    @Test
    void aPlacedNewDeviceIsBlockedUnblockedAndReplacedLikeAnyOther() throws Exception {
        String first = "\"stationId\":\"new\"", station = "\"stationId\":\"SAMPLE-A1\"";
        call("forest-admin", put("/api/fleet/devices"), device("new/VN-20", "F-A", "blocked", null).replace(first, station)).andExpect(status().isBadRequest());
        for (String registry : new String[]{"active", "blocked", "active"})
            call("forest-admin", put("/api/fleet/devices"), device("new/VN-20", "F-A", registry, null).replace(first, station))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.registry").value(registry)).andExpect(jsonPath("$.forestId").value("F-A"));
        call("forest-admin", put("/api/fleet/devices"), device("new/VN-20", "F-A", "replaced", "VN-21").replace(first, station)).andExpect(status().isOk());
        assertEquals("new", devices.findById("new/VN-21").orElseThrow().getRegistry());
        for (String action : new String[]{"DEVICE_ASSIGNED", "DEVICE_BLOCKED", "DEVICE_UNBLOCKED", "DEVICE_REPLACED"})
            assertEquals(1, audit.findAll().stream().filter(entry -> action.equals(entry.getAction())).count(), action);
    }

    @Test
    void aMovedStationIsCheckedAgainstItsNewForest() throws Exception {
        call("forest-admin", put("/api/fleet/stations/SAMPLE-A1/forest"), "{\"forestId\":\"F-B\"}").andExpect(status().isForbidden());
        call("executive-admin", put("/api/fleet/stations/SAMPLE-A1/forest"), "{\"forestId\":\"F-B\",\"fromForestId\":\"F-A\"}").andExpect(status().isOk());
        // The request still claims forest F-A, but the station is now in F-B.
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "blocked", null)).andExpect(status().isForbidden());
        call("forest-admin-b", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "blocked", null)).andExpect(status().isOk());
        // Each person is told only about the stations of their own forests.
        call("ranger", get("/api/fleet/stations/forests")).andExpect(jsonPath("$", not(hasKey("SAMPLE-A1")))).andExpect(jsonPath("$['SAMPLE-A2']").value("F-A")).andExpect(jsonPath("$", not(hasKey("SAMPLE-B1"))));
        call("forest-admin-b", get("/api/fleet/stations/forests")).andExpect(jsonPath("$['SAMPLE-A1']").value("F-B"));
        call("executive-admin", get("/api/fleet/stations/forests")).andExpect(jsonPath("$", aMapWithSize(6)));
    }

    @Test
    void onlyTheExecutiveAdminConfirmsOrCorrectsDetections() throws Exception {
        String confirm = mapper.writeValueAsString(Map.of("stationId", "SAMPLE-A1", "forestId", "F-A", "action", "confirm", "originalSpecies", "Tiger"));
        call("forest-admin", put("/api/fleet/reviews/D-1"), confirm).andExpect(status().isForbidden());
        call("ranger", put("/api/fleet/reviews/D-1"), confirm).andExpect(status().isForbidden());
        call("executive-admin", put("/api/fleet/reviews/D-1"), confirm).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("confirmed"));
        String same = mapper.writeValueAsString(Map.of("stationId", "SAMPLE-A1", "forestId", "F-A", "action", "correct", "species", "tiger", "originalSpecies", "Tiger"));
        call("executive-admin", put("/api/fleet/reviews/D-2"), same).andExpect(status().isBadRequest());
        String fix = mapper.writeValueAsString(Map.of("stationId", "SAMPLE-A1", "forestId", "F-A", "action", "correct", "species", "Leopard", "originalSpecies", "Tiger"));
        call("executive-admin", put("/api/fleet/reviews/D-2"), fix).andExpect(status().isOk()).andExpect(jsonPath("$.species").value("Leopard"));
        call("ranger", get("/api/fleet/reviews")).andExpect(jsonPath("$", hasSize(2)));
        call("forest-admin-b", get("/api/fleet/reviews")).andExpect(jsonPath("$", hasSize(0)));
        assertTrue(audit.findAll().stream().anyMatch(entry -> "DETECTION_CORRECTED".equals(entry.getAction())));
    }

    @Test
    void theServerDecidesWhichForestAStationIsIn() throws Exception {
        // A Forest Admin of F-B names its own forest for a station of F-A, and for a station nobody knows.
        call("forest-admin-b", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-B", "removed", null)).andExpect(status().isForbidden());
        call("forest-admin-b", put("/api/fleet/devices"), device("UNKNOWN-1/VN-01", "F-B", "removed", null)).andExpect(status().isForbidden());
        assertEquals(0, devices.count());
        // A new device waiting at a station of F-A cannot be taken over through a station of F-B.
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "replaced", "VN-09")).andExpect(status().isOk());
        call("forest-admin-b", put("/api/fleet/devices"), device("new/VN-09", "F-B", "active", null).replace("\"stationId\":\"new\"", "\"stationId\":\"SAMPLE-B1\"")).andExpect(status().isBadRequest());
        assertEquals("SAMPLE-A1", devices.findById("new/VN-09").orElseThrow().getStationId());
    }

    @Test
    void devicesAndReviewsMoveWithTheirStation() throws Exception {
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "blocked", null)).andExpect(status().isOk());
        String confirm = mapper.writeValueAsString(Map.of("stationId", "SAMPLE-A1", "forestId", "F-A", "action", "confirm", "originalSpecies", "Tiger"));
        call("executive-admin", put("/api/fleet/reviews/D-1"), confirm).andExpect(status().isOk());
        call("executive-admin", put("/api/fleet/stations/SAMPLE-A1/forest"), "{\"forestId\":\"F-B\",\"fromForestId\":\"F-A\"}").andExpect(status().isOk());
        for (String path : new String[]{"/api/fleet/devices", "/api/fleet/reviews"}) {
            call("forest-admin", get(path)).andExpect(jsonPath("$", hasSize(0)));
            call("forest-admin-b", get(path)).andExpect(jsonPath("$", hasSize(1)));
        }
    }

    @Test
    void removedAndReplacedDevicesStayThatWayAndTheReasonIsShown() throws Exception {
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "removed", null)).andExpect(status().isOk());
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-01", "F-A", "active", null)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("cannot be undone")));
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-02", "F-A", "blocked", null)).andExpect(status().isOk());
        call("forest-admin", put("/api/fleet/devices"), device("SAMPLE-A1/VN-02", "F-A", "active", null)).andExpect(status().isOk());
        call("executive-admin", post("/api/fleet/forests"), "{\"name\":\"Sample Forest A\"}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("A forest with this name exists."));
    }

    @Test
    void storedRecordsAreLimitedToTheForestAndRangersOnlyRead() throws Exception {
        detections.deleteAll(); cameras.deleteAll(); alerts.deleteAll();
        long a = detection("Tiger", "F-A"), b = detection("Leopard", "F-B"), old = detection("Deer", null);
        var camera = new com.wildlife.entity.Camera(); camera.setCameraName("C"); camera.setForestId("F-A");
        long cameraId = cameras.save(camera).getId();
        var alert = new com.wildlife.entity.Alert(); alert.setAlertType("T"); alert.setForestId("F-A");
        long alertId = alerts.save(alert).getId();
        audit.deleteAll();

        for (String who : new String[]{"ranger", "forest-admin"}) {
            call(who, get("/api/detections")).andExpect(jsonPath("$[*].species", contains("Tiger")));
            call(who, get("/api/dashboard/stats")).andExpect(jsonPath("$.totalDetections").value(1));
        }
        call("forest-admin-b", get("/api/cameras")).andExpect(jsonPath("$", hasSize(0)));
        call("forest-admin-b", get("/api/alerts")).andExpect(jsonPath("$", hasSize(0)));
        call("executive-admin", get("/api/detections")).andExpect(jsonPath("$", hasSize(3)));

        String edit = "{\"species\":\"Fox\",\"confidence\":50,\"detectedAt\":\"2026-12-01T10:00:00\"}";
        call("ranger", post("/api/detections"), edit).andExpect(status().isForbidden());
        call("ranger", put("/api/detections/" + a), edit).andExpect(status().isForbidden());
        call("ranger", delete("/api/detections/" + a)).andExpect(status().isForbidden());
        call("ranger", post("/api/cameras"), "{\"cameraName\":\"X\"}").andExpect(status().isForbidden());
        call("ranger", put("/api/cameras/" + cameraId), "{\"cameraName\":\"X\"}").andExpect(status().isForbidden());
        call("ranger", delete("/api/cameras/" + cameraId)).andExpect(status().isForbidden());
        call("ranger", post("/api/alerts"), "{\"alertType\":\"X\"}").andExpect(status().isForbidden());
        call("ranger", put("/api/alerts/" + alertId), "{\"status\":\"RESOLVED\"}").andExpect(status().isForbidden());
        assertEquals(0, audit.count());

        for (long id : new long[]{b, old}) {
            call("forest-admin", put("/api/detections/" + id), edit).andExpect(status().isForbidden());
            call("forest-admin", delete("/api/detections/" + id)).andExpect(status().isForbidden());
        }
        call("forest-admin", put("/api/detections/" + a), edit).andExpect(status().isForbidden());
        call("forest-admin", delete("/api/detections/" + a)).andExpect(status().isForbidden());
        assertEquals(0, audit.count());
        // Only the Executive Admin changes a species, and what the camera reported is kept, whatever the request says.
        call("executive-admin", put("/api/detections/" + a), edit.replace("{", "{\"originalSpecies\":\"Made up\",")).andExpect(status().isOk())
                .andExpect(jsonPath("$.forestId").value("F-A")).andExpect(jsonPath("$.species").value("Fox")).andExpect(jsonPath("$.originalSpecies").value("Tiger"));
        call("executive-admin", put("/api/detections/" + a), edit.replace("Fox", "Dhole")).andExpect(jsonPath("$.originalSpecies").value("Tiger"));
        call("executive-admin", delete("/api/detections/" + a)).andExpect(status().isNoContent());
        assertEquals(java.util.List.of("DETECTION_UPDATED", "DETECTION_UPDATED", "DETECTION_DELETED"), audit.findAll().stream().map(entry -> entry.getAction()).toList());
    }

    @Test
    void accountsAreOnlyGivenForestsThatExist() throws Exception {
        String ghost = "{\"username\":\"ghost\",\"email\":\"ghost@example.test\",\"role\":\"RANGER\",\"password\":\"" + PASSWORD + "\",\"forests\":[\"F-NOPE\"]}";
        call("executive-admin", post("/api/users"), ghost).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", containsString("does not exist")));
        call("executive-admin", post("/api/users"), ghost.replace("F-NOPE", "F-A")).andExpect(status().isCreated());
    }

    @Test
    void settingsCanBeSavedInAnOlderDatabase() throws Exception {
        settingsRows.deleteAll(); settings.forget();
        jdbc.execute("ALTER TABLE admin_settings ADD COLUMN organisation_name VARCHAR(120) NOT NULL");
        try {
            settingsMigration.run();
            settingsMigration.run();   // safe to repeat
            var values = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.readTree(call("executive-admin", get("/api/settings")).andReturn().getResponse().getContentAsString());
            call("executive-admin", put("/api/settings"), values.put("lockoutMinutes", 20).toString()).andExpect(status().isOk());
        } finally {
            jdbc.execute("ALTER TABLE admin_settings DROP COLUMN organisation_name");
            settingsRows.deleteAll(); settings.forget();
        }
    }

    private long detection(String species, String forest) {
        var row = new com.wildlife.entity.Detection();
        row.setSpecies(species); row.setConfidence(90.0); row.setDetectedAt(java.time.LocalDateTime.now()); row.setForestId(forest);
        return detections.save(row).getId();
    }

    private String device(String key, String forest, String registry, String replacedBy) throws Exception {
        var body = new java.util.HashMap<String, Object>(Map.of("key", key, "stationId", key.split("/")[0], "forestId", forest, "product", "vision", "registry", registry));
        if (replacedBy != null) body.put("replacedBy", replacedBy);
        return mapper.writeValueAsString(body);
    }

    private void create(String username, UserRole role, String forest) {
        UserAccount account = new UserAccount();
        account.setUsername(username);
        account.setEmail(username + "@example.test");
        account.setPasswordHash(encoder.encode(PASSWORD));
        account.setRole(role);
        if (role == UserRole.FOREST_ADMIN || role == UserRole.RANGER) account.getForests().add(forest);
        users.save(account);
    }

    private ResultActions call(String as, MockHttpServletRequestBuilder request) throws Exception { return call(as, request, null); }

    private ResultActions call(String as, MockHttpServletRequestBuilder request, String json) throws Exception {
        Csrf csrf = csrf();
        MvcResult login = mvc.perform(post("/api/auth/login").cookie(csrf.cookie).header("X-XSRF-TOKEN", csrf.token)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("identifier", as, "password", PASSWORD)))).andReturn();
        String header = login.getResponse().getHeaders("Set-Cookie").stream().filter(value -> value.startsWith("ZOVIVE_AUTH=")).findFirst().orElseThrow();
        Cookie session = new Cookie("ZOVIVE_AUTH", header.substring("ZOVIVE_AUTH=".length(), header.indexOf(';')));
        session.setPath("/api");
        request.cookie(session, csrf.cookie).header("X-XSRF-TOKEN", csrf.token);
        if (json != null) request.contentType(MediaType.APPLICATION_JSON).content(json);
        return mvc.perform(request);
    }

    private Csrf csrf() throws Exception {
        MvcResult result = mvc.perform(get("/api/auth/csrf")).andReturn();
        return new Csrf(mapper.readTree(result.getResponse().getContentAsString()).get("token").asText(), result.getResponse().getCookie("XSRF-TOKEN"));
    }

    private record Csrf(String token, Cookie cookie) { }
}
