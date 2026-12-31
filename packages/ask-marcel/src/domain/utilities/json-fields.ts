// The fields of a JSON object in a text from outside. JSON.parse throws on a bad text: this fallback gives
// no fields, and a value that is not an object gives none too. The caller names what is missing.
export const jsonFieldsOf = (text: string): Readonly<Record<string, unknown>> => {
  try {
    return new Object(JSON.parse(text)) as Record<string, unknown>;
  } catch {
    return {};
  }
};

export const isJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};
