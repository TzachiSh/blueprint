// What Blueprint says by itself about a plan that waits for a yes: how much is gone or different, what the agent chose, and
// what can't be undone. It counts and compares. The names and the reasons are the agent's words.
import type { Plan, Screen } from "blueprint-sdk";
import { compare, fieldName, isObject, type News, places, same } from "./compare.ts";
import { type Decision, type Here, type Line, planOf } from "./here.tsx";
import { t } from "./texts.ts";

export type Short = NonNullable<Plan["short"]>;
export const shortOf = (screen: Screen): Short => planOf(screen).short ?? {};
/** Words that begin small after a colon. Any other first word may be a name. */
const SMALL = /^(They|It|The|An?|Only|Each|Every|No|Nobody|One|All|This|There|In|On|At|With|Without|What|When|Whoever|As)\b/;
export const afterColon = (text: string) => text.replace(SMALL, (word) => word.toLowerCase());
/** What was chosen, so that it makes sense by itself. An older plan has no name for it: then what it is about goes first. */
export const nameOf = (one: { name?: string | undefined; about?: string; decided?: string }) => one.name ?? `${one.about}: ${afterColon(one.decided ?? "")}`;

/**
 * How a requirement stands with the plan: it holds, the plan ends it, it is left out, or it stays although they knew that it would end.
 * `was`: as they knew it. No other place reads `ends`.
 */
export function standOf({ was, now }: { was?: Line | undefined; now?: Line | undefined }): "holds" | "ends" | "gone" | "stays" {
  if (now?.ends) return "ends";
  // Left out, one that would have ended holds on.
  if (was?.ends) return "stays";
  return now ? "holds" : "gone";
}

type Known = Pick<Here, "news" | "screen">;
/** What stood there, when they saw or approved it. Blueprint itself keeps only one sentence of what is gone. */
export const oldOf = ({ news, screen }: Known, on: string): unknown => news.find((one) => one.on === on)?.was ?? places(screen.approved?.plan ?? {})[on];
/** They approved that it ends, and the plan doesn't end it any more. In a plan that they never approved nobody knows whether it was a rule at all. */
export const holdsOn = (screen: Screen, line: Parameters<typeof standOf>[0]) => !!screen.approved && standOf(line) === "stays";
/** In a plan that they never approved, a requirement that isn't there any more is only out of this plan. It may be a rule of the project that goes on. */
const isOnlyOut = (screen: Screen, on: string) => on.startsWith("contract/") && !screen.approved;
/** What became of a place that isn't in the plan any more: `gone`, only `out` of this plan, or it `stays` because the plan would have ended it. */
export function leftAs(here: Known, on: string): "gone" | "stays" | "out" {
  if (isOnlyOut(here.screen, on)) return "out";
  return on.startsWith("contract/") && holdsOn(here.screen, { was: oldOf(here, on) as Line | undefined }) ? "stays" : "gone";
}

/** One text of a line, as they approved it and as it is now. Nothing: it wasn't there, or isn't any more. */
export type Differs = { of?: string; was?: string | undefined; now?: string | undefined; /** Its `of` or `now` is the sentence of one that ends. */ isEnded?: boolean };
export type Change = {
  key: string;
  on: string;
  /** What they had approved, in two or three words of the agent. */
  name?: string | undefined;
  isGone: boolean;
  /** It is gone from this plan, and nobody knows whether it holds in the project. */
  isOut?: boolean;
  /** It wasn't there. Then there is no reason, and nothing to go back to. */
  isNew?: boolean;
  /** They saw it and never approved it, so the agent owes no reason. */
  isSeen?: boolean;
  /** Only how it is tried reads differently. The agent owes no reason, and Blueprint can't tell whether it went back. */
  isExample?: boolean;
  /** It is a step. What they agree on are the requirements, so it asks for nothing: no reason, and no answer. */
  isStep?: boolean;
  /** It is said to be so today, and wasn't when they approved it. So nobody builds it. */
  isAlready?: boolean;
  /** The plan has it with `ends`, so it holds no more once that is done. */
  isEnds?: boolean;
  /** Nothing is asked of them, so it has no reason that is missing and no way back. */
  isFree?: boolean;
  /** The last sentence there is one that they wrote. */
  isMine?: boolean;
  differs: Differs[];
  /** Why, when the agent said it for this change. */
  why?: string | undefined;
};

const settingOf = ({ setting }: Line): string | undefined =>
  setting && [setting.name, setting.type, setting.secret ? t("secret") : setting.default !== undefined ? `${t("default")} ${setting.default}` : ""].filter(Boolean).join(", ");

/** The agent's reasons for what is gone or different. One that they approved already was for an earlier change. */
export function reasonsOf(screen: Screen) {
  const before = (screen.approved?.plan as unknown as Partial<Plan> | undefined)?.short?.was ?? [];
  return (shortOf(screen).was ?? []).filter((one) => !before.some((other) => placeOf(other) === placeOf(one) && other.why === one.why));
}
type Reason = NonNullable<Short["was"]>[number];
/** What a reason is about: a requirement or a decision. */
export const placeOf = (one: Reason): string => ("decision" in one ? `decisions/${one.decision}` : "step" in one ? `steps/${one.step}` : `contract/${one.line}`);

/** The requirements that aren't as they approved them. `isMine`: their last word there is a sentence of their own. */
export function changesOf(screen: Screen): Change[] {
  const old = screen.approved?.plan as unknown as Partial<Plan> | undefined;
  if (!old) return [];
  const { contract = [] } = planOf(screen);
  const reasons = reasonsOf(screen);
  return differ(screen, old.contract ?? [], contract, (was) => {
    const wrote = screen.wrote[was.key];
    const isTheirs = !!wrote && (wrote.at > (screen.approved?.at ?? 0) || (wrote.says === was.says && standOf({ now: was }) === "holds"));
    const reason = reasons.findLast((one) => placeOf(one) === `contract/${was.key}`);
    return { isTheirs, name: reason?.name, why: reason?.why };
  });
}
function differ(screen: Screen, old: Line[], contract: Line[], more: (was: Line) => { isTheirs: boolean; name?: string | undefined; why?: string | undefined }): Change[] {
  return old.flatMap((was): Change[] => {
    const now = contract.find(({ key }) => key === was.key);
    const { isTheirs, ...reason } = more(was);
    const one = { key: was.key, on: `contract/${was.key}`, ...reason, ...(isTheirs && was.says !== now?.says && { isMine: true }) };
    const stands = standOf({ was, now });
    if (holdsOn(screen, { was, now })) return [{ ...one, isGone: false, differs: [now && now.says !== was.says ? { was: was.says, now: now.says } : { of: was.says }, { was: t("removed"), now: t("stays") }] }];
    if (!now) return [{ ...one, isGone: true, ...(isOnlyOut(screen, one.on) && { isOut: true }), differs: [{ was: was.says }] }];
    if (stands === "stays") return [{ ...one, isGone: false, differs: [...(now.says === was.says ? [] : [{ was: was.says, now: now.says }]), { was: t("removed"), now: now.says }] }];
    const isEnds = stands === "ends";
    if (isEnds && standOf({ now: was }) === "holds") return [{ ...one, isGone: true, isEnds: true, differs: [{ was: was.says }] }];
    const differs: Differs[] = [];
    if (was.says !== now.says) differs.push({ was: was.says, now: now.says, isEnded: isEnds });
    if (was.detail !== now.detail) differs.push({ of: t("reliesOn"), was: was.detail, now: now.detail });
    if (!same(was.setting, now.setting)) differs.push({ of: t("setting"), was: settingOf(was), now: settingOf(now) });
    // Any other field counts too, also one that this page doesn't know. The step is how it is built.
    const text = (value: unknown) => (value === undefined || typeof value === "string" ? value : JSON.stringify(value));
    for (const { on, was: old, now: is } of compare(was, now)) {
      if (!["key", "says", "detail", "setting", "ends", "step", "check", "no_check", "already"].includes(on)) differs.push({ of: fieldName(on), was: text(old), now: text(is) });
    }
    const isExample = differs.length === 0;
    if (isExample) {
      const tries: [string, string | undefined, string | undefined][] = [
        [t("test"), was.check?.does, now.check?.does],
        [t("expected"), was.check?.gives, now.check?.gives],
        [t("noTest"), was.no_check, now.no_check],
      ];
      for (const [of, old, is] of tries) if (old !== is) differs.push({ of, was: old, now: is });
    }
    const isAlready = !was.already && !!now.already;
    if (differs.length === 0) return isAlready ? [{ ...one, isGone: false, isAlready, isFree: true, differs: [{ of: now.says, isEnded: isEnds }] }] : [];
    // Which line it is, when its sentence is as it was.
    if (differs[0]?.of) differs.unshift({ of: now.says, isEnded: isEnds });
    return [{ ...one, isGone: false, ...(isExample && { isExample }), ...(isAlready && { isAlready }), ...(isEnds && { isEnds }), differs }];
  });
}

type Step = NonNullable<Plan["steps"]>[number];
const stepAt = (value: unknown) => value as Step | undefined;
const readsSame = (a: Step, b: Step) => a.title === b.title && same(a.checks ?? [], b.checks ?? []);
/** The steps that are gone or new, or whose title or checks read otherwise. The files and how it is built inside are a guess, and no change here. */
function stepsOf(screen: Screen, news: News[]): Change[] {
  const reasons = reasonsOf(screen);
  return news.filter(({ on }) => on.startsWith("steps/")).flatMap(({ on, was, now }): Change[] => {
    const [old, is] = [stepAt(was), stepAt(now)];
    const why = reasons.findLast((one) => placeOf(one) === on)?.why;
    const one = { key: on.slice("steps/".length), on, isStep: true, isFree: true, isGone: !is, why, ...(!screen.approved && { isSeen: true }) };
    if (!old || !is) return [{ ...one, ...(!old && { isNew: true }), differs: [{ was: old?.title, now: is?.title }] }];
    if (readsSame(old, is)) return [];
    const differs: Differs[] = old.title === is.title ? [{ of: is.title }] : [{ was: old.title, now: is.title }];
    const [before, after] = [old.checks ?? [], is.checks ?? []];
    for (let n = 0; n < Math.max(before.length, after.length); n++) {
      const [a, b] = [before[n], after[n]];
      if (same(a, b)) continue;
      if (a?.does !== b?.does) differs.push({ of: t("test"), was: a?.does, now: b?.does });
      if (a?.gives !== b?.gives) differs.push({ of: t("expected"), was: a?.gives, now: b?.gives });
    }
    return [{ ...one, differs }];
  });
}
/** The news without the steps that only moved to another key, and without what follows from that alone. */
export function withoutMoves(news: News[]): News[] {
  const steps = news.filter(({ on }) => on.startsWith("steps/"));
  const added = steps.filter(({ was }) => was === undefined);
  const moved = new Map<string, string>();
  // How it is built inside is no change of its own, but nothing hides it.
  const inside: News[] = [];
  for (const { on, was, now } of steps) {
    if (now !== undefined) continue;
    const at = added.findIndex((one) => readsSame(was as Step, one.now as Step));
    if (at < 0) continue;
    const [is] = added.splice(at, 1);
    if (!is) continue;
    moved.set(on.slice("steps/".length), is.on.slice("steps/".length));
    if ((was as Step).inside !== (is.now as Step).inside) inside.push({ ...is, was });
  }
  if (moved.size === 0) return news;
  const to = (key: unknown) => moved.get(key as string) ?? key;
  const [from, into] = [new Set(moved.keys()), new Set(moved.values())];
  const others = news.filter(({ on, was, now }) => {
    const [part, key = ""] = on.split("/");
    if (part === "steps" && (now === undefined ? from : into).has(key)) return false;
    if (!isObject(was) || !isObject(now)) return true;
    const { step, depends_on: after } = was;
    return !same({ ...was, ...(step !== undefined && { step: to(step) }), ...(Array.isArray(after) && { depends_on: after.map(to) }) }, now);
  });
  return [...others, ...inside];
}
/**
 * What goes together on one card, the first of it first: the requirements that changed with their step, and the step below them.
 */
export function together(changes: Change[], news: News[]): Change[][] {
  const stepsAt = new Map(news.map(({ on, was, now }) => [on, [now, was].flatMap((one) => (one as Line | undefined)?.step ?? [])]));
  const all = new Map<Change, Change[]>();
  const steps = changes.filter(({ isStep }) => isStep);
  for (const change of changes) {
    if (change.isStep) continue;
    const its = change.on.startsWith("contract/") && steps.find(({ key }) => stepsAt.get(change.on)?.[0] === key) || steps.find(({ key }) => stepsAt.get(change.on)?.includes(key));
    const first = its && [...all.values()].find((some) => some.includes(its));
    if (first) first.splice(-1, 0, change);
    else all.set(change, its ? [change, its] : [change]);
  }
  for (const step of steps) if (![...all.values()].some((some) => some.includes(step))) all.set(step, [step]);
  return [...all.values()];
}

/** A decision that they approved, and that goes another way now or is gone. */
function turned(screen: Screen, old: Decision[]): Change[] {
  const { decisions = [] } = planOf(screen);
  const reasons = reasonsOf(screen);
  return old.flatMap((was) => {
    const [on, now] = [`decisions/${was.key}`, decisions.find(({ key }) => key === was.key)];
    if (now?.decided === was.decided) return [];
    return [{ key: was.key, on, isGone: !now, why: reasons.findLast((one) => placeOf(one) === on)?.why, differs: [{ of: was.about, was: was.decided, now: now?.decided }] }];
  });
}

/**
 * What is new, replaced or removed among the requirements and the steps, and the decisions that go another way: since the approval, with what they
 * wrote themselves. Of a plan that they never approved: since they saw it last, where what they wrote is nothing new to them.
 */
export function allChanges(screen: Screen, news: News[]): Change[] {
  const old = screen.approved?.plan as unknown as Partial<Plan> | undefined;
  const { contract = [] } = planOf(screen);
  const isNew = (line: Line): Change => ({ key: line.key, on: `contract/${line.key}`, isGone: false, isNew: true, differs: [{ now: line.says }] });
  const isEnding = (line: Line) => standOf({ now: line }) === "ends";
  // Nobody approved that it ends, so it counts as one that was taken out, also when it comes in only for that.
  const reasons = reasonsOf(screen);
  const ending = ({ key, says }: Line): Change => {
    const on = `contract/${key}`;
    const reason = reasons.findLast((one) => placeOf(one) === on);
    return { key, on, name: reason?.name, why: reason?.why, isGone: true, isEnds: true, differs: [{ was: says }] };
  };
  if (old) {
    const added = contract.filter(({ key }) => !old.contract?.some((one) => one.key === key));
    return [
      ...changesOf(screen),
      ...turned(screen, old.decisions ?? []),
      ...added.map((line) => (isEnding(line) ? ending(line) : { ...isNew(line), ...(screen.wrote[line.key] && { isMine: true }) })),
      ...stepsOf(screen, news),
    ];
  }
  const lines = news.filter(({ on }) => on.startsWith("contract/"));
  const before = lines.flatMap(({ was }) => (was === undefined ? [] : [was as Line]));
  return [
    ...contract.filter(isEnding).map(ending),
    ...differ(screen, before.filter(({ key }) => !contract.some((one) => one.key === key && isEnding(one))), contract, () => ({ isTheirs: false })).map((one) => ({ ...one, isSeen: true })),
    ...lines.flatMap(({ was, now }) => (was === undefined && now !== undefined && !isEnding(now as Line) ? [isNew(now as Line)] : [])),
    ...stepsOf(screen, news),
  ];
}

/**
 * The news without the short texts, when all that is new in them is the reason of a change that counts already: its card has the reason.
 */
export function withoutReasons(screen: Screen, news: News[]): News[] {
  const changed = new Set([...allChanges(screen, news), ...news].map(({ on }) => on));
  return news.filter(({ on, was, now }) => {
    if (on !== "short" || !isObject(was) || !isObject(now)) return true;
    const [{ was: before, ...old }, { was: reasons, ...is }] = [was as Short, now as Short];
    return !same(old, is) || (reasons ?? []).some((one) => !before?.some((other) => same(one, other)) && !changed.has(placeOf(one)));
  });
}

export type Hard = { what: string; when?: string | undefined; more?: string | undefined; later?: boolean | undefined; /** The decisions that lose it. */ by?: string[] };
/**
 * What is lost with a decision as it stands, whether or not the agent marked it as lasting. One that lasts without a text is there by
 * its name. `way`: the one that stands.
 */
export function lostWith(d: Decision, way = d.decided): string[] {
  const its = [{ says: d.decided, name: d.name, lost: d.lost }, ...(d.instead ?? [])].filter(({ says }) => says === way);
  const texts = its.flatMap(({ lost }) => lost ?? []);
  return texts.length === 0 && d.lasting ? [nameOf({ name: its[0]?.name, about: d.about, decided: way })] : texts;
}
/** What can't be undone. `isStated`: the agent said what is lost with the plan itself, also when that is nothing. The very same words are said once: rather once too often than left out. */
export function hardOf(screen: Screen, stands: (d: Decision) => string | undefined): { all: Hard[]; isStated: boolean } {
  const { lost } = shortOf(screen);
  const all: Hard[] = (lost ?? []).map((one) => ({ ...one }));
  for (const d of planOf(screen).decisions ?? []) {
    for (const what of lostWith(d, stands(d))) {
      const same = all.filter((one) => one.what === what);
      if (same.length === 0) all.push({ what, by: [d.key] });
      for (const one of same) one.by = [...(one.by ?? []), d.key];
    }
  }
  return { all, isStated: !!lost };
}
export const day = (at: string) => new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" });
