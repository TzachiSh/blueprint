// The whole plan, which the owner approves: what was decided, the contract line by line, what only they can set up, and the rest.
import type { Agreed, Gone } from "blueprint-sdk";
import { APPROVES } from "blueprint-sdk";
import { useState, useSyncExternalStore } from "react";
import { fields, headField, headOf, kindOf, type News } from "./compare.ts";
import { type Decision, Fold, isSecond, type Line, link, many, NewsTag, OneLine, Pen, planOf, Press, Rest, Talk, Text, type Thing, ThrownAway, To, Trouble, useAllLeft, useCan, useDraft, useHere, useLeft, useNews, usePress, Was } from "./here.tsx";
import { useDecisions } from "./decision.tsx";
import { drafts, version, watch } from "./kept.ts";

export function Whole() {
  const here = useHere();
  const { screen } = here;
  const plan = planOf(screen);
  const can = useCan();
  // One that got its answer here stays in its place.
  const [asked] = useState(() => new Set<number>());
  for (const line of screen.lines) if (!line.closed && line.by === "agent") asked.add(line.n);
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions"];
  return (
    <div className="card whole">
      <h2 id="whole">
        {screen.stage === "with the owner" ? "This is what you approve" : screen.stage === "writing" ? "What the agent wrote so far" : "What you agreed on"}
      </h2>
      <Changes />
      {asked.size > 0 && (
        <section id="waits">
          <h3 className="hot">The agent says</h3>
          {[...asked].map((n) => <OneLine key={n} n={n} />)}
        </section>
      )}
      <Unsent />
      {plan.about && (
        <section>
          <h3>What it gives</h3>
          <NewsTag on="about" />
          <Text>{plan.about}</Text>
          <Before on="about" />
          <Talk on="about" />
        </section>
      )}
      <Decided />
      <Contract />
      <Setup />
      {answers.length > 0 && (
        <Fold title="What you said" note={many(answers.length, "reply", "replies")}>
          {answers.map((line) => <OneLine key={line.n} n={line.n} />)}
        </Fold>
      )}
      {(plan.why || plan.today) && (
        <Fold title="Why, and how it is today">
          <NewsTag on="why" />
          <Text>{plan.why}</Text>
          <Before on="why" />
          <NewsTag on="today" />
          <Text>{plan.today}</Text>
          <Before on="today" />
        </Fold>
      )}
      <Steps />
      {plan.assumes && plan.assumes.length > 0 && (
        <Fold title="What it takes as true" note={many(plan.assumes.length, "thing")}>
          <NewsTag on="assumes" />
          <ul className="plain">{plan.assumes.map((one, n) => <li key={n}><Text>{one}</Text></li>)}</ul>
          <Before on="assumes" />
        </Fold>
      )}
      {plan.extensions && (
        <Fold title="Settings of other programs" note="Blueprint keeps them and does nothing with them">
          <Rest of={plan.extensions} but={[]} />
        </Fold>
      )}
      <Rest of={screen.plan} but={known} />
      <section>
        <h3>Anything else?</h3>
        <Talk on="plan" />
        {can && (
          <Pen name="plan" open="Write to the agent about the whole plan" label="About the whole plan" send="Send it to the agent" args={(words) => ({ on: "plan", words })} />
        )}
        <Drop />
      </section>
    </div>
  );
}

/** Every place that the agent wrote anew or took out. It is said that the rest is as it was: `news` has to be all of it. */
function Changes() {
  const { news, isAll } = useHere();
  if (news.length === 0) return null;
  return (
    <section className="changes">
      <h3>New since you saw it. {isAll ? "The rest is as it was" : "The rest you see for the first time"}</h3>
      <ul className="plain">{news.map((one) => <OneChange key={one.on} news={one} />)}</ul>
    </section>
  );
}

function OneChange({ news }: { news: News }) {
  const { project, plan } = useHere();
  const { on, was, now } = news;
  const kind = kindOf(on);
  const head = headOf(on, now ?? was);
  // When the sentence itself is as it was, the names of what isn't.
  const others = fields(news);
  const inside = was !== undefined && !others.includes(headField(on) ?? "") ? others.join(", ") : "";
  return (
    <li dir="auto" data-on={on}>
      {kind && <small>{kind}: </small>}
      {now === undefined ? <><span className="tag hot">Taken out</span> <s>{head}</s></>
        : on.startsWith("decisions/") ? <To href={link(project, plan, "decide", on.slice("decisions/".length))}>{head}</To>
        : head}
      {inside && <small> ({inside})</small>}
    </li>
  );
}

/** Also when the place where they typed it is gone. */
function Unsent() {
  useSyncExternalStore(watch, version);
  const { at } = useHere();
  const left = useAllLeft();
  // By name: what the browser keeps has no order.
  const all = [...new Set([...drafts(at), ...Object.keys(left)])].sort();
  if (all.length === 0) return null;
  return (
    <section id="unsent">
      <h3 className="hot">You wrote this and didn’t send it</h3>
      {all.map((name) => <OneUnsent key={name} name={name} />)}
    </section>
  );
}

function OneUnsent({ name }: { name: string }) {
  const [text] = useDraft(name);
  const { left, leave } = useLeft(name);
  const { busy, trouble, say } = usePress();
  const can = useCan();
  const on = name.replace(/^says /, "");
  if (left) {
    return (
      <div className="talk" tabIndex={-1}>
        {left.isSent ? <><Text>{left.text}</Text><p className="quiet row">You sent this to the agent.</p></> : <ThrownAway name={name} text={left.text} />}
      </div>
    );
  }
  return (
    <div className="talk" tabIndex={-1}>
      <Text>{text}</Text>
      <Trouble text={trouble} />
      <div className="row">
        {can && (
          <Press className="main" isOff={busy} onClick={async () => (await say({ on, words: text })) && leave(true)}>Send it as words</Press>
        )}
        <Press className="ghost" onClick={() => leave(false)}>Throw it away</Press>
      </div>
    </div>
  );
}

function Before({ on }: { on: string }) {
  const news = useNews(on);
  return news ? <Was news={news} /> : null;
}

function Decided() {
  const { screen } = useHere();
  const { led, small } = useDecisions();
  const gone = screen.gone.filter((one) => "decision" in one);
  if (led.length + small.length + gone.length === 0) return null;
  return (
    <section>
      <h3>What was decided</h3>
      <ul className="plain">{led.map((d) => <OneDecided key={d.key} decision={d} />)}</ul>
      <TakenOut gone={gone} />
      {small.length > 0 && (
        <Fold title={many(small.length, "small decision")} note="Of the agent">
          <ul className="plain">{small.map((d) => <OneDecided key={d.key} decision={d} />)}</ul>
        </Fold>
      )}
    </section>
  );
}

function OneDecided({ decision }: { decision: Decision }) {
  const { project, plan, screen } = useHere();
  const { looked, chosen, anew } = useDecisions();
  const took = chosen(decision);
  return (
    <li>
      <To className="go" href={link(project, plan, "decide", decision.key)}>
        <small dir="auto">{decision.about}</small>
        <b dir="auto">{took ?? decision.decided}</b>
        <span>
          {took && <span className="tag mine">Your way</span>}
          {decision.lasting && <span className="tag hot">Can’t be undone</span>}
          {anew(decision) ? <span className="tag new">Written anew since you looked</span> : <NewsTag on={`decisions/${decision.key}`} />}
          {!took && !looked(decision) && screen.stage === "with the owner" && <span className="tag">Not looked at</span>}
        </span>
      </To>
    </li>
  );
}

function TakenOut({ gone }: { gone: Gone[] }) {
  return gone.map((one) => {
    const on = "decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`;
    return <OneGone key={on} on={on} was={one.was} />;
  });
}
function OneGone({ on, was }: { on: string; was: string }) {
  const can = useCan();
  return (
    <div className="gone">
      <p><span className="tag hot">Taken out</span> <s dir="auto">{was}</s></p>
      <Talk on={on} />
      {can && <Pen name={on} open="Say something" label="About what was taken out" send="Send it to the agent" args={(words) => ({ on, words })} />}
    </div>
  );
}

function Contract() {
  const { screen } = useHere();
  const { contract = [], things = [] } = planOf(screen);
  const thing = (line: Line) => line.key.split("/")[0] ?? "";
  const keys = [...new Set(contract.map(thing))];
  const name = (key: string) => (key === "project" ? "The whole project" : (things.find((one) => one.key === key)?.name ?? key));
  const others = things.filter((one) => !keys.includes(one.key));
  const holds = Object.entries(screen.holds) as [string, Agreed][];
  const gone = screen.gone.filter((one) => "line" in one);
  if (contract.length + gone.length + things.length === 0) return null;
  return (
    <section>
      <h3>How it will work</h3>
      <p className="quiet">This is the contract, {many(contract.length, "line")}. The agent builds it, and at the end each line is tried.</p>
      {keys.map((key) => (
        <section key={key} className="thing">
          <h4 dir="auto">{name(key)}</h4>
          {things.filter((one) => one.key === key).map((one) => <OneThing key={one.key} thing={one} />)}
          <ul className="plain">{contract.filter((line) => thing(line) === key).map((line) => <OneOfContract key={line.key} line={line} />)}</ul>
        </section>
      ))}
      <TakenOut gone={gone} />
      {others.length > 0 && (
        <Fold title="What else it touches" note={many(others.length, "thing")}>
          <ul className="plain">{others.map((one) => <li key={one.key}><b dir="auto">{one.name}</b><OneThing thing={one} /></li>)}</ul>
        </Fold>
      )}
      {holds.length > 0 && (
        <Fold title="What else holds here" note={`${many(holds.length, "line")} that stay as they are`}>
          <ul className="plain">{holds.map(([key, one]) => <li key={key}><Text>{one.says}</Text></li>)}</ul>
        </Fold>
      )}
    </section>
  );
}

const STATES: Record<Thing["state"], string> = { there: "Stays as it is", changes: "Changes", new: "New here", goes: "Goes away" };

/** What a thing is, what this plan does with it, and what it needs. */
function OneThing({ thing }: { thing: Thing }) {
  const { things = [] } = planOf(useHere().screen);
  const uses = (thing.uses ?? []).map((key) => things.find((one) => one.key === key)?.name ?? key);
  return (
    <div className="is">
      <span className={thing.state === "goes" ? "tag hot" : "tag"}>{STATES[thing.state] ?? thing.state}</span>
      <span className="tag">{thing.label}</span>
      <NewsTag on={`things/${thing.key}`} />
      <Text className="quiet">{thing.about}</Text>
      {uses.length > 0 && <p className="quiet text" dir="auto">Uses: {uses.join(", ")}</p>}
      <Rest of={thing} but={["key", "name", "label", "about", "state", "uses"]} />
      <Before on={`things/${thing.key}`} />
    </div>
  );
}

function OneOfContract({ line }: { line: Line }) {
  const { screen, parts } = useHere();
  const can = useCan();
  const on = `contract/${line.key}`;
  const news = useNews(on);
  const step = planOf(screen).steps?.find((one) => one.key === line.step);
  const today = screen.today[line.key];
  const mine = screen.wrote[line.key]?.says === line.says;
  const open = screen.lines.some((one) => one.on === on && !one.closed);
  const [typed] = useDraft(`says ${on}`);
  const [words] = useDraft(on);
  // It doesn't close under the finger when that is answered, sent or thrown away.
  const [stays] = useState({ open: false });
  stays.open ||= open || !!typed || !!words;
  const { setting } = line;
  const was = (news?.was as Line | undefined)?.says;
  return (
    <li id={on}>
      <details className="line" open={stays.open || undefined}>
        <summary>
          <span dir="auto" className={line.ends ? "text ends" : "text"}>{line.says}</span>
          <span>
            {line.ends && <span className="tag hot">Holds no more</span>}
            {mine && <span className="tag mine">Your words</span>}
            <NewsTag on={on} />
            {line.already && <span className="tag">So today</span>}
            {today && today.says !== line.says && <span className="tag new">Changes</span>}
          </span>
          {setting && (
            <span className="setting">
              <code>{setting.name}</code> {setting.type}
              {setting.secret ? ". A secret, never written here" : setting.default !== undefined && <>. At first <code>{setting.default}</code></>}
            </span>
          )}
          {today && today.says !== line.says && <span className="quiet text" dir="auto">Today: {today.says}</span>}
          {news && was !== undefined && was !== line.says && <span className="quiet text" dir="auto">Before: {was}</span>}
        </summary>
        <div>
          {news && was === line.says && <Was news={news} />}
          {line.check && (
            <dl className="facts">
              <div><dt>For example</dt><dd dir="auto" className="text">{line.check.does}</dd></div>
              <div><dt>Then</dt><dd dir="auto" className="text">{line.check.gives}</dd></div>
            </dl>
          )}
          {line.no_check && <Text className="quiet">{`It can’t be tried: ${line.no_check}`}</Text>}
          {line.detail && <dl className="facts"><div><dt>What other code relies on</dt><dd dir="auto" className="text">{line.detail}</dd></div></dl>}
          {line.check && <Rest of={line.check} but={["does", "gives"]} />}
          {setting && <Rest of={setting} but={["name", "type", "default", "secret"]} />}
          {line.step && <p className="quiet text" dir="auto">{line.already ? "The step that could break it" : "The step that does it"}: {step?.title ?? line.step}</p>}
          <Rest of={line} but={["key", "says", "detail", "already", "ends", "step", "check", "no_check", "setting"]} />
          <Talk on={on} />
          {screen.stage === "approved" && can && <p className="quiet">Whatever you write here opens the plan again, and nobody builds until you approve once more.</p>}
          {can && (
            <div className="row">
              {parts.rewrite && (
                <Pen
                  name={`says ${on}`}
                  open="Write this line anew"
                  label="How it should be"
                  hint="Your sentence stands at once. The agent makes the rest fit it."
                  first={line.says}
                  send="This is how it should be"
                  args={(says) => ({ on, says, saw: screen.marks[on] ?? "" })}
                />
              )}
              <Pen name={on} open="Say something" label="About this line" send="Send it to the agent" args={(words) => ({ on, words })} />
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

function Setup() {
  const { screen, parts } = useHere();
  const can = useCan();
  const { busy, trouble, say } = usePress();
  const { setup = [] } = planOf(screen);
  if (setup.length === 0) return null;
  return (
    <section id="setup">
      <h3>Only you can set this up</h3>
      <p className="quiet">{parts.setup ? "Mark it when it is there. The building waits for it." : "The building doesn’t wait for it."}</p>
      <Trouble text={trouble} />
      <ul className="plain">
        {setup.map((one) => {
          const on = `setup/${one.key}`;
          const saw = screen.marks[on] ?? "";
          const ready = screen.ready[one.key]?.saw === saw;
          return (
            <li key={one.key} tabIndex={-1}>
              <label className="need">
                <input
                  type="checkbox"
                  checked={ready}
                  disabled={!can}
                  onChange={(e) => {
                    if (busy || isSecond(e.nativeEvent as UIEvent)) return;
                    // As with every button: the next key doesn't take it back.
                    e.target.closest("li")?.focus({ preventScroll: true });
                    void say({ on, ready: !ready, saw });
                  }}
                />
                <span dir="auto" className="text">{one.what}</span>
                <NewsTag on={on} />
              </label>
              {one.how && <Text className="quiet how">{one.how}</Text>}
              <Rest of={one} but={["key", "what", "how"]} />
              <Before on={on} />
              <Talk on={on} />
              {can && <Pen name={on} open="Say something" label="About this" send="Send it to the agent" args={(words) => ({ on, words })} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Steps() {
  const { screen } = useHere();
  const { steps = [], build } = planOf(screen);
  const can = useCan();
  if (steps.length === 0 && !build) return null;
  const building = screen.stage === "approved" || screen.stage === "done";
  const state = (key: string) => screen.reports[`steps/${key}`];
  const stands = (step: (typeof steps)[number]) => {
    const now = state(step.key);
    if (now === "accepted") return "Accepted";
    if (now === "built") return "Built, and in review";
    if (now === "stuck") return "Stuck";
    return (step.depends_on ?? []).every((key) => state(key) === "accepted") ? "Next" : "Later";
  };
  const list = (
    <ol className="steps">
      {steps.map((step) => (
        <li key={step.key}>
          <details className="line">
            <summary>
              <span dir="auto" className="text">{step.title}</span>
              <span>
                {building && <span className={stands(step) === "Stuck" ? "tag hot" : "tag"}>{stands(step)}</span>}
                <NewsTag on={`steps/${step.key}`} />
              </span>
            </summary>
            <div>
              {step.inside && <Text>{step.inside}</Text>}
              {step.checks?.map((check, n) => (
                <div key={n}>
                  <Text>{`${check.does}: ${check.gives}`}</Text>
                  <Rest of={check} but={["does", "gives"]} />
                </div>
              ))}
              {step.depends_on && step.depends_on.length > 0 && (
                <p className="quiet text" dir="auto">After: {step.depends_on.map((key) => steps.find((one) => one.key === key)?.title ?? key).join(", ")}</p>
              )}
              {step.files && step.files.length > 0 && <p className="quiet files">{step.files.join("\n")}</p>}
              <Rest of={step} but={["key", "title", "depends_on", "files", "inside", "checks"]} />
              <Before on={`steps/${step.key}`} />
              <Talk on={`steps/${step.key}`} />
              {can && <Pen name={`steps/${step.key}`} open="Say something" label="About this step" send="Send it to the agent" args={(words) => ({ on: `steps/${step.key}`, words })} />}
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
  if (building) {
    return (
      <section>
        <h3>The building</h3>
        <NewsTag on="build" />
        <Text className="quiet">{build}</Text>
        <Before on="build" />
        {list}
      </section>
    );
  }
  return (
    <Fold title="How it is built" note={many(steps.length, "step")}>
      <NewsTag on="build" />
      <Text>{build}</Text>
      <Before on="build" />
      {list}
    </Fold>
  );
}

function Drop() {
  const { screen, can } = useHere();
  const [sure, setSure] = useState(false);
  const { busy, trouble, drop } = usePress();
  if (!can.includes(APPROVES) || screen.stage === "dropped") return null;
  if (!sure) return <div tabIndex={-1}><Press className="link" onClick={() => setSure(true)}>Drop this plan</Press></div>;
  return (
    <div className="talk" tabIndex={-1}>
      <p>Dropping is for good. The plan stays to read, and nobody can go on with it.</p>
      <Trouble text={trouble} />
      <div className="row">
        <Press className="main" isOff={busy} onClick={drop}>Drop it for good</Press>
        <Press className="ghost" onClick={() => setSure(false)}>Keep it</Press>
      </div>
    </div>
  );
}
