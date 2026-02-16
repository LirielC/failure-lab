package dev.failurelab.api.handlers;

import com.google.gson.Gson;
import dev.failurelab.api.ApiRouter;
import dev.failurelab.observe.EventRingBuffer;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpResponseStatus;

public class EventLogHandler {

    private final EventRingBuffer eventLog;
    private final Gson gson;

    public EventLogHandler(EventRingBuffer eventLog, Gson gson) {
        this.eventLog = eventLog;
        this.gson = gson;
    }

    public FullHttpResponse handle() {
        return ApiRouter.createJsonResponse(HttpResponseStatus.OK,
                gson.toJson(eventLog.getAll()));
    }
}
