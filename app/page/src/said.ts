// What the owner said and the plan doesn't have yet. It is kept in the browser before it goes out, and leaves this list only
// when a look shows that the plan has it, or when the owner lets it go. The page has no other record of it: whatever it shows
// as on its way or not saved is read from here, in every tab and after every reload.
import type { Asked, Screen } from "blueprint-sdk";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { ask as send, type Refusal, refusal } from "./blueprint.ts";
import { isObject, same } from "./compare.ts";
import { isText, keep, kept, names, version, watch } from "./kept.ts";

export type Press = Extract<Asked, { do: "say" | "approve" | "drop" }>;
export type Said = {
  /** It goes out with this one every time, so Blueprint counts it once. The line that comes of it has it too. */
  id: string;
  ask: Press;
  /** The version of the plan that they pressed on. */
  rev: number;
  /** When its turn is. That of a yes comes five seconds after the press. */
  turn: number;
  /** The page where they pressed. */
  by: string;
  /** What the decision, or the thing to set up, is about. */
  about?: string | undefined;
  /** The name of the field that the words stand in. */
  field?: string | undefined;
  /** It went out. */
  isOut?: boolean;
  /** When it was over. A look that began later shows what became of it. */
  ended?: number;
  /** Why it isn't saved. `past`: a yes, and something that they said before it isn't saved. `old`: they approved since. */
  why?: Refusal | "away" | "past" | "old";
};
type Args = { on?: string; seen?: true; saw?: string; choose?: string; words?: string; says?: string; ready?: boolean; taken?: true; stop?: true };
export const argsOf = ({ ask }: Said): Args => (ask.do === "say" ? ask.args : {});
export const textOf = (one: Said) => argsOf(one).words ?? argsOf(one).says;
export const isYes = ({ ask }: Said) => ask.do === "approve";
/** It went out and didn't come back with a yes. Only a look after that tells whether it is approved all the same. */
export const isInDoubt = (one: Said, began: number) => !!one.why && one.why !== "past" && began < (one.ended ?? 0);

/** It got no answer, and no look since then tells what became of it. */
const isUnknown = (one: Said, began: number) => one.why === "away" && began < (one.ended ?? 0);

/** The way that the owner took on a decision and the agent didn't write yet. */
export const wayOn = ({ lines }: Screen, on: string) => lines.findLast((line) => line.on === on && line.chosen && !line.closed)?.words;

/** It came to the plan, also when the agent handled it already or changed that place since. */
const isLine = ({ lines }: Screen, { id }: Said) => lines.some((line) => line.id === id);
/** What a look from after the end shows without a line of its own: the plan is as they wanted it. */
const KINDS = {
  choose: ({ on = "", saw, choose }: Args, screen: Screen, key: string) => {
    const all = screen.plan.decisions as { key: string; decided: string }[] | undefined;
    const stands = wayOn(screen, on) ?? all?.find((one) => one.key === key)?.decided;
    return screen.seen[key]?.saw === saw && stands === choose;
  },
  /** The same words may stand there from before. */
  words: () => false,
  says: ({ on, says }: Args, { wrote, marks }: Screen, key: string) => wrote[key]?.says === says && wrote[key]?.mark === marks[on ?? ""],
  ready: ({ saw, ready }: Args, screen: Screen, key: string) => (screen.ready[key]?.saw === saw) === ready,
  taken: (_: Args, { lines }: Screen, key: string) => lines.some((line) => `${line.n}` === key && line.closed),
  seen: ({ saw }: Args, { seen }: Screen, key: string) => seen[key]?.saw === saw,
  stop: (_: Args, { stage }: Screen) => stage !== "approved",
};
type Kind = keyof typeof KINDS;
const kindOf = (one: Said) => (Object.keys(KINDS) as Kind[]).find((kind) => kind in argsOf(one));
function stands(screen: Screen, one: Said): boolean {
  const kind = kindOf(one);
  if (kind) return KINDS[kind](argsOf(one), screen, argsOf(one).on?.replace(/^[^/]*\//, "") ?? "");
  return isYes(one) && (screen.stage === "approved" || screen.stage === "done" || (screen.approved?.rev ?? 0) > one.rev);
}
const isSame = (a: Said, b: Said) => a.ask.do === b.ask.do && kindOf(a) === kindOf(b) && argsOf(a).on === argsOf(b).on;
/** It isn't saved, and stands in the way of a yes until they press there again or leave it. The others are over with the next press. */
export const isLost = (one: Said) => !!one.why && !isYes(one) && one.ask.do !== "drop" && !["seen", "stop"].includes(kindOf(one) ?? "");

/** All that the owner wrote or pressed and the plan doesn't have, each once. Their yes is told by itself. */
export type Open = {
  going: Said[];
  maybe: Said[];
  lost: Said[];
  /** The names of the fields with words that never went out. */
  typed: string[];
};
/** Whoever says something about all that the owner said has it from here: nothing else knows all of it. */
export function openOf(at: string, said: Said[], began: number): Open {
  const all = said.filter((one) => !isYes(one));
  const typed = names(`draft/${at}/`).filter((name) => {
    const text = kept(`draft/${at}/${name}`, isText)?.trim();
    return !!text && !all.some((one) => one.field === name && textOf(one) === text);
  });
  return {
    going: all.filter((one) => !one.why),
    maybe: all.filter((one) => isUnknown(one, began)),
    lost: all.filter((one) => one.why && !isUnknown(one, began)),
    typed,
  };
}

const isSaid = (x: unknown): x is Said =>
  isObject(x) && isText(x.id) && isText(x.by) && typeof x.turn === "number" && typeof x.rev === "number" && isObject(x.ask) &&
  isText(x.ask.project) && isText(x.ask.plan) &&
  (x.ask.do === "drop" || (isObject(x.ask.args) && ((x.ask.do === "say" && isText(x.ask.args.on)) || (x.ask.do === "approve" && isText(x.ask.args.saw)))));
const draftOf = (at: string, { field }: Said) => `draft/${at}/${field}`;
/** Each has a key of its own, so two tabs never write over each other's. */
const put = (at: string, one: Said) => keep(`said/${at}/${one.id}`, one);
const forget = (at: string, one: Said) => keep(`said/${at}/${one.id}`, undefined);
/** All of a plan, in the order in which they go out. */
const saidOn = (at: string): Said[] =>
  names(`said/${at}/`).flatMap((id) => kept(`said/${at}/${id}`, isSaid) ?? []).sort((a, b) => a.turn - b.turn);

/** This page. Its lock is free again once it closed, however that came about. */
const ME = crypto.randomUUID();
void navigator.locks.request(ME, () => new Promise(() => {}));

const isWaiting = (one: Said) => isYes(one) && one.by === ME && !one.isOut && one.ended === undefined;

/** What is so now, from a look that began then. */
type Now = { screen: Screen; began: number };
/**
 * The plan has it. That is the one end of whatever is saved, also when its answer is late or got lost. Its line shows that in
 * any look, so none has words both in the plan and in their field. The rest may be from before the press, or from somebody
 * else, so it counts only in a look that began after the end.
 */
const isThere = (one: Said, now: Now) =>
  isLine(now.screen, one) || (one.ended !== undefined && now.began >= one.ended && (!one.why || stands(now.screen, one)));
/** Nobody has to be told of it any more. Whoever empties the field throws the words away. */
const isOver = (at: string, one: Said, now: Now) =>
  isThere(one, now) || (!!one.why && (now.screen.stage === "dropped" || (one.field !== undefined && !kept(draftOf(at, one), isText))));
function settle(at: string, one: Said, now: Now): void {
  forget(at, one);
  if (!isThere(one, now)) return;
  // It leaves its field, unless they went on writing there. Words that aren't saved come back into it.
  if (one.field === undefined || kept(draftOf(at, one), isText)?.trim() !== textOf(one)) return;
  const lost = saidOn(at).find((other) => other.why && other.field === one.field);
  keep(draftOf(at, one), lost && textOf(lost));
}
/**
 * What isn't in the plan yet, and whether all that is over left the list. The yes of another tab is told there, for as
 * long as that one is open. Every page of a plan stands in line to send what waits, so whoever is left goes on.
 */
export function useSaid(at: string, now: Now | undefined): [Said[], boolean] {
  const news = useSyncExternalStore(watch, version);
  // oxlint-disable-next-line react/exhaustive-deps
  const all = useMemo(() => saidOn(at), [at, news]);
  const over = now ? all.filter((one) => isOver(at, one, now)) : [];
  useLayoutEffect(() => {
    if (now) for (const one of over) settle(at, one, now);
  });
  const waits = now && all.filter((one) => one.ended === undefined).map(({ id }) => id).join();
  useEffect(() => {
    if (waits) void run(at);
  }, [at, waits]);
  return [all.filter((one) => !over.includes(one) && (!isYes(one) || one.by === ME || one.why)), over.length === 0];
}

/** So long the owner can take an approval back. */
const UNDO = 5000;
let last = 0;
/** No two presses of a page have the same. */
const tick = () => (last = Math.max(Date.now(), last + 1));

export function say(at: string, ask: Press, more: Pick<Said, "rev" | "about" | "field">): void {
  const one: Said = { id: crypto.randomUUID(), ask, by: ME, turn: tick(), ...more };
  if (isYes(one)) one.turn += UNDO;
  for (const old of saidOn(at)) {
    if (!old.why || (isLost(old) && !isSame(old, one))) continue;
    // Words add something. When only the answer got lost, they go out as the same press and count once, unless an approval came
    // after them. Every other press sets how something stands now, whatever came in between, so it is a press of its own.
    if (argsOf(one).words !== undefined && old.why !== "old" && same(old.ask, ask)) one.id = old.id;
    forget(at, old);
  }
  put(at, one);
}
/** They saw that it isn't saved, and leave it like that. */
export const leave = (at: string, fits: (one: Said) => boolean) => saidOn(at).filter((one) => one.why && fits(one)).forEach((one) => forget(at, one));
export const undo = (at: string) => saidOn(at).filter(isWaiting).forEach((one) => forget(at, one));
/** They leave the screen with the Undo, so the yes takes its turn at once. */
export function hurry(at: string): void {
  for (const one of saidOn(at).filter(isWaiting)) put(at, { ...one, turn: tick() });
  void run(at);
}

/** Sends all of a plan, one after the other. One tab at a time does that for all of them. */
const run = (at: string): Promise<void> =>
  navigator.locks.request(`said/${at}`, async () => {
    for (;;) {
      const one = saidOn(at).find((one) => one.ended === undefined);
      if (!one) return;
      if (isYes(one) && one.by !== ME) {
        // Only the page with the Undo sends a yes.
        void navigator.locks.request(one.by, () => {
          inherit(at, one);
          void run(at);
        });
        return;
      }
      const wait = one.turn - Date.now();
      if (isWaiting(one) && wait > 0) return void setTimeout(run, wait, at);
      if (isWaiting(one) && saidOn(at).some(isLost)) {
        end(at, one, "past");
        continue;
      }
      if (one.by !== ME) {
        // Of a page that may be long gone. What they approved since counts, and not what they pressed before it.
        const { project, plan } = one.ask;
        const got = await send({ do: "read", project, plan }).catch(() => undefined);
        const isOld = ((got?.result as Screen | undefined)?.approved?.rev ?? 0) > one.rev;
        const why = got ? (refusal(got) ?? (isOld ? "old" : undefined)) : "away";
        if (why) {
          end(at, one, why);
          continue;
        }
      }
      const out = { ...one, isOut: true };
      put(at, out);
      end(at, out, await send({ ...one.ask, id: one.id }).then(refusal, () => "away" as const));
    }
  });

/**
 * The page with this yes is gone. When it went out, nobody heard what became of it, and the same one tells: Blueprint counts
 * it once, and only for the text that they saw. Otherwise its Undo was still there, and it never goes out.
 */
function inherit(at: string, { id, by }: Said): void {
  const left = saidOn(at).find((one) => one.id === id && one.by === by && one.ended === undefined);
  if (left?.isOut) put(at, { ...left, by: ME });
  else if (left) end(at, left, "away");
}

function end(at: string, one: Said, why: Said["why"]): void {
  // A look may have ended it before its answer came.
  if (!saidOn(at).some(({ id, ended }) => id === one.id && ended === undefined)) return;
  // What isn't saved stands in its field.
  if (why && one.field !== undefined && !kept(draftOf(at, one), isText)) keep(draftOf(at, one), textOf(one));
  // That they looked at something before they approved is nothing to tell.
  if (why === "old" && kindOf(one) === "seen") return forget(at, one);
  // Of the presses on one place only the last counts. Each of their words does.
  if (why && textOf(one) === undefined && saidOn(at).some((later) => later.turn > one.turn && isSame(later, one))) return forget(at, one);
  put(at, { ...one, ended: Date.now(), ...(why && { why }) });
}

const plans = () => new Set(names("said/").map((name) => name.slice(0, name.lastIndexOf("/"))));
/** Whatever an earlier page didn't get to send. */
export const resume = () => plans().forEach((at) => void run(at));
// They did press Approve. When nothing stands in its way, it still goes out while the page closes.
addEventListener("pagehide", () => {
  for (const at of plans()) {
    const all = saidOn(at);
    const one = all.find((one) => one.ended === undefined);
    if (!one || !isWaiting(one) || all.some(isLost)) continue;
    put(at, { ...one, isOut: true, turn: tick() });
    void send({ ...one.ask, id: one.id }, true).catch(() => {});
  }
});
