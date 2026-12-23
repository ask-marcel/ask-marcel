// A thread note of ask-marcel-office-sync: front matter, a `# ` title, then one `## ` section for each message, oldest
// first. Below its heading, a section has the data line (`from ... · to ... · folder ...`), the line of ids, the own text
// of the message, and then the marker with the quoted part. The own text keeps the headings that the sender wrote, so a
// `## ` line alone starts no message: ask-marcel-office-sync puts `> ` only before a heading of the quoted part.

// The heading of a message starts with its time, `0000-00-00 00:00` when it has none.
const DATED_HEADING = /^## \d{4}-\d\d-\d\d \d\d:\d\d — /;

const IDS = /^message_id `([^`]+)`/;

// A part with no value is left out, so the data line of a draft with no sender starts with `to` or with `folder`.
const DATA = /^(?:from|to|cc|folder|not sent|unread|flag|importance|categories)\b/;
const ONLY_FROM = /^from \S+$/;

// The line that stands alone between the own text of a message and its quoted part (ask-marcel-office-sync README, "The quoted part of a
// message"). A message with no quoted part, and a note of an older version, has none. The name in the line is the name
// of the program that wrote the note: a store can hold notes from before and after a change of that name.
const QUOTED_PART_MARKER = /^<!-- [a-z-]+:quoted-part -->$/;

// `start` is the line of the heading, and `body` the first line below the heading, the data line and the line of ids.
type Section = { readonly start: number; readonly body: number; readonly id: string | undefined };

const nextFull = (lines: ReadonlyArray<string>, from: number): number => {
  const at = lines.findIndex((line, index) => index >= from && line.trim() !== '');
  return at === -1 ? lines.length : at;
};

const sectionAt = (lines: ReadonlyArray<string>, start: number): Section => {
  const first = nextFull(lines, start + 1);
  const data = lines[first] ?? '';
  const ids = nextFull(lines, first + (DATA.test(data) ? 1 : 0));
  const id = IDS.exec(lines[ids] ?? '')?.[1];
  if (id !== undefined) return { start, body: ids + 1, id };
  // With no line of ids below it, a first line such as `from here on` can be the text of the message.
  const isData = ONLY_FROM.test(data) || (DATA.test(data) && data.includes(' · '));
  return { start, body: (isData ? first : start) + 1, id };
};

// A sender can also write a heading with a time. It has no data line and no line of ids below it, so it starts no
// message in a note that has these lines. The oldest notes have none: there the time alone tells the heading of a message.
const sectionsOf = (lines: ReadonlyArray<string>): ReadonlyArray<Section> => {
  const dated = lines.flatMap((line, at) => (DATED_HEADING.test(line) ? [sectionAt(lines, at)] : []));
  const marked = dated.filter((section) => section.body > section.start + 1);
  return marked.length > 0 ? marked : dated;
};

// The own text of one message, with no heading, no data line, no line of ids and no quoted part. The id finds the
// section, and the position (1 for the first message) when no section has the id.
export const ownTextOf = (note: string, position: number, messageId?: string): string | undefined => {
  const lines = note.split('\n');
  const sections = sectionsOf(lines);
  const byId = sections.findIndex((section) => section.id !== undefined && section.id === messageId);
  const at = byId === -1 ? position - 1 : byId;
  const section = sections.find((_section, index) => index === at);
  if (section === undefined) return undefined;
  const full = lines.slice(section.body, sections[at + 1]?.start);
  const quoted = full.findIndex((line) => QUOTED_PART_MARKER.test(line.trim()));
  const own = quoted === -1 ? full : full.slice(0, quoted);
  return own.join('\n').trim();
};
