package dev.failurelab.config;

import java.nio.file.Path;

public record FailureLabConfig(
        int proxyPort,
        int apiPort,
        Path rulesPath,
        int eventBufferSize
) {
    public static FailureLabConfig defaults() {
        Path home = Path.of(System.getProperty("user.home"), ".failure-lab");
        return new FailureLabConfig(
                7777,
                7778,
                home.resolve("rules.json"),
                1000
        );
    }

    public static FailureLabConfig load(String[] args) {
        FailureLabConfig defaults = defaults();
        int proxyPort = defaults.proxyPort();
        int apiPort = defaults.apiPort();
        Path rulesPath = defaults.rulesPath();
        int eventBufferSize = defaults.eventBufferSize();

        for (int i = 0; i < args.length - 1; i++) {
            switch (args[i]) {
                case "--proxy-port" -> proxyPort = Integer.parseInt(args[i + 1]);
                case "--api-port" -> apiPort = Integer.parseInt(args[i + 1]);
                case "--rules-path" -> rulesPath = Path.of(args[i + 1]);
                case "--event-buffer" -> eventBufferSize = Integer.parseInt(args[i + 1]);
            }
        }

        return new FailureLabConfig(proxyPort, apiPort, rulesPath, eventBufferSize);
    }
}
