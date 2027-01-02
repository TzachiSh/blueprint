// What this browser keeps: the key, what somebody typed, what they said and the plan doesn't have yet, and what they saw before the agent wrote.
// In a browser that keeps nothing, all of it is there until the page closes.

const memory = new Map<string, string>();
let changes = 0;
const watching = new Set<() => void>();
/** For whoever shows what is kept: another number after each change. */
export const watch = (tell: () => void) => {
  watching.add(tell);
  return () => watching.delete(tell);
};
export const version = () => changes;
function tellAll() {
  changes++;
  for (const tell of watching) tell();
}
const name = (key: string) => `blueprint/${key}`;
const taking = new Set<(key: string, was: string) => void>();
/** For whoever needs what another tab took out, before anybody else hears that something changed. */
export const whenTaken = (tell: (key: string, was: string) => void) => void taking.add(tell);
// Another tab kept something.
addEventListener("storage", ({ key, oldValue, newValue }) => {
  if (key?.startsWith(name("")) && oldValue !== null && newValue === null) for (const tell of taking) tell(key.slice(name("").length), oldValue);
  tellAll();
});

/** What a kept text says, when it `fits`. */
export function read<T>(text: string, fits: (value: unknown) => value is T): T | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return fits(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
/** What is there and `fits`. Something else is thrown away. */
export function kept<T>(key: string, fits: (value: unknown) => value is T): T | undefined {
  let text: string | null | undefined = memory.get(key);
  try {
    text ??= localStorage.getItem(name(key));
  } catch {
    // Only the memory.
  }
  if (!text) return undefined;
  const value = read(text, fits);
  if (value !== undefined) return value;
  memory.delete(key);
  try {
    localStorage.removeItem(name(key));
  } catch {
    // Only the memory.
  }
  return undefined;
}
export const isText = (value: unknown): value is string => typeof value === "string";

/** Nothing takes it out. What somebody typed goes before what they saw: when the place is full, that makes room. */
export function keep(key: string, value: unknown): void {
  const text = value === undefined ? undefined : JSON.stringify(value);
  const store = () => (text === undefined ? localStorage.removeItem(name(key)) : localStorage.setItem(name(key), text));
  memory.delete(key);
  try {
    try {
      store();
    } catch (e) {
      if (key.startsWith("saw/")) throw e;
      for (const one of Object.keys(localStorage)) {
        if (!one.startsWith(name("saw/"))) continue;
        // Until this page closes it is still known.
        memory.set(one.slice(name("").length), localStorage.getItem(one) ?? "");
        localStorage.removeItem(one);
      }
      store();
    }
  } catch {
    if (text !== undefined) memory.set(key, text);
  }
  tellAll();
}

/** Whether the browser has something there, which also the next page finds. */
export function isStored(key: string): boolean {
  try {
    return localStorage.getItem(name(key)) !== null;
  } catch {
    return false;
  }
}

/** What is kept under this, without it. */
export function names(under: string): string[] {
  const start = name(under);
  let all = [...memory.keys()].map(name);
  try {
    all = [...all, ...Object.keys(localStorage)];
  } catch {
    // Only the memory.
  }
  return all.filter((key) => key.startsWith(start)).map((key) => key.slice(start.length));
}
