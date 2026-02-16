package dev.failurelab.api.handlers;

import com.google.gson.Gson;
import dev.failurelab.api.ApiRouter;
import dev.failurelab.observe.StatsAccumulator;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpResponseStatus;

import java.util.Map;

public class ToggleHandler {

    private final StatsAccumulator stats;
    private final Gson gson;

    public ToggleHandler(StatsAccumulator stats, Gson gson) {
        this.stats = stats;
        this.gson = gson;
    }

    public FullHttpResponse handle() {
        boolean enabled = stats.toggleGlobal();
        return ApiRouter.createJsonResponse(HttpResponseStatus.OK,
                gson.toJson(Map.of("enabled", enabled)));
    }
}
