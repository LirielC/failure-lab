package dev.failurelab.store;

import com.google.gson.*;
import dev.failurelab.engine.faults.*;

import java.lang.reflect.Type;

public class FaultConfigAdapter implements JsonSerializer<FaultConfig>, JsonDeserializer<FaultConfig> {

    @Override
    public JsonElement serialize(FaultConfig src, Type typeOfSrc, JsonSerializationContext context) {
        JsonObject obj = new JsonObject();
        obj.addProperty("type", src.type());

        switch (src) {
            case FixedDelayFault f -> obj.addProperty("delayMs", f.delayMs());
            case JitterFault f -> {
                obj.addProperty("minMs", f.minMs());
                obj.addProperty("maxMs", f.maxMs());
            }
            case FailRateFault f -> {
                obj.addProperty("rate", f.rate());
                obj.addProperty("statusCode", f.statusCode());
            }
            case TimeoutFault f -> obj.addProperty("maxHoldSeconds", f.maxHoldSeconds());
            case StatusOverrideFault f -> {
                obj.addProperty("statusCode", f.statusCode());
                if (f.body() != null) obj.addProperty("body", f.body());
            }
            case DropConnectionFault f -> obj.addProperty("delayMs", f.delayMs());
        }

        return obj;
    }

    @Override
    public FaultConfig deserialize(JsonElement json, Type typeOfT, JsonDeserializationContext context)
            throws JsonParseException {
        JsonObject obj = json.getAsJsonObject();
        String type = obj.get("type").getAsString();

        return switch (type) {
            case "FIXED_DELAY" -> new FixedDelayFault(obj.get("delayMs").getAsLong());
            case "JITTER" -> new JitterFault(obj.get("minMs").getAsLong(), obj.get("maxMs").getAsLong());
            case "FAIL_RATE" -> new FailRateFault(
                    obj.get("rate").getAsDouble(),
                    obj.has("statusCode") ? obj.get("statusCode").getAsInt() : 500
            );
            case "TIMEOUT" -> new TimeoutFault(
                    obj.has("maxHoldSeconds") ? obj.get("maxHoldSeconds").getAsLong() : 60
            );
            case "STATUS_OVERRIDE" -> new StatusOverrideFault(
                    obj.get("statusCode").getAsInt(),
                    obj.has("body") ? obj.get("body").getAsString() : null
            );
            case "DROP_CONNECTION" -> new DropConnectionFault(
                    obj.has("delayMs") ? obj.get("delayMs").getAsLong() : 0
            );
            default -> throw new JsonParseException("Unknown fault type: " + type);
        };
    }
}
