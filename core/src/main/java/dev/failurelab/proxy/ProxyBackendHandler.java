package dev.failurelab.proxy;

import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.SimpleChannelInboundHandler;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpHeaderNames;
import io.netty.handler.codec.http.HttpHeaderValues;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Receives the response from the target server and relays it back to the client.
 */
public class ProxyBackendHandler extends SimpleChannelInboundHandler<FullHttpResponse> {

    private static final Logger log = LoggerFactory.getLogger(ProxyBackendHandler.class);

    private final ChannelHandlerContext frontendCtx;

    public ProxyBackendHandler(ChannelHandlerContext frontendCtx) {
        this.frontendCtx = frontendCtx;
    }

    @Override
    protected void channelRead0(ChannelHandlerContext ctx, FullHttpResponse response) {
        // Relay the response back to the client
        response.retain();
        response.headers().set(HttpHeaderNames.CONNECTION, HttpHeaderValues.CLOSE);
        frontendCtx.writeAndFlush(response).addListener(future -> {
            ctx.close();
        });
    }

    @Override
    public void channelInactive(ChannelHandlerContext ctx) {
        if (frontendCtx.channel().isActive()) {
            frontendCtx.close();
        }
    }

    @Override
    public void exceptionCaught(ChannelHandlerContext ctx, Throwable cause) {
        log.error("Proxy backend error", cause);
        ctx.close();
        if (frontendCtx.channel().isActive()) {
            frontendCtx.close();
        }
    }
}
