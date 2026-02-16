package dev.failurelab.engine.faults;

public sealed interface FaultConfig
        permits FixedDelayFault, JitterFault, FailRateFault,
                TimeoutFault, StatusOverrideFault, DropConnectionFault {

    String type();
}
