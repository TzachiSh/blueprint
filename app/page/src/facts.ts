// What Blueprint says by itself about a plan that waits for a yes: how much is gone or different, what the agent chose, and
// what can't be undone. It counts and compares. The names and the reasons are the agent's words.
import type { Plan, Screen } from "blueprint-sdk";
import { compare, same } from "./compare.ts";
import { type Line, planOf } from "./here.tsx";

export type Short = NonNullable<Plan["short"]>;
export const shortOf = (screen: Screen): Short => planOf(screen).short ?? {};
/** Words that begin small after a colon. Any other first word may be a name. */
const SMALL = /^(They|It|The|An?|Only|Each|Every|No|Nobody|One|All|This|There|In|On|At|With|Without|What|When|Whoever|As)\b/;
export const afterColon = (text: string) => text.replace(SMALL, (word) => word.toLowerCase());
/** What was chosen, so that it makes sense by itself. An older plan has no name for it: then what it is about goes first. */
export const nameOf = (one: { name?: string | undefined; about?: string; decided?: string }) => one.name ?? `${one.about}: ${afterColon(one.decided ?? "")}`;

/** One text of a line, as they approved it and as it is now. Nothing: it wasn't there, or isn't any more. */
export type Differs = { of?: string; was?: string | undefined; now?: string | undefined };
export type Change = {
  key: string;
  on: string;
  /** What they had approved, in two or three words of the agent. */
  name?: string | undefined;
  isGone: boolean;
  differs: Differs[];
  /** Why, when the agent said it for this change. */
  why?: string | undefined;
};

const settingOf = ({ setting }: Line): string | undefined =>
  setting && [setting.name, setting.type, setting.secret ? "a secret" : setting.default !== undefined ? `at first ${setting.default}` : ""].filter(Boolean).join(", ");

/** The agent's reasons for what is gone or different. One that they approved already was for an earlier change. */
export function reasonsOf(screen: Screen) {
  const before = (screen.approved?.plan as unknown as Partial<Plan> | undefined)?.short?.was ?? [];
  return (shortOf(screen).was ?? []).filter((one) => !before.some(({ line, why }) => line === one.line && why === one.why));
}

/** What isn't as they approved it. When their last word there is a sentence of their own, the agent's line tells what became of it. */
export function changesOf(screen: Screen): Change[] {
  const old = screen.approved?.plan as unknown as Partial<Plan> | undefined;
  if (!old) return [];
  const { contract = [] } = planOf(screen);
  const reasons = reasonsOf(screen);
  return (old.contract ?? []).flatMap((was): Change[] => {
    const now = contract.find(({ key }) => key === was.key);
    const wrote = screen.wrote[was.key];
    const isTheirs = !!wrote && (wrote.at > (screen.approved?.at ?? 0) || (wrote.says === was.says && !was.ends));
    const reason = reasons.findLast(({ line }) => line === was.key);
    const one = { key: was.key, on: `contract/${was.key}`, name: reason?.name, why: reason?.why };
    if (!now || !!now.ends !== !!was.ends) {
      if (isTheirs) return [];
      const isGone = !now || !!now.ends;
      return [{ ...one, isGone, differs: [{ was: was.ends ? `No longer: ${was.says}` : was.says, now: isGone ? undefined : now?.says }] }];
    }
    const differs: Differs[] = [];
    if (!isTheirs && was.says !== now.says) differs.push({ was: was.says, now: now.says });
    if (was.detail !== now.detail) differs.push({ of: "What other code relies on", was: was.detail, now: now.detail });
    if (!same(was.setting, now.setting)) differs.push({ of: "The setting", was: settingOf(was), now: settingOf(now) });
    // Any other field counts too, also one that this page doesn't know. The step and the example are how it is built and tried.
    const text = (value: unknown) => (value === undefined || typeof value === "string" ? value : JSON.stringify(value));
    for (const { on, was: old, now: is } of compare(was, now)) {
      if (!["key", "says", "detail", "setting", "ends", "step", "check", "no_check", "already"].includes(on)) differs.push({ of: on, was: text(old), now: text(is) });
    }
    if (differs.length === 0) return [];
    // Which line it is, when its sentence is as it was.
    if (differs[0]?.of) differs.unshift({ of: now.says });
    return [{ ...one, isGone: false, differs }];
  });
}

export type Hard = { what: string; when?: string | undefined; more?: string | undefined; later?: boolean | undefined };
/** What can't be undone, or nothing when the agent didn't say. A lasting decision stands there too, unless the very same text does: rather once too often than left out. */
export function hardOf(screen: Screen): Hard[] | undefined {
  const { lost } = shortOf(screen);
  const all: Hard[] = [...(lost ?? [])];
  for (const d of (planOf(screen).decisions ?? []).filter((one) => one.lasting)) {
    const what = d.lost ?? nameOf(d);
    if (!all.some((one) => one.what === what)) all.push({ what });
  }
  return all.length > 0 || lost ? all : undefined;
}
/** They all happen at that time. */
export const whenOf = (all: Hard[]) => (all.every(({ when }) => when === all[0]?.when) ? all[0]?.when : undefined);

const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;
/** The weightiest by name, and how many more. */
export function namesOf(names: string[], shown: number, all: number): string {
  const first = names.slice(0, shown);
  const more = all - first.length;
  if (first.length === 0) return "";
  return first.join(", ") + (more > 0 ? `${first.length > 1 ? "," : ", and"} ${more} more` : "");
}
/** How many small decisions are as the agent chose, and how many the owner took otherwise. */
export const choseOf = (all: number, mine: number): [string, string, string] =>
  mine === 0 ? ["The agent chose ", things(all), ""]
  : mine === all ? ["You chose ", things(mine), ""]
  : ["The agent chose ", things(all - mine), `, you ${mine}`];

export const day = (at: string) => new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" });
