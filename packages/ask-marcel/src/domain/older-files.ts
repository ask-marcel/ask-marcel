import { frontMatterOf } from './write-log.ts';

// The update of the copy can write the note of an old file again, for example to add a part that an older version left out. No row
// of the change files says so, and a file that an item carried or linked to has none of its own. So the times are the sign.

const LIBRARIES: ReadonlySet<string> = new Set(['SharePoint sites', 'OneDrive', 'Loop workspaces']);
const LINKED = /\/_linked\//;
const IN_MEETING = /^(.+?)\.attachments\//;
const CARRIED = /\/_attachments\//;

export const isFileNote = (path: string): boolean => LIBRARIES.has(path.split('/', 1)[0] ?? '') || [LINKED, IN_MEETING, CARRIED].some((place) => place.test(path));

// The note of the meeting that carried the file. The note of such a file gives no time.
export const meetingOf = (path: string): string | undefined => {
  const meeting = IN_MEETING.exec(path)?.[1];
  return meeting === undefined ? undefined : `${meeting}.md`;
};

const timeOf = (note: string, field: string): number => {
  const line = frontMatterOf(note).find((one) => one.startsWith(`${field}: `));
  return Date.parse(line?.slice(field.length + 2).replaceAll('"', '') ?? '');
};

// The time from which on the file is as it is now, in the copy too. NaN: it is not known. A linked file that changed after the message
// with the link can have come into the copy as an older version, and only the update brought this one.
export const settledAt = (path: string, note: string, meeting: string): number => {
  const changedAt = timeOf(note, 'last_modified');
  if (LINKED.test(path)) {
    const linkedAt = timeOf(note, 'in_message');
    return changedAt <= linkedAt ? linkedAt : Number.NaN;
  }
  if (IN_MEETING.test(path)) return timeOf(meeting, 'last_modified');
  // A file inside a saved mail or a zip gives no `received`.
  const receivedAt = timeOf(note, 'received');
  return CARRIED.test(path) && !Number.isNaN(receivedAt) ? receivedAt : changedAt;
};
