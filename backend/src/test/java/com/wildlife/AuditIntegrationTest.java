package com.wildlife;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.wildlife.config.SessionActivity;
import com.wildlife.entity.RangerPermission;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.AdminSettingsRepository;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.UserAccountRepository;
import com.wildlife.service.SettingsService;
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

import java.time.Duration;
import java.util.Map;
import java.util.Optional;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** The Audit Log (SRS FR-AUD-003, 010, 011, 012), operational activity rules (section 2.2) and forgot password (FR-USR-006). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuditIntegrationTest {
    static final String PASSWORD = "A-Strong-Test-Password-2026";

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("app.security.jwt-secret", () -> "test-secret-test-secret-test-secret-0123456789");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserAccountRepository users;
    @Autowired AuditEntryRepository audit;
    @Autowired PasswordEncoder encoder;
    @Autowired com.wildlife.repository.LiveViewRepository views;
    @Autowired com.wildlife.repository.DetectionRepository detections;
    @Autowired com.wildlife.repository.AlertRepository alerts;
    @Autowired com.wildlife.repository.AdminSettingsRepository settingsRows;
    @Autowired com.wildlife.service.LiveViewService liveViews;
    @Autowired com.wildlife.service.SettingsService settings;
    @Autowired com.wildlife.config.RetentionJob retention;

    @BeforeEach
    void reset() {
        views.deleteAll();
        audit.deleteAll();
        users.deleteAll();
        for (var role : UserRole.values()) create(role.name().toLowerCase().replace('_', '-'), role);
    }

    private String activity(String action, String forest) throws Exception {
        return mapper.writeValueAsString(Map.of("action", action, "forest", forest, "target", "CAM-01", "details", "Watched CAM-01", "comment", "Routine check"));
    }

    @Test
    void operationalActionsFollowTheRoleMatrixAndForestScope() throws Exception {
        call("executive-admin", post("/api/audit/activity"), activity("LIVE_VIEW_STARTED", "F-A")).andExpect(status().isBadRequest());   // recorded by the server only
        call("ranger", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-A")).andExpect(status().isForbidden());
        call("ranger", post("/api/audit/activity"), activity("TECHNICIAN_ASSIGNED", "F-A")).andExpect(status().isForbidden());
        UserAccount ranger = users.findByUsernameIgnoreCase("ranger").orElseThrow();
        ranger.getPermissions().add(RangerPermission.FLAG_NODES);
        users.save(ranger);
        call("ranger", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-A")).andExpect(status().isCreated()).andExpect(jsonPath("$.actor").value("ranger"));
        call("ranger", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-B")).andExpect(status().isForbidden());
        call("forest-admin", post("/api/audit/activity"), activity("FOREST_CREATED", "F-A")).andExpect(status().isBadRequest());   // recorded by the server only
        call("executive-admin", post("/api/audit/activity"), activity("TECHNICIAN_ASSIGNED", "F-B")).andExpect(status().isCreated());
        call("executive-admin", post("/api/audit/activity"), activity("MADE_UP", "F-A")).andExpect(status().isBadRequest());
        call("super-admin", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-A")).andExpect(status().isForbidden());
    }

    @Test
    void eachRoleReadsOnlyItsShareOfTheLog() throws Exception {
        call("forest-admin", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-A")).andExpect(status().isCreated());
        call("executive-admin", post("/api/audit/activity"), activity("TECHNICIAN_ASSIGNED", "F-B")).andExpect(status().isCreated());
        call("super-admin", post("/api/users"), mapper.writeValueAsString(Map.of("username", "ea2", "email", "ea2@example.test", "role", "EXECUTIVE_ADMIN", "password", PASSWORD))).andExpect(status().isCreated());

        call("executive-admin", get("/api/audit")).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.entries[*].action", not(hasItem("ACCOUNT_CREATED"))));
        call("forest-admin", get("/api/audit")).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.entries[0].action").value("NODE_FLAGGED")).andExpect(jsonPath("$.entries[0].makerComment").value("Routine check"));
        call("super-admin", get("/api/audit")).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.entries[0].action").value("ACCOUNT_CREATED"));
        call("ranger", get("/api/audit")).andExpect(status().isForbidden());
        call("executive-admin", get("/api/audit").param("q", "CAM-01").param("action", "TECHNICIAN_ASSIGNED")).andExpect(jsonPath("$.total").value(1));
        call("executive-admin", get("/api/audit").param("forest", "F-A")).andExpect(jsonPath("$.total").value(1));
        // Entries are never changed or removed through the API (FR-RET-003, 004).
        long id = audit.findAll().get(0).getId();
        call("executive-admin", delete("/api/audit/" + id)).andExpect(status().is4xxClientError());
        call("executive-admin", put("/api/audit/" + id), "{}").andExpect(status().is4xxClientError());
    }

    @Test
    void forgotPasswordAsksTheAdministratorAndAnswersTheSameForAnyName() throws Exception {
        String known = reset("ranger").andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
        String unknown = reset("nobody-here").andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
        assertEquals(known, unknown);
        assertNotNull(users.findByUsernameIgnoreCase("ranger").orElseThrow().getPasswordResetRequestedAt());
        call("forest-admin", get("/api/users")).andExpect(jsonPath("$.users[?(@.username=='ranger')].passwordResetRequestedAt", everyItem(notNullValue())));
        long id = users.findByUsernameIgnoreCase("ranger").orElseThrow().getId();
        call("forest-admin", patch("/api/users/" + id), mapper.writeValueAsString(Map.of("password", "A-New-Strong-Password-2026"))).andExpect(status().isOk());
        assertNull(users.findByUsernameIgnoreCase("ranger").orElseThrow().getPasswordResetRequestedAt());
        assertTrue(audit.findAll().stream().anyMatch(entry -> "PASSWORD_RESET_REQUESTED".equals(entry.getAction())));
    }

    @Test
    void theServerRecordsLiveVideoItself() throws Exception {
        String start = "{\"stationId\":\"SAMPLE-A1\",\"cameraId\":\"CAM-01\",\"minutes\":5}";
        call("super-admin", post("/api/live-views"), start).andExpect(status().isForbidden());
        call("ranger", post("/api/live-views"), start.replace("A1", "B1")).andExpect(status().isForbidden());     // another forest
        call("ranger", post("/api/live-views"), start.replace("SAMPLE-A1", "NOWHERE")).andExpect(status().isForbidden());
        call("ranger", post("/api/live-views"), "{\"stationId\":\"SAMPLE-A1\"}").andExpect(status().isBadRequest());
        assertEquals(0, audit.count());

        String id = mapper.readTree(call("ranger", post("/api/live-views"), start).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asText();
        var opened = views.findById(id).orElseThrow();
        opened.setStartedAt(java.time.Instant.now().minusSeconds(90)); opened.setExpiresAt(java.time.Instant.now().plusSeconds(5)); views.save(opened);
        call("forest-admin", put("/api/live-views/" + id)).andExpect(status().isNotFound());                    // someone else's view
        call("forest-admin", delete("/api/live-views/" + id)).andExpect(status().isNoContent());
        assertEquals(1, views.count());
        call("ranger", put("/api/live-views/" + id)).andExpect(status().isOk());
        assertTrue(views.findById(id).orElseThrow().getExpiresAt().isAfter(java.time.Instant.now().plusSeconds(200)));
        call("ranger", delete("/api/live-views/" + id).param("reason", "closed")).andExpect(status().isNoContent());
        call("ranger", delete("/api/live-views/" + id)).andExpect(status().isNoContent());                       // again: nothing more is recorded
        var ended = audit.findAll().stream().filter(entry -> "LIVE_VIEW_ENDED".equals(entry.getAction())).toList();
        assertEquals(1, ended.size());
        assertTrue(ended.get(0).getDetails().matches(".* ended after 9\\d s: the page was closed"), ended.get(0).getDetails());
        assertEquals("F-A", ended.get(0).getForests());

        // A page that disappeared: the server ends the view at the time it ran out.
        id = mapper.readTree(call("ranger", post("/api/live-views"), start).andReturn().getResponse().getContentAsString()).get("id").asText();
        opened = views.findById(id).orElseThrow();
        opened.setStartedAt(java.time.Instant.now().minusSeconds(400)); opened.setExpiresAt(java.time.Instant.now().minusSeconds(100)); views.save(opened);
        liveViews.endAbandoned();
        assertEquals(0, views.count());
        assertTrue(audit.findAll().stream().anyMatch(entry -> entry.getDetails() != null && entry.getDetails().contains("ended after 300 s: the time ran out")));
    }

    @Test
    void everyEntryIsSearchedHoweverOld() throws Exception {
        var now = java.time.Instant.now();
        var rows = new java.util.ArrayList<com.wildlife.entity.AuditEntry>();
        rows.add(entry(now.minusSeconds(900_000), "REPAIR_CREATED", "F-A", "needle_100% found"));
        rows.add(entry(now.minusSeconds(900_001), "REPAIR_CREATED", "F-A1", "needleX100Y of another forest"));
        for (int i = 0; i < 5100; i++) rows.add(entry(now.minusSeconds(i), "NODE_FLAGGED", "F-B,F-A", "row " + i));
        audit.saveAll(rows);
        call("forest-admin", get("/api/audit")).andExpect(jsonPath("$.total").value(5101)).andExpect(jsonPath("$.entries", hasSize(25)))
                .andExpect(jsonPath("$.entries[0].details").value("row 0")).andExpect(jsonPath("$.actions", contains("NODE_FLAGGED", "REPAIR_CREATED")));
        call("forest-admin", get("/api/audit").param("q", "NEEDLE_100%")).andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.entries[0].forests").value("F-A"));
        call("executive-admin", get("/api/audit").param("q", "needle")).andExpect(jsonPath("$.total").value(2));
        call("executive-admin", get("/api/audit").param("forest", "F-B").param("page", "203")).andExpect(jsonPath("$.entries[0].details").value("row 5075"));
        call("executive-admin", get("/api/audit").param("to", now.minusSeconds(100_000).toString())).andExpect(jsonPath("$.total").value(2));
    }

    private static com.wildlife.entity.AuditEntry entry(java.time.Instant at, String action, String forests, String details) {
        var entry = new com.wildlife.entity.AuditEntry();
        entry.setAt(at); entry.setActor("someone"); entry.setAction(action); entry.setForests(forests); entry.setDetails(details);
        return entry;
    }

    @Test
    void oldRecordsAreArchivedOrDeletedAsTheSettingsSay() throws Exception {
        var old = java.time.LocalDateTime.now().minusDays(4000);
        for (boolean archive : new boolean[]{true, false}) {
            detections.deleteAll(); alerts.deleteAll();
            var row = new com.wildlife.entity.Detection(); row.setSpecies("Tiger"); row.setConfidence(90.0); row.setDetectedAt(old); row.setForestId("F-A"); detections.save(row);
            var alert = new com.wildlife.entity.Alert(); alert.setAlertType("T"); alert.setForestId("F-A"); alert.setCreatedAt(old); alerts.save(alert);
            var rules = settings.current(); rules.setAutomaticArchiving(archive); settingsRows.save(rules); settings.forget();
            retention.apply();
            for (String path : new String[]{"/api/detections", "/api/alerts"}) call("executive-admin", get(path)).andExpect(jsonPath("$", hasSize(0)));
            assertEquals(archive ? 1 : 0, detections.count());
            assertEquals(archive ? 1 : 0, alerts.count());
        }
        settingsRows.deleteAll(); settings.forget();
    }

    @Test
    void failedRequestsAnswerInPlainWordsWithoutProgramDetails() throws Exception {
        call("executive-admin", get("/api/nothing-here")).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value("This could not be found."));
        call("executive-admin", delete("/api/alerts/abc")).andExpect(status().isMethodNotAllowed()).andExpect(jsonPath("$.message").isNotEmpty());
        call("executive-admin", put("/api/alerts/abc"), "{\"status\":\"NEW\"}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", not(containsString("java"))));
        call("executive-admin", post("/api/detections"), "{broken").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message", not(containsString("JSON"))));
        call("executive-admin", post("/api/detections"), "{}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.problems", hasKey("species")));
        var broken = new com.wildlife.controller.RefusalAdvice().unexpected(new IllegalStateException("secret table name"));
        assertEquals(500, broken.getStatusCode().value());
        assertFalse(String.valueOf(broken.getBody()).contains("secret"));
        assertNotNull(broken.getBody().get("reference"));
    }

    private ResultActions reset(String name) throws Exception {
        Csrf csrf = csrf();
        return mvc.perform(post("/api/auth/password-reset").cookie(csrf.cookie).header("X-XSRF-TOKEN", csrf.token)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("identifier", name))));
    }

    private void create(String username, UserRole role) {
        UserAccount account = new UserAccount();
        account.setUsername(username);
        account.setEmail(username + "@example.test");
        account.setPasswordHash(encoder.encode(PASSWORD));
        account.setRole(role);
        if (role == UserRole.FOREST_ADMIN || role == UserRole.RANGER) account.getForests().add("F-A");
        users.save(account);
    }

    private ResultActions call(String as, MockHttpServletRequestBuilder request) throws Exception { return call(as, request, null); }

    private ResultActions call(String as, MockHttpServletRequestBuilder request, String json) throws Exception {
        Csrf csrf = csrf();
        Cookie session = login(as, csrf).orElseThrow();
        request.cookie(session, csrf.cookie).header("X-XSRF-TOKEN", csrf.token);
        if (json != null) request.contentType(MediaType.APPLICATION_JSON).content(json);
        return mvc.perform(request);
    }

    private ResultActions attempt(String username, String password) throws Exception {
        Csrf csrf = csrf();
        return mvc.perform(post("/api/auth/login").cookie(csrf.cookie).header("X-XSRF-TOKEN", csrf.token)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("identifier", username, "password", password))));
    }

    private Optional<Cookie> login(String username, Csrf csrf) throws Exception {
        MvcResult result = mvc.perform(post("/api/auth/login").cookie(csrf.cookie).header("X-XSRF-TOKEN", csrf.token)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("identifier", username, "password", PASSWORD)))).andReturn();
        if (result.getResponse().getStatus() != 200) return Optional.empty();
        String header = result.getResponse().getHeaders("Set-Cookie").stream().filter(value -> value.startsWith("ZOVIVE_AUTH=")).findFirst().orElseThrow();
        Cookie cookie = new Cookie("ZOVIVE_AUTH", header.substring("ZOVIVE_AUTH=".length(), header.indexOf(';')));
        cookie.setPath("/api");
        return Optional.of(cookie);
    }

    private Csrf csrf() throws Exception {
        MvcResult result = mvc.perform(get("/api/auth/csrf")).andReturn();
        return new Csrf(mapper.readTree(result.getResponse().getContentAsString()).get("token").asText(), result.getResponse().getCookie("XSRF-TOKEN"));
    }

    private record Csrf(String token, Cookie cookie) { }
}
