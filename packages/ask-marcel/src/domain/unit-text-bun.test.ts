import { expect, it } from 'bun:test';
import { serviceText } from './unit-text.ts';

it('systemd gives the words after the program as they are, also with a $, a quote, a backslash and a %', () => {
  const command = ['/b/$x/bun', '--config=/50% new $x/bunfig.toml', String.raw`/a"b\c/ask-marcel.js`, 'background-job'];

  const line = String.raw`ExecStart="/b/$x/bun" "--config=/50%% new $$x/bunfig.toml" "/a\"b\\c/ask-marcel.js" "background-job"`;

  expect(serviceText(command).split('\n')).toContain(line);
});
