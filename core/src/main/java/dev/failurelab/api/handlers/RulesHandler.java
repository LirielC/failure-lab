package dev.failurelab.api.handlers;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import dev.failurelab.api.ApiRouter;
import dev.failurelab.model.Rule;
import dev.failurelab.store.RuleStore;
import io.netty.handler.codec.http.FullHttpResponse;
import io.netty.handler.codec.http.HttpResponseStatus;

import java.util.Optional;

public class RulesHandler {

    private final RuleStore store;
    private final Gson gson;

    public RulesHandler(RuleStore store, Gson gson) {
        this.store = store;
        this.gson = gson;
    }

    public FullHttpResponse list() {
        return ApiRouter.createJsonResponse(HttpResponseStatus.OK,
                gson.toJson(store.getAll()));
    }

    public FullHttpResponse create(String body) {
        Rule rule;
        try {
            rule = gson.fromJson(body, Rule.class);
        } catch (Exception e) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.BAD_REQUEST,
                    gson.toJson(new ApiRouter.ErrorResponse("Invalid JSON: " + e.getMessage())));
        }
        if (rule == null || rule.host() == null || rule.host().isEmpty()) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.BAD_REQUEST,
                    gson.toJson(new ApiRouter.ErrorResponse("host is required")));
        }
        if (rule.fault() == null) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.BAD_REQUEST,
                    gson.toJson(new ApiRouter.ErrorResponse("fault is required")));
        }

        // Default enabled to true if not explicitly set to false
        boolean enabled = true;
        try {
            JsonObject json = gson.fromJson(body, JsonObject.class);
            if (json.has("enabled")) {
                enabled = json.get("enabled").getAsBoolean();
            }
        } catch (Exception ignored) {}

        Rule toCreate = new Rule(
                null,
                rule.host(),
                rule.pathPrefix(),
                rule.method(),
                rule.headerKey(),
                rule.headerValue(),
                rule.fault(),
                enabled
        );

        Rule created = store.add(toCreate);
        return ApiRouter.createJsonResponse(HttpResponseStatus.CREATED, gson.toJson(created));
    }

    public FullHttpResponse update(String id, String body) {
        Rule rule;
        try {
            rule = gson.fromJson(body, Rule.class);
        } catch (Exception e) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.BAD_REQUEST,
                    gson.toJson(new ApiRouter.ErrorResponse("Invalid JSON: " + e.getMessage())));
        }
        if (rule == null) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.BAD_REQUEST,
                    gson.toJson(new ApiRouter.ErrorResponse("Request body is required")));
        }
        Optional<Rule> updated = store.update(id, rule);
        if (updated.isPresent()) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.OK, gson.toJson(updated.get()));
        }
        return ApiRouter.createJsonResponse(HttpResponseStatus.NOT_FOUND,
                gson.toJson(new ApiRouter.ErrorResponse("Rule not found: " + id)));
    }

    public FullHttpResponse delete(String id) {
        if (store.delete(id)) {
            return ApiRouter.createJsonResponse(HttpResponseStatus.OK,
                    gson.toJson(new ApiRouter.ErrorResponse("deleted")));
        }
        return ApiRouter.createJsonResponse(HttpResponseStatus.NOT_FOUND,
                gson.toJson(new ApiRouter.ErrorResponse("Rule not found: " + id)));
    }
}
