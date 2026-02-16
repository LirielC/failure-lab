package dev.failurelab.api.handlers;

import com.google.gson.Gson;
import dev.failurelab.api.ApiRouter;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpResponseStatus;

import java.util.Map;

public class HealthHandler {

    private final Gson gson;

    public HealthHandler(Gson gson) {
        this.gson = gson;
    }

    public FullHttpResponse handle() {
        return ApiRouter.createJsonResponse(HttpResponseStatus.OK,
                gson.toJson(Map.of("status", "ok")));
    }
}
