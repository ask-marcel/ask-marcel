import { hashOf } from './plugin-receipt.ts';
import type { ReadingKind } from './reading-kinds.ts';

// One item to read: the exact new text that the program cut from the store. A reader gets the item whole, or in parts
// when it is larger than a pack. `carried`: the run that first had the item, when an earlier run did not read it.
export type ReadingItem = {
  readonly id: string;
  readonly kind: ReadingKind;
  readonly source: string;
  readonly title: string;
  readonly at: string;
  readonly text: string;
  readonly attachments: ReadonlyArray<string>;
  readonly marks: ReadonlyArray<string>;
  readonly carried: string | null;
  readonly runs: number;
};

export type ItemPart = { readonly id: string; readonly part: number; readonly parts: number; readonly text: string };
export type Pack = { readonly number: number; readonly parts: ReadonlyArray<ItemPart> };
export type PackLimits = { readonly words: number; readonly items: number; readonly packs: number };

export const PACK_LIMITS: PackLimits = { words: 6000, items: 25, packs: 40 };

// The id stays the same from run to run for the same new text: the kind and a hash of the key.
export const itemId = (kind: ReadingKind, key: string): string => `${kind}-${hashOf(key)}`;

export const wordsOf = (text: string): number => text.split(/\s+/).filter((word) => word !== '').length;

// A paragraph larger than a pack is cut by its words.
const piecesOf = (paragraph: string, most: number): ReadonlyArray<string> => {
  const words = paragraph.split(/\s+/).filter((word) => word !== '');
  if (words.length <= most) return [paragraph];
  return Array.from({ length: Math.ceil(words.length / most) }, (_, index) => words.slice(index * most, (index + 1) * most).join(' '));
};

// The parts of a text, each at most `most` words, cut at the end of a paragraph when it can be.
export const partsOf = (text: string, most: number): ReadonlyArray<string> =>
  text
    .split(/\n\s*\n/)
    .flatMap((paragraph) => piecesOf(paragraph, most))
    .reduce<ReadonlyArray<string>>((parts, piece) => {
      const last = parts.at(-1);
      return last !== undefined && wordsOf(last) + wordsOf(piece) <= most ? [...parts.slice(0, -1), `${last}\n\n${piece}`] : [...parts, piece];
    }, []);

const itemParts = (item: ReadingItem, most: number): ReadonlyArray<ItemPart> => {
  const texts = partsOf(item.text, most);
  const all = texts.length === 0 ? [''] : texts;
  return all.map((text, index) => ({ id: item.id, part: index + 1, parts: all.length, text }));
};

const fill = (packs: ReadonlyArray<ReadonlyArray<ItemPart>>, part: ItemPart, limits: PackLimits): ReadonlyArray<ReadonlyArray<ItemPart>> => {
  const last = packs.at(-1);
  const fits = last !== undefined && last.length < limits.items && last.reduce((sum, one) => sum + wordsOf(one.text), 0) + wordsOf(part.text) <= limits.words;
  return fits ? [...packs.slice(0, -1), [...last, part]] : [...packs, [part]];
};

// The packs of the items, in their order. An item with a part after the last pack that a run reads is over the cap:
// no part of it is in a pack, and the run carries it to the next run.
export const packsOf = (items: ReadonlyArray<ReadingItem>, limits: PackLimits): { readonly packs: ReadonlyArray<Pack>; readonly overCap: ReadonlyArray<ReadingItem> } => {
  const all = items.flatMap((item) => itemParts(item, limits.words)).reduce<ReadonlyArray<ReadonlyArray<ItemPart>>>((packs, part) => fill(packs, part, limits), []);
  const over = new Set(all.slice(limits.packs).flatMap((parts) => parts.map((part) => part.id)));
  const packs = all
    .slice(0, limits.packs)
    .map((parts) => parts.filter((part) => !over.has(part.id)))
    .filter((parts) => parts.length > 0);
  return { packs: packs.map((parts, index) => ({ number: index + 1, parts })), overCap: items.filter((item) => over.has(item.id)) };
};

export const packName = (number: number): string => `pack-${String(number).padStart(2, '0')}`;

const headerOf = (item: ReadingItem, part: ItemPart): ReadonlyArray<string> => [
  `## ${item.id} · ${item.kind} · part ${part.part}/${part.parts}`,
  '',
  `- Source: ${item.source}`,
  `- What: ${item.title}`,
  `- Time: ${item.at}`,
  ...(item.attachments.length === 0 ? [] : [`- Attachments (listed, not in this pack): ${item.attachments.join('; ')}`]),
  ...(item.carried === null ? [] : [`- Carried from the run ${item.carried}: no reader read it before.`]),
  ...item.marks.map((mark) => `- ${mark}`),
];

// The text of one pack for its reader. The reader writes `<name>.jsonl` (agents/reader.md).
export const packText = (name: string, pack: Pack, items: ReadonlyMap<string, ReadingItem>): string =>
  [
    `# Reading ${name}`,
    '',
    `Read each item in full, each part. Write one line for each part in \`${name.replace('pack-', 'read-')}.jsonl\`.`,
    '',
    ...pack.parts.flatMap((part) => {
      const item = items.get(part.id);
      return item === undefined ? [] : [...headerOf(item, part), '', part.text, ''];
    }),
  ].join('\n');
