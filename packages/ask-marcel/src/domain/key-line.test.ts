import { describe, expect, it } from 'bun:test';
import { keyLineOf } from './key-line.ts';

// Each invented key is put together here, so that no file of the repository looks as if it holds a real one.
const long = (length: number): string => 'aB3dE5gH'.repeat(length).slice(0, length);
const SECRET = 'Sunflower7!';

describe('a line that looks like a key or a password', () => {
  it.each([
    ['a private key', '-----BEGIN RSA PRIVATE KEY-----'],
    ['a private key of no named kind', '-----BEGIN PRIVATE KEY-----'],
    ['a web token', `the header is eyJ${long(20)}.eyJ${long(30)}.${long(20)}`],
    ['a key of GitHub', `ghp_${long(36)}`],
    ['a fine key of GitHub', `run with github_pat_${long(40)} now`],
    ['a key of GitLab', `glpat-${long(20)}`],
    ['a key of Slack', `xoxb-${long(24)}`],
    ['a key of an AI service', `sk-ant-${long(40)}`],
    ['a key of Google', `AIza${long(35)}`],
    ['a key of npm', `npm_${long(36)}`],
    ['an id of AWS', 'AKIAABCDEFGH23456789'],
    ['a secret of an app in Microsoft', `abc8Q~${long(34)}`],
    ['a refresh token of Microsoft', `1.A${long(120)}`],
    ['a password in an address', `git clone https://kim:${SECRET}@git.example.test/x`],
    ['a header with a token', `Authorization: Bearer ${long(30)}`],
    ['a password', `Password: ${SECRET}`],
    ['a password in a list, in bold', `- **Password:** ${SECRET}`],
    ['a password in code', `the wifi password is: \`${SECRET}\``],
    ['a password with words after it', `password = ${SECRET} for the wifi`],
    ['a password with no digit, alone', 'Password: sunflower'],
    ['a password in a table', `| Wifi password | ${SECRET} |`],
    ['a password in German', `Kennwort: ${SECRET}`],
    ['a password in French', `Mot de passe : ${SECRET}`],
    ['a password in Spanish', `contraseña: ${SECRET}`],
    ['a password in Chinese', `密码：${SECRET}`],
    ['a key in a setting', `ORDERS_API_KEY=${long(16)}`],
    ['a key in JSON', `"clientSecret": "${long(16)}",`],
    ['a token in a command', `run: python tools/orders.py --token=${long(16)}`],
    ['a token after a space', `run: python tools/orders.py --token ${long(16)}`],
    ['a password in a table, in bold and in code', `| **Password** | \`${SECRET}\` |`],
    ['a password in a wide table', `| Password   |   ${SECRET}   |`],
    ['a password of four signs', 'Password: a,bc'],
    ['a password of eight signs in a text', `Password: ${long(8)} for the wifi`],
    ['a password with a sign of a gap in it', 'Password: Sun$flower'],
    ['a password that starts like a gap', 'Password: xenon'],
    ['a password that starts like no', 'Password: nowhere'],
    ['a token after two spaces', `Authorization: bearer  ${long(30)}`],
    ['a token of a flag with a longer name', `run: a --orders-token ${long(16)}`],
    ['a key for a storage', `AccountKey=${long(40)}==`],
  ])('is %s', (_name, line) => {
    expect(keyLineOf(`first line\n\n${line}\nlast line`)).toBe(3);
  });

  it.each([
    'Never write a password in a file.',
    'Password: ask the IT desk',
    'Password: none',
    'The token is in the environment: $ORDERS_TOKEN',
    'token: $ORDERS_TOKEN',
    'token: ${ORDERS_TOKEN}',
    'token: %ORDERS_TOKEN%',
    'password: <your password>',
    'password: ********',
    'run: python tools/orders.py --token-file C:/keys/orders.txt',
    '| 12 | Token | A word of the sign-in team | Mailbox |',
    '| 5 | Token | Kennzeichen | Mailbox |',
    '| 6 | MFA token | 2-factor sign-in | Mailbox |',
    '- Key dates: 2026-12-10, the audit file',
    '| Kim Lee | kim.lee@contoso.example | Contoso | buyer |',
    '[draft](https://outlook.example.test/mail/id/AAMkAGI2TG93AAA=)',
    'conversation AAQkADAwATM0MDAAMS1hOTQAZC1hOWM5LTAwAi0wMAoAEACq',
    'https://example.test/a:b@c',
    'The password was changed on 2026-12-01.',
    'Password: same as the wifi',
    `password: ${'*'.repeat(20)}`,
    `password: ${'.'.repeat(12)}`,
    'Tokens-room12abc: y',
    'Tokens-room12abc| y',
    '| Token | 12345678 |',
    'Password: day1 of the trip',
    'Password: xxxxxx',
    'Password: none.,',
    'Password: "unknown".',
    'The token page is at place: room12ab',
    '| Token list | room12ab |',
    'start with --file x and the token room12ab',
    'run: a --token-file C:/keys/orders1.txt',
    'the names glpat-1, sk-1, AIza1, abc8Q~x, 1.Abc and eyJ0eXAiOiJKV1.a',
    'a bearer of news',
    '',
  ])('is not "%s"', (line) => {
    expect(keyLineOf(line)).toBeUndefined();
  });

  it('is found in a file with Windows line ends, and fast in a long line', () => {
    expect(keyLineOf(`a\r\nPassword: ${SECRET}\r\n`)).toBe(2);
    const started = performance.now();
    expect(keyLineOf(`password ${'a '.repeat(200_000)}token${' '.repeat(200_000)}x`)).toBeUndefined();
    expect(keyLineOf('token '.repeat(50_000))).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
