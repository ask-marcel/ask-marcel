// A name that another person gave, for a text of Markdown: no sign in it changes how a program shows the text, and an address in it is no
// link.
export const withoutLinks = (text: string): string =>
  text
    .replaceAll(/[\\`*_[\]<>|~]/g, String.raw`\$&`)
    .replaceAll('://', String.raw`:\//`)
    .replaceAll(/(?<=www)\./gi, String.raw`\.`);
