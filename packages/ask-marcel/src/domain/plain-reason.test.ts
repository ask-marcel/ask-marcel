import { describe, expect, it } from 'bun:test';
import { lastTryReason, plainReason } from './plain-reason.ts';

const NOT_FOUND = 'Microsoft does not find it any more. It was perhaps moved or deleted.';
const NO_NETWORK = 'there was no network. Ask Marcel tries again by itself.';
const NO_ANSWER = 'Microsoft did not answer. Ask Marcel tries again by itself.';
const SAME_NAME = 'another one has the same name. Give one of them a new name.';
const NO_WRITE = 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.';
const NOT_KNOWN = 'Ask Marcel does not know why. If this line stays for some days, ask for help.';

// The raw texts have the form of `ask-marcel-office-sync` 0.3.0 and of its Graph client.
describe('the reason that the owner reads', () => {
  it.each([
    ['fetch failed (GET /me/chats) — transient; retry once before treating as permanent', 'there was no network. Ask Marcel tries again by itself.'],
    ['Unable to connect. Is the computer able to access the url? (GET /me/chats)', 'there was no network. Ask Marcel tries again by itself.'],
    ['request timed out after 60s (GET /sites) — transient; retry once before treating as permanent', 'Microsoft did not answer. Ask Marcel tries again by itself.'],
    ['TooManyRequests: Application is over its limit', 'Microsoft is busy. Ask Marcel tries again by itself.'],
    ['activityLimitReached: The request was refused', 'Microsoft is busy. Ask Marcel tries again by itself.'],
    ['HTTP 503 with no error body (path: /v1.0/sites)', 'Microsoft is busy. Ask Marcel tries again by itself.'],
    ['accessDenied: no', 'Microsoft refused the access. Ask its owner to give you access.'],
    ['Access denied', 'Microsoft refused the access. Ask its owner to give you access.'],
    ['HTTP 401 with no error body', 'your sign-in to Microsoft ended. Sign in again.'],
    ['notAllowed: Access to this site has been blocked. Please contact the administrator.', 'Microsoft refused the access. Ask its owner to give you access.'],
    ['HTTP 403 with no error body', 'Microsoft refused the access. Ask its owner to give you access.'],
    ['HTTP 404 with no error body', NOT_FOUND],
    ['itemNotFound: The resource could not be found.', NOT_FOUND],
    ['Request_ResourceNotFound: Resource x does not exist', NOT_FOUND],
    ['NotFound: no plan', NOT_FOUND],
    ['getaddrinfo ENOTFOUND graph.example', NO_NETWORK],
    ['ECONNRESET: closed', NO_NETWORK],
    ['The socket connection was closed unexpectedly', NO_NETWORK],
    ['socket hang up', NO_NETWORK],
    ['ETIMEDOUT: connect', NO_ANSWER],
    ['the time out was reached', NO_ANSWER],
    ['serviceNotAvailable: later', NO_ANSWER],
    ['generalException: General exception while processing', NO_ANSWER],
    ['InternalServerError: an error', NO_ANSWER],
    ['no channel chosen for Socket connection team', 'no part of it is chosen for the copy.'],
    ['Conflict: no channel chosen for it', NOT_KNOWN],
    ['Conflict: another list has the folder of it', NOT_KNOWN],
    ['Conflict: the folder of the title it', NOT_KNOWN],
    ['Conflict (Forbidden City)', NOT_KNOWN],
    ['another list has the folder Busy; give this list another name', SAME_NAME],
    ['the folder of the title Access denied holds another plan; rename one of them', SAME_NAME],
    ['no record of the notebook Throttling', NOT_KNOWN],
    ['no record of the plan Timeout', NOT_KNOWN],
    ['Conflict: no (GET /sites/Too many) at /sites/Forbidden', NOT_KNOWN],
    [
      'this computer does not know the time zone the chats were filed in (Nowhere/Town), so no chat was read or filed.',
      'this computer does not know the time zone of your chats. Update Ask Marcel, or use the computer that made the copy.',
    ],
    ['write-failed: ENOSPC: no space left on device', 'your disk is full. Make some space.'],
    ['EBUSY: resource busy or locked', NO_WRITE],
    ['transient: timeout', 'Microsoft did not answer. Ask Marcel tries again by itself.'],
    ['request aborted (GET /sites)', 'Microsoft did not answer. Ask Marcel tries again by itself.'],
    ['Forbidden: the tenant refused it', 'Microsoft refused the access. Ask its owner to give you access.'],
    ['no sign-in. Run `ask-marcel-office-auth login` to sign in.', 'your sign-in to Microsoft ended. Sign in again.'],
    ['Conflict: refused (HTTP 403)', 'Microsoft refused the access. Ask its owner to give you access.'],
    ['Microsoft Graph refused the token (HTTP 401). Ask for a new one.', 'your sign-in to Microsoft ended. Sign in again.'],
    ['Conflict: refused (HTTP 403 Garden)', NOT_KNOWN],
    ['no channel chosen for Garden', 'no part of it is chosen for the copy.'],
    ['write-failed: EACCES: /home/sam/store/a.md', NO_WRITE],
    ["BadRequest: Parameter 'DeltaToken' not supported (/home/sam)", NOT_KNOWN],
  ])('of "%s" has plain words', (raw, plain) => {
    expect(plainReason(raw)).toBe(plain);
  });

  it('of a list that came only in part says that it is asked again, also behind the step that failed', () => {
    const only = 'Microsoft sent only a part of the list. Ask Marcel tries again by itself.';

    expect(plainReason('Microsoft gave the same page of the list two times, so the rest of the list is not known')).toBe(only);
    expect(lastTryReason('failed at listTasks: Microsoft gave the same page of the list two times, so the rest of the list is not known')).toBe(
      'Microsoft sent only a part of the list. Ask for it again.'
    );
    expect(plainReason('no Teams chat is named the same page of the list')).toBe(NOT_KNOWN);
  });
});
