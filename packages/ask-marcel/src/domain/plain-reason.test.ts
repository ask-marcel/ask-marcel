import { describe, expect, it } from 'bun:test';
import { plainReason } from './plain-reason.ts';

// The raw texts have the form of `ask-marcel-office-sync` 0.3.0 and of its Graph client.
describe('the reason that the owner reads', () => {
  it.each([
    ['fetch failed (GET /me/chats) — transient; retry once before treating as permanent', 'there was no network. Ask Marcel tries again by itself.'],
    ['Unable to connect. Is the computer able to access the url? (GET /me/chats)', 'there was no network. Ask Marcel tries again by itself.'],
    ['request timed out after 60s (GET /sites) — transient; retry once before treating as permanent', 'Microsoft did not answer. Ask Marcel tries again by itself.'],
    ['TooManyRequests: Application is over its limit', 'Microsoft is busy. Ask Marcel tries again by itself.'],
    ['activityLimitReached: The request was refused', 'Microsoft is busy. Ask Marcel tries again by itself.'],
    ['HTTP 503 with no error body (path: /v1.0/sites)', 'Microsoft is busy. Ask Marcel tries again by itself.'],
    ['accessDenied: no', 'Microsoft refused the access.'],
    ['Access denied', 'Microsoft refused the access.'],
    ['HTTP 401 with no error body', 'Microsoft refused the access.'],
    ['HTTP 403 with no error body', 'Microsoft refused the access.'],
    ['HTTP 404 with no error body', 'Ask Marcel does not know why. Ask Marcel tries again by itself.'],
    ['transient: timeout', 'Microsoft did not answer. Ask Marcel tries again by itself.'],
    ['request aborted (GET /sites)', 'Microsoft did not answer. Ask Marcel tries again by itself.'],
    ['Forbidden: the tenant refused it', 'Microsoft refused the access.'],
    ['no sign-in. Run `ask-marcel-office-auth login` to sign in.', 'your sign-in to Microsoft ended. Sign in again.'],
    ['no channel chosen for Garden', 'no part of it is chosen for the copy.'],
    ['write-failed: EACCES: /home/sam/store/a.md', 'Ask Marcel could not write to your disk. Ask Marcel tries again by itself.'],
    ["BadRequest: Parameter 'DeltaToken' not supported (/home/sam)", 'Ask Marcel does not know why. Ask Marcel tries again by itself.'],
  ])('of "%s" has plain words', (raw, plain) => {
    expect(plainReason(raw)).toBe(plain);
  });
});
