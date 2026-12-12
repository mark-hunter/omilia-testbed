package net.fhirfactory.harmonia.sim.information;

import java.util.Objects;

public record EntityKey(String type, String instance, String scope) {
    public EntityKey {
        Objects.requireNonNull(type);
        Objects.requireNonNull(instance);
        Objects.requireNonNull(scope);
    }

    public String stableKey() {
        return type + "|" + instance.toLowerCase() + "|" + scope;
    }
}