// The whole plan, which the owner approves: what was decided, the contract line by line, what only they can set up, and the rest.
import type { Agreed, Gone } from "blueprint-sdk";
import { APPROVES } from "blueprint-sdk";
import { useState, useSyncExternalStore } from "react";
import { type Decision, Fold, type Line, link, many, OneLine, Pen, planOf, Rest, Talk, Text, Trouble, useCan, useDraft, useHere, usePress } from "./here.tsx";
import { useDecisions } from "./decision.tsx";
import { drafts, version, watch } from "./kept.ts";

export function Whole() {
  const here = useHere();
  const { screen } = here;
  const plan = planOf(screen);
  const can = useCan();
  const said = screen.lines.filter((line) => !line.closed && line.by === "agent");
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions"];
  return (
    <div className="card whole">
      <h2 id="whole">
        {screen.stage === "with the owner" ? "This is what you approve" : screen.stage === "writing" ? "What the agent wrote so far" : "What you agreed on"}
      </h2>
      <Changes />
      {said.length > 0 && (
        <section id="waits">
          <h3 className="hot">The agent says</h3>
          {said.map((line) => <OneLine key={line.n} n={line.n} />)}
        </section>
      )}
      <Unsent />
      {plan.about && (
        <section>
          <h3>What it gives</h3>
          <Text>{plan.about}</Text>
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
          <Text>{plan.why}</Text>
          <Text>{plan.today}</Text>
        </Fold>
      )}
      <Steps />
      {plan.assumes && plan.assumes.length > 0 && (
        <Fold title="What it takes as true" note={many(plan.assumes.length, "thing")}>
          <ul className="plain">{plan.assumes.map((one) => <li key={one}><Text>{one}</Text></li>)}</ul>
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

/** What the agent wrote anew since the owner answered or approved. Everything else is as it was. */
function Changes() {
  const { screen, before, project, plan } = useHere();
  const { decisions = [], contract = [], setup = [] } = planOf(screen);
  const decided = decisions.filter((d) => before(`decisions/${d.key}`) !== undefined);
  const lines = contract.filter((line) => before(`contract/${line.key}`) !== undefined);
  const set = setup.filter((one) => before(`setup/${one.key}`) !== undefined);
  if (decided.length + lines.length + set.length === 0) return null;
  return (
    <section className="changes">
      <h3>The agent wrote this anew. The rest is as it was</h3>
      <ul className="plain">
        {decided.map((d) => <li key={d.key} dir="auto"><a href={link(project, plan, "decide", d.key)}>{d.decided}</a></li>)}
        {lines.map((line) => <li key={line.key} dir="auto">{line.says}</li>)}
        {set.map((one) => <li key={one.key} dir="auto">{one.what}</li>)}
      </ul>
    </section>
  );
}

/** Also when the place where they typed it is gone. */
function Unsent() {
  useSyncExternalStore(watch, version);
  const { at } = useHere();
  const all = drafts(at);
  if (all.length === 0) return null;
  return (
    <section id="unsent">
      <h3 className="hot">You wrote this and didn’t send it</h3>
      {all.map((name) => <OneUnsent key={name} name={name} />)}
    </section>
  );
}

function OneUnsent({ name }: { name: string }) {
  const [text, setText] = useDraft(name);
  const { busy, trouble, say } = usePress();
  const can = useCan();
  const on = name.replace(/^says /, "");
  return (
    <div className="talk">
      <Text>{text}</Text>
      <Trouble text={trouble} />
      <div className="row">
        {can && (
          <button type="button" className="main" disabled={busy} onClick={async () => (await say({ on, words: text })) && setText("")}>
            Send it as words
          </button>
        )}
        <button type="button" className="ghost" onClick={() => setText("")}>Throw it away</button>
      </div>
    </div>
  );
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
  const { project, plan, screen, before } = useHere();
  const { looked, chosen } = useDecisions();
  const took = chosen(decision);
  const old = before(`decisions/${decision.key}`);
  return (
    <li>
      <a className="go" href={link(project, plan, "decide", decision.key)}>
        <small dir="auto">{decision.about}</small>
        <b dir="auto">{took ?? decision.decided}</b>
        <span>
          {took && <span className="tag mine">Your way</span>}
          {decision.lasting && <span className="tag hot">Can’t be undone</span>}
          {old !== undefined && <span className="tag new">{old ? "Written anew" : "New"}</span>}
          {!took && !looked(decision) && screen.stage === "with the owner" && <span className="tag">Not looked at</span>}
        </span>
      </a>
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
  const others = things.filter((one) => !keys.includes(one.key) && one.state !== "there");
  const holds = Object.entries(screen.holds) as [string, Agreed][];
  const gone = screen.gone.filter((one) => "line" in one);
  if (contract.length + gone.length === 0) return null;
  return (
    <section>
      <h3>How it will work</h3>
      <p className="quiet">This is the contract, {many(contract.length, "line")}. The agent builds it, and at the end each line is tried.</p>
      {keys.map((key) => (
        <section key={key} className="thing">
          <h4 dir="auto">{name(key)}</h4>
          <ul className="plain">{contract.filter((line) => thing(line) === key).map((line) => <OneOfContract key={line.key} line={line} />)}</ul>
        </section>
      ))}
      <TakenOut gone={gone} />
      {others.length > 0 && (
        <Fold title="What else it touches" note={many(others.length, "thing")}>
          <ul className="plain">{others.map((one) => <li key={one.key} dir="auto"><b>{one.name}</b> {one.state}. {one.about}</li>)}</ul>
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

function OneOfContract({ line }: { line: Line }) {
  const { screen, before, parts } = useHere();
  const can = useCan();
  const on = `contract/${line.key}`;
  const old = before(on);
  const today = screen.today[line.key];
  const mine = screen.wrote[line.key]?.says === line.says;
  const open = screen.lines.some((one) => one.on === on && !one.closed);
  const [typed] = useDraft(`says ${on}`);
  const [words] = useDraft(on);
  const { setting } = line;
  return (
    <li id={on}>
      <details className="line" open={open || !!typed || !!words || undefined}>
        <summary>
          <span dir="auto" className={line.ends ? "text ends" : "text"}>{line.says}</span>
          <span>
            {line.ends && <span className="tag hot">Holds no more</span>}
            {mine && <span className="tag mine">Your words</span>}
            {old !== undefined && !mine && <span className="tag new">{old ? "Written anew" : "New"}</span>}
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
          {old && !mine && <span className="quiet text" dir="auto">Before: {old}</span>}
        </summary>
        <div>
          {line.check && (
            <dl className="facts">
              <div><dt>For example</dt><dd dir="auto" className="text">{line.check.does}</dd></div>
              <div><dt>Then</dt><dd dir="auto" className="text">{line.check.gives}</dd></div>
            </dl>
          )}
          {line.no_check && <Text className="quiet">{`It can’t be tried: ${line.no_check}`}</Text>}
          {line.detail && <dl className="facts"><div><dt>What other code relies on</dt><dd dir="auto" className="text">{line.detail}</dd></div></dl>}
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
  const { screen, before, parts } = useHere();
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
            <li key={one.key}>
              <label className="need">
                <input type="checkbox" checked={ready} disabled={!can || busy} onChange={() => say({ on, ready: !ready, saw })} />
                <span dir="auto" className="text">{one.what}</span>
                {before(on) !== undefined && <span className="tag new">Written anew</span>}
              </label>
              {one.how && <Text className="quiet how">{one.how}</Text>}
              <Rest of={one} but={["key", "what", "how"]} />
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
              {building && <span><span className={stands(step) === "Stuck" ? "tag hot" : "tag"}>{stands(step)}</span></span>}
            </summary>
            <div>
              {step.inside && <Text>{step.inside}</Text>}
              {step.checks?.map((check) => <Text key={check.does}>{`${check.does}: ${check.gives}`}</Text>)}
              {step.files && step.files.length > 0 && <p className="quiet files">{step.files.join("\n")}</p>}
              <Rest of={step} but={["key", "title", "depends_on", "files", "inside", "checks"]} />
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
        <Text className="quiet">{build}</Text>
        {list}
      </section>
    );
  }
  return (
    <Fold title="How it is built" note={many(steps.length, "step")}>
      <Text>{build}</Text>
      {list}
    </Fold>
  );
}

function Drop() {
  const { screen, can } = useHere();
  const [sure, setSure] = useState(false);
  const { busy, trouble, drop } = usePress();
  if (!can.includes(APPROVES) || screen.stage === "dropped") return null;
  if (!sure) return <p><button type="button" className="link" onClick={() => setSure(true)}>Drop this plan</button></p>;
  return (
    <div className="talk">
      <p>Dropping is for good. The plan stays to read, and nobody can go on with it.</p>
      <Trouble text={trouble} />
      <div className="row">
        <button type="button" className="main" disabled={busy} onClick={() => drop()}>Drop it for good</button>
        <button type="button" className="ghost" onClick={() => setSure(false)}>Keep it</button>
      </div>
    </div>
  );
}
