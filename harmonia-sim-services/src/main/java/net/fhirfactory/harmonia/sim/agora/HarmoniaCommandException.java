package net.fhirfactory.harmonia.sim.agora;

public final class HarmoniaCommandException extends RuntimeException {
    private final int status;
    private final String code;
    private final String category;

    public HarmoniaCommandException(int status, String code, String category, String message) {
        super(message);
        this.status = status;
        this.code = code;
        this.category = category;
    }

    public int status() {
        return status;
    }

    public String code() {
        return code;
    }

    public String category() {
        return category;
    }
}