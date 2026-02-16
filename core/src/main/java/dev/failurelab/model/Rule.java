package dev.failurelab.model;

import dev.failurelab.engine.faults.FaultConfig;

public record Rule(
        String id,
        String host,
        String pathPrefix,
        String method,
        String headerKey,
        String headerValue,
        FaultConfig fault,
        boolean enabled
) {
    public int specificityScore() {
        int score = 1; // host is always present
        if (pathPrefix != null && !pathPrefix.isEmpty()) score += 2;
        if (method != null && !method.isEmpty()) score += 4;
        if (headerKey != null && !headerKey.isEmpty()) score += 8;
        return score;
    }

    public boolean hostMatches(String requestHost) {
        if (host == null) return false;
        return host.equalsIgnoreCase(requestHost);
    }

    public boolean pathMatches(String requestPath) {
        if (pathPrefix == null || pathPrefix.isEmpty()) return true;
        return requestPath != null && requestPath.startsWith(pathPrefix);
    }

    public boolean methodMatches(String requestMethod) {
        if (method == null || method.isEmpty()) return true;
        return method.equalsIgnoreCase(requestMethod);
    }

    public boolean headerMatches(io.netty.handler.codec.http.HttpHeaders headers) {
        if (headerKey == null || headerKey.isEmpty()) return true;
        String value = headers.get(headerKey);
        if (headerValue == null || headerValue.isEmpty()) {
            return value != null;
        }
        return headerValue.equals(value);
    }
}
