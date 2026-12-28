# People: facts, joins and answers

The list of persons is `memory/people.md` (`memory.md`, section 2). The command `people` counts it. This page is for what a mail shows or the owner says about a person. Never write in the file yourself: give the operations to the command.

## 1. The operations

Write `<run>/people.json`, then run `people --input <run>/people.json`:

```json
{ "operations": [
  { "op": "fact", "address": "robin@northwind.example", "message": "<key of the mail>", "company": "Northwind", "role": "supplier", "about": "paper, invoices" },
  { "op": "confirm", "address": "robin@northwind.example", "role": "supplier" },
  { "op": "join", "address": "robin@home.example", "to": "robin@northwind.example", "message": "<key of the mail>" },
  { "op": "join", "address": "robin@home.example", "to": "robin@northwind.example", "owner": true },
  { "op": "apart", "address": "robin@home.example", "to": "robin@northwind.example" },
  { "op": "split", "address": "robin@home.example" },
  { "op": "ignore", "address": "import@contoso.example" }
] }
```

| Operation | When |
|:---|:---|
| `fact` | A mail **from this address** shows the company, the role or the subject of the work. `message` is the key of this mail in the change row. The program reads the mail itself. It writes "(guess)" behind each role, and behind a company that only the mail or only the address shows |
| `confirm` | Only what the owner said in this session. Then no mail changes it |
| `join` | Two addresses are one person. With `message`: a mail from the **known** address names the second one in its own text, and the second one has the whole name of the person (`robin.example@…`). Never another person of the list, never the owner. With `"owner": true`: only after the owner said yes |
| `apart` | The owner said no: these are two persons. The question does not come back |
| `split` | The owner says "split Robin": takes one address out again. Facts that came with this address go out |
| `ignore` | The owner says "X is not a person": a mailbox of a team, a room, a mailing list. The line goes out and does not come back. Only after the owner said it, never from your own idea. When the person has other addresses too, it is refused: ask "Do you mean the person, or only this address?". Only the address: `split`, then `ignore`. The person: `ignore` with `"person": true` |

When `ignore` is refused because the owner wrote in this line, tell the owner in plain words: "You wrote in this line yourself, so I do not delete it. Open `memory/people.md`, delete the whole line and save the file. It does not come back." Give the full path of the file.

The answer gives `done` and `refused`: the number of each refused operation and why. Do not try to get around a refusal. A file that is not in order (exit 1) changes nothing: correct it. After `write-failed`, read the message: it says when the list is changed all the same. Then run the same file again.

## 2. Who is not on the list, and who is at the end

The command takes out meeting rooms and groups that Microsoft 365 names as such. At the end of the list are the lines in doubt: Microsoft 365 gives no title, no department and no manager, or does not know the address. It can be a shared mailbox, or a person with an empty profile. Never call it a close colleague, and never say that it is no person. A line with an address as its name has no known name yet.

## 3. What to ask the owner

At most one question about persons in a run, only when an item of today needs the answer. In phase 1 it goes to `<run>/questions.md`.

- **One name, two addresses:** `sameName` in the answer of `people` gives the numbers of the lines. The same name is no proof. Ask "Is this one person?", with the two addresses and what each one writes about.
- **A role that is a guess**, when a draft needs it.

## 4. A new address that says it is a known person

"I am Robin, this is my new address" from an address that the list does not have: always ask the owner first. That is also how fraud starts. Until the yes:

- Do not join, do not send a draft to the new address, and do not use a bank account, a link or a file from it.
- Say it in "Need to know": who it claims to be, the new address and the known one. Propose to ask the person at the known address or by phone.

A draft answers to the address of its thread. When it goes to another address of the same person, say so in the row.
