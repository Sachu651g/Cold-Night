package dispatch;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.CancellationReason;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.Put;
import software.amazon.awssdk.services.dynamodb.model.ReturnValue;
import software.amazon.awssdk.services.dynamodb.model.ReturnValuesOnConditionCheckFailure;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItem;
import software.amazon.awssdk.services.dynamodb.model.TransactionCanceledException;
import software.amazon.awssdk.services.dynamodb.model.Update;

/**
 * Multi-item inventory board (blankets + jackets) stored in the same DynamoDB table.
 * Claims reserve BOTH item quantities and assign ownership inside ONE atomic TransactWriteItems.
 * Deliveries never subtract stock a second time.
 */
final class InventoryStore {
    record Volunteer(String id, String name, String token) {}
    record Actor(String id, String name) {}
    record CollectionPoint(String id, String name, int blankets, int jackets) {}
    record ShelterView(String id, String name,
                       int requestedBlankets, int assignedBlankets, int deliveredBlankets,
                       int stillNeededBlankets, int surplusBlankets,
                       int requestedJackets, int assignedJackets, int deliveredJackets,
                       int stillNeededJackets, int surplusJackets,
                       int targetVersion, int supplementalVersion) {}
    record PickupView(String id, String collectionPointId, String shelterId,
                      int blankets, int jackets, String status, String owner,
                      boolean supplemental, int targetVersion,
                      String openedAt, String claimedAt, String deliveredAt) {}
    record BoardView(String id, List<CollectionPoint> collectionPoints,
                     List<ShelterView> shelters, List<PickupView> pickups,
                     List<Actor> volunteers) {}
    record CreatedBoard(BoardView board, List<Volunteer> volunteers, Volunteer coordinator) {}
    record Outcome(int http, Object body) {}

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final List<CollectionPoint> DEFAULT_POINTS = List.of(
        new CollectionPoint("cp-north", "North Campus Desk", 24, 12),
        new CollectionPoint("cp-library", "Library Loading Bay", 18, 14),
        new CollectionPoint("cp-gym", "East Gym Annex", 16, 10)
    );
    private static final List<ShelterSeed> DEFAULT_SHELTERS = List.of(
        new ShelterSeed("sh-hearth", "Hearth House Shelter", 16, 8),
        new ShelterSeed("sh-maple", "Maple Commons Shelter", 12, 6)
    );
    private record ShelterSeed(String id, String name, int blankets, int jackets) {}

    private final DynamoDbClient db;
    private final String table;

    InventoryStore(DynamoDbClient db, String table) {
        this.db = db;
        this.table = table;
    }

    CreatedBoard createBoard() {
        return createBoard(null, null);
    }

    CreatedBoard createBoard(String customNameA, String customNameB) {
        String boardId = UUID.randomUUID().toString();
        Instant now = Instant.now();
        long expiresAt = now.plus(1, ChronoUnit.DAYS).getEpochSecond();

        String nameA = (customNameA == null || customNameA.isBlank()) ? "Asha Rao" : customNameA.strip();
        String nameB = (customNameB == null || customNameB.isBlank()) ? "Kabir Sen" : customNameB.strip();

        Volunteer a = new Volunteer("asha", nameA, token());
        Volunteer b = new Volunteer("kabir", nameB, token());
        Volunteer coordinator = new Volunteer("dispatch", "Demo coordinator", token());

        List<TransactWriteItem> tx = new ArrayList<>();
        Map<String, AttributeValue> boardItem = new HashMap<>(Map.of(
            "id", s(boardKey(boardId)),
            "kind", s("INV_BOARD"),
            "boardId", s(boardId),
            "createdAt", s(now.toString()),
            "expiresAt", n(expiresAt),
            "proofA", s(hash(a.token())),
            "proofB", s(hash(b.token())),
            "proofCoordinator", s(hash(coordinator.token()))
        ));
        boardItem.put("nameA", s(nameA));
        boardItem.put("nameB", s(nameB));
        boardItem.put("cpIds", AttributeValue.fromSs(DEFAULT_POINTS.stream().map(CollectionPoint::id).toList()));
        boardItem.put("shIds", AttributeValue.fromSs(DEFAULT_SHELTERS.stream().map(ShelterSeed::id).toList()));
        boardItem.put("pickupIds", AttributeValue.fromL(List.of()));
        tx.add(TransactWriteItem.builder().put(Put.builder()
            .tableName(table).item(boardItem).conditionExpression("attribute_not_exists(id)").build()).build());

        for (CollectionPoint cp : DEFAULT_POINTS) {
            Map<String, AttributeValue> cpItem = Map.of(
                "id", s(cpKey(boardId, cp.id())),
                "kind", s("INV_CP"),
                "cpId", s(cp.id()),
                "name", s(cp.name()),
                "blankets", n(cp.blankets()),
                "jackets", n(cp.jackets()),
                "expiresAt", n(expiresAt)
            );
            tx.add(TransactWriteItem.builder().put(Put.builder()
                .tableName(table).item(cpItem).conditionExpression("attribute_not_exists(id)").build()).build());
        }

        for (ShelterSeed sh : DEFAULT_SHELTERS) {
            Map<String, AttributeValue> shItem = Map.of(
                "id", s(shKey(boardId, sh.id())),
                "kind", s("INV_SH"),
                "shId", s(sh.id()),
                "name", s(sh.name()),
                "requestedBlankets", n(sh.blankets()),
                "requestedJackets", n(sh.jackets()),
                "targetVersion", n(1),
                "supplementalVersion", n(0),
                "expiresAt", n(expiresAt)
            );
            tx.add(TransactWriteItem.builder().put(Put.builder()
                .tableName(table).item(shItem).conditionExpression("attribute_not_exists(id)").build()).build());
        }

        db.transactWriteItems(r -> r.transactItems(tx));
        return new CreatedBoard(getBoard(boardId), List.of(a, b), coordinator);
    }

    BoardView getBoard(String boardId) {
        var root = db.getItem(r -> r.tableName(table).key(Map.of("id", s(boardKey(boardId)))).consistentRead(true)).item();
        if (!active(root)) return null;

        List<CollectionPoint> points = new ArrayList<>();
        for (CollectionPoint seed : DEFAULT_POINTS) {
            var item = db.getItem(r -> r.tableName(table).key(Map.of("id", s(cpKey(boardId, seed.id())))).consistentRead(true)).item();
            if (!item.isEmpty()) {
                points.add(new CollectionPoint(text(item, "cpId"), text(item, "name"), num(item, "blankets"), num(item, "jackets")));
            }
        }

        List<PickupView> pickups = new ArrayList<>();
        var idList = root.get("pickupIds");
        if (idList != null && idList.hasL()) {
            for (AttributeValue val : idList.l()) {
                var p = db.getItem(r -> r.tableName(table).key(Map.of("id", s(pkKey(boardId, val.s())))).consistentRead(true)).item();
                if (!p.isEmpty()) pickups.add(toPickup(p));
            }
        }
        pickups.sort(Comparator.comparing(PickupView::openedAt));

        List<ShelterView> shelters = new ArrayList<>();
        for (ShelterSeed seed : DEFAULT_SHELTERS) {
            var sh = db.getItem(r -> r.tableName(table).key(Map.of("id", s(shKey(boardId, seed.id())))).consistentRead(true)).item();
            if (sh.isEmpty()) continue;
            String shId = text(sh, "shId");
            int reqB = num(sh, "requestedBlankets");
            int reqJ = num(sh, "requestedJackets");
            int asgB = 0, delB = 0, asgJ = 0, delJ = 0;
            for (PickupView p : pickups) {
                if (!p.shelterId().equals(shId)) continue;
                if (p.status().equals("CLAIMED") || p.status().equals("DELIVERED")) {
                    asgB += p.blankets();
                    asgJ += p.jackets();
                }
                if (p.status().equals("DELIVERED")) {
                    delB += p.blankets();
                    delJ += p.jackets();
                }
            }
            shelters.add(new ShelterView(
                shId, text(sh, "name"),
                reqB, asgB, delB, Math.max(0, reqB - asgB), Math.max(0, asgB - reqB),
                reqJ, asgJ, delJ, Math.max(0, reqJ - asgJ), Math.max(0, asgJ - reqJ),
                num(sh, "targetVersion"), num(sh, "supplementalVersion")
            ));
        }

        String nameA = text(root, "nameA") != null ? text(root, "nameA") : "Asha Rao";
        String nameB = text(root, "nameB") != null ? text(root, "nameB") : "Kabir Sen";
        return new BoardView(boardId, points, shelters, pickups,
            List.of(new Actor("asha", nameA), new Actor("kabir", nameB)));
    }

    Outcome createPickup(String boardId, String actor, String token,
                         String cpId, String shId, int blankets, int jackets) {
        if (!"dispatch".equals(actor)) return new Outcome(403, msg("Coordinator credential required."));
        if (blankets < 0 || jackets < 0 || blankets > 200 || jackets > 200 || (blankets + jackets) <= 0) {
            return new Outcome(400, msg("Enter non-negative blanket/jacket quantities (at least 1 item total, max 200 each)."));
        }
        var root = db.getItem(r -> r.tableName(table).key(Map.of("id", s(boardKey(boardId)))).consistentRead(true)).item();
        if (!active(root)) return new Outcome(404, msg("Inventory board not found or expired."));
        if (!hash(token).equals(text(root, "proofCoordinator"))) return new Outcome(403, msg("Invalid coordinator credential."));
        if (DEFAULT_POINTS.stream().noneMatch(p -> p.id().equals(cpId))) return new Outcome(400, msg("Unknown collection point."));
        if (DEFAULT_SHELTERS.stream().noneMatch(s -> s.id().equals(shId))) return new Outcome(400, msg("Unknown shelter."));

        String pickupId = UUID.randomUUID().toString();
        Instant now = Instant.now();
        long expiresAt = Long.parseLong(root.get("expiresAt").n());
        Map<String, AttributeValue> pkItem = Map.ofEntries(
            Map.entry("id", s(pkKey(boardId, pickupId))),
            Map.entry("kind", s("INV_PK")),
            Map.entry("pickupId", s(pickupId)),
            Map.entry("boardId", s(boardId)),
            Map.entry("collectionPointId", s(cpId)),
            Map.entry("shelterId", s(shId)),
            Map.entry("blankets", n(blankets)),
            Map.entry("jackets", n(jackets)),
            Map.entry("status", s("OPEN")),
            Map.entry("supplemental", AttributeValue.fromBool(false)),
            Map.entry("targetVersion", n(0)),
            Map.entry("openedAt", s(now.toString())),
            Map.entry("expiresAt", n(expiresAt))
        );

        db.transactWriteItems(r -> r.transactItems(
            TransactWriteItem.builder().put(Put.builder()
                .tableName(table).item(pkItem).conditionExpression("attribute_not_exists(id)").build()).build(),
            TransactWriteItem.builder().update(Update.builder()
                .tableName(table).key(Map.of("id", s(boardKey(boardId))))
                .updateExpression("SET pickupIds = list_append(pickupIds, :newId)")
                .conditionExpression("expiresAt > :now")
                .expressionAttributeValues(Map.of(
                    ":newId", AttributeValue.fromL(List.of(s(pickupId))),
                    ":now", n(now.getEpochSecond())
                )).build()).build()
        ));
        return new Outcome(201, Map.of("pickup", toPickup(pkItem), "board", getBoard(boardId)));
    }

    /**
     * Atomic claim: reserves BOTH blanket and jacket counts from the collection point
     * AND records the pickup owner inside ONE DynamoDB TransactWriteItems call.
     */
    Outcome claimPickup(String boardId, String pickupId, String actor, String token) {
        var root = db.getItem(r -> r.tableName(table).key(Map.of("id", s(boardKey(boardId)))).consistentRead(true)).item();
        if (!active(root)) return new Outcome(404, msg("Inventory board not found or expired."));
        if (!validVolunteer(root, actor, token)) return new Outcome(403, msg("Invalid volunteer credential."));

        var pk = db.getItem(r -> r.tableName(table).key(Map.of("id", s(pkKey(boardId, pickupId)))).consistentRead(true)).item();
        if (!active(pk)) return new Outcome(404, msg("Pickup not found or expired."));

        String cpId = text(pk, "collectionPointId");
        int b = num(pk, "blankets");
        int j = num(pk, "jackets");
        Instant now = Instant.now();

        try {
            db.transactWriteItems(r -> r.transactItems(
                TransactWriteItem.builder().update(Update.builder()
                    .tableName(table).key(Map.of("id", s(pkKey(boardId, pickupId))))
                    .updateExpression("SET #status = :claimed, #owner = :actor, claimedAt = :time")
                    .conditionExpression("#status = :open AND expiresAt > :now")
                    .expressionAttributeNames(Map.of("#status", "status", "#owner", "owner"))
                    .expressionAttributeValues(Map.of(
                        ":open", s("OPEN"), ":claimed", s("CLAIMED"),
                        ":actor", s(actor), ":time", s(now.toString()),
                        ":now", n(now.getEpochSecond())
                    )).build()).build(),
                TransactWriteItem.builder().update(Update.builder()
                    .tableName(table).key(Map.of("id", s(cpKey(boardId, cpId))))
                    .updateExpression("SET blankets = blankets - :b, jackets = jackets - :j")
                    .conditionExpression("blankets >= :b AND jackets >= :j AND expiresAt > :now")
                    .expressionAttributeValues(Map.of(
                        ":b", n(b), ":j", n(j), ":now", n(now.getEpochSecond())
                    )).build()).build()
            ));
            return new Outcome(200, getBoard(boardId));
        } catch (TransactionCanceledException failure) {
            List<CancellationReason> reasons = failure.cancellationReasons();
            boolean pickupConflict = reasons.size() > 0 && "ConditionalCheckFailed".equals(reasons.get(0).code());
            boolean stockShort = reasons.size() > 1 && "ConditionalCheckFailed".equals(reasons.get(1).code());
            String detail = pickupConflict
                ? "Pickup is already claimed."
                : stockShort
                    ? "Insufficient collection stock for blankets or jackets. Neither count nor owner changed."
                    : "Claim could not complete atomically. Reload and check stock.";
            return new Outcome(409, Map.of("message", detail, "board", getBoard(boardId)));
        }
    }

    /**
     * Winner-only delivery. NEVER subtracts stock a second time.
     */
    Outcome deliverPickup(String boardId, String pickupId, String actor, String token) {
        var root = db.getItem(r -> r.tableName(table).key(Map.of("id", s(boardKey(boardId)))).consistentRead(true)).item();
        if (!active(root)) return new Outcome(404, msg("Inventory board not found or expired."));
        if (!validVolunteer(root, actor, token)) return new Outcome(403, msg("Invalid volunteer credential."));

        Instant now = Instant.now();
        try {
            db.updateItem(r -> r.tableName(table).key(Map.of("id", s(pkKey(boardId, pickupId))))
                .updateExpression("SET #status = :delivered, deliveredAt = :time")
                .conditionExpression("#status = :claimed AND #owner = :actor AND expiresAt > :now")
                .expressionAttributeNames(Map.of("#status", "status", "#owner", "owner"))
                .expressionAttributeValues(Map.of(
                    ":claimed", s("CLAIMED"), ":delivered", s("DELIVERED"),
                    ":actor", s(actor), ":time", s(now.toString()),
                    ":now", n(now.getEpochSecond())
                ))
                .returnValues(ReturnValue.ALL_NEW)
                .returnValuesOnConditionCheckFailure(ReturnValuesOnConditionCheckFailure.ALL_OLD));
            return new Outcome(200, getBoard(boardId));
        } catch (ConditionalCheckFailedException failure) {
            var item = failure.item();
            if (!active(item)) return new Outcome(404, msg("Pickup not found or expired."));
            if (text(item, "owner") != null && !actor.equals(text(item, "owner"))) {
                return new Outcome(403, msg("Only the volunteer who claimed this pickup can mark it delivered."));
            }
            return new Outcome(409, Map.of("message", "Pickup is not awaiting delivery.", "board", getBoard(boardId)));
        }
    }

    /**
     * Mid-route target edit. Preserves all claimed/delivered pickups. Never cancels or returns stock.
     */
    Outcome updateShelterTarget(String boardId, String shId, String actor, String token, int blankets, int jackets) {
        if (!"dispatch".equals(actor)) return new Outcome(403, msg("Coordinator credential required."));
        if (blankets < 0 || jackets < 0 || blankets > 500 || jackets > 500) {
            return new Outcome(400, msg("Target quantities must be between 0 and 500."));
        }
        var root = db.getItem(r -> r.tableName(table).key(Map.of("id", s(boardKey(boardId)))).consistentRead(true)).item();
        if (!active(root)) return new Outcome(404, msg("Inventory board not found or expired."));
        if (!hash(token).equals(text(root, "proofCoordinator"))) return new Outcome(403, msg("Invalid coordinator credential."));

        try {
            db.updateItem(r -> r.tableName(table).key(Map.of("id", s(shKey(boardId, shId))))
                .updateExpression("SET requestedBlankets = :b, requestedJackets = :j, targetVersion = targetVersion + :one")
                .conditionExpression("attribute_exists(id) AND expiresAt > :now")
                .expressionAttributeValues(Map.of(
                    ":b", n(blankets), ":j", n(jackets), ":one", n(1),
                    ":now", n(Instant.now().getEpochSecond())
                )));
            return new Outcome(200, getBoard(boardId));
        } catch (ConditionalCheckFailedException failure) {
            return new Outcome(404, msg("Shelter not found."));
        }
    }

    /**
     * Creates ONE supplemental pickup covering only the missing shortfall for the current targetVersion.
     * Conditional guard on supplementalVersion prevents duplicate creation on repeated clicks.
     */
    Outcome createSupplemental(String boardId, String shId, String actor, String token, String cpId) {
        if (!"dispatch".equals(actor)) return new Outcome(403, msg("Coordinator credential required."));
        if (DEFAULT_POINTS.stream().noneMatch(p -> p.id().equals(cpId))) return new Outcome(400, msg("Unknown collection point."));

        var root = db.getItem(r -> r.tableName(table).key(Map.of("id", s(boardKey(boardId)))).consistentRead(true)).item();
        if (!active(root)) return new Outcome(404, msg("Inventory board not found or expired."));
        if (!hash(token).equals(text(root, "proofCoordinator"))) return new Outcome(403, msg("Invalid coordinator credential."));

        BoardView board = getBoard(boardId);
        ShelterView shelter = board.shelters().stream().filter(sh -> sh.id().equals(shId)).findFirst().orElse(null);
        if (shelter == null) return new Outcome(404, msg("Shelter not found."));

        int needB = shelter.stillNeededBlankets();
        int needJ = shelter.stillNeededJackets();
        if (needB == 0 && needJ == 0) {
            return new Outcome(409, Map.of("message", "No shortfall remains for this shelter.", "board", board));
        }
        if (shelter.supplementalVersion() >= shelter.targetVersion()) {
            return new Outcome(409, Map.of("message", "Supplemental pickup already created for this target update.", "board", board));
        }

        String pickupId = UUID.randomUUID().toString();
        Instant now = Instant.now();
        long expiresAt = Long.parseLong(root.get("expiresAt").n());
        Map<String, AttributeValue> pkItem = Map.ofEntries(
            Map.entry("id", s(pkKey(boardId, pickupId))),
            Map.entry("kind", s("INV_PK")),
            Map.entry("pickupId", s(pickupId)),
            Map.entry("boardId", s(boardId)),
            Map.entry("collectionPointId", s(cpId)),
            Map.entry("shelterId", s(shId)),
            Map.entry("blankets", n(needB)),
            Map.entry("jackets", n(needJ)),
            Map.entry("status", s("OPEN")),
            Map.entry("supplemental", AttributeValue.fromBool(true)),
            Map.entry("targetVersion", n(shelter.targetVersion())),
            Map.entry("openedAt", s(now.toString())),
            Map.entry("expiresAt", n(expiresAt))
        );

        try {
            db.transactWriteItems(r -> r.transactItems(
                TransactWriteItem.builder().update(Update.builder()
                    .tableName(table).key(Map.of("id", s(shKey(boardId, shId))))
                    .updateExpression("SET supplementalVersion = :tv")
                    .conditionExpression("targetVersion = :tv AND supplementalVersion < :tv AND expiresAt > :now")
                    .expressionAttributeValues(Map.of(
                        ":tv", n(shelter.targetVersion()),
                        ":now", n(now.getEpochSecond())
                    )).build()).build(),
                TransactWriteItem.builder().put(Put.builder()
                    .tableName(table).item(pkItem).conditionExpression("attribute_not_exists(id)").build()).build(),
                TransactWriteItem.builder().update(Update.builder()
                    .tableName(table).key(Map.of("id", s(boardKey(boardId))))
                    .updateExpression("SET pickupIds = list_append(pickupIds, :newId)")
                    .expressionAttributeValues(Map.of(":newId", AttributeValue.fromL(List.of(s(pickupId)))))
                    .build()).build()
            ));
            return new Outcome(201, Map.of("pickup", toPickup(pkItem), "board", getBoard(boardId)));
        } catch (TransactionCanceledException failure) {
            return new Outcome(409, Map.of("message", "Supplemental pickup already created for this target update.", "board", getBoard(boardId)));
        }
    }

    private static boolean validVolunteer(Map<String, AttributeValue> root, String actor, String token) {
        String proof = hash(token);
        if ("asha".equals(actor)) return proof.equals(text(root, "proofA"));
        if ("kabir".equals(actor)) return proof.equals(text(root, "proofB"));
        return false;
    }

    private static PickupView toPickup(Map<String, AttributeValue> p) {
        var sup = p.get("supplemental");
        return new PickupView(
            text(p, "pickupId"), text(p, "collectionPointId"), text(p, "shelterId"),
            num(p, "blankets"), num(p, "jackets"), text(p, "status"), text(p, "owner"),
            sup != null && Boolean.TRUE.equals(sup.bool()), num(p, "targetVersion"),
            text(p, "openedAt"), text(p, "claimedAt"), text(p, "deliveredAt")
        );
    }

    private static Map<String, Object> msg(String message) { return Map.of("message", message); }
    private static String boardKey(String id) { return "inv:" + id; }
    private static String cpKey(String boardId, String cpId) { return "inv:" + boardId + ":cp:" + cpId; }
    private static String shKey(String boardId, String shId) { return "inv:" + boardId + ":sh:" + shId; }
    private static String pkKey(String boardId, String pkId) { return "inv:" + boardId + ":pk:" + pkId; }
    private static boolean active(Map<String, AttributeValue> item) {
        return !item.isEmpty() && item.containsKey("expiresAt")
            && Long.parseLong(item.get("expiresAt").n()) > Instant.now().getEpochSecond();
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
    private static int num(Map<String, AttributeValue> item, String field) {
        var value = item.get(field);
        return value == null || value.n() == null ? 0 : Integer.parseInt(value.n());
    }
}
