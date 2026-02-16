package dev.failurelab.api;

import dev.failurelab.engine.RuleEngine;
import dev.failurelab.observe.EventRingBuffer;
import dev.failurelab.observe.StatsAccumulator;
import dev.failurelab.store.RuleStore;
import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.Channel;
import io.netty.channel.ChannelInitializer;
import io.netty.channel.EventLoopGroup;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.http.HttpObjectAggregator;
import io.netty.handler.codec.http.HttpServerCodec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.InetSocketAddress;

public class ApiServer {

    private static final Logger log = LoggerFactory.getLogger(ApiServer.class);

    private final int port;
    private final RuleStore ruleStore;
    private final StatsAccumulator stats;
    private final EventRingBuffer eventLog;
    private EventLoopGroup bossGroup;
    private EventLoopGroup workerGroup;
    private Channel channel;

    public ApiServer(int port, RuleStore ruleStore, StatsAccumulator stats, EventRingBuffer eventLog) {
        this.port = port;
        this.ruleStore = ruleStore;
        this.stats = stats;
        this.eventLog = eventLog;
    }

    public void start() throws InterruptedException {
        bossGroup = new NioEventLoopGroup(1);
        workerGroup = new NioEventLoopGroup(2);

        ServerBootstrap b = new ServerBootstrap();
        b.group(bossGroup, workerGroup)
                .channel(NioServerSocketChannel.class)
                .localAddress(new InetSocketAddress("127.0.0.1", port))
                .childHandler(new ChannelInitializer<SocketChannel>() {
                    @Override
                    protected void initChannel(SocketChannel ch) {
                        ch.pipeline().addLast(
                                new HttpServerCodec(),
                                new HttpObjectAggregator(1024 * 1024),
                                new ApiRouter(ruleStore, stats, eventLog)
                        );
                    }
                });

        channel = b.bind().sync().channel();
        log.info("API server started on 127.0.0.1:{}", port);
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
        log.info("API server stopped");
    }
}
