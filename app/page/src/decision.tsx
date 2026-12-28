// One decision on a screen: what the agent decided and why, and the other ways. The owner leaves it with Next, takes another way, or writes.
import { useEffect, useRef, useState } from "react";
import { type Decision, Fold, type Here, link, many, NewsTag, Pen, planOf, Rest, Swap, Talk, Text, useCan, useHere, useNews, useSay, Was } from "./here.tsx";
import { argsOf, type Said, wayOn } from "./said.ts";
import { Press } from "./shell.tsx";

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
  /** They looked at it, and then the agent wrote it anew. What they pressed doesn't count for this text. */
  const anew = (d: Decision) => !!now.screen.seen[d.key] && !looked(d);
  /** Which way stands. Room is kept for the ways of this screen only, so one that isn't among them has no name here. */
  const standing = (d: Decision) => {
    const on = `decisions/${d.key}`;
    const taken = wayOn(screen, on);
    const known = [...new Set([d.decided, ...(d.instead ?? []).map((way) => way.says), ...(taken === undefined ? [] : [taken])])];
    // Its answer came, and no look shows it yet.
    const saved = ways(goes(d).filter((one) => one.ended !== undefined)).at(-1);
    const took = saved ?? wayOn(now.screen, on);
    // What the agent does with its own way is told in the bar. A way of theirs that was open here, or came since, is told in its place.
    const isTheirs = now.screen.lines.some((line) => line.on === on && line.chosen && !screen.lines.some(({ n, closed }) => n === line.n && closed));
    const is = took ?? (isTheirs ? planOf(now.screen).decisions?.find((one) => one.key === d.key)?.decided : d.decided);
    return { known, took: took === d.decided ? undefined : took, stands: known.find((way) => way === is) };
  };
  /** The way that they took, that is saved, and that the agent didn't write yet. */
  const chosen = (d: Decision) => standing(d).took;
  /** The ways that they pressed and that aren't saved yet, the last one last. */
  const sends = (d: Decision) => ways(goes(d).filter((one) => one.ended === undefined));
  /** The way that couldn't be saved. */
  const fails = (d: Decision) => ways(pressed(d).filter((one) => one.why)).at(-1);
  const led = all.filter((d) => d.weight === "large" || d.lasting || parts.small_decisions);
  return { all, led, small: all.filter((d) => !led.includes(d)), looked, standing, chosen, sends, fails, anew, first: led.find((d) => !looked(d)) };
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
  const contract = planOf(screen).contract ?? [];
  const settles = contract.filter((line) => decision.settles?.includes(line.key));
  const others = decision.instead ?? [];
  // The agent's own way is one like the others: whoever took another one goes back with it.
  const ways = others.length > 0 ? [{ says: decision.decided, means: "The agent’s own way" }, ...others] : [];
  const writes = "The agent writes the plan for it.";
  const takes = (way: string) => (others.some(({ says }) => says === way) ? `You take this one. ${writes}` : known.includes(way) ? `You take “${way}”. ${writes}` : `${TOOK}. ${writes}`);
  // One that the agent took out has no button any more. The others of these sentences are short, and have two lines.
  const out = known.filter((way) => !ways.some(({ says }) => says === way) && way !== decision.decided);
  const says =
    going !== undefined ? "What you press is on its way."
    : failed !== undefined ? `Your last press here isn’t saved. ${took ? "The way that you took before" : "What the agent decided"} stands.`
    : took ? takes(took)
    : stands === decision.decided ? "It stays as the agent decided."
    : `${CHANGED}.`;
  return (
    <article className="card one">
      {more > 0 && (
        <p className="changes">
          {many(more, "other place")} of this plan {more === 1 ? "is" : "are"} new since you saw it. <a href={link(project, plan, "plan")}>The whole plan</a>
        </p>
      )}
      <p className="about" dir="auto">
        {decision.about}
        <span className="tag">{decision.weight === "small" ? "Small" : "Large"}</span>
        {decision.lasting && <span className="tag hot">Can’t be undone</span>}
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
                <Rest of={way} but={["says", "means"]} />
              </Press>
            ))}
            <p className="quiet took" role="status"><Swap all={out.map(takes)} is={says} /></p>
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
        <Fold title="In the contract" note="What follows from it">
          <ul className="plain">
            {settles.map((line) => (
              <li key={line.key}>
                <Text>{line.says}</Text>
                {line.detail && <Text className="quiet">{line.detail}</Text>}
              </li>
            ))}
            {decision.settles?.filter((key) => !settles.some((line) => line.key === key)).map((key) => <li key={key}><code>{key}</code> isn’t in the contract</li>)}
          </ul>
        </Fold>
      )}
      <Rest of={decision} but={["key", "about", "decided", "why", "today", "instead", "weight", "lasting", "settles"]} />
    </article>
  );
}
