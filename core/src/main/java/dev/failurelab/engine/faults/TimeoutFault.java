package dev.failurelab.engine.faults;

public record TimeoutFault(long maxHoldSeconds) implements FaultConfig {
    @Override
    public String type() {
        return "TIMEOUT";
    }
}
