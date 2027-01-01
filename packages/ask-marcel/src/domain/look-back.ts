import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/look-back.json`: items of the open work were lost with a damaged file. While it is there, each run looks at the last 14 days of
// mail again, until one made its plan. The cursor stays, so no news is lost and no morning run goes away.
// `kept`: the damaged file under its new name, or '' when there was none, or when it is not known.
export type LookBack = { readonly at: string; readonly kept: string };

export const lookBackText = (mark: LookBack): string => `${JSON.stringify(mark)}\n`;

// A mark that cannot be read counts: a look too much costs less than lost work. It has no time, so the next plan ends it.
export const lookBackOf = (text: string): LookBack => {
  const { at, kept } = jsonFieldsOf(text);
  return { at: typeof at === 'string' ? at : '', kept: typeof kept === 'string' ? kept : '' };
};

// The first section, above the news and also above "Nothing new".
export const withLookBack = (digest: string, { kept }: LookBack): string => {
  const [title = '', ...rest] = digest.split('\n');
  const where = kept === '' ? '' : ` The damaged file: ${kept}.`;
  const text = `The file with the open work was damaged or not there, and items were lost.${where} Look at the last 14 days of mail again: \`references/start-check.md\`, "The look at the last 14 days". This run makes a plan, also when nothing is new.`;
  return [title, '', '## Look at the last 14 days of mail again', '', text, '', ...rest.slice(1)].join('\n');
};
