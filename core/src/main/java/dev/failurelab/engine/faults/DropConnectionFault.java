package dev.failurelab.engine.faults;

public record DropConnectionFault(long delayMs) implements FaultConfig {
    @Override
    public String type() {
        return "DROP_CONNECTION";
    }
}
