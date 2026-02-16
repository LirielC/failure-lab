package dev.failurelab;

import dev.failurelab.api.ApiServer;
import dev.failurelab.config.FailureLabConfig;
import dev.failurelab.engine.FaultInjector;
import dev.failurelab.engine.RuleEngine;
import dev.failurelab.observe.EventRingBuffer;
import dev.failurelab.observe.StatsAccumulator;
import dev.failurelab.proxy.ProxyServer;
import dev.failurelab.store.JsonFileRuleStore;
import dev.failurelab.store.RuleStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class FailureLab {

    private static final Logger log = LoggerFactory.getLogger(FailureLab.class);

    public static void main(String[] args) throws Exception {
        log.info("Starting Failure Lab...");

        FailureLabConfig config = FailureLabConfig.load(args);

        // Core components
        RuleStore ruleStore = new JsonFileRuleStore(config.rulesPath());
        StatsAccumulator stats = new StatsAccumulator();
        EventRingBuffer eventLog = new EventRingBuffer(config.eventBufferSize());
        RuleEngine ruleEngine = new RuleEngine(ruleStore, stats);
        FaultInjector faultInjector = new FaultInjector(stats, eventLog);

        // Servers
        ProxyServer proxyServer = new ProxyServer(config.proxyPort(), ruleEngine, faultInjector, stats);
        ApiServer apiServer = new ApiServer(config.apiPort(), ruleStore, stats, eventLog);

        // Shutdown hook
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            log.info("Shutting down Failure Lab...");
            proxyServer.stop();
            apiServer.stop();
            faultInjector.shutdown();
        }));

        // Start servers
        proxyServer.start();
        apiServer.start();

        log.info("Failure Lab is ready!");
        log.info("  Proxy:  http://127.0.0.1:{}", config.proxyPort());
        log.info("  API:    http://127.0.0.1:{}", config.apiPort());
        log.info("  Rules:  {}", config.rulesPath());

        // Keep main thread alive
        Thread.currentThread().join();
    }
}
