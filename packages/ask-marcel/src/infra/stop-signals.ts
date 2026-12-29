import { readFileSync } from 'node:fs';
import process from 'node:process';

// What asks a program to end: Ctrl+C, another program (an AI app at the limit of its command, `systemctl stop`), and a terminal that
// closes. No program can catch SIGKILL. Windows has only Ctrl+C: `kill` and the Task Manager end a program there at once.
const NUMBERS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 } as const;
type StopSignal = keyof typeof NUMBERS;
const SIGNALS: ReadonlyArray<StopSignal> = ['SIGHUP', 'SIGINT', 'SIGTERM'];

// `nohup` starts a program that must not end with its terminal, and it says so with a signal that is ignored. A handler would take
// that away. `status`: /proc/self/status of Linux, where SigIgn has one bit for each signal. Undefined: another system does not tell,
// and then the terminal that closes is left alone.
export const signalsToHear = (status: string | undefined): ReadonlyArray<StopSignal> => {
  if (status === undefined) return SIGNALS.filter((signal) => signal !== 'SIGHUP');
  const ignored = BigInt(`0x${/^SigIgn:\s*([0-9a-f]+)$/m.exec(status)?.[1] ?? '0'}`);
  return SIGNALS.filter((signal) => (ignored & (1n << BigInt(NUMBERS[signal] - 1))) === 0n);
};

const ownStatus = (): string | undefined => {
  try {
    return readFileSync('/proc/self/status', 'utf8');
  } catch {
    return undefined;
  }
};

// Runs `stop` before this program ends by a signal, and then ends it by the same signal, so that its starter sees the true reason.
// A second signal in this time changes nothing: `stop` takes some seconds at most.
export const stopFirst = (stop: () => Promise<void>): void => {
  for (const signal of signalsToHear(ownStatus())) {
    let isStopping = false;
    process.on(signal, async () => {
      if (isStopping) return;
      isStopping = true;
      await stop();
      process.removeAllListeners(signal);
      process.kill(process.pid, signal);
    });
  }
};
