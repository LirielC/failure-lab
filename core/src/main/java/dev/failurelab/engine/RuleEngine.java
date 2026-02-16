package dev.failurelab.engine;

import dev.failurelab.model.Rule;
import dev.failurelab.observe.StatsAccumulator;
import dev.failurelab.store.RuleStore;
import io.netty.handler.codec.http.HttpHeaders;

import java.util.Comparator;
import java.util.Optional;

public class RuleEngine {

    private final RuleStore store;
    private final StatsAccumulator stats;

    public RuleEngine(RuleStore store, StatsAccumulator stats) {
        this.store = store;
        this.stats = stats;
    }

    public Optional<Rule> match(String host, String path, String method, HttpHeaders headers) {
        if (!stats.isGlobalEnabled()) {
            return Optional.empty();
        }

        return store.getAll().stream()
                .filter(Rule::enabled)
                .filter(r -> r.hostMatches(host))
                .filter(r -> r.pathMatches(path))
                .filter(r -> r.methodMatches(method))
                .filter(r -> r.headerMatches(headers))
                .max(Comparator.comparingInt(Rule::specificityScore));
    }

    public RuleStore getStore() {
        return store;
    }

    public StatsAccumulator getStats() {
        return stats;
    }
}
