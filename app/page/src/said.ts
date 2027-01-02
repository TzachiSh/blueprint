// What the owner said and the plan doesn't have yet. It is kept in the browser before it goes out, and leaves this list only
// when a look shows that the plan has it, or when the owner lets it go. The page has no other record of it: whatever it shows
// as on its way or not saved is read from here, in every tab and after every reload. What another tab takes out
// has no more way to go, and each tab goes on showing it until a look of its own tells what became of it.
//
// Words stand in one place at a time. While they type, that is the draft of the field. With the press the words go from there into
// this list, and the field shows them from here, unless the browser has no room for the press. Nothing that becomes of a press ever
// touches a draft: only the owner does.
import type { Asked, Screen } from "blueprint-sdk";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { AGAIN, ask as send, type Broke, brokeOf, type Refusal, refusal } from "./blueprint.ts";
import { isObject, same } from "./compare.ts";
import { isStored, isText, keep, kept, names, read, version, watch, whenTaken } from "./kept.ts";
import { inTurn } from "./moved.ts";

export type Press = Extract<Asked, { do: "say" | "approve" | "drop" }>;
export type Said = {
  /** It goes out with this one every time, so Blueprint counts it once. The line that comes of it has it too. */
  id: string;
  ask: Press;
  /** The version of the plan that they pressed on. */
  rev: number;
  /** When its turn is. With an Undo that comes five seconds after the press. */
  turn: number;
  /** Beside its button stands an Undo. A yes always has one. */
  hasUndo?: boolean;
  /** The page where they pressed. */
  by: string;
  /** Of a yes: when the plan was approved before it. An approval from another time is one that came after the press. */
  was?: number | undefined;
  /** What the decision, or the thing to set up, is about. Of an answer to a line of the agent: the name of the button. */
  about?: string | undefined;
  /** The name of the field that the words were sent from. It shows them for as long as nothing else is typed there. */
  field?: string | undefined;
  /** It went out. */
  isOut?: boolean;
  /** When it was over. A look that began later shows what became of it. */
  ended?: number;
  /** Why it isn't saved. `past`: a yes, and something that they said before it isn't saved. `old`: they approved since. */
  why?: Refusal | "away" | "past" | "old";
  /** When another tab took it out. That is never kept: this tab shows it as it was until a look of its own that began later. */
  gone?: number;
};
type Args = { on?: string; saw?: string; choose?: string; words?: string; back?: true; says?: string; ready?: boolean; taken?: true; stop?: true };
export const argsOf = ({ ask }: Said): Args => (ask.do === "say" ? ask.args : {});
export const textOf = (one: Said) => argsOf(one).words ?? argsOf(one).says;
export const isYes = ({ ask }: Said) => ask.do === "approve";
/** It went out and didn't come back with a yes. Only a look after that tells whether it is approved all the same. */
export const isInDoubt = (one: Said, began: number) => !!one.why && one.why !== "past" && began < (one.ended ?? 0);

/** When it isn't saved because something broke. */
export const brokenOf = ({ why, ask, id, ended }: Said): Broke | undefined => (typeof why === "object" ? brokeOf(why, ask, id, ended ?? 0) : undefined);

const PASSES = ["store_busy", "store_away", "too_many", "broke"];
/** Whether that it isn't saved is only for now. `maybe`: it can be there all the same, and the next look tells. */
export function passes({ why, ended }: Said, began: number): "cant" | "maybe" | undefined {
  if (typeof why !== "object") return undefined;
  if (why.code === "maybe_saved") return began < (ended ?? 0) ? "maybe" : "cant";
  return PASSES.includes(why.code) ? "cant" : undefined;
}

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
  /** They want back what stood there, and may write other words on the same place. The first kind that fits counts, so it stands before those. */
  back: () => false,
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
  return isYes(one) && (screen.stage === "approved" || screen.stage === "done" || (!!screen.approved && screen.approved.at !== one.was));
}
const isSame = (a: Said, b: Said) => a.ask.do === b.ask.do && kindOf(a) === kindOf(b) && argsOf(a).on === argsOf(b).on;
/** It isn't saved, and stands in the way of a yes until they press there again or discard it. The others are over with the next press. */
export const isLost = (one: Said) => !!one.why && !isYes(one) && one.ask.do !== "drop" && kindOf(one) !== "seen";

const isSaid = (x: unknown): x is Said =>
  isObject(x) && isText(x.id) && isText(x.by) && typeof x.turn === "number" && typeof x.rev === "number" && isObject(x.ask) &&
  isText(x.ask.project) && isText(x.ask.plan) &&
  (x.ask.do === "drop" || (isObject(x.ask.args) && ((x.ask.do === "say" && isText(x.ask.args.on)) || (x.ask.do === "approve" && isText(x.ask.args.saw)))));
/** Each has a key of its own, so two tabs never write over each other's. */
const pressAt = (at: string, { id }: Pick<Said, "id">) => `press/${at}/${id}`;
const put = (at: string, one: Said) => keep(pressAt(at, one), one);
/** Goes on from how it is kept now. What was taken out meanwhile is over, and nothing brings it back. */
function change(at: string, { id }: Said, more: Partial<Said>): Said | undefined {
  const is = kept(pressAt(at, { id }), isSaid);
  if (!is) return undefined;
  const one = { ...is, ...more };
  put(at, one);
  return one;
}
const forget = (at: string, { id }: Pick<Said, "id">) => {
  gone.delete(`${at}/${id}`);
  keep(pressAt(at, { id }), undefined);
};
/** All of a plan, in the order in which they go out. */
export const saidOn = (at: string): Said[] =>
  names(`press/${at}/`).flatMap((id) => kept(pressAt(at, { id }), isSaid) ?? []).sort((a, b) => a.turn - b.turn);

/** What another tab took out and this one still shows. */
const gone = new Map<string, Said>();
whenTaken((key, was) => {
  const one = key.startsWith("press/") ? read(was, isSaid) : undefined;
  if (one) gone.set(key.slice("press/".length), { ...one, gone: Date.now() });
});
/** All that this tab shows. Only what `saidOn` has can still go out. */
function shownOn(at: string): Said[] {
  const all = saidOn(at);
  const others = [...gone].filter(([key, { id }]) => key === `${at}/${id}` && !all.some((one) => one.id === id)).map(([, one]) => one);
  return [...all, ...others].sort((a, b) => a.turn - b.turn);
}

/** The press whose words a field shows while nothing is typed there: the last one on its way, or else one that isn't saved. Once another tab took that one out, no field has its words any more. */
const standsIn = (all: Said[], field: string) =>
  all.findLast((one) => one.field === field && !one.why) ?? all.find((one) => one.field === field && isLost(one) && one.gone === undefined);
/**
 * What they typed. Only three things take it out: that they send it, that they discard it, and that they empty the field. Nothing that
 * becomes of a press does.
 */
type Draft = { text: string; /** The press whose words they typed on from. Only that press and the plan tell what became of it. */ from?: string | undefined; /** It wasn't saved then, so what they send takes its place. */ isLost?: boolean };
const isDraft = (x: unknown): x is Draft => isObject(x) && isText(x.text) && (x.from === undefined || isText(x.from)) && (x.isLost === undefined || typeof x.isLost === "boolean");
const draftAt = (at: string, field: string) => `typed/${at}/${field}`;
export const draftOf = (at: string, field: string | undefined) => (field === undefined ? undefined : kept(draftAt(at, field), isDraft));
export const draft = (at: string, field: string, is: Draft | undefined) => keep(draftAt(at, field), is);
/** The press that isn't saved and has its words in this field: what they send from there takes its place, and it goes when they throw them away. */
function lostIn(at: string, field: string | undefined): Said | undefined {
  const is = draftOf(at, field);
  const all = shownOn(at);
  const one = is ? all.find(({ id }) => id === is.from) : field === undefined ? undefined : standsIn(all, field);
  return one?.why && (!is || is.isLost || textOf(one) === is.text.trim()) ? one : undefined;
}
/** What they typed in a field, or else what they sent from it and isn't saved. `isSent`: its press is on its way with just these words, or the plan has them. */
export function wordsIn(at: string, said: Said[], { lines }: Screen, field: string): { text: string; isSent: boolean } | undefined {
  const is = draftOf(at, field);
  const one = is ? said.find(({ id }) => id === is.from) : standsIn(said, field);
  const text = one && textOf(one);
  if (!is) return one?.why && text !== undefined ? { text, isSent: false } : undefined;
  const sent = one ? !one.why && text : is.from !== undefined && lines.find(({ id }) => id === is.from)?.words;
  return { text: is.text, isSent: sent === is.text.trim() };
}
export function unsentIn(at: string, said: Said[], screen: Screen, field: string): string | undefined {
  const is = wordsIn(at, said, screen, field);
  return is?.isSent ? undefined : is?.text;
}
/** Whether something stands in a field: what they typed, or what they sent from it and the plan doesn't have yet. */
export const hasWords = (at: string, said: Said[], field: string) => !!draftOf(at, field) || said.some((one) => one.field === field);
/** The fields with something that isn't sent. */
export const unsentOn = (at: string, said: Said[], screen: Screen): string[] =>
  [...new Set([...names(`typed/${at}/`), ...said.flatMap(({ field }) => field ?? [])])].filter((field) => unsentIn(at, said, screen, field) !== undefined);
/** They typed this. `isAnew`: nothing is left of what stood there. Words that aren't saved are thrown away with the last letter of them. */
export function type(at: string, field: string, text: string, isAnew: boolean): void {
  const is = draftOf(at, field);
  const one = is ? undefined : standsIn(shownOn(at), field);
  // A space more or less, and no word of theirs: the press still has all that stands there.
  if (!isAnew && one && text.trim() === textOf(one)) return;
  const lost = lostIn(at, field);
  if (lost && (isAnew || !text)) forget(at, lost);
  if (!text) return draft(at, field, undefined);
  // It is for the agent, so a yes that still has its Undo waits for it, as it does for everything that isn't sent.
  undo(at);
  draft(at, field, isAnew ? { text } : { text, from: is ? is.from : one?.id, isLost: !!is?.isLost || !!lost });
}

/** This page. Its lock is free again once it closed, however that came about. */
const ME = crypto.randomUUID();
void navigator.locks.request(ME, () => new Promise(() => {}));

const hasUndo = (one: Said) => isYes(one) || !!one.hasUndo;
/** It has its Undo now, in this page. */
export const isWaiting = (one: Said) => hasUndo(one) && one.by === ME && !one.isOut && one.ended === undefined;
const isYesWaiting = (one: Said) => isYes(one) && isWaiting(one);

/** What is so now, from a look that began then. */
type Now = { screen: Screen; began: number };
/**
 * The plan has it. That is the one end of whatever is saved, also when its answer is late or got lost. Its line shows that in
 * any look, so none has words both in the plan and in their field. The rest may be from before the press, or from somebody
 * else, so it counts only in a look that began after the end.
 */
const isThere = (one: Said, now: Now) =>
  isLine(now.screen, one) || (one.ended !== undefined && now.began >= one.ended && (!one.why || stands(now.screen, one)));
/** Its end came later than this look began, so the next one tells what became of it. */
export const isBehind = ({ ended = 0, gone = 0 }: Said, began: number) => Math.max(ended, gone) > began;
/** Nobody has to be told of it any more. In a dropped plan that is all but what they wrote themselves. */
const isOver = (one: Said, now: Now) =>
  isThere(one, now) || (one.gone !== undefined && now.began >= one.gone) || (!!one.why && one.field === undefined && now.screen.stage === "dropped");
/**
 * What isn't in the plan yet, and whether all that is over left the list. The yes of another tab is told there, for as
 * long as that one is open. Every page of a plan stands in line to send what waits, so whoever is left goes on.
 */
export function useSaid(at: string, now: Now | undefined): [Said[], boolean] {
  const news = useSyncExternalStore(watch, version);
  // oxlint-disable-next-line react/exhaustive-deps
  const all = useMemo(() => shownOn(at), [at, news]);
  const over = now ? all.filter((one) => isOver(one, now)) : [];
  useLayoutEffect(() => {
    for (const one of over) forget(at, one);
  });
  const waits = now && all.filter((one) => one.ended === undefined && one.gone === undefined).map(({ id }) => id).join();
  useEffect(() => {
    if (waits) void run(at);
  }, [at, waits]);
  return [all.filter((one) => !over.includes(one) && (!isYes(one) || one.by === ME || one.why)), over.length === 0];
}

/** So long the owner can take back a yes, and whatever else has an Undo. */
const UNDO = 5000;
let last = 0;
/** No two presses of a page have the same. */
const tick = () => (last = Math.max(Date.now(), last + 1));

/** One press takes the place of others, and what they typed on from one of those goes on from it. */
function replace(at: string, olds: Said[], one: Said): void {
  put(at, one);
  for (const old of olds.filter(({ id }) => id !== one.id)) {
    const is = draftOf(at, old.field);
    if (old.field !== undefined && is?.from === old.id) draft(at, old.field, { ...is, from: one.id });
    forget(at, old);
  }
}
export function say(at: string, ask: Press, more: Pick<Said, "rev" | "was" | "about" | "field" | "hasUndo">): void {
  const one: Said = { id: crypto.randomUUID(), ask, by: ME, turn: tick(), ...more };
  // What gives the agent something to do takes back a yes, also that of another tab: it was for the plan as it is.
  if (textOf(one) !== undefined || argsOf(one).choose !== undefined) saidOn(at).filter((old) => isYes(old) && !old.isOut && old.ended === undefined).forEach((old) => forget(at, old));
  if (hasUndo(one)) one.turn += UNDO;
  const { field } = one;
  const lost = lostIn(at, field);
  const over = shownOn(at).filter((old) => {
    if (!old.why || (isLost(old) && !isSame(old, one))) return false;
    // Words take the place of those that they were made from, and of no others. Without a field only the same press does.
    const isItsPlace = field === undefined ? old.field === undefined && same(old.ask, ask) : old.id === lost?.id;
    return kindOf(old) !== "words" || !isLost(old) || isItsPlace;
  });
  // Words add something. When only the answer got lost, they go out as the same press and count once, unless an approval came
  // after them. Every other press sets how something stands now, whatever came in between, so it is a press of its own.
  one.id = over.findLast((old) => argsOf(one).words !== undefined && old.why !== "old" && same(old.ask, ask))?.id ?? one.id;
  replace(at, over, one);
  const is = draftOf(at, field);
  // Another tab may have typed on meanwhile.
  if (field === undefined || !is || is.text.trim() !== textOf(one)) return;
  // Once the browser has the press, the words are safe there. When it has no room for it, they stay where they are.
  const isSafe = isStored(pressAt(at, one)) || !isStored(draftAt(at, field));
  draft(at, field, isSafe ? undefined : { text: is.text, from: one.id });
}
/** The plan has it, by its line or as it stands there. */
export const isIn = (screen: Screen, one: Said) => isLine(screen, one) || stands(screen, one);
/** The same press once more, for the text that they saw then. What else isn't saved stays as it is. */
export function again(at: string, old: Said, rev: number): string {
  const { isOut: _, ended: __, hasUndo: ___, gone: ____, why, ...one } = old;
  // Words count once, also when only their answer got lost. Every other press sets how something stands now.
  const id = argsOf(old).words !== undefined && why !== "old" ? old.id : crypto.randomUUID();
  undo(at);
  replace(at, [old], { ...one, id, rev, by: ME, turn: tick() });
  return id;
}
/** They don't want it any more. Other words that they typed since stay in its field. */
export function discard(at: string, one: Said): void {
  forget(at, one);
  const is = draftOf(at, one.field);
  if (one.field !== undefined && is?.from === one.id && is.text.trim() === textOf(one)) draft(at, one.field, undefined);
}
/** They saw what became of it, and nothing is lost with it. What isn't saved goes only with `discard` or another press on its place. */
export const leave = (at: string, fits: (one: Said) => boolean) => shownOn(at).filter((one) => one.why && fits(one)).forEach((one) => forget(at, one));
/** Takes back the yes. */
export const undo = (at: string) => shownOn(at).filter(isYesWaiting).forEach((one) => forget(at, one));
/** Takes back this press and no other. */
export const takeBack = (at: string, { id }: Said) => shownOn(at).filter((one) => one.id === id && isWaiting(one)).forEach((one) => forget(at, one));
/**
 * They leave the screen with the Undo, so whatever has one takes its turn at once. All go together, before the next screen asks for anything:
 * the browser sends only a few asks at a time, and whoever comes later waits behind those of that screen. What follows another press on the
 * same place waits for it, and a yes for all others.
 */
export function hurry(at: string): void {
  for (const one of saidOn(at).filter(isWaiting)) change(at, one, { turn: tick() });
  const open = saidOn(at).filter((one) => one.ended === undefined);
  for (const [n, one] of open.entries()) {
    if (isWaiting(one) && !isYes(one) && !open.slice(0, n).some((before) => argsOf(before).on === argsOf(one).on)) void goesOut(at, one);
  }
  void run(at);
}

/**
 * They took a line of the agent that something else they said had closed already, such as another way there. Then it is as they wanted it.
 * Only the plan tells that: a line that was never there is refused with the same code.
 */
async function whyNot(one: Said, why: Said["why"]): Promise<Said["why"]> {
  if (!argsOf(one).taken || typeof why !== "object" || why.code !== "no_such_line") return why;
  const { project, plan } = one.ask;
  const got = await send({ do: "read", project, plan }).catch(() => undefined);
  return got && !refusal(got) && isIn(got.result as Screen, one) ? undefined : why;
}
/** What is under way from this page. The same press never goes out twice at a time. */
const under = new Map<string, Promise<void>>();
/** `isLast`: the browser finishes it, also when the page closes. */
function goesOut(at: string, one: Said, isLast = false): Promise<void> {
  const is = under.get(one.id);
  if (is) return is;
  const out = change(at, one, { isOut: true });
  if (!out) return Promise.resolve();
  const goes = send({ ...one.ask, id: one.id }, isLast).then(refusal, () => "away" as const).then((why) => whyNot(out, why)).then((why) => end(at, out, why)).finally(() => under.delete(one.id));
  under.set(one.id, goes);
  return goes;
}
const lookedAfter = new Set<string>();
/** Only the page with the Undo sends it. When that page is gone, what isn't in the plan by then didn't go out. */
function looksAfter(at: string, one: Said): void {
  if (lookedAfter.has(one.id)) return;
  lookedAfter.add(one.id);
  void navigator.locks.request(one.by, async () => {
    const { project, plan } = one.ask;
    const got = isYes(one) ? undefined : await send({ do: "read", project, plan }).catch(() => undefined);
    const screen = got && !refusal(got) ? (got.result as Screen) : undefined;
    end(at, one, screen && isIn(screen, one) ? undefined : (screen?.approved?.rev ?? 0) > one.rev ? "old" : "away");
    void run(at);
  });
}
/** Sends all of a plan, one after the other, and a yes behind all others. One tab at a time does that for all of them. */
const run = (at: string): Promise<void> =>
  navigator.locks.request(`press/${at}`, () => inTurn(at, async () => {
    for (;;) {
      const all = saidOn(at).filter((one) => one.ended === undefined);
      const isTheirs = (one: Said) => hasUndo(one) && one.by !== ME;
      for (const one of all.filter(isTheirs)) looksAfter(at, one);
      const mine = all.filter((one) => !isTheirs(one));
      const one = mine.find((one) => !isYes(one)) ?? mine[0];
      if (!one) return;
      const wait = one.turn - Date.now();
      if (hasUndo(one) && !one.isOut && wait > 0) return void setTimeout(run, wait, at);
      if (isYes(one) && saidOn(at).some(isLost)) {
        end(at, one, "past");
        continue;
      }
      if (one.by !== ME) {
        // Of a page that may be long gone. What they approved since counts, and not what they pressed before it.
        const { project, plan } = one.ask;
        const got = await send({ do: "read", project, plan }).catch(() => undefined);
        const isOld = ((got?.result as Screen | undefined)?.approved?.rev ?? 0) > one.rev;
        const isSaved = !!got && !refusal(got) && isLine(got.result as Screen, one);
        const why = isSaved ? undefined : got ? (refusal(got) ?? (isOld ? "old" : undefined)) : "away";
        if (why || isSaved) {
          end(at, one, why);
          continue;
        }
      }
      await goesOut(at, one);
    }
  }));

function end(at: string, one: Said, why: Said["why"]): void {
  // A look may have ended it before its answer came.
  if (!saidOn(at).some(({ id, ended }) => id === one.id && ended === undefined)) return;
  // That they looked at something before they approved is nothing to tell.
  if (why === "old" && kindOf(one) === "seen") return forget(at, one);
  // Of the presses on one place only the last counts. Each of their words does.
  if (why && textOf(one) === undefined && saidOn(at).some((later) => later.turn > one.turn && isSame(later, one))) return forget(at, one);
  change(at, one, { ended: Date.now(), ...(why && { why }) });
}

/** It was for another version than this one. */
export const isBefore = ({ ask }: Said, { view }: Screen) => ask.do === "approve" && ask.args.saw !== view;
const plans = () => new Set(names("press/").map((name) => name.slice(0, name.lastIndexOf("/"))));
/** What became of a yes that isn't in the plan: it was for another version, why it didn't go out, or nobody knows yet. */
export type Fate = "before" | "open" | NonNullable<Said["why"]>;
/** When no yes for this plan is under way, of this page or of one that was closed. One that still has its Undo in another tab is told there. */
async function yesOver(at: string): Promise<void> {
  for (;;) {
    const open = new Set((await navigator.locks.query()).held?.map(({ name }) => name));
    if (!saidOn(at).some((one) => isYes(one) && one.ended === undefined && (one.by === ME || !open.has(one.by)))) return;
    await new Promise<void>((done) => {
      const stop = watch(() => {
        stop();
        done();
      });
    });
  }
}
/** The plan itself says it. */
async function fateOf(at: string): Promise<Fate | undefined> {
  await yesOver(at);
  const mine = saidOn(at).filter((one) => isYes(one) && one.ended !== undefined);
  const [first] = mine;
  if (!first) return undefined;
  const { project, plan } = first.ask;
  const began = Date.now();
  const got = await send({ do: "read", project, plan }).catch(() => undefined);
  const no = got && refusal(got);
  // It is gone, and the yes with it.
  if (no && (no.field === "plan" || no.field === "project")) return void mine.forEach((one) => forget(at, one));
  // Only the plan tells it, and it couldn't be read.
  if (!got || no) return "open";
  const now = { screen: got.result as Screen, began };
  for (const one of mine) if (isOver(one, now)) forget(at, one);
  const last = saidOn(at).findLast((one) => isYes(one) && one.why);
  if (!last?.why) return undefined;
  return isBefore(last, now.screen) ? "before" : last.why;
}
/** So long the list waits for a yes, so that it is right from the start. Longer than that, only the place of that plan is open. */
const SOON = 2000;
/** What is still being found out. Another look waits for the same answer, so none pile up. */
const asked = new Map<string, Promise<Fate | undefined>>();
/** What became of each yes from this browser that isn't known to be in its plan, and for those that nobody knows yet, when to look again. */
export async function fates(): Promise<{ all: Record<string, Fate>; open: Promise<unknown>[] }> {
  const all: Record<string, Fate> = {};
  const open: Promise<unknown>[] = [];
  const soon = new Promise<"open">((done) => setTimeout(done, SOON, "open"));
  await Promise.all([...plans()].filter((at) => saidOn(at).some(isYes)).map(async (at) => {
    const one = asked.get(at) ?? fateOf(at).finally(() => asked.delete(at));
    asked.set(at, one);
    const fate = await Promise.race([one, soon]);
    if (fate) all[at] = fate;
    if (fate === "open") open.push(one.then((is) => (is === "open" ? new Promise((done) => setTimeout(done, AGAIN)) : is)));
  }));
  return { all, open };
}
/** Whatever an earlier page didn't get to send. */
export const resume = () => plans().forEach((at) => void run(at));
/**
 * All that this page has no answer for yet, at the same time: there may be none for one after the other. They are about different places,
 * so their order says nothing. Of several on one place only the last counts, and only words are all kept. What is under way may still wait
 * in the browser, which drops it when the page closes. So it goes once more, and Blueprint counts it once. Only the first answer says what
 * became of it. A yes that didn't go out yet stays behind the others.
 */
function sendAll(at: string): void {
  const mine = saidOn(at).filter((one) => one.by === ME && one.ended === undefined && !isYesWaiting(one));
  for (const [n, one] of mine.entries()) {
    const isWords = ["words", "says"].includes(kindOf(one) ?? "");
    if (!isWords && mine.slice(n + 1).some((later) => isSame(later, one))) {
      if (!one.isOut) forget(at, one);
    } else if (under.has(one.id)) void send({ ...one.ask, id: one.id }, true).catch(() => {});
    else void goesOut(at, one, true);
  }
}
// Another app, or the screen turned off: nobody sees the Undo, and a phone may end the browser before the five seconds are over.
// Then not even what is kept here would be left of it.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden") return;
  plans().forEach(sendAll);
  plans().forEach(hurry);
});
// They did press Approve. When nothing stands in its way, it still goes out while the page closes. All others went when it was hidden,
// and that comes first.
addEventListener("pagehide", () => {
  for (const at of plans()) {
    const all = saidOn(at);
    const [one, ...others] = all.filter((one) => one.ended === undefined);
    if (one && isYesWaiting(one) && others.length === 0 && !all.some(isLost)) void goesOut(at, one, true);
  }
});
