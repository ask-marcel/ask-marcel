import { readFileSync } from 'node:fs';
import { signalsToHear } from '../domain/stop-signals.ts';

const ownStatus = (): string | undefined => {
  try {
    return readFileSync('/proc/self/status', 'utf8');
  } catch {
    return undefined;
  }
};

// Runs `stop` before this program ends by a signal, and then ends it by the same signal, so that its starter sees the true reason.
// A second signal in this time changes nothing: `stop` takes some seconds at most.
export const stopFirst = (stop: () => Promise<void>, program: Pick<NodeJS.Process, 'on' | 'removeAllListeners' | 'kill' | 'pid'> = process): void => {
  let isStopping = false;
  for (const signal of signalsToHear(ownStatus())) {
    program.on(signal, async () => {
      if (isStopping) return;
      isStopping = true;
      await stop();
      program.removeAllListeners(signal);
      program.kill(program.pid, signal);
    });
  }
};
