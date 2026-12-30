// The short texts of a plan where all of it is shown. What stands first on the screen for a yes is in approval.tsx.
import type { Plan } from "blueprint-sdk";
import { Rest } from "./here.tsx";
import { Danger } from "./pop.tsx";
import { t } from "./texts.ts";

type Short = NonNullable<Plan["short"]>;
type Way = { name?: string; good?: string; bad?: string; lost?: string; decided?: string; says?: string };
/** Those that a decision and each of its ways has. */
export const SHORT = ["name", "good", "bad", "lost", "story"];

/** What a way gives, what it costs, and what is lost with it. Its name, when that is another one than the text beside it. */
export function ForAndAgainst({ of }: { of: Way }) {
  const name = of.name !== undefined && of.name !== (of.decided ?? of.says) ? of.name : undefined;
  const all = [["In short", name], ["Good", of.good], ["Bad", of.bad]].filter(([, text]) => text);
  if (all.length === 0 && !of.lost) return null;
  return (
    <span className="for">
      {all.map(([what, text]) => <span key={what}><small>{what}: </small><span dir="auto">{text}</span></span>)}
      {of.lost && <span className="lost"><Danger /><small>{t("lost")}</small><span dir="auto">{of.lost}</span></span>}
    </span>
  );
}

export function Shorts({ of: { gets, shows = [], limit, lost, was = [], ...others } }: { of: Short }) {
  const facts = {
    ...(gets && { "You get": gets }),
    ...Object.fromEntries(shows.map(({ of, now, then }, n) => [of ?? `Example ${n + 1}`, `Now: ${now}\nThen: ${then}`])),
    ...(limit && { "What won’t work, or has to wait": limit }),
    ...(lost && { [t("lost")]: lost.map(({ what, when, more, later }) => [what, when, more, later && "It can’t be changed later"].filter(Boolean).join(". ")).join("\n") || t("lostNothing") }),
    ...Object.fromEntries(was.map(({ line, name, why }) => [`Changed: ${name ?? line}`, why])),
  };
  return (
    <>
      <Rest of={facts} but={[]} />
      <Rest of={others} but={[]} />
      {[...shows, ...(lost ?? []), ...was].map((one, n) => <Rest key={n} of={one} but={["of", "now", "then", "what", "when", "more", "later", "line", "name", "why"]} />)}
    </>
  );
}
