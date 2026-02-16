package dev.failurelab.api.handlers;

import com.google.gson.Gson;
import dev.failurelab.api.ApiRouter;
import dev.failurelab.observe.StatsAccumulator;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpResponseStatus;

public class StatsHandler {

    private final StatsAccumulator stats;
    private final Gson gson;

    public StatsHandler(StatsAccumulator stats, Gson gson) {
        this.stats = stats;
        this.gson = gson;
    }

    public FullHttpResponse handle() {
        return ApiRouter.createJsonResponse(HttpResponseStatus.OK,
                gson.toJson(stats.snapshot()));
    }
}
