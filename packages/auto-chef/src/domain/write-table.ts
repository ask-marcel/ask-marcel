import { sectionOf, tableOf } from './plan-tables.ts';
import type { BatchLine } from './write-batch.ts';

// `<run>/write-batch.md`: the write batch as the owner reads it before the yes. One table for each kind of line.

const LONGEST_VALUE = 80;
// An id says nothing to the owner, and `op` is the first word of the change already.
const HIDDEN: ReadonlySet<string> = new Set(['op', 'id', 'task-id', 'event-id']);
// The title column has these fields of a new item. In an update, they are a change.
const TITLE_FIELDS: ReadonlySet<string> = new Set(['title', 'subject']);

const shortOf = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > LONGEST_VALUE ? `${text.slice(0, LONGEST_VALUE)}…` : text;
};

const changeOf = (line: BatchLine): string => {
  if (line.kind === 'move') return `${line.from} → ${line.options['to']}`;
  const name = line.op === null ? line.command : String(line.op['op']);
  const isNew = name === 'add' || name.startsWith('create-');
  const shown = Object.entries(line.op ?? line.options).filter(([field]) => !HIDDEN.has(field) && !(isNew && TITLE_FIELDS.has(field)));
  const fields = shown.map(([field, value]) => `${field}: ${shortOf(value)}`).join(', ');
  return `${name} (${fields})`;
};

const KINDS: ReadonlyArray<readonly [BatchLine['kind'], string]> = [
  ['task', 'Tasks'],
  ['calendar', 'Calendar drafts'],
  ['move', 'Mail moves'],
];

const tableFor = (title: string, last: 'Why' | 'Reason', lines: ReadonlyArray<BatchLine>): ReadonlyArray<string> => {
  if (lines.length === 0) return [];
  const rows = lines.map((line) => [String(line.n), line.title, changeOf(line), line.reason ?? line.why]);
  return [sectionOf(title, tableOf(['No', 'Title', 'Change', last], rows))];
};

export const writeTable = (id: string, lines: ReadonlyArray<BatchLine>): string => {
  const planned = lines.filter((line) => line.state === 'planned');
  const refused = lines.filter((line) => line.state === 'refused');
  const parts = [
    `# Write batch ${id}`,
    `${planned.length} lines planned, ${refused.length} refused. Nothing is written in Microsoft 365.`,
    ...KINDS.flatMap(([kind, title]) =>
      tableFor(
        title,
        'Why',
        planned.filter((line) => line.kind === kind)
      )
    ),
    ...tableFor('Refused lines', 'Reason', refused),
  ];
  return `${parts.join('\n\n')}\n`;
};
