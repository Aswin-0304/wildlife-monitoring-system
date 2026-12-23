package com.wildlife;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.wildlife.config.SessionActivity;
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

/** Global Admin Settings (SRS FR-SET-001 to 012) and the security rules they drive (NFR-SEC-001 to 003, 005). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SettingsIntegrationTest {
    static final String PASSWORD = "A-Strong-Test-Password-2026";

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("app.security.jwt-secret", () -> "test-secret-test-secret-test-secret-0123456789");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserAccountRepository users;
    @Autowired AuditEntryRepository audit;
    @Autowired AdminSettingsRepository settingsRows;
    @Autowired com.wildlife.repository.ForestRoleNameRepository forestRoleNames;
    @Autowired SettingsService settings;
    @Autowired PasswordEncoder encoder;

    @BeforeEach
    void reset() {
        audit.deleteAll();
        users.deleteAll();
        settingsRows.deleteAll();
        forestRoleNames.deleteAll();
        settings.forget();
        for (var role : UserRole.values()) create(role.name().toLowerCase().replace('_', '-'), role);
    }

    @Test
    void onlyTheExecutiveAdminReadsAndChangesAdminSettings() throws Exception {
        call("executive-admin", get("/api/settings")).andExpect(status().isOk()).andExpect(jsonPath("$.timezone").value("Asia/Kolkata"))
                .andExpect(jsonPath("$.sessionTimeoutMinutes").value(30));
        for (String other : new String[]{"super-admin", "forest-admin", "ranger"}) {
            call(other, get("/api/settings")).andExpect(status().isForbidden());
            call(other, put("/api/settings"), defaults().toString()).andExpect(status().isForbidden());
            call(other, get("/api/settings/workspace")).andExpect(status().isOk()).andExpect(jsonPath("$.organisationName").doesNotExist())
                    .andExpect(jsonPath("$.maxLoginAttempts").doesNotExist());
        }
    }

    @Test
    void onlyTheExecutiveAdminRenamesRolesForTheWholeCompanyAndEveryRoleSeesTheNames() throws Exception {
        call("ranger", get("/api/settings/workspace")).andExpect(status().isOk())
                .andExpect(jsonPath("$.rangerTitle").value("Ranger")).andExpect(jsonPath("$.forestAdminTitle").value("Forest Admin"));
        for (String other : new String[]{"super-admin", "forest-admin", "ranger"})
            for (String role : new String[]{"RANGER", "FOREST_ADMIN"})
                call(other, put("/api/settings/role-names/" + role), "{\"title\":\"Guard\"}").andExpect(status().isForbidden());
        for (String bad : new String[]{"", "X", "Forest Admin", "Executive Admin", "<script>", "1st Guard", "A".repeat(41)})
            call("executive-admin", put("/api/settings/role-names/RANGER"), mapper.writeValueAsString(Map.of("title", bad)))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.problems.title").exists());
        call("executive-admin", put("/api/settings/role-names/EXECUTIVE_ADMIN"), "{\"title\":\"Boss\"}").andExpect(status().isNotFound());
        assertEquals(0, audit.count());

        call("executive-admin", put("/api/settings/role-names/RANGER"), "{\"title\":\"  Forest   Guard \"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.rangerTitle").value("Forest Guard"));
        call("executive-admin", put("/api/settings/role-names/FOREST_ADMIN"), "{\"title\":\"Forest Guard\"}").andExpect(status().isBadRequest());
        call("executive-admin", put("/api/settings/role-names/FOREST_ADMIN"), "{\"title\":\"Range Officer\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.forestAdminTitle").value("Range Officer"));
        call("ranger", get("/api/settings/workspace")).andExpect(jsonPath("$.rangerTitle").value("Forest Guard"))
                .andExpect(jsonPath("$.forestAdminTitle").value("Range Officer"));
        assertEquals(2, audit.count());
        assertTrue(audit.findAll().stream().anyMatch(entry -> "ROLE_RENAMED".equals(entry.getAction()) && "Role name: Ranger → Forest Guard".equals(entry.getDetails())));
        // The roles themselves are unchanged.
        assertEquals(UserRole.RANGER, users.findByUsernameIgnoreCase("ranger").orElseThrow().getRole());
    }

    @Test
    void aForestAdminNamesTheRangerRoleInItsOwnForestsOnly() throws Exception {
        call("ranger", put("/api/settings/forest-role-names/F-A"), "{\"title\":\"Guard\"}").andExpect(status().isForbidden());
        call("super-admin", put("/api/settings/forest-role-names/F-A"), "{\"title\":\"Guard\"}").andExpect(status().isForbidden());
        call("forest-admin", put("/api/settings/forest-role-names/F-B"), "{\"title\":\"Guard\"}").andExpect(status().isForbidden());
        call("forest-admin", put("/api/settings/forest-role-names/F-A"), "{\"title\":\"Forest Admin\"}").andExpect(status().isBadRequest());

        call("forest-admin", put("/api/settings/forest-role-names/F-A"), "{\"title\":\"Beat Guard\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.forestRangerTitles.F-A").value("Beat Guard"))
                .andExpect(jsonPath("$.rangerTitle").value("Ranger"));
        call("executive-admin", put("/api/settings/forest-role-names/F-B"), "{\"title\":\"Watcher\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.forestRangerTitles.F-B").value("Watcher"));
        call("ranger", get("/api/settings/workspace")).andExpect(jsonPath("$.forestRangerTitles.F-A").value("Beat Guard"));
        // The Forest Admin's own Audit Log shows its forest's change, not the other forest's.
        call("forest-admin", get("/api/audit")).andExpect(status().isOk())
                .andExpect(content().string(containsString("Beat Guard"))).andExpect(content().string(not(containsString("Watcher"))));

        call("forest-admin", put("/api/settings/forest-role-names/F-A"), "{\"title\":\"\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.forestRangerTitles.F-A").doesNotExist());
        assertEquals(3, audit.count());
    }

    @Test
    void savingValidatesEverythingAndRecordsTheChange() throws Exception {
        ObjectNode bad = defaults().put("timezone", "Mars/Base").put("auditRetentionDays", 30).put("maxLoginAttempts", 99);
        call("executive-admin", put("/api/settings"), bad.toString()).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.problems", allOf(hasKey("timezone"), hasKey("auditRetentionDays"), hasKey("maxLoginAttempts"))));
        assertEquals("Asia/Kolkata", settings.current().getTimezone(), "nothing is saved when any value is wrong");

        ObjectNode good = defaults().put("timeFormat", "12h").put("criticalAlertsOnly", true);
        call("executive-admin", put("/api/settings"), good.toString()).andExpect(status().isOk())
                .andExpect(jsonPath("$.timeFormat").value("12h")).andExpect(jsonPath("$.updatedBy").value("executive-admin"));
        call("ranger", get("/api/settings/workspace")).andExpect(jsonPath("$.timeFormat").value("12h")).andExpect(jsonPath("$.criticalAlertsOnly").value(true));
        var entry = audit.findTop200ByOrderByAtDesc().stream().filter(row -> row.getAction().equals("SETTINGS_UPDATED")).findFirst().orElseThrow();
        assertTrue(entry.getDetails().contains("Time format: 24h → 12h"), entry.getDetails());
        assertNull(entry.getMakerComment());
    }

    @Test
    void anAccountLocksAfterTheConfiguredFailuresAndAnswersLikeAnyFailure() throws Exception {
        call("executive-admin", put("/api/settings"), defaults().put("maxLoginAttempts", 3).toString()).andExpect(status().isOk());
        for (int i = 0; i < 3; i++) attempt("ranger", "wrong-password-" + i).andExpect(status().isUnauthorized());
        // The right password is refused while locked, with exactly the answer an unknown account gets (NFR-SEC-005).
        String locked = attempt("ranger", PASSWORD).andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        String unknown = attempt("nobody-here", PASSWORD).andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        assertEquals(unknown, locked);
        UserAccount ranger = users.findByUsernameIgnoreCase("ranger").orElseThrow();
        assertNotNull(ranger.getLockedUntil());
        ranger.setLockedUntil(java.time.Instant.now().minusSeconds(1));   // the lockout duration has passed
        users.save(ranger);
        attempt("ranger", PASSWORD).andExpect(status().isOk());
        assertEquals(0, users.findByUsernameIgnoreCase("ranger").orElseThrow().currentFailedSignIns());
    }

    @Test
    void anIdleSessionEnds() throws Exception {
        SessionActivity activity = new SessionActivity();
        assertTrue(activity.touch("s", Duration.ofMillis(200)));
        assertTrue(activity.touch("s", Duration.ofMillis(200)));
        Thread.sleep(300);
        assertFalse(activity.touch("s", Duration.ofMillis(200)));
        assertFalse(activity.touch("s", Duration.ofDays(1)), "an ended session stays ended");
    }

    private ObjectNode defaults() throws Exception {
        return (ObjectNode) mapper.readTree(mapper.writeValueAsString(Map.ofEntries(
                Map.entry("timezone", "Asia/Kolkata"), Map.entry("language", "en-IN"),
                Map.entry("dateFormat", "DD/MM/YYYY"), Map.entry("timeFormat", "24h"), Map.entry("newAlertNotifications", true),
                Map.entry("criticalAlertsOnly", false), Map.entry("eventRetentionDays", 365), Map.entry("alertRetentionDays", 365),
                Map.entry("repairRetentionDays", 730), Map.entry("auditRetentionDays", 1095), Map.entry("automaticArchiving", true),
                Map.entry("sessionTimeoutMinutes", 30), Map.entry("maxLoginAttempts", 5), Map.entry("lockoutMinutes", 15))));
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
