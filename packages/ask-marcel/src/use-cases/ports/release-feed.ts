import type { Result } from '../../domain/result.ts';

export type ReleaseFeedError = { readonly kind: 'not-reached' | 'refused' | 'too-large'; readonly message: string };

// The text of the public file with the newest version. The request says nothing about the user, and it has a time limit.
export type ReleaseFeed = { readonly read: () => Promise<Result<string, ReleaseFeedError>> };
