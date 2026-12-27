// One decision on a screen: what the agent decided and why, and the other ways. The owner leaves it with Next, takes another way, or writes.
import { useEffect, useRef } from "react";
import { type Decision, Fold, link, many, NewsTag, Pen, planOf, Rest, Talk, Text, Trouble, useCan, useHere, useNews, usePress, Was } from "./here.tsx";

/** They looked at it as it is written now. */
export function useDecisions() {
  const { screen, parts } = useHere();
  const all = planOf(screen).decisions ?? [];
  const on = (d: Decision) => `decisions/${d.key}`;
  const looked = (d: Decision) => screen.seen[d.key]?.saw === screen.marks[on(d)];
  /** They looked at it, and then the agent wrote it anew. What they pressed doesn't count for this text. */
  const anew = (d: Decision) => !!screen.seen[d.key] && !looked(d) && !chosen(d);
  /** The way that they took and that the agent didn't write yet. */
  const chosen = (d: Decision) => {
    const open = screen.lines.filter((line) => line.by === "owner" && line.on === on(d) && !line.closed);
    return open.map((line) => line.words).findLast((words) => d.instead?.some((way) => way.says === words));
  };
  const led = all.filter((d) => d.weight === "large" || d.lasting || parts.small_decisions);
  return { all, led, small: all.filter((d) => !led.includes(d)), looked, chosen, anew };
}

export function DecisionCard({ decision }: { decision: Decision }) {
  const { screen, news: all, project, plan } = useHere();
  const { chosen, anew } = useDecisions();
  const { busy, trouble, say } = usePress();
  const can = useCan();
  const on = `decisions/${decision.key}`;
  const saw = screen.marks[on] ?? "";
  const took = chosen(decision);
  const news = useNews(on);
  const others = all.filter((one) => one.on !== on).length;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }, [decision.key]);
  const contract = planOf(screen).contract ?? [];
  const settles = contract.filter((line) => decision.settles?.includes(line.key));
  const ways = decision.instead ?? [];
  return (
    <article className="card one">
      {others > 0 && (
        <p className="changes">
          {many(others, "other place")} of this plan {others === 1 ? "is" : "are"} new since you saw it. <a href={link(project, plan, "plan")}>The whole plan</a>
        </p>
      )}
      <p className="about" dir="auto">
        {decision.about}
        <span className="tag">{decision.weight === "small" ? "Small" : "Large"}</span>
        {decision.lasting && <span className="tag hot">Can’t be undone</span>}
        {anew(decision) ? <span className="tag new">Written anew since you looked</span> : <NewsTag on={on} />}
      </p>
      {decision.today && <Text className="quiet">{decision.today}</Text>}
      {screen.stage === "approved" && can && ways.length > 0 && (
        <p className="quiet">You approved this. Another way opens the plan again, and nobody builds until you approve once more.</p>
      )}
      <div className={ways.length > 0 ? "two" : undefined}>
        <section className={took ? "decided left" : "decided"}>
          <p className="quiet">The agent decided</p>
          <h2 ref={title} tabIndex={-1} dir="auto">{decision.decided}</h2>
          <Text>{decision.why}</Text>
          {took && can && (
            <button type="button" className="ghost" disabled={busy} onClick={() => say({ on, seen: true, saw })}>
              Leave it like this after all
            </button>
          )}
        </section>
        {ways.length > 0 && (
          <section className="ways">
            <h3>{ways.length === 1 ? "The other way" : "Other ways"}</h3>
            {ways.map((way) => (
              <button
                key={way.says}
                type="button"
                className="way"
                aria-pressed={took === way.says}
                disabled={!can || busy}
                onClick={() => took !== way.says && say({ on, choose: way.says, saw })}
              >
                <b dir="auto">{way.says}</b>
                <span dir="auto" className="text">{way.means}</span>
                <Rest of={way} but={["says", "means"]} />
                {took === way.says && <em>You take this one. The agent writes the plan for it.</em>}
              </button>
            ))}
          </section>
        )}
      </div>
      {news && <Was news={news} />}
      <Trouble text={trouble} />
      <Talk on={on} />
      {can && (
        <Pen
          name={on}
          open={ways.length > 0 ? "None of these? Write what you want" : "Write what you want otherwise"}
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
