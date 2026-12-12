package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;

public interface MatrixClient {
    String resolveRoomAlias(String roomAlias) throws Exception;

    boolean isEncrypted(String roomId) throws Exception;

    String sendMessage(String roomId, String transactionId, String messageType, String body) throws Exception;

    default String sendEvent(String roomId, String transactionId, JsonNode content) throws Exception {
        return sendMessage(roomId, transactionId, content.path("msgtype").asText("m.notice"), content.path("body").asText(""));
    }

    default void joinRoom(String roomAlias) throws Exception {
        throw new UnsupportedOperationException("Room joining is not supported by this Matrix client");
    }

    default String roomMembership(String roomId, String userId) throws Exception {
        throw new UnsupportedOperationException("Room membership lookup is not supported by this Matrix client");
    }

    default void inviteUser(String roomId, String userId) throws Exception {
        throw new UnsupportedOperationException("Room invitations are not supported by this Matrix client");
    }

    default void logout() throws Exception {
        throw new UnsupportedOperationException("Logout is not supported by this Matrix client");
    }
}