// The labels of the page, from one file. So far those of the screen where a plan is approved, and the line of a yes in the list. The others stand where they are used.
import texts from "./texts.json";

export type Label = keyof typeof texts;
export const t = (label: Label, values: Record<string, string | number> = {}): string =>
  texts[label].text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
