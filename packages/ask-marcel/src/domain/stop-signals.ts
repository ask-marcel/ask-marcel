// What asks a program to end: Ctrl+C, another program (an AI app at the limit of its command, `systemctl stop`), and a terminal that
// closes. No program can catch SIGKILL. Windows has only Ctrl+C: `kill` and the Task Manager end a program there at once.
export type StopSignal = 'SIGHUP' | 'SIGINT' | 'SIGTERM';
const NUMBERS: ReadonlyMap<StopSignal, number> = new Map([
  ['SIGHUP', 1],
  ['SIGINT', 2],
  ['SIGTERM', 15],
]);

// `nohup` starts a program that must not end with its terminal, and it says so with a signal that is ignored. A handler would take
// that away. `status`: /proc/self/status of Linux, where SigIgn has one bit for each signal. Undefined: another system does not tell,
// and then the terminal that closes is left alone.
export const signalsToHear = (status: string | undefined): ReadonlyArray<StopSignal> => {
  if (status === undefined) return ['SIGINT', 'SIGTERM'];
  const [, hex = '0'] = /SigIgn:\s([0-9a-f]+)/.exec(status) ?? [];
  const bits = BigInt(`0x${hex}`).toString(2);
  return [...NUMBERS].filter(([, number]) => bits.at(-number) !== '1').map(([signal]) => signal);
};
