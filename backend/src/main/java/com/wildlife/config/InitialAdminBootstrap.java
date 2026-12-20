package com.wildlife.config;

import com.wildlife.entity.UserAccount;
import com.wildlife.entity.UserRole;
import com.wildlife.repository.UserAccountRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Creates the first Executive Admin from INITIAL_ADMIN_*, and optionally the first Super Admin from INITIAL_SUPER_ADMIN_*.
 * Each is skipped once an account with that role exists.
 */
@Component
@org.springframework.core.annotation.Order(2)
public class InitialAdminBootstrap implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(InitialAdminBootstrap.class);
    private final Environment environment;
    private final UserAccountRepository users;
    private final PasswordEncoder passwordEncoder;

    public InitialAdminBootstrap(Environment environment, UserAccountRepository users, PasswordEncoder passwordEncoder) {
        this.environment = environment;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        create("INITIAL_ADMIN", UserRole.EXECUTIVE_ADMIN, true);
        create("INITIAL_SUPER_ADMIN", UserRole.SUPER_ADMIN, false);
    }

    private void create(String prefix, UserRole role, boolean warnIfMissing) {
        if (users.existsByRole(role)) return;
        String username = environment.getProperty(prefix + "_USERNAME");
        String email = environment.getProperty(prefix + "_EMAIL");
        String password = environment.getProperty(prefix + "_PASSWORD");
        boolean anyConfigured = StringUtils.hasText(username) || StringUtils.hasText(email) || StringUtils.hasText(password);
        if (!anyConfigured) {
            if (warnIfMissing) log.warn("No Executive Admin account exists yet. Set INITIAL_ADMIN_USERNAME, INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD, then restart.");
            return;
        }
        if (!StringUtils.hasText(username) || !StringUtils.hasText(email) || !StringUtils.hasText(password)) {
            throw new IllegalStateException("Set " + prefix + "_USERNAME, " + prefix + "_EMAIL and " + prefix + "_PASSWORD together.");
        }
        username = username.trim();
        email = email.trim().toLowerCase(Locale.ROOT);
        if (!username.matches("[A-Za-z0-9._-]{3,64}")) {
            throw new IllegalStateException(prefix + "_USERNAME must be 3–64 letters, numbers, dots, underscores or hyphens.");
        }
        if (!email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
            throw new IllegalStateException(prefix + "_EMAIL must be a valid email address.");
        }
        int passwordBytes = password.getBytes(StandardCharsets.UTF_8).length;
        if (passwordBytes < 16 || passwordBytes > 72) {
            throw new IllegalStateException(prefix + "_PASSWORD must contain 16–72 characters (BCrypt's safe maximum is 72 bytes).");
        }
        if (users.findByUsernameIgnoreCaseOrEmailIgnoreCase(username, email).isPresent()) {
            throw new IllegalStateException(prefix + ": that username or email already belongs to another account.");
        }
        UserAccount account = new UserAccount();
        account.setUsername(username);
        account.setEmail(email);
        account.setPasswordHash(passwordEncoder.encode(password));
        account.setRole(role);
        account.setEnabled(true);
        users.save(account);
        log.info("Initial {} account created.", role);
    }
}
