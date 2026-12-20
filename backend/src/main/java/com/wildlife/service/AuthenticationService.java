package com.wildlife.service;

import com.wildlife.entity.AdminSettings;
import com.wildlife.entity.UserAccount;
import com.wildlife.repository.UserAccountRepository;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;

@Service
public class AuthenticationService {
    private final AuthenticationManager authenticationManager;
    private final UserAccountRepository users;
    private final JwtTokenService tokens;
    private final SettingsService settings;

    public AuthenticationService(AuthenticationManager authenticationManager, UserAccountRepository users, JwtTokenService tokens, SettingsService settings) {
        this.settings = settings;
        this.authenticationManager = authenticationManager;
        this.users = users;
        this.tokens = tokens;
    }

    public LoginResult login(String identifier, String password, boolean rememberMe) {
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new BadCredentialsException("Invalid username/email or password");
        }
        String name = identifier.trim();
        java.time.Instant now = java.time.Instant.now();
        UserAccount known = users.findByUsernameIgnoreCaseOrEmailIgnoreCase(name, name).orElse(null);
        // A locked account is refused even with the right password, with the same answer as any failure (NFR-SEC-002, 005).
        if (known != null && known.getLockedUntil() != null && known.getLockedUntil().isAfter(now)) {
            throw new BadCredentialsException("Invalid username/email or password");
        }
        try {
            authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(name, password));
        } catch (BadCredentialsException failure) {
            if (known != null) {   // NFR-SEC-001: lock after the configured number of failures in a row
                AdminSettings rules = settings.current();
                int failures = known.currentFailedSignIns() + 1;
                if (failures >= rules.getMaxLoginAttempts()) {
                    known.setLockedUntil(now.plus(java.time.Duration.ofMinutes(rules.getLockoutMinutes())));
                    failures = 0;
                }
                known.setFailedSignIns(failures);
                users.save(known);
            }
            throw failure;
        }
        UserAccount user = known != null ? known : users.findByUsernameIgnoreCaseOrEmailIgnoreCase(name, name)
                .orElseThrow(() -> new IllegalStateException("Authenticated account could not be loaded"));
        user.setFailedSignIns(0);
        user.setLockedUntil(null);
        user.setLastSignInAt(now);   // SRS FR-USR-017
        users.save(user);
        return new LoginResult(UserView.from(user), tokens.issue(user, rememberMe));
    }

    public UserView currentUser(String username) {
        return users.findByUsernameIgnoreCase(username).map(UserView::from)
                .orElseThrow(() -> new IllegalStateException("Authenticated account could not be loaded"));
    }

    public void logout(String token) {
        tokens.revoke(token);
    }

    public record LoginResult(UserView user, JwtTokenService.IssuedToken token) { }
    /** The signed-in account: the screens use forests and permissions to decide what to show; the API checks them again. */
    public record UserView(Long id, String username, String fullName, String email, String role, java.util.List<String> forests, java.util.List<String> permissions) {
        public static UserView from(UserAccount user) {
            return new UserView(user.getId(), user.getUsername(), user.getFullName(), user.getEmail(), user.getRole().name(),
                    user.getForests().stream().sorted().toList(), user.getPermissions().stream().map(Enum::name).sorted().toList());
        }
    }
}
