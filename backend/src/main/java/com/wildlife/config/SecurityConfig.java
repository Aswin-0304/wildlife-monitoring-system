package com.wildlife.config;

import com.wildlife.entity.UserAccount;
import com.wildlife.repository.UserAccountRepository;
import com.wildlife.service.SettingsService;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import java.util.List;

import com.wildlife.repository.RevokedJwtRepository;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.util.StringUtils;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.Set;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {
    public static final String AUTH_COOKIE = "ZOVIVE_AUTH";

    @Bean
    SecretKey jwtSecretKey(@Value("${app.security.jwt-secret}") String secret) {
        byte[] key = secret.getBytes(StandardCharsets.UTF_8);
        if (key.length < 32) {
            throw new IllegalStateException("JWT_SECRET must be set to at least 32 random bytes before the API can start.");
        }
        return new SecretKeySpec(key, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey jwtSecretKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(jwtSecretKey));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtSecretKey, RevokedJwtRepository revokedTokens) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtSecretKey).macAlgorithm(MacAlgorithm.HS256).build();
        OAuth2TokenValidator<Jwt> issuer = JwtValidators.createDefaultWithIssuer("zovive-api");
        OAuth2TokenValidator<Jwt> notRevoked = jwt -> jwt.getId() != null
                && revokedTokens.existsByTokenIdAndExpiresAtAfter(jwt.getId(), Instant.now())
                ? OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Token has been revoked", null))
                : OAuth2TokenValidatorResult.success();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(issuer, notRevoked));
        return decoder;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    DaoAuthenticationProvider daoAuthenticationProvider(UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        return provider;
    }

    @Bean
    AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    /**
     * The role is read from the database on every request, not from the token, so a deactivated account, a reset
     * password (which raises the session version) or a changed role takes effect at once (SRS FR-USR-019/021). A token that no longer matches is refused.
     */
    // Not a bean: Spring MVC would also register it as a type converter.
    static Converter<Jwt, AbstractAuthenticationToken> sessionChecker(UserAccountRepository users, SettingsService settings, SessionActivity activity) {
        return jwt -> {
            String session = jwt.getSubject() + ':' + jwt.getIssuedAt() + ':' + jwt.getClaims().get("ver");
            if (!activity.touch(session, java.time.Duration.ofMinutes(settings.current().getSessionTimeoutMinutes())))
                throw new InvalidBearerTokenException("This session has ended after a period without activity.");
            UserAccount account = users.findByUsernameIgnoreCase(jwt.getSubject()).orElse(null);
            Object version = jwt.getClaims().get("ver");
            boolean valid = account != null && account.isEnabled()
                    && (version == null ? account.currentSessionVersion() == 0 : version instanceof Number number && number.intValue() == account.currentSessionVersion());
            if (!valid) throw new InvalidBearerTokenException("This session has ended.");
            return new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROLE_" + account.getRole().name())), account.getUsername());
        };
    }

    // Endpoints that must keep working with an expired, revoked or old-key auth cookie (for example after a backend
    // restart). The resource server rejects any invalid token with 401 even on permitAll routes, so tokens are not
    // read here: a stale cookie could otherwise block signing in, fetching a CSRF token, and clearing the cookie.
    private static final Set<String> TOKENLESS_AUTH_PATHS = Set.of("/api/auth/csrf", "/api/auth/login", "/api/auth/logout", "/api/auth/password-reset");

    @Bean
    BearerTokenResolver bearerTokenResolver() {
        DefaultBearerTokenResolver headerResolver = new DefaultBearerTokenResolver();
        return request -> {
            String path = request.getRequestURI().substring(request.getContextPath().length());
            if (TOKENLESS_AUTH_PATHS.contains(path)) return null;
            String headerToken = headerResolver.resolve(request);
            if (StringUtils.hasText(headerToken)) return headerToken;
            Cookie[] cookies = request.getCookies();
            if (cookies == null) return null;
            return Arrays.stream(cookies)
                    .filter(cookie -> AUTH_COOKIE.equals(cookie.getName()))
                    .map(Cookie::getValue).filter(StringUtils::hasText).findFirst().orElse(null);
        };
    }

    // The SPA reads the token from the GET /api/auth/csrf response body (it cannot read this cross-site cookie) and
    // echoes it in X-XSRF-TOKEN; the browser must also send the cookie back, hence the shared cross-site attributes.
    @Bean
    CookieCsrfTokenRepository csrfTokenRepository(AuthCookies authCookies) {
        CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repository.setCookieCustomizer(cookie -> authCookies.apply(cookie.path("/")));
        return repository;
    }

    // The resource server exempts every request it can read a token from from CSRF, and the bearerTokenResolver above
    // also reads the auth cookie: without this second check, cookie-signed-in requests would skip CSRF entirely.
    // A browser sends the cookie on its own, so those requests need the X-XSRF-TOKEN check. Requests that carry an
    // Authorization header instead were sent deliberately by a client and stay exempt.
    private static CsrfFilter cookieSessionCsrfFilter(CookieCsrfTokenRepository repository) {
        CsrfFilter filter = new CsrfFilter(repository);
        filter.setRequestHandler(new CsrfTokenRequestAttributeHandler());
        filter.setRequireCsrfProtectionMatcher(request -> !Set.of("GET", "HEAD", "TRACE", "OPTIONS").contains(request.getMethod())
                && !StringUtils.hasText(request.getHeader("Authorization"))
                && request.getCookies() != null
                && Arrays.stream(request.getCookies()).anyMatch(cookie -> AUTH_COOKIE.equals(cookie.getName())));
        filter.setAccessDeniedHandler((request, response, error) -> {
            response.setStatus(403);
            response.setHeader("Cache-Control", "no-store");
            response.setContentType("application/json");
            response.getWriter().write("{\"message\":\"The security token is missing or out of date. Reload the page and try again.\"}");
        });
        return filter;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http,
                                            CookieCsrfTokenRepository csrfRepository,
                                            BearerTokenResolver bearerTokenResolver,
                                            UserAccountRepository users,
                                            SettingsService settings,
                                            SessionActivity activity) throws Exception {
        http
                .addFilterAfter(cookieSessionCsrfFilter(csrfRepository), CsrfFilter.class)
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf.csrfTokenRepository(csrfRepository)
                        // Every request signs in again from its cookie. By default that counts as a new sign-in and deletes
                        // the CSRF cookie each time, so the next change was always refused once. The token is kept instead.
                        .sessionAuthenticationStrategy(new org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy())
                        .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(logout -> logout.disable())
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint((request, response, error) -> {
                            response.setStatus(401);
                            response.setHeader("Cache-Control", "no-store");
                            response.setContentType("application/json");
                            response.getWriter().write("{\"message\":\"Authentication required.\"}");
                        })
                        .accessDeniedHandler((request, response, error) -> {
                            response.setStatus(403);
                            response.setHeader("Cache-Control", "no-store");
                            response.setContentType("application/json");
                            response.getWriter().write("{\"message\":\"You do not have permission to access this resource.\"}");
                        }))
                .authorizeHttpRequests(authorize -> authorize
                        // Logout must always be able to clear the cookie (CSRF still applies); it revokes the token itself.
                        .requestMatchers("/api/auth/csrf", "/api/auth/login", "/api/auth/logout", "/api/auth/password-reset").permitAll()
                        // Every role, including the Super Admin, signs in and manages the accounts below it.
                        .requestMatchers("/api/auth/me", "/api/users", "/api/users/**").authenticated()
                        // Names, formats and the idle timeout every screen needs; the full Admin Settings are Executive Admin only (FR-SET-012).
                        .requestMatchers("/api/settings/workspace").authenticated()
                        // A Forest Admin names the Ranger role in its own forests; the service checks the forest.
                        .requestMatchers(org.springframework.http.HttpMethod.PUT, "/api/settings/forest-role-names/*").hasAnyRole("EXECUTIVE_ADMIN", "FOREST_ADMIN")
                        .requestMatchers("/api/settings", "/api/settings/**").hasRole("EXECUTIVE_ADMIN")
                        // The Audit Log: the Super Admin reads Executive Admin account events only; the service scopes every role (FR-AUD-010, 011).
                        .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/audit").hasAnyRole("SUPER_ADMIN", "EXECUTIVE_ADMIN", "FOREST_ADMIN")
                        // Forest data and video: never the Super Admin (SRS FR-USR-009).
                        .requestMatchers("/api/**").hasAnyRole("EXECUTIVE_ADMIN", "FOREST_ADMIN", "RANGER")
                        .anyRequest().permitAll())
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .bearerTokenResolver(bearerTokenResolver)
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(sessionChecker(users, settings, activity))));
        return http.build();
    }
}
