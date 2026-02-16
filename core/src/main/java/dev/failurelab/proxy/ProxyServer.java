package dev.failurelab.proxy;

import dev.failurelab.engine.FaultInjector;
import dev.failurelab.engine.RuleEngine;
import dev.failurelab.observe.EventRingBuffer;
import dev.failurelab.observe.StatsAccumulator;
import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.Channel;
import io.netty.channel.ChannelOption;
import io.netty.channel.EventLoopGroup;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.InetSocketAddress;

public class ProxyServer {

    private static final Logger log = LoggerFactory.getLogger(ProxyServer.class);

    private final int port;
    private final RuleEngine ruleEngine;
    private final FaultInjector faultInjector;
    private final StatsAccumulator stats;
    private EventLoopGroup bossGroup;
    private EventLoopGroup workerGroup;
    private Channel channel;

    public ProxyServer(int port, RuleEngine ruleEngine, FaultInjector faultInjector,
                       StatsAccumulator stats) {
        this.port = port;
        this.ruleEngine = ruleEngine;
        this.faultInjector = faultInjector;
        this.stats = stats;
    }

    public void start() throws InterruptedException {
        bossGroup = new NioEventLoopGroup(1);
        workerGroup = new NioEventLoopGroup();

        ServerBootstrap b = new ServerBootstrap();
        b.group(bossGroup, workerGroup)
                .channel(NioServerSocketChannel.class)
                .localAddress(new InetSocketAddress("127.0.0.1", port))
                .childHandler(new ProxyInitializer(ruleEngine, faultInjector, stats))
                .childOption(ChannelOption.AUTO_READ, true)
                .childOption(ChannelOption.SO_KEEPALIVE, true);

        channel = b.bind().sync().channel();
        log.info("Proxy server started on 127.0.0.1:{}", port);
    }

    public void stop() {
        if (channel != null) {
            channel.close();
        }
        if (bossGroup != null) {
            bossGroup.shutdownGracefully();
        }
        if (workerGroup != null) {
            workerGroup.shutdownGracefully();
        }
        log.info("Proxy server stopped");
    }
}
