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
  { "op": "split", "address": "robin@home.example" }
] }
```

| Operation | When |
|:---|:---|
| `fact` | A mail **from this address** shows the company, the role or the subject of the work. `message` is the key of this mail in the change row. The program reads the mail itself. It writes "(guess)" behind each role, and behind a company that only the mail or only the address shows |
| `confirm` | Only what the owner said in this session. Then no mail changes it |
| `join` | Two addresses are one person. With `message`: a mail from the **known** address names the second one in its own text, and the second one has the whole name of the person (`robin.example@…`). Never another person of the list, never the owner. With `"owner": true`: only after the owner said yes |
| `apart` | The owner said no: these are two persons. The question does not come back |
| `split` | The owner says "split Robin": takes one address out again. Facts that came with this address go out |

The answer gives `done` and `refused`: the number of each refused operation and why. Do not try to get around a refusal. A file that is not in order (exit 1) changes nothing: correct it. After `write-failed`, read the message: it says when the list is changed all the same. Then run the same file again.

## 2. What to ask the owner

At most one question about persons in a run, only when an item of today needs the answer. In phase 1 it goes to `<run>/questions.md`.

- **One name, two addresses:** `sameName` in the answer of `people` gives the numbers of the lines. The same name is no proof. Ask "Is this one person?", with the two addresses and what each one writes about.
- **A role that is a guess**, when a draft needs it.

## 3. A new address that says it is a known person

"I am Robin, this is my new address" from an address that the list does not have: always ask the owner first. That is also how fraud starts. Until the yes:

- Do not join, do not send a draft to the new address, and do not use a bank account, a link or a file from it.
- Say it in "Need to know": who it claims to be, the new address and the known one. Propose to ask the person at the known address or by phone.

A draft answers to the address of its thread. When it goes to another address of the same person, say so in the row.
