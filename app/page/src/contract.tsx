// The whole plan, which the owner approves: what was decided, the contract line by line, what only they can set up, and the rest.
import type { Agreed, Gone } from "blueprint-sdk";
import { useState } from "react";
import { fields, headField, headOf, kindOf, type News } from "./compare.ts";
import { Shorts } from "./short.tsx";
import { type Decision, Fold, type Line, link, many, NewsTag, OneLine, Pen, planOf, Rest, Sends, Talk, Text, type Thing, useCan, useDraft, markOf, useHere, useNews, useSay, Swap, useTyped, Was } from "./here.tsx";
import { CHANGED, decisionsOf, TOOK } from "./decision.tsx";
import { argsOf } from "./said.ts";
import { Danger } from "./pop.tsx";
import { hasStayed, standOf } from "./facts.ts";
import { Left, Rule, Says, Stand } from "./rule.tsx";
import { Press } from "./shell.tsx";
import { t } from "./texts.ts";

export function Whole() {
  const { screen, now } = useHere();
  const plan = planOf(screen);
  const can = useCan();
  const asked = screen.lines.filter((line) => !line.closed && line.by === "agent");
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions", "short"];
  return (
    <div className="card whole">
      <h2 id="whole">
        {now.screen.stage === "writing" ? "What the agent wrote so far" : "What you agreed on"}
      </h2>
      <Changes />
      {asked.length > 0 && (
        <section id="waits">
          <h3 className="hot">The agent says</h3>
          {asked.map(({ n }) => <OneLine key={n} n={n} />)}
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
      <InShort />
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

/** The short texts that they saw first when they approved it. */
function InShort() {
  const { short } = planOf(useHere().screen);
  if (!short) return null;
  return <Fold title="In short"><Shorts of={short} /></Fold>;
}

/** Every place that the agent wrote anew or took out. It is said that the rest is as it was: `news` has to be all of it. */
export function Changes() {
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
  const here = useHere();
  const { project, plan } = here;
  const { on, was, now } = news;
  const kind = kindOf(on);
  const head = headOf(on, now ?? was);
  // When the sentence itself is as it was, the names of what isn't.
  const others = fields(news).filter((name) => name !== "ends" || !on.startsWith("contract/"));
  const inside = was !== undefined && !others.includes(headField(on) ?? "") ? others.join(", ") : "";
  return (
    <li dir="auto" data-on={on}>
      {kind && <small>{kind}: </small>}
      {now === undefined ? <>{!hasStayed(here, on) && <span className="tag hot">Taken out</span>} <Left on={on}>{head}</Left></>
        : on.startsWith("decisions/") ? <a href={link(project, plan, "decide", on.slice("decisions/".length))}>{head}</a>
        : on.startsWith("contract/") ? <><Rule line={now as Line} />{standOf({ was: was as Line | undefined, now: now as Line }) === "stays" && <span className="quiet"> {t("stays")}</span>}</>
        : head}
      {inside && <small> ({inside})</small>}
    </li>
  );
}

/** What they typed at a place that isn't on this screen, or is gone. */
export function Unsent({ title = "You wrote this and didn’t send it" }: { title?: string }) {
  const { typed } = useHere();
  if (typed.length === 0) return null;
  return (
    <section>
      <h3 className="hot">{title}</h3>
      {typed.map((name) => <OneUnsent key={name} name={name} />)}
    </section>
  );
}

function OneUnsent({ name }: { name: string }) {
  const { draft, left } = useTyped(name);
  return (
    <div className={draft ? "talk unsent" : "talk"} data-name={name}>
      <Text>{draft || left?.text}</Text>
      {useCan() && <Sends name={name} send="Send it as words" args={(words) => ({ on: name.replace(/^says /, ""), words })} />}
    </div>
  );
}

function Before({ on }: { on: string }) {
  const news = useNews(on);
  return news ? <Was news={news} /> : null;
}

function Decided() {
  const { screen } = useHere();
  const { led, small } = decisionsOf(useHere());
  const gone = screen.gone.filter((one) => "decision" in one);
  if (led.length + small.length + gone.length === 0) return null;
  return (
    <section>
      <h3>What was decided</h3>
      <ul className="plain">{led.map((d) => <OneDecided key={d.key} decision={d} />)}</ul>
      <TakenOut gone={gone} />
      {small.length > 0 && (
        <>
          <h4>{many(small.length, "small decision")} of the agent</h4>
          <ul className="plain">{small.map((d) => <OneDecided key={d.key} decision={d} />)}</ul>
        </>
      )}
    </section>
  );
}

const NOT_LOOKED = "Not looked at";
const ANEW = "Written anew since you looked";

/**
 * The text says which way stands, and the marks say whether they looked and what became of their last press. The room for
 * all that may come is there from the start. So a way of this screen has its name, and any other one is told without it.
 */
function OneDecided({ decision }: { decision: Decision }) {
  const here = useHere();
  const { project, plan, screen, now, said } = here;
  const { key } = decision;
  const on = `decisions/${key}`;
  const mark = screen.marks[on];
  const [was, is] = [screen.seen[key], now.screen.seen[key]];
  const pressed = said.filter((one) => argsOf(one).on === on);
  // A look since then may have been at a newer text. Only when there was none it is certain that they didn't see this one.
  const looks = was?.saw === mark || is?.at !== was?.at || pressed.some((one) => argsOf(one).saw === mark);
  const [isLooked, setLooked] = useState(looks);
  if (looks && !isLooked) setLooked(true);
  const [isAnew] = useState(!!is && !isLooked);

  const { known, took, stands, isTheirs } = decisionsOf(here).standing(decision);
  // What the agent does with its own way is told in the bar, and the text that they read here stays.
  const text = isTheirs ? (stands ?? (took === undefined ? CHANGED : TOOK)) : decision.decided;
  const hasOthers = known.length > 1;
  const last = pressed.findLast((one) => argsOf(one).choose !== undefined);
  const named = hasOthers ? known : [];
  const tell = (what: string, way = "") => (named.includes(way) ? `${what}: ${way}` : what);
  const press = last && tell(last.why ? "Not saved" : "On its way", argsOf(last).choose);
  const presses = ["On its way", "Not saved"].flatMap((what) => [what, ...named.map((way) => tell(what, way))]);
  const look = isLooked || screen.stage !== "with the owner" ? undefined : NOT_LOOKED;
  return (
    <li>
      <a className="go" href={link(project, plan, "decide", key)}>
        <small dir="auto">{decision.about}</small>
        <b><Swap all={[...known, TOOK, CHANGED]} is={text} /></b>
        <span>
          {decision.lasting && <Danger />}
          {isAnew ? <Swap className="tag new" all={[]} is={isLooked ? undefined : ANEW} /> : <NewsTag on={on} />}
          {hasOthers ? (
            <>
              <Swap className="tag" all={[]} is={look} />
              <Swap className="tag mine" all={["Your way"]} is={took !== undefined && text === took ? "Your way" : undefined} />
              <Swap className="tag hot" all={presses} is={press} />
            </>
          ) : (
            // One short line for a decision that has no other way: its marks share one place, and a press goes first.
            <span className="swap">
              <Swap className="tag" all={[NOT_LOOKED]} is={press ? undefined : look} />
              <Swap className="tag hot" all={presses} is={press} />
            </span>
          )}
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
  const isGone = !hasStayed(useHere(), on);
  return (
    <div className="gone">
      <p>{isGone && <span className="tag hot">Taken out</span>} <Left on={on}>{was}</Left></p>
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
export function OneThing({ thing, isOpen }: { thing: Thing; /** Nothing folds. */ isOpen?: boolean }) {
  const { things = [] } = planOf(useHere().screen);
  const uses = (thing.uses ?? []).map((key) => things.find((one) => one.key === key)?.name ?? key);
  return (
    <div className="is">
      {thing.state !== "there" && <span className={thing.state === "goes" ? "tag hot" : "tag"}>{STATES[thing.state] ?? thing.state}</span>}
      <span className="tag">{thing.label}</span>
      {!isOpen && <NewsTag on={`things/${thing.key}`} />}
      <Text className="quiet">{thing.about}</Text>
      {uses.length > 0 && <p className="quiet text" dir="auto">Uses: {uses.join(", ")}</p>}
      <Rest of={thing} but={["key", "name", "label", "about", "state", "uses"]} />
      {!isOpen && <Before on={`things/${thing.key}`} />}
    </div>
  );
}

function OneOfContract({ line }: { line: Line }) {
  const here = useHere();
  const { screen, parts } = here;
  const can = useCan();
  const on = `contract/${line.key}`;
  const news = useNews(on);
  const step = planOf(screen).steps?.find((one) => one.key === line.step);
  const today = screen.today[line.key];
  const mine = screen.wrote[line.key]?.says === line.says;
  const open = screen.lines.some((one) => one.on === on && !one.closed);
  const [typed] = useDraft(`says ${on}`);
  const [words] = useDraft(on);
  const [isOpen] = useState(open || !!typed || !!words);
  const { setting } = line;
  const was = (news?.was as Line | undefined)?.says;
  return (
    <li id={on}>
      <details className="line" open={isOpen}>
        <summary>
          <Says line={line} />
          <span>
            <Stand line={line} />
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
                  args={(says) => ({ on, says, saw: markOf(here, on) })}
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
  const { screen, parts, now } = useHere();
  const can = useCan();
  const say = useSay();
  const { setup = [] } = planOf(screen);
  if (setup.length === 0) return null;
  return (
    <section id="setup">
      <h3>Only you can set this up</h3>
      <p className="quiet">{parts.setup ? "Mark it when it is there. The building waits for it." : "The building doesn’t wait for it."}</p>
      <ul className="plain">
        {setup.map((one) => {
          const on = `setup/${one.key}`;
          const saw = screen.marks[on] ?? "";
          const ready = now.screen.ready[one.key]?.saw === saw;
          return (
            <li key={one.key} id={on}>
              <label className="need">
                <input
                  type="checkbox"
                  checked={ready}
                  disabled={!can || !now.parts.setup}
                  onChange={() => say({ on, ready: !ready, saw })}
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
  const { screen, now } = useHere();
  const { steps = [], build } = planOf(screen);
  const can = useCan();
  if (steps.length === 0 && !build) return null;
  const building = screen.stage === "approved" || screen.stage === "done";
  const { next, reports } = now.screen;
  const stands = (step: (typeof steps)[number]) => {
    const now = reports[`steps/${step.key}`];
    if (next.includes(step.key)) return "Next";
    if (now === "accepted") return "Accepted";
    if (now === "built") return "Built, and in review";
    if (now === "stuck") return "Stuck";
    return "Later";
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
  const { screen, can, now } = useHere();
  const [sure, setSure] = useState(false);
  const say = useSay();
  if (!can.includes("approve") || screen.stage === "dropped") return null;
  return (
    <div className="drop">
      <Press className="link" aria-expanded={sure} isOff={sure} onClick={() => setSure(true)}>Drop this plan</Press>
      {sure && (
        <div className="talk">
          <p>Dropping is for good. The plan stays to read, and nobody can go on with it.</p>
          <div className="row">
            <Press className="main" isOff={now.screen.stage === "dropped"} onClick={() => say("drop")}>Drop it for good</Press>
          </div>
        </div>
      )}
    </div>
  );
}
