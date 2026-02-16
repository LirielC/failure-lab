package dev.failurelab.observe;

import dev.failurelab.model.Stats;

import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.LongAdder;

public class StatsAccumulator {

    private final LongAdder totalRequests = new LongAdder();
    private final LongAdder faultsInjected = new LongAdder();
    private final LongAdder totalLatencyMs = new LongAdder();
    private final long startTime = System.currentTimeMillis();
    private volatile boolean globalEnabled = true;

    public void recordRequest() {
        totalRequests.increment();
    }

    public void recordFault(long latencyMs) {
        faultsInjected.increment();
        totalLatencyMs.add(latencyMs);
    }

    public boolean isGlobalEnabled() {
        return globalEnabled;
    }

    public boolean toggleGlobal() {
        globalEnabled = !globalEnabled;
        return globalEnabled;
    }

    public void setGlobalEnabled(boolean enabled) {
        this.globalEnabled = enabled;
    }

    public Stats snapshot() {
        long requests = totalRequests.sum();
        long faults = faultsInjected.sum();
        long totalLatency = totalLatencyMs.sum();
        double avgLatency = faults > 0 ? (double) totalLatency / faults : 0.0;
        long uptime = System.currentTimeMillis() - startTime;

        return new Stats(requests, faults, avgLatency, uptime, globalEnabled);
    }
}
