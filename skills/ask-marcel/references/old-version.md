# Put the old version back

For "put the old version back", or when the new version does not work, for example when its program stops at each start. Name both versions, and do this only on the order of the owner. His plan, copy, plugins and sign-in stay.

After an update, the version before is in `ask-marcel-old/ask-marcel/` beside the skills folder (`update.md`, section 6), with its number in `VERSION.json`.

1. Look that `SKILL.md`, `VERSION.json` and the program are in `ask-marcel-old/ask-marcel/`. If not, change nothing, say that there is no old version to put back, and stop: the owner can install its zip.
2. Finish each undo first, while the new program still runs: does the owner want to take back something that Marcel wrote (`writes.md`, section 1)?
3. Run `background-job --hold` as in `update.md`, section 5, step 1, with the new program. When that one cannot run, use the program in `ask-marcel-old/ask-marcel/bin/`. Run no other command of it there: `paths` would tie the background update to this place.
4. Choose the name of the folder of step 5. Then, before you move anything, tell the owner, with the full paths: "I change the two versions now. The new version goes to <path of ask-marcel-aside>, the old one is in <path of ask-marcel-old>. If I stop in the middle and your agent does not know Ask Marcel any more: move the folder `ask-marcel` from <path of ask-marcel-old> into <skills folder>, and say "run Ask Marcel" in a new session."
5. Make a new empty folder `ask-marcel-aside/` beside the skills folder. Is one there already: take another free name, such as `ask-marcel-aside-2/`, and never delete or overwrite the one that is there. Move `ask-marcel/` from the skills folder into it. Then move `ask-marcel-old/ask-marcel/` into the skills folder.
6. Look that the three parts of step 1 are in the skills folder now, and run `paths` with the program there: the background update starts again. Is a part missing, does `paths` fail, or did a move of step 5 fail, also after one minute and a second try: do "When it does not work" below, and stop. Never do step 7 then.
7. Look that `ask-marcel-old/` is empty or has only `KEEP`, and only then delete it: the next update must not find it. Is anything else in it: delete nothing, and tell the owner.
8. Run `paths` one more time with the same program. Does it fail: do "When it does not work" below, and stop.
9. Say which version is in the skills folder now, and that the owner says "run Ask Marcel" in a new session. Say in this session too: "The new version is in <full path of the folder of step 5>. When the old one works, you can ask me to delete this folder." The old version does not know this folder and never asks. Delete it only when the owner asks.

An old program can refuse a file that the new one wrote: then say so, and change nothing in that file.

## When it does not work

1. Put each version where it was before step 5: first the old one back into `ask-marcel-old/` (make this folder again when it is gone), then the new one into the skills folder. Delete nothing but an empty folder that you made.
2. Run `paths` with the version in the skills folder. When it crashes, the background update stays off: say that.
3. Tell the owner which version is in the skills folder now, and the full path of the other one. When a move back fails too, say which folder he must move, from where and to where.
