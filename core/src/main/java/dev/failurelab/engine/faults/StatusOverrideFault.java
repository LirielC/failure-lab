package dev.failurelab.engine.faults;

public record StatusOverrideFault(int statusCode, String body) implements FaultConfig {
    @Override
    public String type() {
        return "STATUS_OVERRIDE";
    }
}
