package dev.failurelab.model;

public record Stats(
        long totalRequests,
        long faultsInjected,
        double avgLatencyMs,
        long uptimeMs,
        boolean globalEnabled
) {
}
