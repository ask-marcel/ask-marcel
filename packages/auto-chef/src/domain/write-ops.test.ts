import { describe, expect, it } from 'bun:test';
import { parseWriteOps } from './write-ops.ts';

const parse = (fields: unknown): unknown => parseWriteOps(JSON.stringify(fields));
const refused = (message: string): unknown => ({ ok: false, error: { message } });

const ADD = { op: 'add', list: 'Tasks', title: 'Send the offer', due: '2026-12-18' };
const PLANNER = { why: 'The meeting asked for it.', command: 'create-planner-task', options: { plan: 'Launch', bucket: 'To do', title: 'Book the room' } };
const CALENDAR = { why: 'Prep time.', command: 'create-calendar-draft', options: { subject: 'Prep', start: '2026-12-18T09:00', end: '2026-12-18T09:30' } };
const planner = (command: string, options: unknown): unknown => parse({ planner: [{ why: 'x', command, options }] });
const calendar = (command: string, options: unknown): unknown => parse({ calendar: [{ why: 'x', command, options }] });
// Options with a text for each name.
const textsOf = (names: string): Readonly<Record<string, string>> => Object.fromEntries(names.split(' ').map((name) => [name, `a ${name}`]));

describe('the write ops of a drafter', () => {
  it('each To Do, Planner and calendar entry gives one write; a missing list is empty', () => {
    const update = { op: 'update', list: 'Tasks', id: 'task-1', set: { title: 'New title', due: '2026-12-20' } };
    const move = { op: 'move', list: 'Tasks', id: 'task-2', to: 'Later' };
    const todo = [ADD, update, move].map((op) => ({ why: 'A promise.', op }));
    const toDoWrite = { kind: 'task', command: 'apply-todo-ops', options: {}, why: 'A promise.' };

    expect(parse({ todo, planner: [PLANNER], calendar: [CALENDAR] })).toEqual({
      ok: true,
      value: [
        { ...toDoWrite, op: ADD, title: 'Send the offer' },
        { ...toDoWrite, op: update, title: 'New title' },
        { ...toDoWrite, op: move, title: '' },
        { kind: 'task', ...PLANNER, op: null, title: 'Book the room' },
        { kind: 'calendar', ...CALENDAR, op: null, title: 'Prep' },
      ],
    });
    expect(parse({})).toEqual({ ok: true, value: [] });
  });

  it('a text that is not an object, an entry with no why, and an unknown field are refused with their place', () => {
    expect(parseWriteOps('{"todo": [')).toEqual({ ok: false, error: { message: 'not a JSON object' } });
    for (const text of ['[]', '[{}]', '"{}"', 'null', '']) expect(parseWriteOps(text)).toEqual({ ok: false, error: { message: 'not a JSON object' } });
    expect(parseWriteOps('\n { }\n')).toEqual({ ok: true, value: [] });
    expect(parse({ mail: [] })).toEqual(refused('unknown field mail'));
    expect(parse({ todo: {} })).toEqual(refused('todo must be a list'));
    expect(parse({ todo: [{ why: 'A promise.', op: ADD }, { op: ADD }] })).toEqual(refused('todo 2: needs a why'));
    expect(parse({ planner: [{ ...PLANNER, why: ' ' }] })).toEqual(refused('planner 1: needs a why'));
    expect(parse({ todo: [{ why: 'A promise.', op: ADD, note: 'x' }] })).toEqual(refused('todo 1: unknown field note'));
    expect(parse({ calendar: [{ ...CALENDAR, op: ADD }] })).toEqual(refused('calendar 1: unknown field op'));
    expect(parse({ calendar: [null] })).toEqual(refused('calendar 1: needs a why'));
  });

  it('a delete, an unknown op, and a command that a batch cannot hold are refused', () => {
    const why = 'Old.';
    expect(parse({ todo: [{ why, op: { op: 'delete', list: 'Tasks', id: 'task-1' } }] })).toEqual(refused('todo 1: the op delete is not for a batch'));
    expect(parse({ todo: [{ why, op: { list: 'Tasks' } }] })).toEqual(refused('todo 1: the op undefined is not for a batch'));
    expect(parse({ todo: [{ why }] })).toEqual(refused('todo 1: the op undefined is not for a batch'));
    for (const command of ['delete-planner-task', 'remove-planner-task-link', 'create-calendar-draft', 'constructor', undefined]) {
      expect(parse({ planner: [{ ...PLANNER, command }] })).toEqual(refused(`planner 1: the command ${command} is not for a batch`));
    }
    for (const command of ['delete-calendar-draft', 'move-mail-message', 'create-planner-task']) {
      expect(parse({ calendar: [{ ...CALENDAR, command }] })).toEqual(refused(`calendar 1: the command ${command} is not for a batch`));
    }
  });

  it('an option that is not permitted, or that is not a text, is refused with its name', () => {
    for (const name of ['notify-others', 'dry-run', 'output', 'unassign']) {
      expect(planner('update-planner-task', { 'task-id': 't', [name]: 'true' })).toEqual(refused(`planner 1: the option ${name} is not for a batch`));
    }
    expect(planner('create-planner-task', { 'task-id': 't' })).toEqual(refused('planner 1: the option task-id is not for a batch'));
    expect(calendar('create-calendar-draft', { repeat: 'weekly' })).toEqual(refused('calendar 1: the option repeat is not for a batch'));
    expect(calendar('update-calendar-draft', { 'event-id': 'e', teams: 'true' })).toEqual(refused('calendar 1: the option teams is not for a batch'));
    expect(calendar('create-calendar-draft', { reminder: 15 })).toEqual(refused('calendar 1: the option reminder must be a text'));
    expect(calendar('create-calendar-draft', {})).toEqual(refused('calendar 1: needs options'));
    expect(calendar('create-calendar-draft', undefined)).toEqual(refused('calendar 1: needs options'));
  });

  it('each permitted option of each command passes as it is', () => {
    const task = 'title due start status percent priority labels bucket assign';
    const draft = 'subject start end all-day location body body-file planned-attendees show-as categories reminder';
    const permitted = [
      [planner, 'create-planner-task', `plan ${task}`],
      [planner, 'update-planner-task', `task-id ${task}`],
      [planner, 'update-planner-task-details', 'task-id description notes-html checklist-file preview'],
      [calendar, 'create-calendar-draft', `${draft} teams`],
      [calendar, 'update-calendar-draft', `event-id ${draft}`],
    ] as const;
    for (const [ask, command, names] of permitted) {
      const options = textsOf(names);
      expect(ask(command, options)).toMatchObject({ ok: true, value: [{ command, options }] });
    }
  });
});
