package dispatch;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;

public final class ApiHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern ROUTE = Pattern.compile("/pickups/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:/(claim|deliver|raise|split|claim-extra|deliver-extra))?");
    private static final Pattern TOKEN = Pattern.compile("Bearer ([A-Za-z0-9_-]{43})");
    private static final Pattern INV_BOARD = Pattern.compile("/inventory/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})");
    private static final Pattern INV_PICKUPS = Pattern.compile("/inventory/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/pickups");
    private static final Pattern INV_PICKUP_ACTION = Pattern.compile("/inventory/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/pickups/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/(claim|deliver)");
    private static final Pattern INV_SHELTER_ACTION = Pattern.compile("/inventory/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/shelters/([a-z0-9-]+)/(target|supplemental)");
    private final DispatchStore store;
    private final InventoryStore inventory;

    public ApiHandler() {
        this(DynamoDbClient.create(), System.getenv("PICKUP_TABLE"));
    }

    ApiHandler(DynamoDbClient db, String table) {
        this.store = new DispatchStore(db, table);
        this.inventory = new InventoryStore(db, table);
    }

    ApiHandler(DispatchStore store) {
        this.store = store;
        this.inventory = null;
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent event, Context context) {
        try {
            return handle(event.getRequestContext().getHttp().getMethod(), event.getRawPath(), event.getHeaders(), event.getBody());
        } catch (RuntimeException failure) {
            String message = "Dispatch operation failed: " + failure.getClass().getSimpleName();
            if (context != null) context.getLogger().log(message);
            else System.err.println(message + " " + failure.getMessage());
            return json(503, Map.of("message", "Dispatch storage is unavailable. Retry or reload the pickup."));
        }
    }

    private APIGatewayV2HTTPResponse handle(String method, String path, Map<String, String> headers, String body) {
        if (path.startsWith("/inventory")) return handleInventory(method, path, headers, body);
        if (method.equals("POST") && path.equals("/pickups")) return create(body);
        var route = ROUTE.matcher(path);
        if (!route.matches()) return error(404, "Pickup route not found.");
        String id = route.group(1);
        String action = route.group(2);
        if (action == null && method.equals("GET")) {
            var pickup = store.get(id);
            return pickup == null ? error(404, "Pickup not found or expired.") : json(200, pickup);
        }
        if (action == null || !method.equals("POST")) return error(405, "Method not allowed.");
        String authorization = headers == null ? "" : headers.entrySet().stream()
            .filter(header -> header.getKey().equalsIgnoreCase("authorization"))
            .map(Map.Entry::getValue).findFirst().orElse("");
        var token = TOKEN.matcher(authorization);
        if (!token.matches()) return error(401, "A volunteer demo credential is required.");
        String volunteer;
        try {
            volunteer = body == null || body.length() > 256 ? "" : JSON.readTree(body).path("volunteer").asText();
        } catch (JsonProcessingException | NullPointerException failure) {
            return error(400, "Invalid request JSON.");
        }
        boolean coordinator = action.equals("raise") || action.equals("split");
        if (coordinator ? !volunteer.equals("dispatch") : DispatchStore.proofField(id, volunteer) == null) {
            return error(400, "Use the fictional actor assigned to this action.");
        }
        boolean deliver = action.equals("deliver");
        boolean original = deliver || action.equals("claim");
        var outcome = original ? store.transition(id, volunteer, token.group(1), deliver)
                               : store.expand(id, volunteer, token.group(1), action);
        return switch (outcome.http()) {
            case 200 -> json(200, outcome.pickup());
            case 403 -> error(403, "This volunteer cannot perform the action on this pickup.");
            case 404 -> error(404, "Pickup not found or expired.");
            case 409 -> json(409, Map.of("pickup", outcome.pickup(), "message", !original ? "The scenario changed or the action is no longer available. Reload and check its status."
                : deliver ? "Pickup is no longer awaiting delivery." : "Pickup is no longer open for claims."));
            default -> throw new IllegalStateException("Unexpected transition status");
        };
    }

    private APIGatewayV2HTTPResponse handleInventory(String method, String path, Map<String, String> headers, String body) {
        if (inventory == null) return error(503, "Inventory storage is unavailable.");
        if (method.equals("POST") && path.equals("/inventory")) {
            if (body == null || body.isBlank()) return json(201, inventory.createBoard());
            try {
                JsonNode fields = JSON.readTree(body);
                String nameA = fields.path("volunteerA").isTextual() ? fields.path("volunteerA").asText().strip() : "";
                String nameB = fields.path("volunteerB").isTextual() ? fields.path("volunteerB").asText().strip() : "";
                if (!nameA.isEmpty() && !nameB.isEmpty()) {
                    if (nameA.length() > 40 || nameB.length() > 40) return error(400, "Volunteer names must be 40 characters or fewer.");
                    if (nameA.equalsIgnoreCase(nameB)) return error(400, "Use two different volunteer names.");
                    return json(201, inventory.createBoard(nameA, nameB));
                }
            } catch (JsonProcessingException failure) {
                return error(400, "Invalid request JSON.");
            }
            return json(201, inventory.createBoard());
        }
        var boardMatch = INV_BOARD.matcher(path);
        if (boardMatch.matches()) {
            if (!method.equals("GET")) return error(405, "Method not allowed.");
            var board = inventory.getBoard(boardMatch.group(1));
            return board == null ? error(404, "Inventory board not found or expired.") : json(200, board);
        }
        String authorization = headers == null ? "" : headers.entrySet().stream()
            .filter(header -> header.getKey().equalsIgnoreCase("authorization"))
            .map(Map.Entry::getValue).findFirst().orElse("");
        var token = TOKEN.matcher(authorization);
        if (!token.matches()) return error(401, "A demo credential is required.");
        JsonNode jsonBody;
        try {
            jsonBody = body == null || body.isBlank() ? JSON.createObjectNode() : JSON.readTree(body);
        } catch (JsonProcessingException failure) {
            return error(400, "Invalid request JSON.");
        }
        String actor = jsonBody.path("volunteer").asText("");
        var createPk = INV_PICKUPS.matcher(path);
        if (createPk.matches()) {
            if (!method.equals("POST")) return error(405, "Method not allowed.");
            var out = inventory.createPickup(
                createPk.group(1), actor, token.group(1),
                jsonBody.path("collectionPointId").asText(""),
                jsonBody.path("shelterId").asText(""),
                jsonBody.path("blankets").asInt(-1),
                jsonBody.path("jackets").asInt(-1)
            );
            return json(out.http(), out.body());
        }
        var pkAction = INV_PICKUP_ACTION.matcher(path);
        if (pkAction.matches()) {
            if (!method.equals("POST")) return error(405, "Method not allowed.");
            var out = pkAction.group(3).equals("claim")
                ? inventory.claimPickup(pkAction.group(1), pkAction.group(2), actor, token.group(1))
                : inventory.deliverPickup(pkAction.group(1), pkAction.group(2), actor, token.group(1));
            return json(out.http(), out.body());
        }
        var shAction = INV_SHELTER_ACTION.matcher(path);
        if (shAction.matches()) {
            if (!method.equals("POST")) return error(405, "Method not allowed.");
            var out = shAction.group(3).equals("target")
                ? inventory.updateShelterTarget(
                    shAction.group(1), shAction.group(2), actor, token.group(1),
                    jsonBody.path("blankets").asInt(-1),
                    jsonBody.path("jackets").asInt(-1)
                )
                : inventory.createSupplemental(
                    shAction.group(1), shAction.group(2), actor, token.group(1),
                    jsonBody.path("collectionPointId").asText("")
                );
            return json(out.http(), out.body());
        }
        return error(404, "Inventory route not found.");
    }

    private APIGatewayV2HTTPResponse create(String body) {
        if (body == null || body.isBlank()) return json(201, store.create(null));
        if (body.length() > 2048) return error(400, "Scenario details are too long.");
        DispatchStore.Scenario scenario;
        try {
            JsonNode fields = JSON.readTree(body);
            if (fields == null || !fields.isObject() || fields.size() != 4) {
                return error(400, "Enter a shelter, pickup location, and two volunteer names.");
            }
            String shelter = field(fields, "shelter", "Shelter", 80);
            String pickupSite = field(fields, "pickupSite", "Pickup location", 80);
            String a = field(fields, "volunteerA", "Volunteer A", 40);
            String b = field(fields, "volunteerB", "Volunteer B", 40);
            if (a.toLowerCase(Locale.ROOT).equals(b.toLowerCase(Locale.ROOT))) {
                return error(400, "Use two different volunteer names.");
            }
            scenario = new DispatchStore.Scenario(shelter, pickupSite, a, b);
        } catch (JsonProcessingException failure) {
            return error(400, "Invalid request JSON.");
        } catch (IllegalArgumentException failure) {
            return error(400, failure.getMessage());
        }
        return json(201, store.create(scenario));
    }

    private static String field(JsonNode fields, String key, String label, int limit) {
        JsonNode raw = fields.path(key);
        String value = raw.isTextual() ? raw.textValue().strip().replaceAll(" +", " ") : "";
        if (value.isBlank() || value.length() > limit || value.codePoints().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException(label + " must be 1–" + limit + " characters on one line.");
        }
        return value;
    }

    private static APIGatewayV2HTTPResponse error(int status, String message) {
        return json(status, Map.of("message", message));
    }

    private static APIGatewayV2HTTPResponse json(int status, Object body) {
        try {
            return APIGatewayV2HTTPResponse.builder().withStatusCode(status)
                .withHeaders(Map.of("content-type", "application/json", "cache-control", "no-store"))
                .withBody(JSON.writeValueAsString(body)).build();
        } catch (JsonProcessingException failure) {
            throw new IllegalStateException(failure);
        }
    }
}
