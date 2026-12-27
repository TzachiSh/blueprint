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
const name = (key: string) => `blueprint/${key}`;

export function kept<T>(key: string): T | undefined {
  let text: string | null | undefined;
  try {
    text = memory.get(key) ?? localStorage.getItem(name(key));
  } catch {
    text = memory.get(key);
  }
  try {
    return text ? (JSON.parse(text) as T) : undefined;
  } catch {
    return undefined;
  }
}

/** Nothing takes it out. */
export function keep(key: string, value: unknown): void {
  const text = value === undefined ? undefined : JSON.stringify(value);
  try {
    if (text === undefined) localStorage.removeItem(name(key));
    else localStorage.setItem(name(key), text);
    memory.delete(key);
  } catch {
    if (text === undefined) memory.delete(key);
    else memory.set(key, text);
  }
  changes++;
  for (const tell of watching) tell();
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
