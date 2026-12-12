package net.fhirfactory.harmonia.sim.agora;

public final class PublicationException extends RuntimeException {
    private final int status;
    private final String code;

    public PublicationException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public int status() {
        return status;
    }

    public String code() {
        return code;
    }
}