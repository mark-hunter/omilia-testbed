const RESOURCE_NAME = /^[a-z][a-z0-9-]{0,63}$/;
const PARAMETER_NAME = /^--[a-z][a-z0-9-]{0,31}$/;

export function tokenizeCommandArguments(input) {
    if (typeof input !== "string") return [];
    return input.trim().split(/\s+/).filter(Boolean);
}

function replaceCurrentToken(args, currentToken, replacement, appendSpace = true) {
    const prefix = currentToken ? args.slice(0, -currentToken.length) : args;
    return `${prefix}${replacement}${appendSpace ? " " : ""}`;
}

export function getCommandCompletions(args, vocabulary) {
    if (typeof args !== "string" || !vocabulary || typeof vocabulary !== "object") return [];
    const resources = Array.isArray(vocabulary.resources)
        ? vocabulary.resources.filter((resource) => typeof resource === "string" && RESOURCE_NAME.test(resource))
        : [];
    const parts = args.split(/\s+/);
    const trailingSpace = /\s$/.test(args);
    const currentToken = trailingSpace ? "" : (parts.at(-1) || "");
    const completed = parts.filter(Boolean);

    if (completed.length === 0 || (completed.length === 1 && !trailingSpace)) {
        if (resources.includes(currentToken)) return [];
        return resources
            .filter((resource) => resource.startsWith(currentToken))
            .map((resource) => ({
                label: resource,
                description: vocabulary.commands?.[resource]?.description || "Harmonia resource",
                insertText: replaceCurrentToken(args, currentToken, resource),
            }));
    }

    const resource = completed[0];
    const definition = vocabulary.commands?.[resource];
    if (!resources.includes(resource) || !definition || !Array.isArray(definition.parameters)) return [];

    const parameterDefinitions = definition.parameters.filter((parameter) =>
        parameter && typeof parameter.name === "string" && PARAMETER_NAME.test(parameter.name) && Array.isArray(parameter.values));
    const priorTokens = completed.slice(1, trailingSpace ? undefined : -1);
    const usedParameters = new Set(priorTokens.map((token) => token.split("=", 1)[0]));
    const equalsIndex = currentToken.indexOf("=");

    if (equalsIndex >= 0) {
        const parameterName = currentToken.slice(0, equalsIndex);
        const definitionForValue = parameterDefinitions.find((parameter) => parameter.name === parameterName);
        if (!definitionForValue || usedParameters.has(parameterName)) return [];
        const valuePrefix = currentToken.slice(equalsIndex + 1);
        return definitionForValue.values
            .filter((value) => typeof value === "string" && value.startsWith(valuePrefix) && value !== valuePrefix)
            .map((value) => ({
                label: value,
                description: `${parameterName} value`,
                insertText: replaceCurrentToken(args, currentToken, `${parameterName}=${value}`),
            }));
    }

    if (!trailingSpace && currentToken && !currentToken.startsWith("--")) return [];
    const parameterPrefix = currentToken;
    return parameterDefinitions
        .filter((parameter) => !usedParameters.has(parameter.name) && parameter.name.startsWith(parameterPrefix))
        .map((parameter) => ({
            label: parameter.name,
            description: parameter.description || "Parameter",
            insertText: replaceCurrentToken(args, currentToken, `${parameter.name}=`, false),
        }));
}

export function mapCommandResponse(status, payload) {
    if (status >= 200 && status < 300 && payload?.status === "success" && Array.isArray(payload.nodes)) {
        return {
            status: "success",
            roomAlias: typeof payload.roomAlias === "string" ? payload.roomAlias : "",
            nodes: payload.nodes.filter((node) => node && typeof node.id === "string" && typeof node.status === "string"),
        };
    }
    const category = typeof payload?.category === "string" ? payload.category : "execution";
    const message = typeof payload?.message === "string" ? payload.message : "Agora could not complete this command.";
    return { status: "error", category, message };
}