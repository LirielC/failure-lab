package dev.failurelab.engine.faults;

public record JitterFault(long minMs, long maxMs) implements FaultConfig {
    @Override
    public String type() {
        return "JITTER";
    }
}
