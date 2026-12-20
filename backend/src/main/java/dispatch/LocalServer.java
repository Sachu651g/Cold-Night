package dispatch;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.Executors;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.ResourceInUseException;

public final class LocalServer {
    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "8080"));
        String table = "ColdNightDispatchLocal";
        var db = DynamoDbClient.builder().region(Region.AP_SOUTH_1)
            .endpointOverride(URI.create(System.getenv().getOrDefault("DYNAMODB_LOCAL_URL", "http://127.0.0.1:8000")))
            .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("local", "local")))
            .build();
        try {
            db.createTable(request -> request.tableName(table).billingMode("PAY_PER_REQUEST")
                .attributeDefinitions(item -> item.attributeName("id").attributeType("S"))
                .keySchema(item -> item.attributeName("id").keyType("HASH")));
        } catch (ResourceInUseException existing) {
            // A developer can keep the same local table across API restarts.
        }

        var handler = new ApiHandler(new DispatchStore(db, table));
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        String uiRoot = System.getenv("COLDNIGHT_UI_ROOT");
        if (uiRoot == null || uiRoot.isBlank()) {
            server.createContext("/", exchange -> forward(exchange, handler, exchange.getRequestURI().getPath()));
        } else {
            Path ui = Path.of(uiRoot).toRealPath();
            if (!Files.isRegularFile(ui.resolve("index.html"))) throw new IOException("Missing compiled index.html under COLDNIGHT_UI_ROOT");
            server.createContext("/api/", exchange -> forward(exchange, handler, exchange.getRequestURI().getPath().substring(4)));
            server.createContext("/", exchange -> serveUi(exchange, ui));
        }
        server.start();
        System.out.println("ColdNight " + (uiRoot == null || uiRoot.isBlank() ? "local API" : "instance app")
            + ": http://127.0.0.1:" + port + " (Java + DynamoDB Local)");
    }

    private static void forward(HttpExchange exchange, ApiHandler handler, String apiPath) throws IOException {
        try (exchange) {
            var http = new APIGatewayV2HTTPEvent.RequestContext.Http();
            http.setMethod(exchange.getRequestMethod());
            var context = new APIGatewayV2HTTPEvent.RequestContext();
            context.setHttp(http);
            var event = new APIGatewayV2HTTPEvent();
            event.setRequestContext(context);
            event.setRawPath(apiPath);
            String authorization = exchange.getRequestHeaders().getFirst("Authorization");
            if (authorization != null) event.setHeaders(Map.of("authorization", authorization));
            event.setBody(new String(exchange.getRequestBody().readNBytes(2049), StandardCharsets.UTF_8));
            var response = handler.handleRequest(event, null);
            response.getHeaders().forEach(exchange.getResponseHeaders()::set);
            byte[] body = response.getBody().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(response.getStatusCode(), body.length);
            exchange.getResponseBody().write(body);
        }
    }
    private static void serveUi(HttpExchange exchange, Path ui) throws IOException {
        try (exchange) {
            boolean head = exchange.getRequestMethod().equals("HEAD");
            if (!head && !exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET, HEAD");
                exchange.sendResponseHeaders(405, -1);
                return;
            }
            String path = exchange.getRequestURI().getPath();
            boolean index = path.equals("/") || path.equals("/index.html");
            Path file;
            String type;
            if (index) {
                file = ui.resolve("index.html");
                type = "text/html; charset=utf-8";
            } else if (path.matches("/assets/[A-Za-z0-9_-]+\\.(js|css)")) {
                file = ui.resolve(path.substring(1));
                type = path.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8";
            } else {
                exchange.sendResponseHeaders(404, -1);
                return;
            }
            if (!Files.isRegularFile(file)) {
                exchange.sendResponseHeaders(404, -1);
                return;
            }
            Path real = file.toRealPath();
            if (!real.startsWith(ui)) {
                exchange.sendResponseHeaders(404, -1);
                return;
            }
            var headers = exchange.getResponseHeaders();
            headers.set("Content-Type", type);
            headers.set("Cache-Control", index ? "no-store" : "public, max-age=31536000, immutable");
            headers.set("X-Content-Type-Options", "nosniff");
            headers.set("Referrer-Policy", "no-referrer");
            if (index) headers.set("Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
            exchange.sendResponseHeaders(200, head ? -1 : Files.size(real));
            if (!head) Files.copy(real, exchange.getResponseBody());
        }
    }
}
