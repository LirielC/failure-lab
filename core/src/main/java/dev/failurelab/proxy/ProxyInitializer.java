package dev.failurelab.proxy;

import dev.failurelab.engine.FaultInjector;
import dev.failurelab.engine.RuleEngine;
import dev.failurelab.observe.StatsAccumulator;
import io.netty.channel.ChannelInitializer;
import io.netty.channel.socket.SocketChannel;
import io.netty.handler.codec.http.HttpObjectAggregator;
import io.netty.handler.codec.http.HttpServerCodec;

public class ProxyInitializer extends ChannelInitializer<SocketChannel> {

    private final RuleEngine ruleEngine;
    private final FaultInjector faultInjector;
    private final StatsAccumulator stats;

    public ProxyInitializer(RuleEngine ruleEngine, FaultInjector faultInjector,
                            StatsAccumulator stats) {
        this.ruleEngine = ruleEngine;
        this.faultInjector = faultInjector;
        this.stats = stats;
    }

    @Override
    protected void initChannel(SocketChannel ch) {
        ch.pipeline().addLast(
                new HttpServerCodec(),
                new HttpObjectAggregator(10 * 1024 * 1024),
                new ConnectHandler(),
                new ProxyFrontendHandler(ruleEngine, faultInjector, stats)
        );
    }
}
