/*
 * Microsoft 365 for the smoke test of a mail (smoke-mail.ts): an Inbox of invented mails, a proxy that leads each address to the server of
 * the test, and an invented token. Nothing here calls Microsoft.
 */
// Microsoft, with an Inbox of invented mails.
const NOW = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
export const HOST = 'graph.microsoft.com';
export const LINE = 'The pump arrives on Tuesday.';
const person = { emailAddress: { name: 'Kai Test', address: 'kai.test@example.com' } };
export type Mail = Readonly<Record<string, unknown>> & { readonly id: string; readonly conversationId: string };
export const mailOf = (id: string, subject: string, content: string): Mail => ({
  id,
  conversationId: `conversation-${id}`,
  internetMessageId: `<${id}@example.com>`,
  parentFolderId: 'inbox',
  subject,
  from: person,
  sender: person,
  toRecipients: [person],
  ccRecipients: [],
  bccRecipients: [],
  isRead: true,
  isDraft: false,
  hasAttachments: false,
  importance: 'normal',
  categories: [],
  flag: { flagStatus: 'notFlagged' },
  createdDateTime: NOW,
  receivedDateTime: NOW,
  sentDateTime: NOW,
  lastModifiedDateTime: NOW,
  bodyPreview: '',
  webLink: `https://outlook.office365.com/owa/?ItemID=${id}`,
  body: { contentType: 'html', content: `<html><body>${content}</body></html>` },
});
const TABLE = '<table><tr><td>pump</td><td>valve</td></tr><tr><td>12</td><td>7</td></tr></table>';
export const FIRST: ReadonlyArray<Mail> = [mailOf('m-1', 'One line', `<p>${LINE}</p>`), mailOf('m-2', 'A table', TABLE)];
const INBOX = { id: 'inbox', displayName: 'Inbox', parentFolderId: 'root', childFolderCount: 0, totalItemCount: 2, unreadItemCount: 0, isHidden: false };
const ME = { id: 'me', displayName: 'Mia Test', mail: 'mia.test@example.com', userPrincipalName: 'mia.test@example.com' };
const json = (value: unknown, status = 200): Response => Response.json(value, { status });
const listOf = (value: ReadonlyArray<unknown>, more = {}): Response => json({ value, ...more });

const DELTA = '/me/mailFolders/inbox/messages/delta';
const mailsFor = (asked: string, search: URLSearchParams, mails: ReadonlyArray<Mail>): Response | undefined => {
  if (asked.startsWith(DELTA)) {
    const known = Number(search.get('$deltatoken') ?? 0);
    return listOf(mails.slice(known), { '@odata.deltaLink': `https://${HOST}/v1.0${DELTA}?$deltatoken=${mails.length}` });
  }
  const conversation = /conversationId eq '([^']+)'/.exec(search.get('$filter') ?? '')?.[1];
  if (asked === '/me/messages') return listOf(mails.filter((mail) => conversation === undefined || mail.conversationId === conversation));
  const one = mails.find(({ id }) => asked === `/me/messages/${id}`);
  return one === undefined ? undefined : json(one);
};
export const answerTo = (request: Request, mails: ReadonlyArray<Mail>): Response => {
  if (request.method !== 'GET') return json({ error: { code: 'ErrorAccessDenied', message: 'this server only reads' } }, 403);
  const { pathname, searchParams } = new URL(request.url);
  const asked = decodeURIComponent(pathname).replace(/^\/(?:v1\.0|beta)/, '');
  const known: Readonly<Record<string, () => Response>> = { '/me': () => json(ME), '/me/mailFolders': () => listOf([INBOX]), '/me/mailFolders/inbox': () => json(INBOX) };
  const answer = known[asked]?.() ?? mailsFor(asked, searchParams, mails);
  if (answer !== undefined) return answer;
  return /\/(?:attachments|childFolders|messages)$/.test(asked) ? listOf([]) : json({ error: { code: 'itemNotFound', message: 'not here' } }, 404);
};

// The proxy: each address that the packed program asks for leads to the server of this script.
export const proxyTo = (port: number): number => {
  type Pipe = { other?: Bun.Socket<Pipe>; waiting: Uint8Array[]; isOpen: boolean };
  const newPipe = (): Pipe => ({ waiting: [], isOpen: false });
  const write = (socket: Bun.Socket<Pipe>, bytes: Uint8Array): void => {
    socket.data.waiting.push(bytes);
    flush(socket);
  };
  const flush = (socket: Bun.Socket<Pipe>): void => {
    for (let [first] = socket.data.waiting; first !== undefined; [first] = socket.data.waiting) {
      const sent = Math.max(0, socket.write(first));
      if (sent < first.length) {
        socket.data.waiting[0] = first.subarray(sent);
        return;
      }
      socket.data.waiting.shift();
    }
  };
  const server = Bun.listen<Pipe>({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open: (socket) => {
        socket.data = newPipe();
      },
      data: async (socket, bytes) => {
        if (socket.data.isOpen) {
          if (socket.data.other !== undefined) write(socket.data.other, new Uint8Array(bytes));
          return;
        }
        socket.data.isOpen = true;
        const inside = await Bun.connect<Pipe>({
          hostname: '127.0.0.1',
          port,
          data: newPipe(),
          socket: { data: (_, answer) => write(socket, new Uint8Array(answer)), drain: flush, close: () => void socket.end() },
        });
        socket.data.other = inside;
        write(socket, new TextEncoder().encode('HTTP/1.1 200 Connection Established\r\n\r\n'));
      },
      drain: flush,
      close: (socket) => {
        socket.data.other?.end();
      },
    },
  });
  return server.port;
};

const coded = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
export const inventedToken = (): string => {
  const expires = Math.floor(Date.now() / 1000) + 7200;
  return [
    coded({ alg: 'none', typ: 'JWT' }),
    coded({ aud: `https://${HOST}`, exp: expires, iat: expires - 7200, scp: 'Mail.Read User.Read', upn: ME.mail, oid: 'me' }),
    'none',
  ].join('.');
};
