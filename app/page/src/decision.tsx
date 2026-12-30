// One decision on a screen: what the agent decided and why, and the other ways. The owner leaves it with Next, takes another way, or writes.
import { useEffect, useRef, useState } from "react";
import { type Decision, Fold, type Here, link, many, NewsTag, Pen, planOf, Rest, Swap, Talk, Text, useCan, useHere, useNews, useSay, Was } from "./here.tsx";
import { argsOf, type Said, wayOn } from "./said.ts";
import { Danger, Removed } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { ForAndAgainst, SHORT } from "./short.tsx";

type Known = Pick<Here, "screen" | "parts" | "now" | "said">;
/** What is said of a way that isn't on this screen. Only the agent writes what was decided, so without a choice of theirs it is its change. */
export const [TOOK, CHANGED] = ["You took another way", "The agent changed this"];

export function decisionsOf({ screen, parts, now, said }: Known) {
  const all = planOf(screen).decisions ?? [];
  const mark = (d: Decision) => screen.marks[`decisions/${d.key}`] ?? "";
  const pressed = (d: Decision) => said.filter((one) => argsOf(one).on === `decisions/${d.key}`);
  const goes = (d: Decision) => pressed(d).filter((one) => !one.why && argsOf(one).saw === mark(d));
  const ways = (all: Said[]) => all.flatMap((one) => argsOf(one).choose ?? []);
  /** They looked at it as it is written here, or are saying so. */
  const looked = (d: Decision) => goes(d).length > 0 || now.screen.seen[d.key]?.saw === mark(d);
  /** Blueprint knows that they looked at it, so their yes says the same. */
  const reviewed = (d: Decision) => goes(d).some((one) => one.ended !== undefined) || now.screen.seen[d.key]?.saw === mark(d);
  /** They looked at it, and then the agent wrote it anew. What they pressed doesn't count for this text. */
  const anew = (d: Decision) => !!now.screen.seen[d.key] && !looked(d);
  /**
   * Which way stands, and nothing else says it. Room is kept for the ways of this screen only, so one that isn't among them
   * has no name here. `took`: it is theirs, and the agent didn't write it yet. `isTheirs`: they had one open here, or took one since.
   */
  const standing = (d: Decision) => {
    const on = `decisions/${d.key}`;
    const taken = wayOn(screen, on);
    const known = [...new Set([d.decided, ...(d.instead ?? []).map((way) => way.says), ...(taken === undefined ? [] : [taken])])];
    // Its answer came, and no look shows it yet. It was given on this text.
    const saved = ways(goes(d).filter((one) => one.ended !== undefined)).at(-1);
    const agents = saved === undefined ? planOf(now.screen).decisions?.find((one) => one.key === d.key)?.decided : d.decided;
    const is = saved ?? wayOn(now.screen, on) ?? agents;
    const isTheirs = saved !== undefined || now.screen.lines.some((line) => line.on === on && line.chosen && !screen.lines.some(({ n, closed }) => n === line.n && closed));
    return { known, took: is === agents ? undefined : is, stands: known.find((way) => way === is), isTheirs };
  };
  /** The way that they took, that is saved, and that the agent didn't write yet. */
  const chosen = (d: Decision) => standing(d).took;
  /** The ways that they pressed and that aren't saved yet, the last one last. */
  const sends = (d: Decision) => ways(goes(d).filter((one) => one.ended === undefined));
  /** The way that couldn't be saved. */
  const fails = (d: Decision) => ways(pressed(d).filter((one) => one.why)).at(-1);
  const led = all.filter((d) => d.weight === "large" || d.lasting || parts.small_decisions);
  return { all, led, small: all.filter((d) => !led.includes(d)), looked, reviewed, standing, chosen, sends, fails, anew, first: led.find((d) => !looked(d)) };
}

export function DecisionCard({ decision }: { decision: Decision }) {
  const here = useHere();
  const { screen, news: all, project, plan } = here;
  const { standing, sends, fails } = decisionsOf(here);
  const [isAnew] = useState(() => decisionsOf(here).anew(decision));
  const say = useSay();
  const can = useCan();
  const on = `decisions/${decision.key}`;
  const saw = screen.marks[on] ?? "";
  const { known, took, stands } = standing(decision);
  const going = sends(decision).at(-1);
  const failed = fails(decision);
  const news = useNews(on);
  const more = all.filter((one) => one.on !== on).length;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }, [decision.key]);
  // The agent's own way may be open too: it or they wrote something before they went back from another one.
  const open = wayOn(here.now.screen, on);
  const contract = planOf(screen).contract ?? [];
  const settles = contract.filter((line) => decision.settles?.includes(line.key));
  const others = decision.instead ?? [];
  // The agent's own way is one like the others: whoever took another one goes back with it.
  const ways = others.length > 0 ? [{ says: decision.decided, means: "The agent’s own way" }, ...others] : [];
  const takes = (what: string) => `${what}. The agent writes the plan for it.`;
  const [STAYS, THIS] = ["It stays as the agent decided.", takes("You take this one")];
  /** One that the agent took out has no button any more, so it is named. */
  const named = (way: string) => (ways.some(({ says }) => says === way) ? THIS : known.includes(way) ? takes(`You take “${way}”`) : takes(TOOK));
  // They went back, and no look tells yet whether that gave the agent something to do.
  const isUnknown = open !== undefined && open !== decision.decided;
  const stays = open === undefined ? STAYS : isUnknown ? undefined : THIS;
  const says = took !== undefined ? named(took) : stands === decision.decided ? stays : `${CHANGED}.`;
  const [ON_ITS_WAY, NOT_SAVED] = ["What you press is on its way.", "Your last press here isn’t saved."];
  return (
    <article className="card one">
      {more > 0 && (
        <p className="changes">
          {many(more, "other place")} of this plan {more === 1 ? "is" : "are"} new since you saw it. <a href={link(project, plan, "plan")}>The whole plan</a>
        </p>
      )}
      <p className="about" dir="auto">
        {decision.about}
        {decision.lasting && <Danger />}
        {isAnew ? <span className="tag new">Written anew since you looked</span> : <NewsTag on={on} />}
      </p>
      {decision.today && <Text className="quiet">{decision.today}</Text>}
      {screen.stage === "approved" && can && ways.length > 0 && (
        <p className="quiet">You approved this. Another way opens the plan again, and nobody builds until you approve once more.</p>
      )}
      <div className={ways.length > 0 ? "two" : undefined}>
        <section className="decided">
          <p className="quiet">The agent decided</p>
          <h2 ref={title} tabIndex={-1} dir="auto">{decision.decided}</h2>
          <Text>{decision.why}</Text>
        </section>
        {ways.length > 0 && (
          <section className="ways">
            <h3>{others.length === 1 ? "This way, or the other" : "This way, or another"}</h3>
            {ways.map((way) => (
              <Press
                key={way.says}
                className="way"
                aria-pressed={stands === way.says}
                disabled={!can}
                data-going={going === way.says || undefined}
                onClick={() => (going ?? (failed === undefined ? stands : undefined)) !== way.says && say({ on, choose: way.says, saw })}
              >
                <b dir="auto">{way.says}</b>
                <span dir="auto" className="text">{way.means}</span>
                <ForAndAgainst of={way} />
                <Rest of={way} but={["says", "means", ...SHORT]} />
              </Press>
            ))}
            {/* What stands, and what became of the last press. Neither knows of the other, and each has its room from the start. */}
            <p className="quiet took" role="status">
              <Swap all={[STAYS, ...known.map(named), takes(TOOK), `${CHANGED}.`]} is={says} />{" "}
              <Swap all={[ON_ITS_WAY, NOT_SAVED]} is={going !== undefined ? ON_ITS_WAY : failed !== undefined ? NOT_SAVED : undefined} />
            </p>
          </section>
        )}
      </div>
      {news && <Was news={news} />}
      <Talk on={on} />
      {can && (
        <Pen
          name={on}
          open={others.length > 0 ? "None of these? Write what you want" : "Write what you want otherwise"}
          label="What do you want otherwise?"
          send="Send it to the agent"
          args={(words) => ({ on, words })}
        />
      )}
      {(decision.settles?.length ?? 0) > 0 && (
        <Fold title="In the contract" note={many(decision.settles?.length ?? 0, "requirement")}>
          <ul className="plain">
            {settles.map((line) => (
              <li key={line.key}>
                {line.ends ? <><Removed isInForce={!!screen.today[line.key]} /> <s dir="auto">{line.says}</s></> : <Text>{line.says}</Text>}
                {line.detail && <Text className="quiet">{line.detail}</Text>}
              </li>
            ))}
            {decision.settles?.filter((key) => !settles.some((line) => line.key === key)).map((key) => <li key={key}><code>{key}</code> isn’t in the contract</li>)}
          </ul>
        </Fold>
      )}
      {/* Below the ways, so that these stay in view. */}
      {decision.story && <Text className="quiet">{decision.story}</Text>}
      <ForAndAgainst of={decision} />
      <Rest of={decision} but={["key", "about", "decided", "why", "today", "instead", "weight", "lasting", "settles", ...SHORT]} />
    </article>
  );
}
