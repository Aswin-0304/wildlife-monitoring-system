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

    @BeforeEach
    void reset() {
        audit.deleteAll();
        users.deleteAll();
        for (var role : UserRole.values()) create(role.name().toLowerCase().replace('_', '-'), role);
    }

    private String activity(String action, String forest) throws Exception {
        return mapper.writeValueAsString(Map.of("action", action, "forest", forest, "target", "CAM-01", "details", "Watched CAM-01", "comment", "Routine check"));
    }

    @Test
    void operationalActionsFollowTheRoleMatrixAndForestScope() throws Exception {
        call("ranger", post("/api/audit/activity"), activity("LIVE_VIEW_STARTED", "F-A")).andExpect(status().isCreated()).andExpect(jsonPath("$.actor").value("ranger"));
        call("ranger", post("/api/audit/activity"), activity("LIVE_VIEW_STARTED", "F-B")).andExpect(status().isForbidden());
        call("ranger", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-A")).andExpect(status().isForbidden());
        call("ranger", post("/api/audit/activity"), activity("TECHNICIAN_ASSIGNED", "F-A")).andExpect(status().isForbidden());
        UserAccount ranger = users.findByUsernameIgnoreCase("ranger").orElseThrow();
        ranger.getPermissions().add(RangerPermission.FLAG_NODES);
        users.save(ranger);
        call("ranger", post("/api/audit/activity"), activity("NODE_FLAGGED", "F-A")).andExpect(status().isCreated());
        call("forest-admin", post("/api/audit/activity"), activity("FOREST_CREATED", "F-A")).andExpect(status().isBadRequest());   // recorded by the server only
        call("executive-admin", post("/api/audit/activity"), activity("TECHNICIAN_ASSIGNED", "F-B")).andExpect(status().isCreated());
        call("executive-admin", post("/api/audit/activity"), activity("MADE_UP", "F-A")).andExpect(status().isBadRequest());
        call("super-admin", post("/api/audit/activity"), activity("LIVE_VIEW_STARTED", "F-A")).andExpect(status().isForbidden());
    }

    @Test
    void eachRoleReadsOnlyItsShareOfTheLog() throws Exception {
        call("ranger", post("/api/audit/activity"), activity("LIVE_VIEW_STARTED", "F-A")).andExpect(status().isCreated());
        call("executive-admin", post("/api/audit/activity"), activity("TECHNICIAN_ASSIGNED", "F-B")).andExpect(status().isCreated());
        call("super-admin", post("/api/users"), mapper.writeValueAsString(Map.of("username", "ea2", "email", "ea2@example.test", "role", "EXECUTIVE_ADMIN", "password", PASSWORD))).andExpect(status().isCreated());

        call("executive-admin", get("/api/audit")).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.entries[*].action", not(hasItem("ACCOUNT_CREATED"))));
        call("forest-admin", get("/api/audit")).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.entries[0].action").value("LIVE_VIEW_STARTED")).andExpect(jsonPath("$.entries[0].makerComment").value("Routine check"));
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
