package dev.failurelab.proxy;

import io.netty.bootstrap.Bootstrap;
import io.netty.buffer.Unpooled;
import io.netty.channel.*;
import io.netty.channel.socket.nio.NioSocketChannel;
import io.netty.handler.codec.http.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Handles HTTP CONNECT method for HTTPS tunneling.
 * Creates a raw TCP tunnel between client and target — no fault injection on HTTPS in MVP.
 */
public class ConnectHandler extends ChannelInboundHandlerAdapter {

    private static final Logger log = LoggerFactory.getLogger(ConnectHandler.class);

    @Override
    public void channelRead(ChannelHandlerContext ctx, Object msg) throws Exception {
        if (msg instanceof HttpRequest request && request.method() == HttpMethod.CONNECT) {
            handleConnect(ctx, request);
        } else {
            ctx.fireChannelRead(msg);
        }
    }

    private void handleConnect(ChannelHandlerContext ctx, HttpRequest request) {
        String[] hostPort = request.uri().split(":");
        String host = hostPort[0];
        int port = hostPort.length > 1 ? Integer.parseInt(hostPort[1]) : 443;

        log.debug("CONNECT tunnel to {}:{}", host, port);

        Bootstrap b = new Bootstrap();
        b.group(ctx.channel().eventLoop())
                .channel(NioSocketChannel.class)
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 10000)
                .handler(new ChannelInboundHandlerAdapter());

        b.connect(host, port).addListener((ChannelFuture future) -> {
            if (future.isSuccess()) {
                Channel backendChannel = future.channel();

                // Send 200 Connection Established
                FullHttpResponse response = new DefaultFullHttpResponse(
                        HttpVersion.HTTP_1_1,
                        new HttpResponseStatus(200, "Connection Established"),
                        Unpooled.EMPTY_BUFFER
                );
                ctx.writeAndFlush(response).addListener((ChannelFuture writeFuture) -> {
                    if (writeFuture.isSuccess()) {
                        // Remove HTTP codecs — switch to raw TCP relay
                        ChannelPipeline pipeline = ctx.pipeline();
                        pipeline.remove(HttpServerCodec.class);
                        pipeline.remove(HttpObjectAggregator.class);
                        pipeline.remove(ConnectHandler.class);
                        // Remove the frontend handler too since this is now a raw tunnel
                        if (pipeline.get(ProxyFrontendHandler.class) != null) {
                            pipeline.remove(ProxyFrontendHandler.class);
                        }

                        // Install bidirectional relay
                        Channel frontendChannel = ctx.channel();
                        frontendChannel.pipeline().addLast(new RelayHandler(backendChannel));
                        backendChannel.pipeline().addLast(new RelayHandler(frontendChannel));
                    }
                });
            } else {
                log.warn("CONNECT tunnel failed to {}:{}", host, port, future.cause());
                FullHttpResponse response = new DefaultFullHttpResponse(
                        HttpVersion.HTTP_1_1,
                        HttpResponseStatus.BAD_GATEWAY,
                        Unpooled.EMPTY_BUFFER
                );
                ctx.writeAndFlush(response).addListener(ChannelFutureListener.CLOSE);
            }
        });
    }

    /**
     * Simple bidirectional byte relay handler for TCP tunneling.
     */
    private static class RelayHandler extends ChannelInboundHandlerAdapter {

        private final Channel relayChannel;

        RelayHandler(Channel relayChannel) {
            this.relayChannel = relayChannel;
        }

        @Override
        public void channelRead(ChannelHandlerContext ctx, Object msg) {
            if (relayChannel.isActive()) {
                relayChannel.writeAndFlush(msg);
            }
        }

        @Override
        public void channelInactive(ChannelHandlerContext ctx) {
            if (relayChannel.isActive()) {
                relayChannel.close();
            }
        }

        @Override
        public void exceptionCaught(ChannelHandlerContext ctx, Throwable cause) {
            ctx.close();
        }
    }
}
