// What the owner said and the plan doesn't have yet. It is kept in the browser before it goes out, and leaves this list only
// when a look shows that the plan has it, or when the owner lets it go. The page has no other record of it: whatever it shows
// as on its way or not saved is read from here, in every tab and after every reload.
import type { Asked, Screen } from "blueprint-sdk";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ask as send, type Refusal, refusal } from "./blueprint.ts";
import { isObject, same } from "./compare.ts";
import { isText, keep, kept, names, version, watch } from "./kept.ts";
import { wrote } from "./saw.ts";

export type Press = Extract<Asked, { do: "say" | "approve" | "drop" }>;
export type Said = {
  /** It goes out with this one every time, so Blueprint counts it once. */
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
  /** Why it isn't saved. `past`: a yes, and something that they said before it isn't saved. */
  why?: Refusal | "away" | "past";
};
type Args = { on?: string; saw?: string; choose?: string; words?: string; says?: string; ready?: boolean };
export const argsOf = ({ ask }: Said): Args => (ask.do === "say" ? ask.args : {});
export const textOf = (one: Said) => argsOf(one).words ?? argsOf(one).says;
export const isYes = ({ ask }: Said) => ask.do === "approve";
/** It went out and didn't come back with a yes. Only a look after that tells whether it is approved all the same. */
export const isInDoubt = (one: Said, began: number) => !!one.why && one.why !== "past" && began < (one.ended ?? 0);

/** The way that the owner took on a decision and the agent didn't write yet. */
export const wayOn = ({ lines }: Screen, on: string) => lines.findLast((line) => line.on === on && line.chosen && !line.closed)?.words;

const KINDS = {
  choose: ({ on, saw, choose }: Args, screen: Screen, key: string) => {
    const all = screen.plan.decisions as { key: string; decided: string }[] | undefined;
    return screen.seen[key]?.saw === saw && (wayOn(screen, on ?? "") ?? all?.find((one) => one.key === key)?.decided) === choose;
  },
  words: ({ on, words }: Args, { lines }: Screen) => lines.some((line) => line.by === "owner" && line.on === on && line.words === words && !line.closed),
  says: ({ on, says }: Args, { wrote, marks }: Screen, key: string) => wrote[key]?.says === says && wrote[key]?.mark === marks[on ?? ""],
  ready: ({ saw, ready }: Args, screen: Screen, key: string) => (screen.ready[key]?.saw === saw) === ready,
  taken: (_: Args, { lines }: Screen, key: string) => lines.some((line) => `${line.n}` === key && line.closed),
  seen: ({ saw }: Args, { seen }: Screen, key: string) => seen[key]?.saw === saw,
  stop: (_: Args, { stage }: Screen) => stage !== "approved",
};
type Kind = keyof typeof KINDS;
const kindOf = (one: Said) => (Object.keys(KINDS) as Kind[]).find((kind) => kind in argsOf(one));
/** Whether the plan has it, whatever became of the answer. */
function has(screen: Screen, one: Said): boolean {
  if (screen.stage === "dropped") return true;
  const kind = kindOf(one);
  if (kind) return KINDS[kind](argsOf(one), screen, argsOf(one).on?.replace(/^[^/]*\//, "") ?? "");
  return isYes(one) && (screen.stage === "approved" || screen.stage === "done" || (screen.approved?.rev ?? 0) > one.rev);
}
const isSame = (a: Said, b: Said) => a.ask.do === b.ask.do && kindOf(a) === kindOf(b) && argsOf(a).on === argsOf(b).on;
/** It isn't saved, and stands in the way of a yes until they press there again or leave it. The others are over with the next press. */
export const isLost = (one: Said) => !!one.why && !isYes(one) && one.ask.do !== "drop" && !["seen", "stop"].includes(kindOf(one) ?? "");

const isSaid = (x: unknown): x is Said =>
  isObject(x) && isText(x.id) && isText(x.by) && typeof x.turn === "number" && isObject(x.ask) && ["say", "approve", "drop"].includes(`${x.ask.do}`);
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
/** Nobody has to be told of it any more. */
const isOver = (at: string, one: Said, now: Now) =>
  // Whoever empties the field throws the words away.
  (!!one.why && one.field !== undefined && !kept(draftOf(at, one), isText)) ||
  (one.ended !== undefined && now.began >= one.ended && (!one.why || has(now.screen, one)));
/** What isn't in the plan yet. The yes of another tab is told there, for as long as that one is open. */
export function useSaid(at: string, now: Now | undefined): Said[] {
  const news = useSyncExternalStore(watch, version);
  // oxlint-disable-next-line react/exhaustive-deps
  const said = useMemo(() => saidOn(at).filter((one) => !now || !isOver(at, one, now)), [at, now, news]);
  useEffect(() => {
    if (now) for (const one of saidOn(at)) if (isOver(at, one, now)) forget(at, one);
  }, [at, now, said]);
  return said.filter((one) => !isYes(one) || one.by === ME || one.why);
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
    // Its answer may only have got lost. With the same id it counts once.
    if (same(old.ask, ask)) one.id = old.id;
    forget(at, old);
  }
  put(at, one);
  void run(at);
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
        // Only the page with the Undo sends a yes. When that page is gone, the yes didn't go out.
        void navigator.locks.request(one.by, () => {
          if (saidOn(at).some(({ id, ended }) => id === one.id && ended === undefined)) end(at, one, "away");
          void run(at);
        });
        return;
      }
      const wait = one.turn - Date.now();
      if (isYes(one) && wait > 0) return void setTimeout(run, wait, at);
      if (isYes(one) && saidOn(at).some(isLost)) {
        end(at, one, "past");
        continue;
      }
      put(at, { ...one, isOut: true });
      end(at, one, await send({ ...one.ask, id: one.id }).then(refusal, () => "away" as const));
    }
  });

function end(at: string, one: Said, why: Said["why"]): void {
  const all = saidOn(at);
  if (one.field !== undefined) {
    const draft = kept(draftOf(at, one), isText) ?? "";
    // What is saved leaves its field, unless they went on writing there. What isn't saved stands in it.
    const lost = why ? one : all.find((other) => other.why && other.field === one.field);
    if (why ? !draft : draft.trim() === textOf(one)) keep(draftOf(at, one), lost && textOf(lost));
  }
  const { on, says } = argsOf(one);
  if (!why && on && says !== undefined) wrote(at, on, says);
  // Of the presses on one place only the last counts. Each of their words does.
  if (why && textOf(one) === undefined && all.some((later) => later.turn > one.turn && isSame(later, one))) return forget(at, one);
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
    if (one && isWaiting(one) && !all.some(isLost)) void send({ ...one.ask, id: one.id }, true).catch(() => {});
  }
});
