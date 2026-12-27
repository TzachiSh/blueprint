// One decision on a screen: what the agent decided and why, and the other ways. The owner leaves it with Next, takes another way, or writes.
import { useEffect, useRef, useState } from "react";
import { type Decision, Fold, type Here, link, many, NewsTag, Pen, planOf, Rest, Talk, Text, useCan, useHere, useNews, useSay, Was } from "./here.tsx";
import { isOut } from "./said.ts";
import { Press } from "./shell.tsx";

type Known = Pick<Here, "screen" | "parts" | "now" | "said">;
export function decisionsOf({ screen, parts, now, said }: Known) {
  const all = planOf(screen).decisions ?? [];
  const mark = (d: Decision) => screen.marks[`decisions/${d.key}`] ?? "";
  const pressed = (d: Decision) => said.filter((one) => one.on === `decisions/${d.key}` && one.saw === mark(d));
  /** They looked at it as it is written here, or are saying so. */
  const looked = (d: Decision) => pressed(d).some((one) => isOut(one, now.began)) || now.screen.seen[d.key]?.saw === mark(d);
  /** They looked at it, and then the agent wrote it anew. What they pressed doesn't count for this text. */
  const anew = (d: Decision) => !!now.screen.seen[d.key] && !looked(d) && !chosen(d);
  /** The way that they took, that is saved, and that the agent didn't write yet. */
  const chosen = (d: Decision) => {
    const took = pressed(d).findLast((one) => one.way !== undefined && one.ended !== undefined && isOut(one, now.began));
    const open = now.screen.lines.filter((line) => line.by === "owner" && line.on === `decisions/${d.key}` && !line.closed);
    const ways = took ? [took.way] : open.map((line) => line.words);
    return ways.findLast((words) => d.instead?.some((way) => way.says === words));
  };
  /** The ways that they pressed and that aren't saved yet, the last one last. */
  const sends = (d: Decision) => pressed(d).filter((one) => !one.why && one.ended === undefined).flatMap((one) => one.way ?? []);
  /** The way that couldn't be saved. */
  const fails = (d: Decision) => said.filter((one) => one.why && one.on === `decisions/${d.key}`).map((one) => one.way).findLast((way) => way !== undefined);
  const led = all.filter((d) => d.weight === "large" || d.lasting || parts.small_decisions);
  return { all, led, small: all.filter((d) => !led.includes(d)), looked, chosen, sends, fails, anew, first: led.find((d) => !looked(d) && !chosen(d)) };
}

export function DecisionCard({ decision }: { decision: Decision }) {
  const here = useHere();
  const { screen, news: all, project, plan } = here;
  const { chosen, sends, fails } = decisionsOf(here);
  const [isAnew] = useState(() => decisionsOf(here).anew(decision));
  const say = useSay();
  const can = useCan();
  const on = `decisions/${decision.key}`;
  const saw = screen.marks[on] ?? "";
  const took = chosen(decision);
  const stands = took ?? decision.decided;
  const going = sends(decision).at(-1);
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
                onClick={() => (going ?? stands) !== way.says && say({ on, choose: way.says, saw })}
              >
                <b dir="auto">{way.says}</b>
                <span dir="auto" className="text">{way.means}</span>
                <Rest of={way} but={["says", "means"]} />
              </Press>
            ))}
            <p className="quiet took" role="status">{going !== undefined ? "What you press is on its way."
                : fails(decision) !== undefined ? `Your last press here isn’t saved. ${took ? "The way that you took before" : "What the agent decided"} stands.`
                : took ? "You take this one. The agent writes the plan for it."
                : "It stays as the agent decided."}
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
