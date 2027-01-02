// A page from before kept what somebody typed and what they said under other names, `draft/` and `said/`. A tab that still has that page
// goes on writing there, so each start moves what it finds, and whoever sends waits for the turn of such a tab too.
// All of this goes out together in the next pull request.
import { isObject } from "./compare.ts";
import { isStored, isText, keep, kept, names } from "./kept.ts";
import { draft, draftOf, saidOn, textOf } from "./said.ts";

/** The turn to send as a tab from before asks for it. */
export const inTurn = (at: string, sends: () => Promise<void>): Promise<void> => navigator.locks.request(`said/${at}`, sends);

export function move(): void {
  for (const name of names("said/")) {
    const one = kept(`said/${name}`, isObject);
    // What still has its Undo in that tab stays there until it is over.
    if (!one || ((one.hasUndo || (isObject(one.ask) && one.ask.do === "approve")) && Number(one.turn) > Date.now())) continue;
    // With the same id it is the same press, and this page knows better what became of it.
    if (!isStored(`press/${name}`)) keep(`press/${name}`, one);
    if (isStored(`press/${name}`)) keep(`said/${name}`, undefined);
  }
  for (const name of names("draft/")) {
    const text = kept(`draft/${name}`, isText);
    const [, at, field] = /^([^/]+\/[^/]+)\/(.+)$/.exec(name) ?? [];
    // One field has one text, and none is thrown away. So this one waits for a start at which the field is free.
    if (!text || at === undefined || field === undefined || draftOf(at, field)) continue;
    const one = saidOn(at).findLast((one) => one.field === field && textOf(one) === text.trim());
    draft(at, field, { text, from: one && { id: one.id, words: textOf(one), isLost: !!one.why } });
    if (isStored(`typed/${name}`)) keep(`draft/${name}`, undefined);
  }
}
