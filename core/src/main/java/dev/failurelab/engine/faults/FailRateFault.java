package dev.failurelab.engine.faults;

public record FailRateFault(double rate, int statusCode) implements FaultConfig {
    @Override
    public String type() {
        return "FAIL_RATE";
    }
}
