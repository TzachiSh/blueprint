// What this browser keeps: the key, what somebody typed and didn't send yet, and what they saw before the agent wrote.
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
// Another tab kept something.
addEventListener("storage", tellAll);
const name = (key: string) => `blueprint/${key}`;

/** What is there and `fits`. Something else, such as what an older page kept, is thrown away. */
export function kept<T>(key: string, fits: (value: unknown) => value is T): T | undefined {
  let text: string | null | undefined = memory.get(key);
  try {
    text ??= localStorage.getItem(name(key));
  } catch {
    // Only the memory.
  }
  if (!text) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    if (fits(value)) return value;
  } catch {
    // No JSON.
  }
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

/** The places of a plan where somebody typed something that isn't sent. */
export function drafts(at: string): string[] {
  const start = name(`draft/${at}/`);
  let all = [...memory.keys()].map(name);
  try {
    all = [...all, ...Object.keys(localStorage)];
  } catch {
    // Only the memory.
  }
  return all.filter((key) => key.startsWith(start)).map((key) => key.slice(start.length));
}
