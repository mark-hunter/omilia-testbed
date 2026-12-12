package net.fhirfactory.harmonia.sim.agora;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

public record MatrixCredentials(String username, String password) {
    public static MatrixCredentials load() throws Exception {
        String defaultPath = Path.of(System.getProperty("user.home"), ".config", "omilia-testbed", "agora-matrix-service.env").toString();
        Path path = Path.of(System.getProperty("agora.matrix.credentials", defaultPath));
        Map<String, String> values = new HashMap<>();
        for (String line : Files.readAllLines(path)) {
            int separator = line.indexOf('=');
            if (separator <= 0) continue;
            String key = line.substring(0, separator).trim();
            if (key.equals("AGORA_MATRIX_USER") || key.equals("AGORA_MATRIX_PASSWORD")) {
                values.put(key, line.substring(separator + 1));
            }
        }
        String username = values.get("AGORA_MATRIX_USER");
        String password = values.get("AGORA_MATRIX_PASSWORD");
        if (username == null || !username.matches("^@[A-Za-z0-9._=-]{1,24}:omilia\\.local$") || password == null || password.isBlank()) {
            throw new IllegalStateException("Agora Matrix credentials are missing or malformed in " + path);
        }
        return new MatrixCredentials(username, password);
    }
}