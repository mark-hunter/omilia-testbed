package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import net.fhirfactory.harmonia.sim.information.EntityKey;

public final class RichMessageCatalogue {
    public static final String ACTIONS_KEY = "net.fhirfactory.harmonia.message_actions";
    private static final ObjectMapper JSON = new ObjectMapper();

    private RichMessageCatalogue() {
    }

    public static ObjectNode richMessage(String entityLabel, EntityKey entity, String acknowledgeId, String denyId) {
        ObjectNode content = JSON.createObjectNode();
        content.put("msgtype", "m.text");
        content.put("body", "E6.3 capability demonstration — " + entityLabel + ". Review current context before acting.");
        content.put("format", "org.matrix.custom.html");
        content.put("formatted_body", """
                <h1>E6.3 message capabilities</h1>
                <p><strong>%s</strong> is a demonstration record, not authoritative current state. <em>Check the live Iris context before acting.</em></p>
                <h2>Structured information</h2>
                <p>Paragraphs, <b>bold</b>, <i>italic</i>, <del>deleted text</del>, and a conventional <a href="https://matrix.org/">Matrix link</a>.</p>
                <ul><li>Unordered item</li><li><font color="#26734d">Supported text colour via Matrix font markup</font></li></ul>
                <ol><li>Ordered item one</li><li>Ordered item two</li></ol>
                <table><thead><tr><th>Field</th><th>Example</th></tr></thead><tbody><tr><td>Entity</td><td>%s</td></tr><tr><td>Status</td><td>Demonstration only</td></tr></tbody></table>
                <p><a href="https://matrix.to/#/%s">Conventional Matrix Room link</a></p>
                <p>Native HTML button and script are intentionally included as sanitizer probes: <button>Not an action</button><script>window.e63Probe = true;</script></p>
                <p>Use the small controls below for the actual module demonstration.</p>
                """.formatted(escape(entityLabel), escape(entity.instance()), escape("#room-infusion-pump:omilia.local")));
        ArrayNode actions = JSON.createArrayNode();
        actions.add(navigationAction(entity));
        actions.add(executeAction(acknowledgeId, "Acknowledge", "acknowledge"));
        actions.add(executeAction(denyId, "Silence alarm (denial demo)", "silence-alarm"));
        ObjectNode descriptor = content.putObject(ACTIONS_KEY);
        descriptor.put("version", 1);
        descriptor.set("actions", actions);
        return content;
    }

    public static ObjectNode expiredActionMessage(String entityLabel, String actionId) {
        ObjectNode content = JSON.createObjectNode();
        content.put("msgtype", "m.text");
        content.put("body", "Historical action demonstration — this acknowledgement is expired.");
        content.put("format", "org.matrix.custom.html");
        content.put("formatted_body", "<p><strong>Historical action</strong> for %s. This action was created expired; the message remains visible but cannot authorize execution.</p>".formatted(escape(entityLabel)));
        ObjectNode action = executeAction(actionId, "Try expired acknowledgement", "acknowledge");
        ObjectNode descriptor = content.putObject(ACTIONS_KEY);
        descriptor.put("version", 1);
        descriptor.set("actions", JSON.createArrayNode().add(action));
        return content;
    }

    public static ObjectNode iconMessage(String entityLabel, EntityKey entity, String acknowledgeId, String deniedId) {
        ObjectNode content = JSON.createObjectNode();
        content.put("msgtype", "m.text");
        content.put("body", "E6.4 inline icon demonstration — " + entityLabel + ".");
        content.put("format", "org.matrix.custom.html");
        content.put("formatted_body", "<p><strong>%s</strong> — locally supplied icons are presentation hints only.</p>".formatted(escape(entityLabel)));
        ArrayNode actions = JSON.createArrayNode();
        actions.add(navigationAction(entity).put("icon", "pop-out"));
        actions.add(executeAction(acknowledgeId, "Acknowledge", "acknowledge").put("icon", "check"));
        actions.add(executeAction(deniedId, "Silence alarm (denial demo)", "silence-alarm").put("icon", "warning"));
        ObjectNode descriptor = content.putObject(ACTIONS_KEY);
        descriptor.put("version", 2);
        descriptor.set("actions", actions);
        return content;
    }

    public static ObjectNode iconEdgeCaseMessage(EntityKey entity) {
        ObjectNode content = JSON.createObjectNode();
        content.put("msgtype", "m.text");
        content.put("body", "E6.4 newspaper icon external link demonstration.");
        content.put("format", "org.matrix.custom.html");
        content.put("formatted_body", "<p>Open the Sydney Morning Herald using the locally rendered newspaper icon.</p>");
        ArrayNode actions = JSON.createArrayNode();
        ObjectNode link = JSON.createObjectNode();
        link.put("id", java.util.UUID.randomUUID().toString());
        link.put("kind", "link");
        link.put("label", "Open Sydney Morning Herald");
        link.put("url", "https://smh.com.au");
        link.put("icon", "newspaper");
        actions.add(link);
        actions.add(navigationAction(entity).put("icon", "<svg onload=alert(1)>"));
        actions.add(navigationAction(entity).put("icon", "https://smh.com.au/icon.svg"));
        ObjectNode descriptor = content.putObject(ACTIONS_KEY);
        descriptor.put("version", 2);
        descriptor.set("actions", actions);
        return content;
    }

    private static ObjectNode navigationAction(EntityKey entity) {
        ObjectNode action = JSON.createObjectNode();
        action.put("id", java.util.UUID.randomUUID().toString());
        action.put("kind", "navigate");
        action.put("label", "Open Iris context");
        ObjectNode target = action.putObject("target");
        target.put("app", "iris-entity-panel");
        ObjectNode targetEntity = target.putObject("entity");
        targetEntity.put("type", entity.type());
        targetEntity.put("instance", entity.instance());
        targetEntity.put("scope", entity.scope());
        ObjectNode ui = target.putObject("ui");
        ui.put("page", "entity-overview");
        ui.put("scope", "attributes");
        return action;
    }

    private static ObjectNode executeAction(String id, String label, String operation) {
        ObjectNode action = JSON.createObjectNode();
        action.put("id", id);
        action.put("kind", "execute");
        action.put("label", label);
        action.put("operation", operation);
        return action;
    }

    private static String escape(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }
}