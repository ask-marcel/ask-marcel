import type { Pin } from './notice-texts.ts';

type Get = (url: string, options: { readonly signal: AbortSignal }) => Promise<Response>;

const LIMIT_MS = 30_000;
const TRIES = 3;

const bytesOf = async (url: string, get: Get, tries = TRIES): Promise<Uint8Array> => {
  try {
    const answer = await get(url, { signal: AbortSignal.timeout(LIMIT_MS) });
    if (!answer.ok) throw new Error(`the answer is ${answer.status}`);
    return await answer.bytes();
  } catch (error) {
    if (tries > 1) return bytesOf(url, get, tries - 1);
    throw new Error(`cannot get ${url}`, { cause: error });
  }
};

// Gets each text of notice-pins.json one time for all the zips, and refuses a text that is not the pinned one.
export const pinnedTexts = (get: Get = fetch): ((pin: Pin) => Promise<string>) => {
  const texts = new Map<string, Promise<string>>();
  const load = async ({ name, url, sha256 }: Pin): Promise<string> => {
    const bytes = await bytesOf(url, get);
    const found = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
    if (found !== sha256) throw new Error(`the license text of ${name} has the SHA-256 ${found}, not the pinned ${sha256}`);
    return new TextDecoder().decode(bytes);
  };
  return (pin) => {
    const text = texts.get(pin.url) ?? load(pin);
    texts.set(pin.url, text);
    return text;
  };
};
