import { describe, expect, it } from 'bun:test';
import { signalsToHear } from './stop-signals.ts';

describe('which signals Ask Marcel hears', () => {
  it('hears all three when its starter told it to ignore none', () => {
    expect(signalsToHear('Name:\tbun\nSigBlk:\t0000000000000003\nSigIgn:\t0000000000000000\nSigCgt:\t0000000000004003\n')).toEqual(['SIGHUP', 'SIGINT', 'SIGTERM']);
    expect(signalsToHear('a text with no such line')).toEqual(['SIGHUP', 'SIGINT', 'SIGTERM']);
  });

  it('leaves out each one that its starter told it to ignore', () => {
    expect(signalsToHear('Name:\tbun\nSigIgn:\t0000000001001001\n')).toEqual(['SIGINT', 'SIGTERM']);
    expect(signalsToHear('SigIgn:\t0000000000000002\n')).toEqual(['SIGHUP', 'SIGTERM']);
    expect(signalsToHear('SigIgn:\t0000000000004000\n')).toEqual(['SIGHUP', 'SIGINT']);
  });

  it('leaves the closing terminal alone where the system does not tell', () => {
    expect(signalsToHear(undefined)).toEqual(['SIGINT', 'SIGTERM']);
  });
});
