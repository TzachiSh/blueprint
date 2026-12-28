// What the owner said and the plan doesn't have yet. It is kept in the browser before it goes out, and leaves this list only
// when a look shows that the plan has it, or when the owner lets it go. The page has no other record of it: whatever it shows
// as on its way, saved, not saved, or as something that nobody knows, is read from here, in every tab and after every reload.
import type { Asked, Screen } from "blueprint-sdk";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { ask as send, type Refusal, refusal } from "./blueprint.ts";
import { isObject, same } from "./compare.ts";
import { isText, keep, kept, names, version, watch } from "./kept.ts";

export type Press = Extract<Asked, { do: "say" | "approve" | "drop" }>;
/**
 * Why it isn't saved. `away`: it never came. `gone`: the plan doesn't have it, and it may have been there. `old`: they approved
 * since. `held`: a yes, and something else that they said isn't saved. `unsent`: a yes that never went out.
 */
export type Why = Refusal | "away" | "gone" | "old" | "held" | "unsent";
/** A press is in one of these. `since`: when it came to that. A look that began later shows what became of it. */
export type State =
  /** `isOut`: it went out. `mayBe`: it did before, and nobody heard whether it was saved then. */
  | { is: "going"; isOut?: boolean; mayBe?: boolean }
  /** `no`: what Blueprint said. That doesn't tell whether it is saved. Without it there was no answer. */
  | { is: "unknown"; since: number; no?: Refusal | undefined }
  | { is: "not"; since: number; why: Why }
  | { is: "saved"; since: number };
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
  /** The way that the agent had decided. Blueprint keeps no line of it. */
  isOwn?: boolean | undefined;
  /** A yes whose Undo is gone, because they left its screen. */
  isLast?: boolean | undefined;
  /** They threw the words away while nobody knew whether they are saved. */
  isThrown?: boolean | undefined;
  state: State;
};
type Args = { on?: string; seen?: true; saw?: string; choose?: string; words?: string; says?: string; ready?: boolean; taken?: true; stop?: true };
export const argsOf = ({ ask }: Said): Args => (ask.do === "say" ? ask.args : {});
export const textOf = (one: Said) => argsOf(one).words ?? argsOf(one).says;
export const isYes = ({ ask }: Said) => ask.do === "approve";
/** Nothing went wrong with it so far. */
export const isGood = ({ state }: Said) => state.is === "going" || state.is === "saved";
const sinceOf = ({ state }: Said) => (state.is === "going" ? undefined : state.since);
/** Whether a look that began then tells more of it. */
export const isBefore = (one: Said, began: number) => began < (sinceOf(one) ?? 0);
export const whyNot = ({ state }: Said) => (state.is === "not" ? state.why : undefined);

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
/** No yes goes past it before it is saved. A look never stops one, and a Stop and dropping aren't there beside one. */
export const isNeeded = (one: Said) => one.ask.do === "say" && !["seen", "stop"].includes(kindOf(one) ?? "");
/** It may have opened an approved plan again. */
export const isOpening = (one: Said) => ["words", "says", "stop"].includes(kindOf(one) ?? "") || (kindOf(one) === "choose" && !one.isOwn);

/**
 * Whether something that isn't saved, or may not be, is over with what the owner does. `by` is their new press, or nothing when
 * they leave it at its place. What nobody knows waits for a look, unless they press on the same thing once more.
 */
function isLeft(old: Said, by?: Said): boolean {
  if (isGood(old)) return false;
  const isKnown = old.state.is === "not";
  if (!by) return isKnown;
  // Words add something, so others take their place only when they are known to be nowhere.
  if (isSame(old, by)) return isKnown || kindOf(old) !== "words";
  if (!isKnown || isNeeded(old)) return false;
  // While the agent builds, that a Stop isn't saved stays so. Only an approval of theirs since makes it old.
  return kindOf(old) !== "stop" || whyNot(old) === "old";
}

/** All that the owner wrote or pressed and the plan doesn't have, each once. Their yes is told by itself. */
export type Open = {
  going: Said[];
  saved: Said[];
  maybe: Said[];
  lost: Said[];
  /** The names of the fields with words that never went out. */
  typed: string[];
};
/** Whoever says something about all that the owner said has it from here: nothing else knows all of it. */
export function openOf(at: string, said: Said[]): Open {
  const all = said.filter((one) => !isYes(one));
  const are = (is: State["is"]) => all.filter(({ state }) => state.is === is);
  const typed = names(`draft/${at}/`).filter((name) => {
    const text = kept(`draft/${at}/${name}`, isText)?.trim();
    return !!text && !all.some((one) => one.field === name && textOf(one) === text);
  });
  return { going: are("going"), saved: are("saved"), maybe: are("unknown"), lost: are("not"), typed };
}

const isPress = (x: unknown): x is Omit<Said, "state"> & Before =>
  isObject(x) && isText(x.id) && isText(x.by) && typeof x.turn === "number" && typeof x.rev === "number" && isObject(x.ask) &&
  isText(x.ask.project) && isText(x.ask.plan) &&
  (x.ask.do === "drop" || (isObject(x.ask.args) && ((x.ask.do === "say" && isText(x.ask.args.on)) || (x.ask.do === "approve" && isText(x.ask.args.saw)))));
const isSaid = (x: unknown): x is (Omit<Said, "state"> & Before) | Said =>
  isPress(x) && (!("state" in x) || (isObject(x.state) && isText(x.state.is) && (x.state.is === "going" || typeof x.state.since === "number")));
/** How the page kept it before each press had its state. It can go once no browser has one of these. */
type Before = { isOut?: boolean; ended?: number; why?: Refusal | "away" | "past" | "old" };
function withState(one: (Omit<Said, "state"> & Before) | Said): Said {
  if ("state" in one) return one;
  const { isOut, ended: since, why, ...rest } = one;
  if (since === undefined) return { ...rest, state: { is: "going", ...(isOut && { isOut }) } };
  if (!why) return { ...rest, state: { is: "saved", since } };
  if (why === "away") return { ...rest, state: { is: "unknown", since } };
  if (isUnclear(why)) return { ...rest, state: { is: "unknown", since, no: why } };
  return { ...rest, state: { is: "not", since, why: why === "past" ? "held" : why } };
}
/** Blueprint says that it broke, and may have saved it. */
const isUnclear = (why: Refusal | string): why is Refusal => typeof why === "object" && why.field === "blueprint";
const draftOf = (at: string, { field }: Said) => `draft/${at}/${field}`;
/** Each has a key of its own, so two tabs never write over each other's. */
const put = (at: string, one: Said) => keep(`said/${at}/${one.id}`, one);
const forget = (at: string, one: Said) => keep(`said/${at}/${one.id}`, undefined);
/** All of a plan, in the order in which they go out. */
const saidOn = (at: string): Said[] =>
  names(`said/${at}/`).flatMap((id) => {
    const one = kept(`said/${at}/${id}`, isSaid);
    return one ? withState(one) : [];
  }).sort((a, b) => a.turn - b.turn);

/** This page. Its lock is free again once it closed, however that came about. */
const ME = crypto.randomUUID();
void navigator.locks.request(ME, () => new Promise(() => {}));

/** A yes with its Undo. */
export const isWaiting = (one: Said) => isYes(one) && one.by === ME && one.state.is === "going" && !one.state.isOut;

/** What is so now, from a look that began then. */
type Now = { screen: Screen; began: number };
/** Nobody has to be told of it any more: the plan has it, or it doesn't matter there any more. */
type Over = "saved" | "left";
/**
 * What a look makes of a press. Its line shows in any look that it is saved, so none has words both in the plan and in their
 * field. The rest may be from before the press, or from somebody else, so it counts only in a look that began after the end.
 */
function after(at: string, one: Said, now: Now): Said | Over {
  const { state } = one;
  if (isLine(now.screen, one)) return "saved";
  if (state.is === "going") return one;
  if (!isBefore(one, now.began) && (state.is === "saved" || stands(now.screen, one))) return "saved";
  if (now.screen.stage === "dropped") return "left";
  if (state.is === "saved" || (state.is === "unknown" && isBefore(one, now.began))) return one;
  const why = state.is === "not" ? state.why : reason(one, state.no, now.screen);
  // Whoever empties the field throws the words away.
  if (one.isThrown || (one.field !== undefined && !kept(draftOf(at, one), isText))) return "left";
  // That they looked at something before they approved is nothing to tell.
  if (why === "old" && kindOf(one) === "seen") return "left";
  return state.is === "not" ? one : { ...one, state: { is: "not", since: state.since, why } };
}
/** Why the plan doesn't have it, now that a look showed that. */
function reason(one: Said, no: Refusal | undefined, { approved }: Screen): Why {
  if (!isYes(one) && (approved?.rev ?? 0) > one.rev) return "old";
  // These leave no line, and somebody may have pressed otherwise since.
  const isGone = ["seen", "ready"].includes(kindOf(one) ?? "") || one.isOwn;
  return isGone && no?.field !== "saw" ? "gone" : (no ?? "away");
}
function settle(at: string, one: Said, to: Said | Over): void {
  // Another tab may have settled it, or the owner pressed once more.
  if (!saidOn(at).some(({ id, state }) => id === one.id && same(state, one.state))) return;
  if (typeof to === "object") return put(at, to);
  forget(at, one);
  if (to !== "saved") return;
  // It leaves its field, unless they went on writing there. Words that aren't saved come back into it.
  if (one.field === undefined || kept(draftOf(at, one), isText)?.trim() !== textOf(one)) return;
  const lost = saidOn(at).find((other) => !isGood(other) && !other.isThrown && other.field === one.field);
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
  const each = all.map((one) => ({ one, to: now ? after(at, one, now) : one }));
  useLayoutEffect(() => {
    for (const { one, to } of each) if (to !== one) settle(at, one, to);
  });
  // A yes also waits for what nobody knows.
  const waits = now && all.filter(({ state }) => ["going", "unknown"].includes(state.is)).map(({ id, state }) => id + state.is).join();
  useEffect(() => {
    if (waits) void run(at);
  }, [at, waits]);
  const said = each.flatMap(({ to }) => (typeof to === "object" ? to : []));
  return [said.filter((one) => !isYes(one) || one.by === ME || !isGood(one)), said.length === all.length];
}

/** So long the owner can take an approval back. */
const UNDO = 5000;
let last = 0;
/** No two presses of a page have the same. */
const tick = () => (last = Math.max(Date.now(), last + 1));

export function say(at: string, ask: Press, more: Pick<Said, "rev" | "about" | "field" | "isOwn">): void {
  const one: Said = { id: crypto.randomUUID(), ask, by: ME, turn: tick(), ...more, state: { is: "going" } };
  if (isYes(one)) one.turn += UNDO;
  const old = saidOn(at).filter((old) => !isGood(old));
  // Words add something. The same ones go out as the same press and count once, unless an approval came after them. Every
  // other press sets how something stands now, whatever came in between, so it is a press of its own.
  const again = argsOf(one).words === undefined ? undefined : old.findLast((old) => whyNot(old) !== "old" && same(old.ask, ask));
  if (again) Object.assign(one, { id: again.id, state: { is: "going", mayBe: again.state.is === "unknown" } });
  // Of several words at one place the field had the last ones, so only those were written over.
  const last = old.findLast((old) => isSame(old, one));
  const stays = (old: Said) => argsOf(one).words !== undefined && isSame(old, one) && (!!again || old !== last);
  for (const other of old) if (other === again || (isLeft(other, one) && !stays(other))) forget(at, other);
  put(at, one);
}
/** They saw that it isn't saved, and leave it like that. Words that nobody knows of are still told, and don't come back. */
export function leave(at: string, fits: (one: Said) => boolean): void {
  for (const one of saidOn(at).filter(fits)) {
    if (isLeft(one)) forget(at, one);
    else if (one.state.is === "unknown" && one.field !== undefined) put(at, { ...one, isThrown: true });
  }
}
export const undo = (at: string) => saidOn(at).filter(isWaiting).forEach((one) => forget(at, one));
/** They leave the screen with the Undo, so the yes takes its turn at once. It doesn't wait without an Undo. */
export function hurry(at: string): void {
  for (const one of saidOn(at).filter(isWaiting)) put(at, { ...one, turn: tick(), isLast: true });
  void run(at);
}

/** What keeps a yes back: something that isn't saved ends it, and it waits for what nobody knows. */
const holds = (all: Said[], is: "not" | "unknown") => all.some((one) => isNeeded(one) && one.state.is === is);

/** Sends all of a plan, one after the other. One tab at a time does that for all of them. */
const run = (at: string): Promise<void> =>
  navigator.locks.request(`said/${at}`, async () => {
    for (;;) {
      const all = saidOn(at);
      const going = all.filter(({ state }) => state.is === "going");
      const yes = going.find(isWaiting);
      if (yes && holds(all, "not")) {
        end(at, yes, { is: "not", why: "held" });
        continue;
      }
      const isHeld = holds(all, "unknown");
      if (yes?.isLast && isHeld) {
        end(at, yes, { is: "not", why: "unsent" });
        continue;
      }
      // What they press meanwhile goes past a yes that waits for a look.
      const one = going.find((one) => !isHeld || one !== yes);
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
      if (one === yes && wait > 0) return void setTimeout(run, wait, at);
      const was = one.state as Extract<State, { is: "going" }>;
      let mayBe = !!was.mayBe || !!was.isOut;
      if (one.by !== ME && !isYes(one)) {
        // Of a page that may be long gone. What they approved since counts, and not what they pressed before it.
        const { project, plan } = one.ask;
        const got = await send({ do: "read", project, plan }).catch(() => undefined);
        const isOld = ((got?.result as Screen | undefined)?.approved?.rev ?? 0) > one.rev;
        const why = got ? (refusal(got) ?? (isOld ? "old" : undefined)) : "away";
        if (why) {
          // Whether it was saved when it went out, a look tells.
          end(at, one, mayBe ? { is: "unknown", no: refusal(got) } : { is: "not", why });
          continue;
        }
      }
      const out: Said = { ...one, state: { is: "going", isOut: true, mayBe } };
      put(at, out);
      const got = await send({ ...one.ask, id: one.id }, false, () => void (mayBe = true)).catch(() => undefined);
      const no = refusal(got);
      // A refusal of something that went out before may be from before Blueprint looked whether it knows it.
      end(at, out, !got || (no && (mayBe || isUnclear(no))) ? { is: "unknown", no } : no ? { is: "not", why: no } : { is: "saved" });
    }
  });

/**
 * The page with this yes is gone. When it went out, nobody heard what became of it, and the same one tells: Blueprint counts
 * it once, and only for the text that they saw. Otherwise its Undo was still there, and it never goes out.
 */
function inherit(at: string, { id, by }: Said): void {
  const left = saidOn(at).find((one) => one.id === id && one.by === by && one.state.is === "going");
  if (left?.state.is !== "going") return;
  if (left.state.isOut) put(at, { ...left, by: ME });
  else end(at, left, { is: "not", why: "unsent" });
}

type End = { is: "saved" } | { is: "unknown"; no: Refusal | undefined } | { is: "not"; why: Why };
function end(at: string, one: Said, to: End): void {
  // A look may have ended it before its answer came.
  if (!saidOn(at).some(({ id, state }) => id === one.id && state.is === "going")) return;
  if (to.is !== "saved") {
    // What isn't saved stands in its field.
    if (one.field !== undefined && !kept(draftOf(at, one), isText)) keep(draftOf(at, one), textOf(one));
    // Of the presses on one place only the last counts. Each of their words does.
    if (textOf(one) === undefined && saidOn(at).some((later) => later.turn > one.turn && isSame(later, one))) return forget(at, one);
  }
  put(at, { ...one, state: { ...to, since: Date.now() } });
}

const plans = () => new Set(names("said/").map((name) => name.slice(0, name.lastIndexOf("/"))));
/** Whatever an earlier page didn't get to send. */
export const resume = () => plans().forEach((at) => void run(at));
// They did press Approve. When nothing stands in its way, it still goes out while the page closes.
addEventListener("pagehide", () => {
  for (const at of plans()) {
    const all = saidOn(at);
    const one = all.find(({ state }) => state.is === "going");
    if (!one || !isWaiting(one) || holds(all, "not") || holds(all, "unknown")) continue;
    put(at, { ...one, turn: tick(), state: { is: "going", isOut: true } });
    void send({ ...one.ask, id: one.id }, true).catch(() => {});
  }
});
