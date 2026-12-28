// What the owner last had on the screen of a plan. A place counts as seen only with the text that was shown, so what a
// decision screen doesn't show stays as it was before. In a browser that never showed the plan, the approved one counts.
import type { Plan, Screen } from "blueprint-sdk";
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
};
/** What the plan on the screen is compared with. */
export type Base = Pick<Saw, "base" | "baseAll">;

/** How it is kept: `seen` once, and of the others only what differs. Another number for another shape. */
type Differs = Record<string, [] | [unknown]>;
type Stored = { v: 2; rev: number; seen: Places; all: boolean; content: Differs; base: Differs; baseAll: boolean };
const isDiffers = (x: unknown): x is Differs => isObject(x) && Object.values(x).every((one) => Array.isArray(one) && one.length < 2);
const isStored = (x: unknown): x is Stored =>
  isObject(x) && x.v === 2 && typeof x.rev === "number" && typeof x.all === "boolean" && typeof x.baseAll === "boolean" &&
  isObject(x.seen) && isDiffers(x.content) && isDiffers(x.base);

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
function save(at: string, { rev, seen, all, content, base, baseAll }: Saw): void {
  const is: Stored = { v: 2, rev, seen, all, content: differs(seen, content), base: differs(seen, base), baseAll };
  if (!same(is, kept(`saw/${at}`, isStored))) keep(`saw/${at}`, is);
}

const isOver = ({ stage }: Screen) => stage === "done" || stage === "dropped";

/** This line of the contract is as the owner's own sentence left it. */
export const isTheirs = ({ wrote, marks }: Screen, on: string): boolean => !!marks[on] && wrote[on.slice("contract/".length)]?.mark === marks[on];
/** With the lines that they wrote themselves since they saw it: those are nothing new to them. */
function withTheirs(saw: Saw, screen: Screen): Saw {
  const theirs = screen.lines.filter((line) => line.by === "owner" && line.rewritten && line.rev > saw.rev && isTheirs(screen, line.on));
  const now = places(screen.plan);
  const is = Object.fromEntries(theirs.map(({ on }) => [on, now[on]]));
  return { ...saw, seen: { ...saw.seen, ...is }, content: { ...saw.content, ...is }, base: { ...saw.base, ...is } };
}
/** Each look at a plan. The agent may change a line of theirs before they ask for the new plan. */
export function look(at: string, screen: Screen): void {
  const saw = load(at);
  if (saw) save(at, withTheirs(saw, screen));
}

/** What the owner saw before this plan. It keeps nothing: that is for `see`. */
export function arrive(at: string, screen: Screen): Saw {
  const now = places(screen.plan);
  if (isOver(screen)) return { rev: screen.rev, seen: now, all: true, content: now, base: now, baseAll: true };
  let saw: Saw = load(at) ?? { rev: 0, seen: {}, all: false, content: now, base: {}, baseAll: false };
  const { approved } = screen;
  if (approved && approved.rev > saw.rev) {
    const seen = places(approved.plan);
    saw = { rev: approved.rev, seen, all: true, content: seen, base: seen, baseAll: true };
  }
  saw = withTheirs(saw, screen);
  if (!same(saw.content, now)) saw = { ...saw, content: now, base: saw.seen, baseAll: saw.all };
  return saw;
}

/** These places are on the screen, or all of the plan. */
export function see(at: string, screen: Screen, only?: string[]): void {
  if (isOver(screen)) return keep(`saw/${at}`, undefined);
  const saw = arrive(at, screen);
  const now = places(screen.plan);
  const seen = only ? { ...saw.seen, ...Object.fromEntries(only.filter((on) => on in now).map((on) => [on, now[on]])) } : now;
  save(at, { ...saw, seen, all: saw.all || !only, rev: Math.max(saw.rev, screen.rev) });
}

/**
 * The plan on the screen with what the owner did to it since, as the core tells it: their sentence stands in its line, and their
 * yes ended what was told as taken out. It decides nothing. When the core does more than that with a press, bar.spec.ts fails.
 */
function withOwner(old: Screen, now: Screen): Screen {
  const contract = (old.plan as Partial<Plan>).contract?.map((line) => {
    const wrote = now.wrote[line.key];
    if (!wrote || same(wrote, old.wrote[line.key])) return line;
    const { already: _, ends: __, ...rest } = line;
    return { ...rest, says: wrote.says };
  });
  const isApproved = (now.approved?.rev ?? 0) > old.rev;
  return { ...old, plan: contract ? { ...old.plan, contract } : old.plan, gone: isApproved ? [] : old.gone };
}
/** What the page is drawn from, in its order. What the owner presses on it shows where they pressed, and isn't in here. */
const drawn = ({ plan, gone, today, holds, lines }: Screen) =>
  [Object.entries(places(plan)), gone, today, holds, lines.filter((line) => line.by === "agent" || line.how).map((line) => [line.n, line.how])];
/** What of the plan isn't any more as it stands on the screen: whether the owner changed it since, and whether anything else did. */
export type Changes = { owner: boolean; agent: boolean };
export function changes(old: Screen, now: Screen): Changes {
  if (old === now) return { owner: false, agent: false };
  const theirs = withOwner(old, now);
  return { owner: !same(theirs.plan, old.plan), agent: !same(drawn(theirs), drawn(now)) };
}

/** Every place that isn't as the owner last saw it. What they never saw can't be compared. */
export const newsOf = (screen: Screen, { base, baseAll }: Base): News[] =>
  compare(base, places(screen.plan)).filter(({ on }) => baseAll || on in base);
