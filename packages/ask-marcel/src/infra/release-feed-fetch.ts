import { RELEASE_FILE_LIMIT } from '../domain/release-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { ReleaseFeed, ReleaseFeedError } from '../use-cases/ports/release-feed.ts';

export const RELEASE_FILE_ADDRESS = 'https://raw.githubusercontent.com/ask-marcel/ask-marcel/main/latest.json';

// For the connection and the whole answer together.
const LIMIT_MS = 5000;

// Reads no further than the limit, whatever the server says about the length.
const shortText = async (body: ReadableStream<Uint8Array>): Promise<Result<string, ReleaseFeedError>> => {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let [text, bytes] = ['', 0];
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    bytes += part.value.length;
    if (bytes > RELEASE_FILE_LIMIT) {
      await reader.cancel();
      return err({ kind: 'too-large', message: `more than ${RELEASE_FILE_LIMIT} bytes` });
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return ok(text);
};

// One GET with no data about the user, the company or the version in use. The name of the program replaces the one that Bun
// sends. A redirect is refused: the address of the file is fixed.
export const createReleaseFeed = (limitMs: number = LIMIT_MS): ReleaseFeed => ({
  read: async () => {
    try {
      const response = await fetch(RELEASE_FILE_ADDRESS, { redirect: 'error', signal: AbortSignal.timeout(limitMs), headers: { 'user-agent': 'ask-marcel' } });
      if (response.status !== 200 || response.body === null) {
        await response.body?.cancel();
        return err({ kind: 'refused', message: `status ${response.status}` });
      }
      return await shortText(response.body);
    } catch (error) {
      return err({ kind: 'not-reached', message: formatError(error) });
    }
  },
});
