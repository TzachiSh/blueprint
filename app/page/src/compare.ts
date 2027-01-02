// What is new in a plan since the owner saw it. It compares every place, also one that this page doesn't know, so
// "the rest is as it was" is true whenever the page says it.

/** Everything in a plan by its place, as `write` names it. */
export type Places = Record<string, unknown>;
export type News = { on: string; was: unknown; now: unknown };

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const hasKey = (value: unknown): value is { key: string } => isObject(value) && typeof value.key === "string";

export function places(plan: Record<string, unknown>): Places {
  const all: Places = {};
  for (const [field, value] of Object.entries(plan)) {
    if (field === "v" || field === "id") continue;
    if (Array.isArray(value) && value.length > 0 && value.every(hasKey)) for (const one of value) all[`${field}/${one.key}`] = one;
    else if (field === "extensions" && isObject(value)) for (const [client, one] of Object.entries(value)) all[`${field}/${client}`] = one;
    else if (!Array.isArray(value) || value.length > 0) all[field] = value;
  }
  return all;
}

const sorted = (_: string, value: unknown) =>
  isObject(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value;
export const same = (a: unknown, b: unknown) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

export function compare(old: Places, now: Places): News[] {
  const all = [...new Set([...Object.keys(now), ...Object.keys(old)])];
  return all.filter((on) => !same(old[on], now[on])).map((on) => ({ on, was: old[on], now: now[on] }));
}

/** The fields of a place that aren't as they were. */
export function fields({ was, now }: News): string[] {
  if (!isObject(was) || !isObject(now)) return [];
  return [...new Set([...Object.keys(now), ...Object.keys(was)])].filter((name) => !same(was[name], now[name]));
}

/** The sentence that stands for a place, for whoever reads a list of them. */
const HEADS: Record<string, string> = { decisions: "decided", contract: "says", setup: "what", things: "name", steps: "title" };
const NAMES: Record<string, string> = {
  title: "The title",
  about: "What it gives",
  why: "Why",
  today: "How it is today",
  assumes: "What it takes as true",
  build: "How it is built",
  short: "The short texts",
};
const KINDS: Record<string, string> = { things: "Thing", steps: "Step", setup: "Only you can set this up", extensions: "Settings of another program" };
export const headField = (on: string): string | undefined => HEADS[on.split("/")[0] ?? ""];
export function headOf(on: string, value: unknown): string {
  const head = headField(on);
  if (head && isObject(value) && typeof value[head] === "string") return value[head];
  return NAMES[on] ?? (on.includes("/") ? on : fieldName(on));
}
/** A field that the page has no words of its own for. */
export const fieldName = (name: string): string => (name.charAt(0).toUpperCase() + name.slice(1)).replaceAll("_", " ");
export const kindOf = (on: string): string | undefined => KINDS[on.split("/")[0] ?? ""];
