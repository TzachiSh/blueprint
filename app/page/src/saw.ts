// What the owner last had on the screen of a plan. A place counts as seen only with the text that was shown, so what a
// decision screen doesn't show stays as it was before. In a browser that never showed the plan, the approved one counts.
import type { Screen } from "blueprint-sdk";
import { compare, isObject, type News, type Places, places, same } from "./compare.ts";
import { keep, kept } from "./kept.ts";

type Saw = {
  /** Of the screen that was seen last. */
  rev: number;
  /** Each place as it was last on the screen. */
  seen: Places;
  /** The whole plan was on the screen once, so a place that isn't in `seen` wasn't in the plan. */
  all: boolean;
  /** The newest plan that came to this browser. */
  content: Places;
  /** `seen` and `all`, from before `content` came. What differs from it is new, until the plan changes again. */
  base: Places;
  baseAll: boolean;
  /** What the owner wrote into `content` themselves. */
  own: Places;
};
/** What the plan on the screen is compared with. */
export type Base = Pick<Saw, "base" | "baseAll">;

/** How it is kept: `seen` once, and of the others only what differs. Another number for another shape. */
type Differs = Record<string, [] | [unknown]>;
type Stored = { v: 2; rev: number; seen: Places; all: boolean; content: Differs; base: Differs; baseAll: boolean; own: Places };
const isDiffers = (x: unknown): x is Differs => isObject(x) && Object.values(x).every((one) => Array.isArray(one) && one.length < 2);
const isStored = (x: unknown): x is Stored =>
  isObject(x) && x.v === 2 && typeof x.rev === "number" && typeof x.all === "boolean" && typeof x.baseAll === "boolean" &&
  isObject(x.seen) && isObject(x.own) && isDiffers(x.content) && isDiffers(x.base);

const differs = (from: Places, to: Places): Differs =>
  Object.fromEntries(compare(from, to).map(({ on, now }) => [on, now === undefined ? [] : [now]]));
function apply(from: Places, more: Differs): Places {
  const all = { ...from };
  for (const [on, one] of Object.entries(more)) {
    if (one.length === 0) delete all[on];
    else all[on] = one[0];
  }
  return all;
}

function load(at: string): Saw | undefined {
  const is = kept(`saw/${at}`, isStored);
  return is && { ...is, content: apply(is.seen, is.content), base: apply(is.seen, is.base) };
}
function save(at: string, { rev, seen, all, content, base, baseAll, own }: Saw): void {
  const is: Stored = { v: 2, rev, seen, all, content: differs(seen, content), base: differs(seen, base), baseAll, own };
  if (!same(is, kept(`saw/${at}`, isStored))) keep(`saw/${at}`, is);
}

/** A plan came, and is shown from now on. Gives what the owner saw before it. */
export function arrive(at: string, screen: Screen): Base {
  const now = places(screen.plan);
  if (screen.stage === "done" || screen.stage === "dropped") {
    keep(`saw/${at}`, undefined);
    return { base: now, baseAll: true };
  }
  let saw: Saw = load(at) ?? { rev: 0, seen: {}, all: false, content: now, base: {}, baseAll: false, own: {} };
  const { approved } = screen;
  if (approved && approved.rev > saw.rev) {
    const seen = places(approved.plan);
    saw = { rev: approved.rev, seen, all: true, content: seen, base: seen, baseAll: true, own: {} };
  }
  if (!same(saw.content, now)) saw = { ...saw, content: now, base: saw.seen, baseAll: saw.all, own: {} };
  save(at, saw);
  return saw;
}

/** These places are on the screen, or all of the plan. */
export function see(at: string, screen: Screen, only?: string[]): void {
  const saw = load(at);
  if (!saw) return;
  const now = places(screen.plan);
  const seen = only ? { ...saw.seen, ...Object.fromEntries(only.filter((on) => on in now).map((on) => [on, now[on]])) } : now;
  save(at, { ...saw, seen, all: saw.all || !only, rev: Math.max(saw.rev, screen.rev) });
}

/** The owner wrote this place themselves, and it was saved. */
export function wrote(at: string, on: string, value: unknown): void {
  const saw = load(at);
  if (!saw) return;
  const is = { [on]: value };
  save(at, { ...saw, seen: { ...saw.seen, ...is }, content: { ...saw.content, ...is }, base: { ...saw.base, ...is }, own: { ...saw.own, ...is } });
}

/** Whether somebody else changed something between these two. What the owner wrote, here or in another tab, doesn't count. */
export function hasChanged(at: string, old: Screen, now: Screen): boolean {
  const before = new Map(old.lines.map((line) => [line.n, line]));
  if (now.lines.some((line) => (line.by === "agent" ? !before.has(line.n) : !!line.how && !before.get(line.n)?.how))) return true;
  const own = load(at)?.own ?? {};
  return compare(places(old.plan), places(now.plan)).some((one) => !(one.on in own && same(own[one.on], one.now)));
}

/** Every place that isn't as the owner last saw it. What they never saw can't be compared. */
export const newsOf = (screen: Screen, { base, baseAll }: Base): News[] =>
  compare(base, places(screen.plan)).filter(({ on }) => baseAll || on in base);
