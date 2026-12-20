package com.wildlife.config;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Ends a session that has made no request for the configured session timeout (SRS NFR-SEC-003, FR-SET-007).
 * Each session is one signed token; the last request time is kept in memory, so after a restart every session starts fresh.
 */
@Component
public class SessionActivity {
    private final Map<String, Instant> lastSeen = new ConcurrentHashMap<>();
    private final Map<String, Instant> ended = new ConcurrentHashMap<>();   // session → when it ended, so it stays ended

    /** Records a request and says whether the session was still within the timeout; an idle one is forgotten for good. */
    public boolean touch(String session, Duration timeout) {
        Instant now = Instant.now();
        if (ended.containsKey(session)) return false;   // stays ended, even if the timeout is raised later
        Instant before = lastSeen.get(session);
        if (before != null && before.plus(timeout).isBefore(now)) {
            lastSeen.remove(session);
            ended.put(session, now);
            return false;
        }
        lastSeen.put(session, now);
        return true;
    }

    // Tokens last at most 7 days, so anything older can go.
    @Scheduled(fixedDelay = 3_600_000)
    public void forgetOld() {
        Instant cutoff = Instant.now().minus(Duration.ofDays(8));
        lastSeen.values().removeIf(seen -> seen.isBefore(cutoff));
        ended.values().removeIf(at -> at.isBefore(cutoff));
    }
}
