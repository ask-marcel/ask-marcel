import { afterEach, describe, expect, it } from 'bun:test';
import { createWinstonLogger } from './logger.ts';

const originalWrite = process.stderr.write.bind(process.stderr);
const written: string[] = [];

const captureStderr = (): void => {
  written.length = 0;
  process.stderr.write = (chunk: string): boolean => {
    written.push(chunk);
    return true;
  };
};

const settle = async (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => {
  process.stderr.write = originalWrite;
});

describe('logging what a run is doing', () => {
  it('an event logged at each level reaches stderr, leaving stdout for the command output', async () => {
    captureStderr();
    const logger = createWinstonLogger('info');

    logger.info('run.started');
    logger.warn('plugin.skipped');
    logger.error('collect.failed');
    await settle();

    expect(written.join('')).toContain('run.started');
    expect(written.join('')).toContain('plugin.skipped');
    expect(written.join('')).toContain('collect.failed');
  });

  it('a token attached to an event is redacted so a secret never leaks into logs', async () => {
    captureStderr();
    const logger = createWinstonLogger('info');

    logger.info('collect.started', { token: 'secret-value-123', runId: '2026-11-17-0900' });
    await settle();

    expect(written.join('')).not.toContain('secret-value-123');
    expect(written.join('')).toContain('[REDACTED]');
    expect(written.join('')).toContain('2026-11-17-0900');
  });

  it('an event below the configured level is not written at all', async () => {
    captureStderr();
    const logger = createWinstonLogger('error');

    logger.info('run.started');
    await settle();

    expect(written.join('')).toBe('');
  });
});
