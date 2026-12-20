package dispatch;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.ReturnValue;
import software.amazon.awssdk.services.dynamodb.model.ReturnValuesOnConditionCheckFailure;

final class DispatchStore {
    record Volunteer(String id, String name, String token) {}
    record Sample(Pickup pickup, List<Volunteer> volunteers, Volunteer coordinator) {}
    record Scenario(String shelter, String pickupSite, String volunteerA, String volunteerB) {}
    record Actor(String id, String name) {}
    private static final Scenario DEFAULT = new Scenario("Hearth House Shelter",
        "North Campus · Residence collection desk", "Asha Rao", "Kabir Sen");
    record Pickup(String id, String shelter, String pickupSite, int blankets, String deadline,
                  String status, String owner, String openedAt, String claimedAt, String deliveredAt,
                  int requested, String demandRaisedAt, Extra extra, List<Actor> volunteers) {}
    record Extra(int blankets, String status, String owner, String openedAt, String claimedAt, String deliveredAt) {}
    record Outcome(int http, Pickup pickup) {}

    private static final SecureRandom RANDOM = new SecureRandom();
    private final DynamoDbClient db;
    private final String table;

    DispatchStore(DynamoDbClient db, String table) {
        this.db = db;
        this.table = table;
    }

    Sample create(Scenario custom) {
        String id = UUID.randomUUID().toString();
        Instant now = Instant.now();
        Scenario scenario = custom == null ? DEFAULT : custom;
        Volunteer a = new Volunteer(custom == null ? "asha" : "a-" + id, scenario.volunteerA(), token());
        Volunteer b = new Volunteer(custom == null ? "kabir" : "b-" + id, scenario.volunteerB(), token());
        Volunteer coordinator = new Volunteer("dispatch", "Demo coordinator", token());
        Map<String, AttributeValue> item = new HashMap<>(Map.of(
            "id", s(id), "status", s("OPEN"), "createdAt", s(now.toString()),
            "deadline", s(now.plus(6, ChronoUnit.HOURS).toString()),
            "deadlineEpoch", n(now.plus(6, ChronoUnit.HOURS).getEpochSecond()),
            "expiresAt", n(now.plus(1, ChronoUnit.DAYS).getEpochSecond()),
            "proofAsha", s(hash(a.token())), "proofKabir", s(hash(b.token()))
        ));
        item.put("proofCoordinator", s(hash(coordinator.token())));
        item.put("actorA", s(a.id()));
        item.put("actorB", s(b.id()));
        item.put("nameA", s(a.name()));
        item.put("nameB", s(b.name()));
        item.put("shelter", s(scenario.shelter()));
        item.put("pickupSite", s(scenario.pickupSite()));
        db.putItem(request -> request.tableName(table).item(item).conditionExpression("attribute_not_exists(id)"));
        return new Sample(visible(item), List.of(a, b), coordinator);
    }

    Pickup get(String id) {
        var item = db.getItem(request -> request.tableName(table).key(Map.of("id", s(id))).consistentRead(true)).item();
        return active(item) ? visible(item) : null;
    }

    Outcome transition(String id, String volunteer, String token, boolean deliver) {
        Instant now = Instant.now();
        String proof = hash(token);
        String proofAttribute = proofField(id, volunteer);
        String actorAttribute = actorField(proofAttribute);
        Map<String, String> names = Map.of("#status", "status", "#proof", proofAttribute,
            "#owner", "owner", "#actor", actorAttribute, "#time", deliver ? "deliveredAt" : "claimedAt");
        Map<String, AttributeValue> values = new HashMap<>(Map.of(
            ":prior", s(deliver ? "CLAIMED" : "OPEN"),
            ":next", s(deliver ? "DELIVERED" : "CLAIMED"),
            ":proof", s(proof), ":volunteer", s(volunteer),
            ":time", s(now.toString()), ":now", n(now.getEpochSecond())
        ));
        String condition = "#status = :prior AND #proof = :proof AND expiresAt > :now" + actorGuard(volunteer);
        String update = "SET #status = :next, #time = :time";
        if (deliver) {
            condition += " AND #owner = :volunteer";
        } else {
            condition += " AND deadlineEpoch > :now";
            update += ", #owner = :volunteer";
        }
        String conditionExpression = condition;
        String updateExpression = update;
        try {
            var item = db.updateItem(request -> request.tableName(table).key(Map.of("id", s(id)))
                .expressionAttributeNames(names).expressionAttributeValues(values)
                .conditionExpression(conditionExpression).updateExpression(updateExpression)
                .returnValues(ReturnValue.ALL_NEW)
                .returnValuesOnConditionCheckFailure(ReturnValuesOnConditionCheckFailure.ALL_OLD)).attributes();
            return new Outcome(200, visible(item));
        } catch (ConditionalCheckFailedException failure) {
            var item = failure.item();
            if (!active(item)) return new Outcome(404, null);
            if (!proof.equals(text(item, proofAttribute)) || !volunteer.equals(actorId(item, actorAttribute))) return new Outcome(403, null);
            if (deliver && text(item, "owner") != null && !volunteer.equals(text(item, "owner"))) {
                return new Outcome(403, null);
            }
            return new Outcome(409, visible(item));
        }
    }

    // One synthetic incident, fixed 24 -> 40 scenario. All writes are conditional in DynamoDB.
    Outcome expand(String id, String actor, String token, String action) {
        Instant now = Instant.now();
        boolean coordinator = action.equals("raise") || action.equals("split");
        String proofAttribute = coordinator ? "proofCoordinator" : proofField(id, actor);
        String actorAttribute = coordinator ? null : actorField(proofAttribute);
        String proof = hash(token);
        var names = new HashMap<>(Map.of("#proof", proofAttribute));
        var values = new HashMap<>(Map.of(":proof", s(proof), ":now", n(now.getEpochSecond()), ":time", s(now.toString())));
        String condition = "#proof = :proof AND expiresAt > :now";
        if (!coordinator) {
            names.put("#actor", actorAttribute);
            condition += actorGuard(actor).replace(":volunteer", ":actor");
        }
        String update;
        switch (action) {
            case "raise" -> {
                names.put("#status", "status");
                values.put(":open", s("OPEN"));
                values.put(":target", n(40));
                condition += " AND #status <> :open AND attribute_not_exists(requested) AND deadlineEpoch > :now";
                update = "SET requested = :target, demandRaisedAt = :time";
            }
            case "split" -> {
                condition += " AND attribute_exists(demandRaisedAt) AND attribute_not_exists(extraStatus) AND deadlineEpoch > :now";
                values.put(":open", s("OPEN"));
                update = "SET extraStatus = :open, extraOpenedAt = :time";
            }
            case "claim-extra" -> {
                names.put("#owner", "owner");
                values.put(":actor", s(actor));
                values.put(":open", s("OPEN"));
                values.put(":claimed", s("CLAIMED"));
                condition += " AND extraStatus = :open AND #owner <> :actor AND deadlineEpoch > :now";
                update = "SET extraStatus = :claimed, extraOwner = :actor, extraClaimedAt = :time";
            }
            case "deliver-extra" -> {
                values.put(":actor", s(actor));
                values.put(":claimed", s("CLAIMED"));
                values.put(":delivered", s("DELIVERED"));
                condition += " AND extraStatus = :claimed AND extraOwner = :actor";
                update = "SET extraStatus = :delivered, extraDeliveredAt = :time";
            }
            default -> throw new IllegalArgumentException("Unknown action");
        }
        String guard = condition;
        try {
            var item = db.updateItem(req -> req.tableName(table).key(Map.of("id", s(id)))
                .conditionExpression(guard).updateExpression(update)
                .expressionAttributeNames(names).expressionAttributeValues(values)
                .returnValues(ReturnValue.ALL_NEW)
                .returnValuesOnConditionCheckFailure(ReturnValuesOnConditionCheckFailure.ALL_OLD)).attributes();
            return new Outcome(200, visible(item));
        } catch (ConditionalCheckFailedException failure) {
            var item = failure.item();
            if (!active(item)) return new Outcome(404, null);
            if (!proof.equals(text(item, proofAttribute)) || (!coordinator && !actor.equals(actorId(item, actorAttribute)))) return new Outcome(403, null);
            if (action.equals("claim-extra") && actor.equals(text(item, "owner"))) return new Outcome(403, null);
            if (action.equals("deliver-extra") && text(item, "extraOwner") != null && !actor.equals(text(item, "extraOwner"))) return new Outcome(403, null);
            return new Outcome(409, visible(item));
        }
    }

    private static Pickup visible(Map<String, AttributeValue> item) {
        return new Pickup(text(item, "id"), textOr(item, "shelter", DEFAULT.shelter()), textOr(item, "pickupSite", DEFAULT.pickupSite()), 24,
            text(item, "deadline"), text(item, "status"), text(item, "owner"),
            text(item, "createdAt"), text(item, "claimedAt"), text(item, "deliveredAt"),
            item.containsKey("requested") ? Integer.parseInt(item.get("requested").n()) : 24, text(item, "demandRaisedAt"),
            item.containsKey("extraStatus") ? new Extra(16, text(item, "extraStatus"), text(item, "extraOwner"),
                text(item, "extraOpenedAt"), text(item, "extraClaimedAt"), text(item, "extraDeliveredAt")) : null,
            List.of(new Actor(actorId(item, "actorA"), textOr(item, "nameA", DEFAULT.volunteerA())),
                new Actor(actorId(item, "actorB"), textOr(item, "nameB", DEFAULT.volunteerB()))));
    }

    // The slot is scoped to the pickup. The conditional write checks both the saved slot ID and its credential.
    static String proofField(String id, String actor) {
        if (actor.equals("asha") || actor.equals("a-" + id)) return "proofAsha";
        if (actor.equals("kabir") || actor.equals("b-" + id)) return "proofKabir";
        return null;
    }

    private static String actorField(String proof) { return proof.equals("proofAsha") ? "actorA" : "actorB"; }

    private static String actorGuard(String actor) {
        return actor.equals("asha") || actor.equals("kabir")
            ? " AND (#actor = :volunteer OR attribute_not_exists(#actor))"
            : " AND #actor = :volunteer";
    }

    private static String actorId(Map<String, AttributeValue> item, String field) {
        return textOr(item, field, field.equals("actorA") ? "asha" : "kabir");
    }

    private static String textOr(Map<String, AttributeValue> item, String field, String fallback) {
        String result = text(item, field);
        return result == null ? fallback : result;
    }

    private static boolean active(Map<String, AttributeValue> item) {
        return !item.isEmpty() && Long.parseLong(item.get("expiresAt").n()) > Instant.now().getEpochSecond();
    }

    private static String token() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException(failure);
        }
    }

    private static AttributeValue s(String value) { return AttributeValue.fromS(value); }
    private static AttributeValue n(long value) { return AttributeValue.fromN(Long.toString(value)); }
    private static String text(Map<String, AttributeValue> item, String field) {
        var value = item.get(field);
        return value == null ? null : value.s();
    }
}
