package com.wildlife;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.AuditEntryRepository;
import com.wildlife.repository.UserAccountRepository;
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

import java.time.Instant;
import java.util.*;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** The account hierarchy of SRS section 2.2 and FR-USR-014 to 023, checked through the API as an attacker would call it. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class UserManagementIntegrationTest {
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

    long superAdmin, executive, forestAdminA, forestAdminB, rangerA, rangerB;

    @BeforeEach
    void accounts() {
        audit.deleteAll();
        users.deleteAll();
        superAdmin = create("super", UserRole.SUPER_ADMIN);
        executive = create("exec", UserRole.EXECUTIVE_ADMIN);
        forestAdminA = create("fa-a", UserRole.FOREST_ADMIN, "F-A");
        forestAdminB = create("fa-b", UserRole.FOREST_ADMIN, "F-B");
        rangerA = create("ranger-a", UserRole.RANGER, "F-A");
        rangerB = create("ranger-b", UserRole.RANGER, "F-B");
    }

    @Test
    void eachRoleSeesOnlyTheAccountsItManages() throws Exception {
        assertEquals(Set.of("exec"), usernames("super"));
        assertEquals(Set.of("fa-a", "fa-b", "ranger-a", "ranger-b"), usernames("exec"));
        assertEquals(Set.of("ranger-a"), usernames("fa-a"));
        assertEquals(Set.of(), usernames("ranger-a"));
        call("fa-a", get("/api/users")).andExpect(jsonPath("$.creatableRoles", contains("RANGER"))).andExpect(jsonPath("$.assignableForests", contains("F-A")));
        call("exec", get("/api/users")).andExpect(jsonPath("$.creatableRoles", containsInAnyOrder("FOREST_ADMIN", "RANGER"))).andExpect(jsonPath("$.assignableForests").doesNotExist());
    }

    @Test
    void creationFollowsTheHierarchy() throws Exception {
        call("super", post("/api/users"), body("new-exec", "EXECUTIVE_ADMIN")).andExpect(status().isCreated()).andExpect(jsonPath("$.passwordHash").doesNotExist());
        call("super", post("/api/users"), body("nope-1", "RANGER", "F-A")).andExpect(status().isForbidden());
        call("exec", post("/api/users"), body("nope-2", "EXECUTIVE_ADMIN")).andExpect(status().isForbidden());
        call("exec", post("/api/users"), body("new-fa", "FOREST_ADMIN", "F-A", "F-C")).andExpect(status().isCreated()).andExpect(jsonPath("$.forests", contains("F-A", "F-C")));
        call("fa-a", post("/api/users"), body("nope-3", "FOREST_ADMIN", "F-A")).andExpect(status().isForbidden());
        call("fa-a", post("/api/users"), body("new-r", "RANGER", "F-A")).andExpect(status().isCreated());
        call("fa-a", post("/api/users"), body("nope-4", "RANGER", "F-B")).andExpect(status().isForbidden());
        call("ranger-a", post("/api/users"), body("nope-5", "RANGER", "F-A")).andExpect(status().isForbidden());
        call("exec", post("/api/users"), body("nope-6", "RANGER")).andExpect(status().isBadRequest());   // needs a forest
        call("exec", post("/api/users"), body("ranger-a", "RANGER", "F-A")).andExpect(status().isConflict());
        assertTrue(users.findByUsernameIgnoreCase("nope-1").isEmpty() && users.findByUsernameIgnoreCase("nope-4").isEmpty());
    }

    @Test
    void forestAdminEditsOnlyRangersInItsForestsAndCannotTouchForestAdmins() throws Exception {
        call("fa-a", patch("/api/users/" + rangerA), "{\"phone\":\"+91 98765 43210\",\"permissions\":[\"FLAG_NODES\"]}").andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions", contains("FLAG_NODES")));
        call("fa-a", patch("/api/users/" + rangerB), "{\"phone\":\"123456\"}").andExpect(status().isNotFound());
        call("fa-a", patch("/api/users/" + forestAdminA), "{\"phone\":\"123456\"}").andExpect(status().isNotFound());  // itself
        call("exec", patch("/api/users/" + forestAdminB), "{\"forests\":[\"F-A\"]}").andExpect(status().isOk());
        call("fa-a", patch("/api/users/" + forestAdminB), "{\"phone\":\"123456\"}").andExpect(status().isForbidden()); // shares F-A now, still not editable
        call("exec", patch("/api/users/" + rangerA), "{\"role\":\"FOREST_ADMIN\"}").andExpect(status().isBadRequest());
        call("fa-a", patch("/api/users/" + rangerA), "{\"permissions\":[\"MAKE_COFFEE\"]}").andExpect(status().isBadRequest());
    }

    @Test
    void forestAdminChangesOnlyItsOwnForestsOnARanger() throws Exception {
        call("exec", patch("/api/users/" + rangerA), "{\"forests\":[\"F-A\",\"F-B\"]}").andExpect(status().isOk());
        // Removing F-A leaves F-B, which belongs to another Forest Admin.
        call("fa-a", patch("/api/users/" + rangerA), "{\"forests\":[]}").andExpect(status().isOk()).andExpect(jsonPath("$.forests", contains("F-B")));
        assertEquals(Set.of(), usernames("fa-a"));   // FR-USR-022: access removed
        call("fa-b", patch("/api/users/" + rangerA), "{\"forests\":[\"F-B\",\"F-Z\"]}").andExpect(status().isForbidden());
    }

    @Test
    void forestAdminAssignsAnExistingForestAdminOnlyToItsOwnForests() throws Exception {
        call("fa-a", post("/api/users/forest-admin-assignments"), "{\"identifier\":\"fa-b\",\"forests\":[\"F-A\"]}").andExpect(status().isOk())
                .andExpect(jsonPath("$.forests", contains("F-A", "F-B")));
        call("fa-a", post("/api/users/forest-admin-assignments"), "{\"identifier\":\"fa-b\",\"forests\":[\"F-C\"]}").andExpect(status().isForbidden());
        call("fa-a", post("/api/users/forest-admin-assignments"), "{\"identifier\":\"ranger-b\",\"forests\":[\"F-A\"]}").andExpect(status().isNotFound());
        call("exec", post("/api/users/forest-admin-assignments"), "{\"identifier\":\"fa-b\",\"forests\":[\"F-A\"]}").andExpect(status().isForbidden());
    }

    @Test
    void deactivationStopsSignInAndEndsOpenSessionsAtOnce() throws Exception {
        Cookie session = login("ranger-a").get();
        mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isOk());
        call("fa-a", patch("/api/users/" + rangerA), "{\"active\":false,\"reason\":\"Left the team\"}").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("INACTIVE"));
        mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isUnauthorized());
        assertTrue(login("ranger-a").isEmpty());
        call("fa-a", patch("/api/users/" + rangerA), "{\"active\":true}").andExpect(status().isOk());
        assertTrue(login("ranger-a").isPresent());
        var entry = audit.findTop200ByOrderByAtDesc().stream().filter(row -> row.getAction().equals("ACCOUNT_DEACTIVATED")).findFirst().orElseThrow();
        assertEquals("fa-a", entry.getActor());
        assertEquals("Left the team", entry.getMakerComment());
    }

    @Test
    void aSignedInBrowserRequestWithoutTheCsrfTokenIsRefused() throws Exception {
        Cookie session = login("exec").orElseThrow();
        String body = body("csrf-victim", "RANGER", "F-A");
        // Cookie only, as a forged cross-site request would send it: refused, and nothing is created.
        mvc.perform(post("/api/users").cookie(session).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
        // A token that does not match the cookie is refused too.
        Csrf csrf = csrf();
        mvc.perform(post("/api/users").cookie(session, csrf.cookie).header("X-XSRF-TOKEN", "not-the-token").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
        assertFalse(usernames("exec").contains("csrf-victim"));
        // The same request with the matching token works.
        call("exec", post("/api/users"), body).andExpect(status().isCreated());
    }

    @Test
    void everyAccountChangesItsOwnPasswordOnlyWithTheCurrentOneAndThenSignsInAgain() throws Exception {
        String next = "My-New-Station-Password-26";
        call("ranger-a", put("/api/users/me/password"), mapper.writeValueAsString(Map.of("current", "wrong-password-here", "next", next))).andExpect(status().isBadRequest());
        call("ranger-a", put("/api/users/me/password"), mapper.writeValueAsString(Map.of("current", PASSWORD, "next", "short"))).andExpect(status().isBadRequest());
        Cookie session = login("ranger-a").get();
        call("ranger-a", put("/api/users/me/password"), mapper.writeValueAsString(Map.of("current", PASSWORD, "next", next))).andExpect(status().isNoContent());
        mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isUnauthorized());
        assertTrue(login("ranger-a").isEmpty());
        var entry = audit.findTop200ByOrderByAtDesc().stream().filter(row -> row.getAction().equals("PASSWORD_CHANGED")).findFirst().orElseThrow();
        assertEquals("ranger-a", entry.getActor());
    }

    @Test
    void passwordResetEndsOpenSessions() throws Exception {
        Cookie session = login("ranger-a").get();
        call("exec", patch("/api/users/" + rangerA), "{\"password\":\"Another-Strong-Password-26\"}").andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void usedAccountsAreDeactivatedNotDeletedExceptExecutiveAdminsBySuperAdmin() throws Exception {
        login("ranger-a");
        call("fa-a", delete("/api/users/" + rangerA)).andExpect(status().isConflict());
        long unused = create("unused", UserRole.RANGER, "F-A");
        call("fa-a", delete("/api/users/" + unused)).andExpect(status().isNoContent());
        call("fa-b", delete("/api/users/" + rangerA)).andExpect(status().isNotFound());
        login("exec");
        call("super", delete("/api/users/" + executive)).andExpect(status().isNoContent());
        assertTrue(users.findById(executive).isEmpty() && users.findById(rangerA).isPresent());
        assertEquals(2, audit.findAll().stream().filter(row -> row.getAction().equals("ACCOUNT_DELETED")).count());
    }

    @Test
    void superAdminHasNoForestDataAndOnlyExecutiveAdminHistory() throws Exception {
        Cookie session = login("super").get();
        mvc.perform(get("/api/detections").cookie(session)).andExpect(status().isForbidden());
        mvc.perform(get("/api/dashboard/stats").cookie(session)).andExpect(status().isForbidden());
        call("exec", patch("/api/users/" + rangerA), "{\"phone\":\"555 0101\"}");
        call("super", patch("/api/users/" + executive), "{\"phone\":\"555 0102\"}").andExpect(status().isOk());
        call("super", get("/api/users/audit")).andExpect(jsonPath("$[*].target", contains("exec")));
        call("exec", get("/api/users/audit")).andExpect(jsonPath("$[*].target", contains("ranger-a")));
        call("fa-a", get("/api/users/audit")).andExpect(status().isForbidden());
    }

    @Test
    void lastSignInIsRecordedAndShown() throws Exception {
        Instant before = Instant.now().minusSeconds(1);
        login("ranger-a");
        assertTrue(users.findById(rangerA).orElseThrow().getLastSignInAt().isAfter(before));
        call("fa-a", get("/api/users")).andExpect(jsonPath("$.users[0].lastSignInAt").isNotEmpty()).andExpect(jsonPath("$.users[0].canDelete").value(false));
    }

    // ---- helpers ----

    private long create(String username, UserRole role, String... forests) {
        UserAccount account = new UserAccount();
        account.setUsername(username);
        account.setEmail(username + "@example.test");
        account.setPasswordHash(encoder.encode(PASSWORD));
        account.setRole(role);
        account.setForests(new LinkedHashSet<>(List.of(forests)));
        return users.save(account).getId();
    }

    private String body(String username, String role, String... forests) throws Exception {
        return mapper.writeValueAsString(Map.of("username", username, "email", username + "@example.test", "password", PASSWORD, "role", role, "forests", List.of(forests)));
    }

    private Set<String> usernames(String as) throws Exception {
        JsonNode json = mapper.readTree(call(as, get("/api/users")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        Set<String> names = new TreeSet<>();
        json.get("users").forEach(row -> names.add(row.get("username").asText()));
        return names;
    }

    private ResultActions call(String as, MockHttpServletRequestBuilder request) throws Exception {
        return call(as, request, null);
    }

    private ResultActions call(String as, MockHttpServletRequestBuilder request, String json) throws Exception {
        Csrf csrf = csrf();
        Cookie session = login(as, csrf).orElseThrow();
        request.cookie(session, csrf.cookie).header("X-XSRF-TOKEN", csrf.token);
        if (json != null) request.contentType(MediaType.APPLICATION_JSON).content(json);
        return mvc.perform(request);
    }

    private Optional<Cookie> login(String username) throws Exception {
        return login(username, csrf());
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
