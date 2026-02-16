package dev.failurelab.model;

import java.time.Instant;

public record RequestEvent(
        Instant timestamp,
        String ruleId,
        String host,
        String path,
        String method,
        String action,
        long injectedLatencyMs
) {
    public static RequestEvent create(String ruleId, String host, String path,
                                      String method, String action, long injectedLatencyMs) {
        return new RequestEvent(Instant.now(), ruleId, host, path, method, action, injectedLatencyMs);
    }
}
