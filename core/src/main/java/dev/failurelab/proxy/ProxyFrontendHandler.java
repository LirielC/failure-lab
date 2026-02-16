package dev.failurelab.proxy;

import dev.failurelab.engine.FaultInjector;
import dev.failurelab.engine.RuleEngine;
import dev.failurelab.model.Rule;
import dev.failurelab.observe.StatsAccumulator;
import io.netty.bootstrap.Bootstrap;
import io.netty.buffer.Unpooled;
import io.netty.channel.*;
import io.netty.channel.socket.nio.NioSocketChannel;
import io.netty.handler.codec.http.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

public class ProxyFrontendHandler extends SimpleChannelInboundHandler<FullHttpRequest> {

    private static final Logger log = LoggerFactory.getLogger(ProxyFrontendHandler.class);

    private final RuleEngine ruleEngine;
    private final FaultInjector faultInjector;
    private final StatsAccumulator stats;

    public ProxyFrontendHandler(RuleEngine ruleEngine, FaultInjector faultInjector,
                                StatsAccumulator stats) {
        this.ruleEngine = ruleEngine;
        this.faultInjector = faultInjector;
        this.stats = stats;
    }

    @Override
    protected void channelRead0(ChannelHandlerContext ctx, FullHttpRequest request) {
        stats.recordRequest();

        String hostHeader = request.headers().get(HttpHeaderNames.HOST);
        String uri = request.uri();
        String method = request.method().name();

        // Parse the absolute URI to extract host/port/path
        String host;
        int port;
        String path;

        try {
            URI parsed = URI.create(uri);
            host = parsed.getHost();
            port = parsed.getPort() != -1 ? parsed.getPort() : 80;
            path = parsed.getRawPath();
            if (path == null || path.isEmpty()) path = "/";
            if (parsed.getRawQuery() != null) path += "?" + parsed.getRawQuery();
        } catch (Exception e) {
            // Not an absolute URI — use Host header
            host = hostHeader != null ? hostHeader.split(":")[0] : null;
            port = 80;
            if (hostHeader != null && hostHeader.contains(":")) {
                try {
                    port = Integer.parseInt(hostHeader.split(":")[1]);
                } catch (NumberFormatException ignored) {}
            }
            path = uri;
        }

        if (host == null) {
            sendError(ctx, HttpResponseStatus.BAD_REQUEST, "Missing host");
            return;
        }

        log.debug("Proxy request: {} {} (host={}:{})", method, path, host, port);

        // Retain the request for forwarding (since channelRead0 releases it)
        request.retain();

        String finalHost = host;
        int finalPort = port;
        String finalPath = path;

        // Check for matching rule
        Optional<Rule> matched = ruleEngine.match(host, path, method, request.headers());

        if (matched.isPresent()) {
            Rule rule = matched.get();
            log.debug("Rule matched: {} (fault={})", rule.id(), rule.fault().type());

            faultInjector.apply(ctx, request, rule, () -> {
                forwardRequest(ctx, request, finalHost, finalPort, finalPath);
            });
        } else {
            forwardRequest(ctx, request, host, port, path);
        }
    }

    private void forwardRequest(ChannelHandlerContext frontendCtx, FullHttpRequest request,
                                String host, int port, String path) {
        Bootstrap b = new Bootstrap();
        b.group(frontendCtx.channel().eventLoop())
                .channel(NioSocketChannel.class)
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 10000)
                .handler(new ChannelInitializer<>() {
                    @Override
                    protected void initChannel(Channel ch) {
                        ch.pipeline().addLast(
                                new HttpClientCodec(),
                                new HttpObjectAggregator(10 * 1024 * 1024),
                                new ProxyBackendHandler(frontendCtx)
                        );
                    }
                });

        b.connect(host, port).addListener((ChannelFuture future) -> {
            if (future.isSuccess()) {
                // Rewrite to relative URI
                FullHttpRequest proxied = new DefaultFullHttpRequest(
                        request.protocolVersion(),
                        request.method(),
                        path,
                        request.content(),
                        request.headers(),
                        request.trailingHeaders()
                );
                future.channel().writeAndFlush(proxied);
            } else {
                log.warn("Failed to connect to {}:{}", host, port, future.cause());
                sendError(frontendCtx, HttpResponseStatus.BAD_GATEWAY,
                        "Failed to connect to " + host + ":" + port);
                request.release();
            }
        });
    }

    private void sendError(ChannelHandlerContext ctx, HttpResponseStatus status, String message) {
        byte[] bytes = message.getBytes(StandardCharsets.UTF_8);
        FullHttpResponse response = new DefaultFullHttpResponse(
                HttpVersion.HTTP_1_1, status, Unpooled.wrappedBuffer(bytes));
        response.headers().set(HttpHeaderNames.CONTENT_TYPE, "text/plain; charset=UTF-8");
        response.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.length);
        response.headers().set(HttpHeaderNames.CONNECTION, HttpHeaderValues.CLOSE);
        ctx.writeAndFlush(response);
    }

    @Override
    public void exceptionCaught(ChannelHandlerContext ctx, Throwable cause) {
        log.error("Proxy frontend error", cause);
        ctx.close();
    }
}
