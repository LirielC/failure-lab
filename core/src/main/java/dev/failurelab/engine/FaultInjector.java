package dev.failurelab.engine;

import dev.failurelab.engine.faults.*;
import dev.failurelab.model.RequestEvent;
import dev.failurelab.model.Rule;
import dev.failurelab.observe.EventRingBuffer;
import dev.failurelab.observe.StatsAccumulator;
import io.netty.buffer.Unpooled;
import io.netty.channel.ChannelHandlerContext;
import io.netty.handler.codec.http.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;

public class FaultInjector {

    private static final Logger log = LoggerFactory.getLogger(FaultInjector.class);

    private final ScheduledExecutorService scheduler =
            Executors.newScheduledThreadPool(2, Thread.ofVirtual().factory());
    private final StatsAccumulator stats;
    private final EventRingBuffer eventLog;

    public FaultInjector(StatsAccumulator stats, EventRingBuffer eventLog) {
        this.stats = stats;
        this.eventLog = eventLog;
    }

    /**
     * Returns true if the request should be forwarded normally after fault processing.
     * Returns false if the fault handled the response (error, drop, timeout).
     * For delays, the callback is invoked after the delay.
     */
    public void apply(ChannelHandlerContext ctx, FullHttpRequest request,
                      Rule rule, Runnable forwardCallback) {
        FaultConfig fault = rule.fault();
        String host = request.headers().get(HttpHeaderNames.HOST);
        String path = request.uri();
        String method = request.method().name();

        switch (fault) {
            case FixedDelayFault f -> {
                log.info("Injecting fixed delay {}ms for {} {}", f.delayMs(), method, path);
                stats.recordFault(f.delayMs());
                eventLog.record(RequestEvent.create(rule.id(), host, path, method, "FIXED_DELAY", f.delayMs()));
                scheduler.schedule(
                        () -> ctx.executor().execute(forwardCallback),
                        f.delayMs(), TimeUnit.MILLISECONDS
                );
            }
            case JitterFault f -> {
                long delay = ThreadLocalRandom.current().nextLong(f.minMs(), f.maxMs() + 1);
                log.info("Injecting jitter {}ms for {} {}", delay, method, path);
                stats.recordFault(delay);
                eventLog.record(RequestEvent.create(rule.id(), host, path, method, "JITTER", delay));
                scheduler.schedule(
                        () -> ctx.executor().execute(forwardCallback),
                        delay, TimeUnit.MILLISECONDS
                );
            }
            case FailRateFault f -> {
                if (ThreadLocalRandom.current().nextDouble() < f.rate()) {
                    log.info("Injecting fail (rate={}) status={} for {} {}", f.rate(), f.statusCode(), method, path);
                    stats.recordFault(0);
                    eventLog.record(RequestEvent.create(rule.id(), host, path, method, "FAIL_RATE", 0));
                    sendError(ctx, HttpResponseStatus.valueOf(f.statusCode()),
                            "Failure Lab: fail rate triggered");
                } else {
                    forwardCallback.run();
                }
            }
            case TimeoutFault f -> {
                log.info("Injecting timeout (hold {}s) for {} {}", f.maxHoldSeconds(), method, path);
                stats.recordFault(f.maxHoldSeconds() * 1000);
                eventLog.record(RequestEvent.create(rule.id(), host, path, method, "TIMEOUT", f.maxHoldSeconds() * 1000));
                // Hold the connection open; close after max hold time
                scheduler.schedule(
                        () -> ctx.executor().execute(() -> ctx.close()),
                        f.maxHoldSeconds(), TimeUnit.SECONDS
                );
            }
            case StatusOverrideFault f -> {
                log.info("Injecting status override {} for {} {}", f.statusCode(), method, path);
                stats.recordFault(0);
                eventLog.record(RequestEvent.create(rule.id(), host, path, method, "STATUS_OVERRIDE", 0));
                String body = f.body() != null ? f.body() : "Failure Lab: status override " + f.statusCode();
                sendError(ctx, HttpResponseStatus.valueOf(f.statusCode()), body);
            }
            case DropConnectionFault f -> {
                log.info("Injecting drop connection (delay={}ms) for {} {}", f.delayMs(), method, path);
                stats.recordFault(0);
                eventLog.record(RequestEvent.create(rule.id(), host, path, method, "DROP_CONNECTION", 0));
                if (f.delayMs() > 0) {
                    scheduler.schedule(
                            () -> ctx.executor().execute(() -> ctx.close()),
                            f.delayMs(), TimeUnit.MILLISECONDS
                    );
                } else {
                    ctx.close();
                }
            }
        }
    }

    private void sendError(ChannelHandlerContext ctx, HttpResponseStatus status, String body) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        FullHttpResponse response = new DefaultFullHttpResponse(
                HttpVersion.HTTP_1_1, status, Unpooled.wrappedBuffer(bytes));
        response.headers().set(HttpHeaderNames.CONTENT_TYPE, "text/plain; charset=UTF-8");
        response.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.length);
        response.headers().set(HttpHeaderNames.CONNECTION, HttpHeaderValues.CLOSE);
        ctx.writeAndFlush(response);
    }

    public void shutdown() {
        scheduler.shutdown();
    }
}
