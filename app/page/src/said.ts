// What the owner said in this tab and Blueprint didn't save yet, or couldn't. Every screen of a plan draws it from here.
// It goes out one after the other, in the order in which they pressed.
import type { Asked } from "blueprint-sdk";
import { useSyncExternalStore } from "react";
import { press, type Refusal, refusal } from "./blueprint.ts";
import { isText, keep, kept } from "./kept.ts";

export type Said = {
  on: string;
  /** The way that they chose, and what the decision is about. */
  way: string | undefined;
  about: string | undefined;
  /** The mark of what they saw. */
  saw: string | undefined;
  /** The name of the field that the words stand in, and all that stood there. */
  field: string | undefined;
  text: string;
  /** When the answer came. Nothing while it is on its way. The page shows it from a look that began later. */
  ended?: number;
  /** Why it isn't saved. */
  why?: Refusal | "away";
};

const plans = new Map<string, readonly Said[]>();
const watching = new Set<() => void>();
const NOTHING: readonly Said[] = [];
export const saidOn = (at: string) => plans.get(at) ?? NOTHING;
function set(at: string, all: readonly Said[]) {
  plans.set(at, all);
  for (const tell of watching) tell();
}
const watch = (tell: () => void) => {
  watching.add(tell);
  return () => watching.delete(tell);
};
export const useSaid = (at: string) => useSyncExternalStore(watch, () => saidOn(at));

/** On its way, or saved and not yet in what a look that began then gave. */
export const isOut = (one: Said, began: number) => !one.why && (one.ended === undefined || began < one.ended);
/** A choice that isn't saved stays until they press there again. So does a text, for as long as it stands in its field. */
export const isUnsaved = (at: string, one: Said) =>
  !!one.why && (one.way !== undefined || (one.field !== undefined && !!kept(`draft/${at}/${one.field}`, isText)));

const turns = new Map<string, (() => Promise<void>)[]>();
/** After everything that the owner pressed on this plan before. When there is nothing, it starts at once. */
export function inTurn<T>(at: string, work: () => Promise<T>): Promise<T> {
  return new Promise((ok, no) => {
    const all = turns.get(at) ?? [];
    turns.set(at, all);
    all.push(() => work().then(ok, no));
    if (all.length === 1) void run(all);
  });
}
async function run(all: (() => Promise<void>)[]) {
  while (all[0]) {
    await all[0]();
    all.shift();
  }
}

/** What went out goes out of its field. What they typed since stays. */
function clear(at: string, field: string, text: string) {
  const key = `draft/${at}/${field}`;
  const now = kept(key, isText) ?? "";
  if (now.startsWith(text)) keep(key, now.slice(text.length).trimStart() || undefined);
}

/** `true` when it is saved. `began` is that of the look which is on the screen. */
export async function say(at: string, ask: Asked, view: string, began: number, more: Pick<Said, "about" | "field" | "text">): Promise<boolean> {
  const args: { on?: string; choose?: string; saw?: string } = ask.do === "say" ? ask.args : {};
  let one: Said = { on: args.on ?? "plan", way: args.choose, saw: args.saw, ...more };
  const isSame = (other: Said) => other.on === one.on && other.field === one.field;
  // Another press: what wasn't saved is over, but for the choices and the texts on other places.
  set(at, [...saidOn(at).filter((old) => isOut(old, began) || (isUnsaved(at, old) && !isSame(old))), one]);
  const becomes = (is: Partial<Said>) => {
    const next = { ...one, ended: performance.now(), ...is };
    const all = saidOn(at).map((old) => (old === one ? next : old));
    // Of the ways on one decision only the last press counts.
    const isOver = (old: Said, n: number) => old.why && old.way !== undefined && all.slice(n + 1).some((later) => later.on === old.on && later.way !== undefined);
    set(at, all.filter((old, n) => !isOver(old, n)));
    one = next;
  };
  try {
    const why = refusal(await inTurn(at, () => press(ask, view)));
    if (!why && one.field !== undefined) clear(at, one.field, one.text);
    becomes(why ? { why } : {});
    return !why;
  } catch {
    becomes({ why: "away" });
    return false;
  }
}

/** They saw that it isn't saved, and leave it like that. */
export const leave = (at: string, fits: (one: Said) => boolean) => set(at, saidOn(at).filter((one) => !one.why || !fits(one)));
