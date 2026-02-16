package dev.failurelab.engine.faults;

public record FixedDelayFault(long delayMs) implements FaultConfig {
    @Override
    public String type() {
        return "FIXED_DELAY";
    }
}
