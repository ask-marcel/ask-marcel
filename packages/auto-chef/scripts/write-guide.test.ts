import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { exitCodeOfWriteApply, exitCodeOfWritePlan, exitCodeOfWriteUndo } from '../src/composition/exit-code.ts';
import { parseOptions } from '../src/composition/options.ts';
import { parseWriteOps } from '../src/domain/write-ops.ts';
import { createClockFake } from '../src/test-helpers/clock-fake.ts';
import { createFilesFake } from '../src/test-helpers/files-fake.ts';
import { createLoggerFake } from '../src/test-helpers/logger-fake.ts';
import { createProcessesFake } from '../src/test-helpers/processes-fake.ts';
import { createWritePlan } from '../src/use-cases/write-plan.ts';

// The text on writes must not drift from the code of the write batch: its sample is an ops.json that the parser takes,
// the batch takes each command that section 4 names, and it refuses each write that section 6 keeps out of it.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef');
const textOf = (name: string): string => readFileSync(path.join(SKILL, name), 'utf8').replaceAll('\r\n', '\n');
const guide = textOf(path.join('references', 'writes.md'));
const help = textOf(path.join('references', 'write-help.md'));
const run = textOf('INSTRUCTIONS.md');

const runPart = (start: string, end: RegExp): string => (run.split(start)[1] ?? '').split(end)[0] ?? '';
const sectionOf = (number: number, text = guide): string => text.split(/^## /m).find((section) => section.startsWith(`${number}. `)) ?? '';
const close = runPart('### 11. Close', /^## /m);
const phase1 = runPart('**Phase 1** (', /^\*\*Phase 2/m);
const phase2 = runPart('**Phase 2** (', /^## /m);
// Each text that an agent of the run reads.
const allTexts = ['.', 'agents', 'references']
  .flatMap((folder) => readdirSync(path.join(SKILL, folder)).map((name) => path.join(folder, name)))
  .filter((name) => name.endsWith('.md'))
  .map((name) => textOf(name))
  .join('\n');
const commandsOf = (text: string): ReadonlyArray<string> => [
  ...new Set(Array.from(text.matchAll(/(?:create|update|add|mark|remove|delete|move)-[a-z]+-[a-z-]*[a-z]/g), ([name]) => name)),
];
const accepts = (command: string): boolean =>
  ['planner', 'calendar'].some(
    (list) =>
      parseWriteOps(
        JSON.stringify({
          [list]: [
            {
              why: 'A reason',
              command,
              options: { start: '2026-12-17T09:00' },
            },
          ],
        })
      ).ok
  ) ||
  parseWriteOps(
    JSON.stringify({
      planner: [{ why: 'A reason', command, options: { 'task-id': 'T1' } }],
    })
  ).ok;

describe('the text on writes', () => {
  it('has a sample of ops.json that the batch takes: one task and one calendar draft', () => {
    const sample = /```json\n([\s\S]*?)\n```/.exec(sectionOf(4))?.[1] ?? 'no sample';

    const writes = parseWriteOps(sample);

    expect(writes.ok ? writes.value.map(({ kind, command }) => [kind, command]) : writes.error.message).toEqual([
      ['task', 'apply-todo-ops'],
      ['calendar', 'create-calendar-draft'],
    ]);
  });

  it('has only real dates in the sample, each end after its start', () => {
    const days = Array.from(sectionOf(4).matchAll(/"(start|end|due)": "([^"]*)"/g), ([, name = '', value = '']) => ({ name, value }));
    const isReal = (value: string): boolean => {
      const time = Date.parse(value.includes('T') ? `${value}Z` : value);
      return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
    };
    const valueOf = (name: string): string => days.find((day) => day.name === name)?.value ?? '';

    expect(days.map(({ name }) => name)).toEqual(['due', 'start', 'end']);
    expect(days.filter(({ value }) => !isReal(value))).toEqual([]);
    expect(Date.parse(valueOf('end'))).toBeGreaterThan(Date.parse(valueOf('start')));
  });

  it('names in section 4 only commands that the batch takes', () => {
    const named = commandsOf(sectionOf(4));

    expect(named).toHaveLength(5);
    expect(named.filter((command) => !accepts(command))).toEqual([]);
  });

  it('keeps for section 6 only writes that the batch refuses', () => {
    const attachments = commandsOf(sectionOf(6)).filter((command) => /attachment|mark/.test(command));
    const notice = {
      planner: [
        {
          why: 'A reason',
          command: 'update-planner-task',
          options: { 'task-id': 'T1', 'notify-others': 'true' },
        },
      ],
    };
    const series = {
      calendar: [
        {
          why: 'A reason',
          command: 'create-calendar-draft',
          options: { subject: 'Review', repeat: 'weekly' },
        },
      ],
    };

    expect(attachments).toHaveLength(3);
    expect(attachments.filter((command) => accepts(command))).toEqual([]);
    expect([parseWriteOps(JSON.stringify(notice)).ok, parseWriteOps(JSON.stringify(series)).ok]).toEqual([false, false]);
    expect(sectionOf(6)).toContain('--notify-others true');
    expect(sectionOf(6)).toContain('--repeat');
  });

  it('sends every task, calendar draft and move through write plan, write apply and write undo', () => {
    for (const command of ['write plan', 'write apply', 'write undo']) expect([command, run.includes(command), sectionOf(1).includes(command)]).toEqual([command, true, true]);
    expect(run).not.toContain('command is planned');
    expect(`${sectionOf(1)}${sectionOf(6)}${run}`).not.toMatch(/move-mail-message|apply-todo-ops --file/);
    expect(allTexts).not.toContain('move-mail-thread');
  });

  it('names the place of ops.json that write plan reads', async () => {
    const places = [...new Set(Array.from(allTexts.matchAll(/`([^`\s]*ops\.json)`/g), ([, place = '']) => place))].filter((place) => place !== 'ops.json');
    const home = 'C:/work/.auto-chef';
    const folder = `${home}/runs/2026-12-17T08-00-00Z`;
    const files = places.map((place) => place.replace('<run>', () => folder).replace('<group>', 'offers'));
    const collect = JSON.stringify({
      ok: true,
      startedAt: '2026-12-17T08:00:00.000Z',
      endedAt: '2026-12-17T08:20:00.000Z',
      storeBusy: false,
    });
    const ops = JSON.stringify({
      todo: [
        {
          why: 'A promise',
          op: { op: 'add', list: 'Tasks', title: 'Send the offer' },
        },
      ],
    });
    const groups = ['offers', 'clean-up'].map((name) => ({
      name,
      isFolder: true,
      modifiedAt: '2026-12-17T08:00:00Z',
    }));
    const plannedFor = async (file: string): Promise<unknown> => {
      const texts = {
        'collect.json': collect,
        [`${folder}/moves.json`]: '{"version":1,"at":"2026-12-17T08:30:00Z","moves":[]}',
        [file]: ops,
      };
      const command = `ask-marcel-office-write apply-todo-ops --file=${folder}/writes/line-1.json --dry-run --output=json`;
      const answer = {
        ok: true,
        value: {
          exitCode: 0,
          output: '{"ok":true,"data":{"dryRun":true,"changes":[{"action":"add"}]}}',
        },
      } as const;
      const deps = {
        clock: createClockFake('2026-12-17T09:15:00.000Z', 0),
        logger: createLoggerFake(),
        workspace: 'C:/work',
        home,
      };
      const plan = createWritePlan({
        ...deps,
        files: createFilesFake({
          texts,
          entries: { [`${folder}/writes`]: groups },
        }),
        processes: createProcessesFake({ [command]: answer }),
      });
      const result = await plan('collect.json');
      return result.ok ? result.value.planned : result.error.message;
    };

    expect(new Set(places)).toEqual(new Set(['<run>/writes/<group>/ops.json', '<run>/writes/clean-up/ops.json']));
    expect(await Promise.all(files.map(async (file) => plannedFor(file)))).toEqual([1, 1]);
  });

  it('names ops.json, and no other input file, in each text that a writer of it reads', () => {
    const [group, cleanUp] = ['`<run>/writes/<group>/ops.json`', '`<run>/writes/clean-up/ops.json`'];

    expect(allTexts).not.toContain('tasks.json');
    expect(sectionOf(1)).toContain(`Each drafter writes ${group} (section 4). The main run writes the tasks of the clean-up in ${cleanUp}.`);
    expect(sectionOf(4)).toContain('- Write the input files (`ops.json`, body files) in `<run>/writes/<group>/`');
    expect(textOf(path.join('agents', 'drafter.md'))).toContain(`Write them in one file, ${group},`);
    const plan = textOf(path.join('references', 'plan.md'));
    expect(plan).toContain(`\`<run>/moves.json\` and ${cleanUp} are the input of the write batch.`);
    expect(plan.match(/`ops\.json` \(`writes\.md`, section 4\)/g)).toHaveLength(2);
    // write plan reads folders only: a copy next to them is ignored with no message.
    expect(phase2).toContain(`copy each ${group} of phase 1 to the same place in the new \`<run>\`.`);
  });

  it('lets a sure move with no rule wait for the one yes only', () => {
    expect(guide).toContain('| 2, one yes | The run is sure (High certainty), and no rule matches. | One line in the question for each target folder. |');
    expect(guide).toContain('**Moves with no rule.** A sure move needs no rule: a rule only saves a line in the question.');
  });

  it('asks nothing when no line can be written', () => {
    expect(sectionOf(1)).toContain('With `planned: 0`, there is nothing to write: ask nothing, and tell the owner each refused line.');
  });

  it('keeps a separate write for the next run when it needs an item of the batch', () => {
    expect(sectionOf(6)).toContain('A separate write cannot use an item that the batch of this run makes (a file on a new prep block): propose it in the next run.');
  });

  it('gives each batch command in the form that the program reads', () => {
    const spans = Array.from(allTexts.matchAll(/`(?:<auto-chef> )?(write (?:plan|apply|undo) -[^`]+)`/g), ([, command = '']) => command);
    const batch = '2026-12-17T09-15-00Z';
    const read = spans.map((command) => {
      const options = parseOptions(
        command
          .replace('<id>', () => batch)
          .replace('<collect-file>', 'collect.json')
          .split(' '),
        '/work'
      );
      if (!options.ok) return options.error.message;
      const { value } = options;
      if (value.command === 'write-plan') return ['write-plan', value.collectFile];
      if (value.command === 'write-apply') return [value.command, value.batch, value.without];
      return value.command === 'write-undo' ? [value.command, value.batch, value.lines, value.apply] : value.command;
    });

    expect(read).toEqual([
      ['write-plan', 'collect.json'],
      ['write-plan', 'collect.json'],
      ['write-apply', batch, []],
      ['write-apply', batch, [3, 7]],
      ['write-undo', batch, [3, 7], false],
    ]);
    expect(sectionOf(1)).toContain('Add `--apply` to do it');
  });

  it('gives the exit codes of the program', () => {
    const [refused, notDone, notBack] = [exitCodeOfWritePlan({ refused: [1] }), exitCodeOfWriteApply({ notDone: [1] }), exitCodeOfWriteUndo({ lines: [], noUndo: [1] })];

    expect(sectionOf(1)).toContain(`Exit ${refused} = some lines are refused`);
    expect(sectionOf(1)).toContain(`Exit ${notDone} = some lines are not done`);
    expect(sectionOf(1)).toContain(`Exit ${notBack} = a line did not come back`);
    expect(sectionOf(1)).toContain('Exit 1 = it stopped');
  });
});

describe('the rules on writes that stand in more than one text', () => {
  it('undoes a whole batch only with --all, and "undo the moves" never does', () => {
    expect(sectionOf(1)).toContain('For the whole batch, `--all` in place of `--lines`.');
    expect(sectionOf(8)).toContain('never `--all`');
    const undo = ['write', 'undo', '--batch', '2026-12-17T09-15-00Z', '--apply'];
    const taken = [[], ['--all'], ['--lines', '3,7']].map((flags) => parseOptions([...undo, ...flags], '/work').ok);
    expect(taken).toEqual([false, true, true]);
  });

  it('asks for a write that the harness refused in the question of a later run, never in a question of its own', () => {
    expect(sectionOf(1)).toContain('"Refused: <write>" until the write is done or the owner says no.');
    expect(sectionOf(1)).toContain(
      'Put it in the next run: a mail move in `cleanUp`, a separate write in the question of section 6, a mail draft again at step 9, any other write in `ops.json`.'
    );
    expect(sectionOf(1)).toContain('Ask no other question for it.');
    expect(allTexts).not.toContain('Waits for your yes: a card in');
  });

  it('turns a delete or a remove on only for its call, as permissions.md says', () => {
    const exception = 'except as `permissions.md`, section 3, says: for the call only, and off after it.';

    expect(help).toContain(`- Never \`--enable\` a \`delete-*\` or \`remove-*\` command, ${exception}`);
    expect(textOf(path.join('references', 'permissions.md'))).toContain('then `config --disable <names>` at once');
  });

  it('asks in a refresh as in a full run, only for what is new, and never again for a line that the owner took out', () => {
    const refresh = sectionOf(6, textOf(path.join('references', 'checks.md')));

    expect(refresh).toContain('Then items 6 and 7 of step 11: the separate writes, and the one question of the batch, only when there is something new to write or to move.');
    expect(refresh).toContain('Never propose again a line that the owner took out today (state `left-out`');
    expect(refresh).toContain('After a no to the whole batch, write it in `memory/decisions.md` with the `batch` id');
  });
});

// The commands that a row of the table in section 1 of write-help.md turns on.
const rowOf = (start: string): ReadonlyArray<string> => {
  const row = help.split('\n').find((line) => line.startsWith(`| ${start}`)) ?? '';
  return Array.from((row.split('|', 4)[3] ?? '').matchAll(/`([^`]+)`/g), ([, name = '']) => name);
};

describe('the yes of the owner', () => {
  it('comes before write apply: the yes to the question of that batch only', () => {
    const steps = sectionOf(1).split(/^\d\. /m);

    expect(steps[4]).toContain('Only a yes to this question, for this `batch` id, permits step 4.');
    expect(steps[5]).toStartWith('**Apply.** After that yes:');
    expect(close).toContain('ask the one question of the batch, and only on a yes to it run `write apply`');
    expect(close.trimEnd().split('\n').at(-1)).toContain('Last, run `write plan`');
  });

  it('is asked one time in a full run and one time in the two phases: only step 11 asks', () => {
    const asks = run.match(/question of the batch/g);

    expect(asks).toHaveLength(1);
    expect(phase1).toContain('Write no question on them in `questions.md`: step 11 of phase 2 asks.');
    expect(phase2).toContain('Step 11 makes a new batch and asks its question for the first time.');
    expect(sectionOf(8)).toContain('Phase 1 does not ask it, and does not write it in `questions.md`');
    expect(sectionOf(8)).toContain('- One question for the batch in a run, phases 1 and 2 together.');
  });

  it('is never given in phase 1: no write apply and no separate write', () => {
    const mentions = phase1.split('.').filter((sentence) => sentence.includes('`write apply`'));

    expect(mentions).toEqual([' Never run `write apply` or a separate write']);
    expect(sectionOf(1).split(/^\d\. /m, 6)[5]).toContain('Never in phase 1.');
    expect(sectionOf(6)).toContain('never in phase 1');
    expect(guide).toContain('Phase 1 does no write of these two groups.');
  });

  it('of the batch never covers a separate write, which step 11 does first', () => {
    const [separate, batch] = [close.indexOf('Do the separate writes that wait, after their own yes'), close.indexOf('run `write plan`')];

    expect(guide).toContain('The yes of the batch never covers them.');
    expect(sectionOf(6)).toContain("get the owner's yes for its line, run it with no `--dry-run`");
    expect(separate).toBeGreaterThan(-1);
    expect(separate).toBeLessThan(batch);
  });

  it('for "undo the moves" undoes only the moves', () => {
    expect(sectionOf(8)).toMatch(/"undo the moves"\. For these words, give `--lines` the numbers of the mail moves/);
  });

  it('turns on only the commands that the batch or the separate writes use', () => {
    expect(rowOf('The batch has a mail move')).toEqual(['move-mail-message']);
    expect(rowOf('The batch has a To Do task')).toEqual(['apply-todo-ops']);
    const batch = [...rowOf('The batch has a Planner task'), ...rowOf('The batch has a calendar draft')];
    expect(batch).toHaveLength(5);
    expect(batch.filter((command) => !accepts(command))).toEqual([]);
    expect(rowOf('A separate write').filter((command) => accepts(command))).toEqual([]);
  });

  it('explains each state that write apply can leave not done', () => {
    const states = Array.from(sectionOf(2, help).matchAll(/^\| `([a-z]+)` \| (?!What it means)/gm), ([, state = '']) => state);

    expect(states).toEqual(['stayed', 'failed', 'partial', 'unknown', 'refused']);
  });
});
