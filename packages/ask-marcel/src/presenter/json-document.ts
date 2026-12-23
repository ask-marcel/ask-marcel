const INDENT = 2;

// Each command prints one JSON document, so the agent that started it reads the answer with no
// parsing rule of its own.
export const toJsonDocument = (value: unknown): string => JSON.stringify(value, undefined, INDENT);
