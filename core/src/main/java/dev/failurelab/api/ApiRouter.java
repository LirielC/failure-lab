package dev.failurelab.api;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import dev.failurelab.api.handlers.*;
import dev.failurelab.engine.faults.FaultConfig;
import dev.failurelab.observe.EventRingBuffer;
import dev.failurelab.observe.StatsAccumulator;
import dev.failurelab.store.FaultConfigAdapter;
import dev.failurelab.store.InstantAdapter;
import dev.failurelab.store.RuleStore;
import io.netty.buffer.Unpooled;
import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.SimpleChannelInboundHandler;
import io.netty.handler.codec.http.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.charset.StandardCharsets;
import java.time.Instant;

public class ApiRouter extends SimpleChannelInboundHandler<FullHttpRequest> {

    private static final Logger log = LoggerFactory.getLogger(ApiRouter.class);

    private final Gson gson;
    private final HealthHandler healthHandler;
    private final RulesHandler rulesHandler;
    private final ToggleHandler toggleHandler;
    private final StatsHandler statsHandler;
    private final EventLogHandler eventLogHandler;

    public ApiRouter(RuleStore ruleStore, StatsAccumulator stats, EventRingBuffer eventLog) {
        this.gson = new GsonBuilder()
                .registerTypeAdapter(FaultConfig.class, new FaultConfigAdapter())
                .registerTypeAdapter(Instant.class, new InstantAdapter())
                .create();
        this.healthHandler = new HealthHandler(gson);
        this.rulesHandler = new RulesHandler(ruleStore, gson);
        this.toggleHandler = new ToggleHandler(stats, gson);
        this.statsHandler = new StatsHandler(stats, gson);
        this.eventLogHandler = new EventLogHandler(eventLog, gson);
    }

    @Override
    protected void channelRead0(ChannelHandlerContext ctx, FullHttpRequest request) {
        String uri = request.uri();
        HttpMethod method = request.method();
        String body = request.content().toString(StandardCharsets.UTF_8);

        log.debug("API request: {} {}", method, uri);

        // Add CORS headers to all responses
        FullHttpResponse response;

        try {
            // Handle preflight OPTIONS
            if (method == HttpMethod.OPTIONS) {
                response = createResponse(HttpResponseStatus.NO_CONTENT, "");
                addCorsHeaders(response);
                ctx.writeAndFlush(response);
                return;
            }

            response = route(method, uri, body);
        } catch (Exception e) {
            log.error("API error handling {} {}", method, uri, e);
            response = createJsonResponse(HttpResponseStatus.INTERNAL_SERVER_ERROR,
                    gson.toJson(new ErrorResponse(e.getMessage())));
        }

        addCorsHeaders(response);
        ctx.writeAndFlush(response);
    }

    private FullHttpResponse route(HttpMethod method, String uri, String body) {
        // GET /health
        if (method == HttpMethod.GET && uri.equals("/health")) {
            return healthHandler.handle();
        }

        // GET /rules
        if (method == HttpMethod.GET && uri.equals("/rules")) {
            return rulesHandler.list();
        }

        // POST /rules
        if (method == HttpMethod.POST && uri.equals("/rules")) {
            return rulesHandler.create(body);
        }

        // PUT /rules/{id}
        if (method == HttpMethod.PUT && uri.startsWith("/rules/")) {
            String id = uri.substring("/rules/".length());
            return rulesHandler.update(id, body);
        }

        // DELETE /rules/{id}
        if (method == HttpMethod.DELETE && uri.startsWith("/rules/")) {
            String id = uri.substring("/rules/".length());
            return rulesHandler.delete(id);
        }

        // POST /toggle
        if (method == HttpMethod.POST && uri.equals("/toggle")) {
            return toggleHandler.handle();
        }

        // GET /stats
        if (method == HttpMethod.GET && uri.equals("/stats")) {
            return statsHandler.handle();
        }

        // GET /events
        if (method == HttpMethod.GET && uri.equals("/events")) {
            return eventLogHandler.handle();
        }

        return createJsonResponse(HttpResponseStatus.NOT_FOUND,
                gson.toJson(new ErrorResponse("Not found: " + uri)));
    }

    private void addCorsHeaders(FullHttpResponse response) {
        response.headers().set(HttpHeaderNames.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        response.headers().set(HttpHeaderNames.ACCESS_CONTROL_ALLOW_METHODS, "GET, POST, PUT, DELETE, OPTIONS");
        response.headers().set(HttpHeaderNames.ACCESS_CONTROL_ALLOW_HEADERS, "Content-Type");
    }

    public static FullHttpResponse createJsonResponse(HttpResponseStatus status, String json) {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        FullHttpResponse response = new DefaultFullHttpResponse(
                HttpVersion.HTTP_1_1, status, Unpooled.wrappedBuffer(bytes));
        response.headers().set(HttpHeaderNames.CONTENT_TYPE, "application/json; charset=UTF-8");
        response.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.length);
        return response;
    }

    public static FullHttpResponse createResponse(HttpResponseStatus status, String body) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        FullHttpResponse response = new DefaultFullHttpResponse(
                HttpVersion.HTTP_1_1, status, Unpooled.wrappedBuffer(bytes));
        response.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.length);
        return response;
    }

    @Override
    public void exceptionCaught(ChannelHandlerContext ctx, Throwable cause) {
        log.error("API router error", cause);
        ctx.close();
    }

    public record ErrorResponse(String error) {}
}
