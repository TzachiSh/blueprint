// A plan that waits for a yes. First in a few words: what the owner gets, what they accept for it, and right above Approve what can't be
// undone. The rest opens in a popup, one subject at a time. What the agent changed of what they had approved stands in the open.
import { Fragment, type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { fields, places } from "./compare.ts";
import { useBlueprint } from "./blueprint.ts";
import { Changes, OneThing, Unsent } from "./contract.tsx";
import { decisionsOf, TOOK, CHANGED } from "./decision.tsx";
import { type Change, changesOf, choseOf, day, hardOf, nameOf, namesOf, shortOf, whenOf } from "./facts.ts";
import { type Decision, Field, type Line, link, many, markOf, NewsTag, OneLine, Pen, planOf, Rest, Swap, Text, useCan, useDraft, useHere, useNews, useOut, useSay, type Writes } from "./here.tsx";
import { names, version, watch } from "./kept.ts";
import { argsOf, goesOn, holds, hurry, isInDoubt, isLost, isYes, leave, type Said, undo } from "./said.ts";
import { hasChanged } from "./saw.ts";
import { type Does, Go, Icon, open, type Page, Pop, Row } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { ForAndAgainst, SHORT, Shorts } from "./short.tsx";

const NO_UNDO = "M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3M4 21L20 3";
const Arrow = () => <svg className="i" viewBox="0 0 24 24" role="img" aria-label="Then:"><path d="M5 12h13M13 7l5 5-5 5" /></svg>;
/** The agent says this of a line of theirs that it didn't do. Nothing else ties the two together. */
const NOT_DONE = /^Not done, your line (\d+): /;

/** One of these, in the room of the largest of them. */
function Room({ all, is }: { all: Record<string, ReactNode>; is: string }) {
  return <span className="swap">{Object.entries(all).map(([key, one]) => <span key={key} style={key === is ? undefined : { visibility: "hidden" }}>{one}</span>)}</span>;
}

export function Approval({ path }: { path: string[] }) {
  const here = useHere();
  const { screen, project, plan, at, isAll, news } = here;
  const { title, setup = [] } = planOf(screen);
  const { gets, shows = [], limit } = shortOf(screen);
  const { led, small, first } = decisionsOf(here);
  const changes = changesOf(screen);
  const pages = usePages();
  // An address may name a page that this plan doesn't have any more.
  const isThere = path.every((id) => pages.some((page) => page.id === id));
  useEffect(() => {
    if (!isThere) location.replace(link(project, plan, "plan"));
  }, [isThere, project, plan]);
  // Undo is under the popup, so the seconds wait for it.
  const isOpen = path.length > 0;
  const [isAgain, setAgain] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    holds(at);
    setAgain(true);
    return () => goesOn(at);
  }, [isOpen, at]);
  const [show] = shows;
  const unseen = led.filter((d) => screen.not_looked_at.includes(d.key)).length;
  const replaces = screen.approved && (changes.length > 0 || news.length > 0);
  const accepts = setup.length + changes.length + small.length > 0 || !!limit;
  return (
    <>
      <main className="approval">
        <nav className="way-back" aria-label="Where you are">
          <a href="#/"><Icon d="M15 5l-7 7 7 7" />Plans</a>
          <b dir="auto">{project}</b>
        </nav>
        <Waits changes={changes} />
        <Unsent />
        <article className={accepts ? "slip" : "slip little"}>
          <section className="gets">
            {gets && <h2 className="side">You get</h2>}
            <h1 dir="auto">{gets ?? title ?? plan}</h1>
            {show && (
              shows.length > 1
                ? <Press className="pic" onClick={() => open("examples")}><Shown {...show} /><Go /></Press>
                : <div className="pic"><Shown {...show} /></div>
            )}
          </section>
          {accepts && (
            <>
              <div className="tear" />
              <section className="vals">
                <h2 className="side">You accept</h2>
                {setup.map((one) => <YourPart key={one.key} id={one.key} />)}
                {changes.length > 0 && <GoneRow changes={changes} />}
                {limit && <p className="val still"><span className="s" dir="auto">{limit}</span></p>}
                {small.length > 0 && <Chose small={small} />}
              </section>
            </>
          )}
        </article>
        <Changed changes={changes} />
        <div className="links">
          <Press className="lk" onClick={() => open("whole")}>Whole plan<Go /></Press>
          {led.length > 0 && (
            <a className="lk to-decide" href={link(project, plan, "decide", (first ?? led[0])?.key ?? "")}>
              {unseen > 0 ? `${many(unseen, "decision")} not looked at` : many(led.length, "decision")}<Go />
            </a>
          )}
          {replaces && screen.approved && <span className="beside">Replaces your {day(new Date(screen.approved.at).toISOString())} plan</span>}
          {!replaces && isAll && news.length > 0 && <span className="beside">{many(news.length, "place")} new since you saw it</span>}
          <Stop />
        </div>
      </main>
      <ApprovalBar isAgain={isAgain} setAgain={setAgain} />
      <Pop pages={pages} path={isThere ? path : []} />
    </>
  );
}

function Shown({ of, now, then }: { of?: string; now: string; then: string }) {
  return (
    <span className="lines">
      {of && <span className="of" dir="auto">{of}</span>}
      <span className="was" dir="auto"><span className="out">Now: </span>{now}</span>
      <span className="then"><Arrow /><span dir="auto">{then}</span></span>
    </span>
  );
}

/** What only they can do. They mark it here, before or after their yes. */
function YourPart({ id }: { id: string }) {
  const { screen, now } = useHere();
  const can = useCan();
  const say = useSay();
  const one = planOf(screen).setup?.find(({ key }) => key === id);
  if (!one) return null;
  const on = `setup/${id}`;
  const saw = screen.marks[on] ?? "";
  const ready = now.screen.ready[id]?.saw === saw;
  return (
    <div className="val part" id={on}>
      <label>
        <input type="checkbox" aria-label={one.name ? `${one.name}: ${one.what}` : one.what} checked={ready} disabled={!can || !now.parts.setup} onChange={() => say({ on, ready: !ready, saw })} />
        <span className="s"><b>Your part:</b> <span dir="auto">{one.name ?? one.what}</span></span>
      </label>
      <Press aria-label={`How: ${one.name ?? one.what}`} onClick={() => open(on)}><Go /></Press>
    </div>
  );
}

const goneText = (n: number) => <>{many(n, "thing")} you approved {n === 1 ? "is" : "are"} <b>gone or different</b></>;
function GoneRow({ changes }: { changes: Change[] }) {
  const named = changes.flatMap(({ name }) => name ?? []);
  return (
    <div className="val still">
      <span className="s">{goneText(changes.length)}</span>
      {named.length > 0 && <span className="n" dir="auto">{namesOf(named, 2, changes.length)}</span>}
    </div>
  );
}

/** What the agent chose without leading them through it. */
function Chose({ small }: { small: Decision[] }) {
  const here = useHere();
  const { standing } = decisionsOf(here);
  const one = small.length === 1 ? small[0] : undefined;
  if (one) {
    const { known, stands, isTheirs, took } = standing(one);
    const name = (way: string) => (way === one.decided ? nameOf(one) : nameOf(one.instead?.find(({ says }) => says === way) ?? { says: way }));
    const all = Object.fromEntries([
      ...known.flatMap((way) => [[`agent ${way}`, <>The agent chose: <b dir="auto">{name(way)}</b></>], [`owner ${way}`, <>You chose: <b dir="auto">{name(way)}</b></>]]),
      ...[TOOK, CHANGED].map((text) => [text, <b key={text}>{text}</b>]),
    ]) as Record<string, ReactNode>;
    const is = isTheirs && stands === undefined ? (took === undefined ? CHANGED : TOOK) : took === undefined ? `agent ${one.decided}` : `owner ${took}`;
    return <Press className="val" onClick={() => open(`decisions/${one.key}`)}><span className="s"><Room all={all} is={is} /></span><Go /></Press>;
  }
  const mine = small.filter((d) => standing(d).took !== undefined).length;
  const all = Object.fromEntries(small.map((_, n) => n).concat(small.length).map((n) => {
    const [before, count, after] = choseOf(small.length, n);
    return [`${n}`, <Fragment key={n}>{before}<b>{count}</b>{after}</Fragment>];
  }));
  const names = small.map(nameOf);
  return (
    <Press className="val" onClick={() => open("chose")}>
      <span className="s"><Room all={all} is={`${mine}`} /></span>
      <span className="n few" dir="auto">{namesOf(names, 1, names.length)}</span>
      <span className="n room" dir="auto">{names.slice(0, 3).map((name, n) => <span key={n}>{name}</span>)}{names.length > 3 && <span>and {names.length - 3} more</span>}</span>
      <Go />
    </Press>
  );
}

/** How they approved it, and how it is now. */
function Differs({ change: { differs, isGone } }: { change: Change }) {
  return differs.map(({ of, was, now }, n) => (
    <div className="lines" key={n}>
      {of && <span className="of" dir="auto">{of}</span>}
      {(was !== undefined || now !== undefined || isGone) && (
        <>
          <span className="was" dir="auto"><span className="out">You approved: </span>{was ?? "It wasn’t there"}</span>
          <span className="then"><Arrow />{now === undefined ? <span>It is gone</span> : <span dir="auto">{now}</span>}</span>
        </>
      )}
    </div>
  ));
}
const PUT_BACK = "Put it back";
const [PUTS, HAS] = ["Sending", "Sent"];
/** The button that asks for what they had approved. `to` is where the words go. */
function PutBack({ to, isOff }: { to: string; isOff?: boolean }) {
  const { now, screen } = useHere();
  const say = useSay();
  const isMine = (one: { on: string; words: string }) => one.on === to && one.words === PUT_BACK;
  const has = now.screen.lines.some((line) => line.by === "owner" && !line.closed && isMine(line));
  const goes = useOut((one) => argsOf(one).on === to && argsOf(one).words === PUT_BACK);
  if (!useCan() || screen.stage !== "with the owner") return null;
  return (
    <Press className="ghost" aria-pressed={has || goes} isOff={(isOff ?? false) || has || goes} onClick={() => say({ on: to, words: PUT_BACK })}>
      <Swap all={[PUT_BACK, PUTS, HAS]} is={has ? HAS : goes ? PUTS : PUT_BACK} />
    </Press>
  );
}

/** The open line of the agent that asks about a change without a reason. It is known by its place, because its words are for the terminal. */
function askedAt(lines: ReturnType<typeof useHere>["screen"]["lines"], change: Change) {
  if (change.why !== undefined) return undefined;
  return lines.findLast((line) => line.by === "agent" && !line.closed && line.on === change.on && !NOT_DONE.test(line.words));
}

/** What the agent answered, and what waits for a word of theirs before they can approve. */
function Waits({ changes }: { changes: Change[] }) {
  const { screen, now } = useHere();
  const can = useCan();
  const say = useSay();
  const { lines } = screen;
  const asks = changes.flatMap((change) => {
    const line = askedAt(lines, change);
    return line ? [{ change, line }] : [];
  });
  const others = lines.filter((line) => line.by === "agent" && !line.closed && !asks.some((one) => one.line === line));
  const about = (words: string) => lines.find(({ n, by }) => by === "owner" && n === Number(NOT_DONE.exec(words)?.[1]));
  // Of what it did, only its last round.
  const round = Math.max(0, ...lines.map((line) => line.handled_rev ?? 0));
  const done = lines.filter((line) => line.handled_rev === round && line.did === "done" && line.how && round > (screen.approved?.rev ?? 0));
  return (
    <>
      {asks.length + others.length > 0 && (
        <section className="waits" id="waits">
          <h2>{asks.length + others.length === 1 ? "Your answer first" : "Your answers first"}</h2>
          {asks.map(({ change, line }) => {
            const is = now.screen.lines.find(({ n }) => n === line.n);
            const to = `line/${line.n}`;
            const isAnswered = now.screen.lines.some(({ on }) => on === to);
            return (
              <article className="change" key={line.n} id={`line-${line.n}`}>
                <Differs change={change} />
                <p className="why">The agent gave no reason.</p>
                {can && (
                  <div className="row">
                    <LeaveOut to={to} isClosed={!!is?.closed && !isAnswered} isOff={!!is?.closed || isAnswered} say={() => say({ on: to, taken: true })} />
                    <PutBack to={to} isOff={!!is?.closed && !isAnswered} />
                  </div>
                )}
              </article>
            );
          })}
          {others.map((line) => {
            const mine = about(line.words);
            return mine ? <NotDone key={line.n} n={line.n} asked={mine.words} how={mine.how ?? line.words.replace(NOT_DONE, "")} /> : <OneLine key={line.n} n={line.n} />;
          })}
        </section>
      )}
      {done.length > 0 && (
        <section className="answered">
          <h2>The agent answered</h2>
          {done.map((line) => (
            <article className="change" key={line.n}>
              <p className="was" dir="auto">{line.words}</p>
              <p dir="auto" className="text">{line.how}</p>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
function LeaveOut({ to, isClosed, isOff, say }: { to: string; isClosed: boolean; isOff: boolean; say: () => void }) {
  const goes = useOut((one) => argsOf(one).on === to);
  return <Press className="ghost" aria-pressed={isClosed} isOff={isOff || goes} onClick={say}>Leave it out</Press>;
}
function NotDone({ n, asked, how }: { n: number; asked: string; how: string }) {
  const { now } = useHere();
  const can = useCan();
  const say = useSay();
  const on = `line/${n}`;
  const goes = useOut((one) => argsOf(one).on === on);
  const isClosed = !!now.screen.lines.find((one) => one.n === n)?.closed;
  const isAnswered = now.screen.lines.some((one) => one.on === on);
  return (
    <article className="change" id={`line-${n}`}>
      <p className="was" dir="auto"><span className="out">You: </span>{asked}</p>
      <p dir="auto" className="text"><b>Not done: </b>{how}</p>
      {can && (
        <div className="row">
          <Press className="ghost" aria-pressed={isClosed && !isAnswered} isOff={goes || isClosed} onClick={() => say({ on, taken: true })}>All right</Press>
          <Pen name={on} open="Answer it" label="Your answer" send="Send it" args={(words) => ({ on, words })} />
        </div>
      )}
    </article>
  );
}

/** Each change to what they had approved, in the open, with the agent's reason. One that waits for them stands on top instead. */
function Changed({ changes }: { changes: Change[] }) {
  const { screen } = useHere();
  const shown = changes.filter((change) => !askedAt(screen.lines, change));
  if (shown.length === 0) return null;
  return (
    <section className="changed" aria-label="Gone or different">
      {shown.map((change) => (
        <article className="change" key={change.key} id={`was-${change.on}`}>
          <h3 dir="auto">{change.name ?? (change.isGone ? "Gone" : "Different")}</h3>
          <Differs change={change} />
          <p className="why" dir="auto">{change.why ?? "The agent gave no reason. You left it like this."}</p>
          <PutBack to={change.on} />
        </article>
      ))}
    </section>
  );
}

/** Where they typed something that isn't sent. */
function placeOf(name: string): string[] | undefined {
  const on = name.replace(/^says /, "");
  if (on === "plan") return ["ask"];
  return /^(contract|steps|setup|decisions)\//.test(on) ? ["whole", on] : undefined;
}

type Now = { says: string; jump?: (() => void) | undefined };
/** What keeps them from approving, or what is so now. */
function useNow(): Now & { mayApprove: boolean; mayUndo: boolean; label: string } {
  const { now, screen, can, at, said, project, plan } = useHere();
  useSyncExternalStore(watch, version);
  const { stage, lines, not_ready, stopped } = now.screen;
  const { setup = [] } = planOf(now.screen);
  const goes = said.some((one) => !one.why && !isYes(one) && !argsOf(one).stop && !("seen" in argsOf(one)));
  const lost = said.findLast(isLost);
  const yes = said.findLast((one) => isYes(one) && (!one.why || isInDoubt(one, now.began)));
  const open_ = lines.find((line) => line.by === "agent" && !line.closed);
  const [unsent] = names(`draft/${at}/`);
  const mayUndo = !!yes && !yes.isOut && yes.ended === undefined;
  const to = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "center" });
  const toLost = (one: Said) => {
    const { on = "" } = argsOf(one);
    const decision = on.startsWith("decisions/") && on.slice("decisions/".length);
    // They see there that it isn't so, and press again if they want it.
    if (one.field === undefined && !decision) leave(at, ({ id }) => id === one.id);
    if (decision && !planOf(screen).decisions?.some((d) => d.key === decision && one.field !== undefined)) return void (location.hash = link(project, plan, "decide", decision));
    toUnsent(one.field ?? on);
  };
  const toUnsent = (name: string) => {
    const place = placeOf(name);
    if (place && (place[0] === "ask" || places(screen.plan)[place[1] ?? ""]) && !document.querySelector(`[data-typed="${CSS.escape(name)}"]`)) return open(...place);
    document.querySelector(".approval .unsent, .waits")?.scrollIntoView({ block: "center" });
  };
  const missing = setup.filter(({ key }) => not_ready.includes(key));
  const approved = `Approved. ${missing.length > 1 ? `Waits for ${missing.length} things of yours.` : missing[0] ? `Waits for ${missing[0].name ?? "your part"}.` : "The agent can begin."}`;
  const is = (says: string, more: Partial<ReturnType<typeof useNow>> = {}) => ({ says, mayApprove: false, mayUndo, label: "Approve", ...more });
  if (stage === "dropped") return is("You dropped this plan. Nobody goes on with it.");
  if (stage === "writing") return is("The agent is writing.");
  if (stage === "approved") return is(approved, { label: "Approved" });
  if (stage === "done") return is("This is done.", { label: "Approved" });
  if (hasChanged(screen, now.screen)) return is("");
  if (mayUndo) return is("", { label: "Approving" });
  if (yes) return is(yes.why ? "Nobody knows yet if your yes arrived." : "Your yes is on its way.", { label: "Approving" });
  if (goes) return is("On its way to the agent.");
  if (lost) return is("Something isn’t saved.", { jump: () => toLost(lost) });
  if (lines.some((line) => line.by === "owner" && !line.closed)) return is("The agent works on what you said.");
  if (open_) return is("Your answer first.", { jump: () => to("waits") });
  if (unsent !== undefined) return is("You wrote something and didn’t send it.", { jump: () => toUnsent(unsent) });
  if (!can.includes("approve")) return is("This page may not approve.");
  return is(stopped ? "Stopped. Approve lets it go on." : missing.length > 0 ? "Then it waits for your part." : "", { mayApprove: true });
}

/** Stop stands beside the links. Its place is kept until there is something to stop. */
function Stop() {
  const { now, can, said } = useHere();
  const say = useSay();
  const goes = said.some((one) => !one.why && !isYes(one));
  return <Press className="lk stop" isAway={now.screen.stage !== "approved" || !now.parts.stop || can.length === 0} isOff={goes} onClick={() => say({ on: "plan", stop: true })}>Stop</Press>;
}

/** What can't be undone, right above Approve. The places in it never change hands: Ask, then Undo and what is so now, then Approve. */
function ApprovalBar({ isAgain, setAgain }: { isAgain: boolean; setAgain: (is: boolean) => void }) {
  const { screen, now, trouble, show, at } = useHere();
  const { health } = useBlueprint();
  const say = useSay();
  const can = useCan();
  const { says, jump, mayApprove, mayUndo, label } = useNow();
  // Whoever goes elsewhere has no Undo there.
  useEffect(() => () => hurry(at), [at]);
  const isOld = hasChanged(screen, now.screen);
  const isElse = isOld || now.screen.stage === "approved" || now.screen.stage === "done";
  const away = health === "away" ? "Blueprint is away. What you see is from before, and what you type stays here."
    : health !== undefined && !health.store ? "The store is away, so nothing can be saved right now. What you type stays here." : undefined;
  return (
    <footer className="bar yes-bar">
      <div className="tells">
        <div className="says" tabIndex={0}>
          {trouble && <p role="alert" className="trouble">{trouble}</p>}
          {away && <p className="trouble">{away}</p>}
          {isOld && <p><b>There is a newer plan. What you see is from before.</b></p>}
        </div>
        <Press isAway={!jump} onClick={jump}>Show it</Press>
        <Press isAway={!isElse} onClick={show}>Show the new one</Press>
      </div>
      <div className="box">
        <Hard />
        <div className="act">
          <Press className="ghost ask" isAway={!can} onClick={() => open("ask")}>Ask</Press>
          <div className="place">
            <p role="status" style={mayUndo ? { visibility: "hidden" } : undefined}>{says}</p>
            <Press className="undo" isAway={!mayUndo} onClick={() => undo(at)}>
              <span>Undo</span> <small><Room all={{ first: "5 seconds", again: "5 more seconds" }} is={isAgain ? "again" : "first"} /></small>
            </Press>
          </div>
          <Press
            className="main yes"
            isOff={!mayApprove}
            onClick={() => {
              setAgain(false);
              say("approve");
            }}
          >
            <Swap all={["Approve", "Approving", "Approved"]} is={label} />
          </Press>
        </div>
      </div>
    </footer>
  );
}

const MOST = 5;
function Hard() {
  const { screen } = useHere();
  const all = hardOf(screen);
  if (!all) return <p className="calm">The agent didn’t say if something can’t be undone</p>;
  if (all.length === 0) return <p className="calm">Nothing is lost for good</p>;
  const when = whenOf(all);
  const isLater = all.every(({ later }) => later);
  const shown = all.length > MOST ? all.slice(0, MOST - 1) : all;
  const [only] = all.length === 1 ? all : [];
  return (
    <Press className="strip" onClick={() => open("hard")}>
      <span className="t">
        <span className="k"><b>{isLater ? "Can’t change later" : "Can’t be undone"}</b>{when && <span dir="auto">, {when}</span>}</span>
        <span className="what">
          {shown.map((one, n) => (
            <span className="ln" key={n}>
              <Icon d={NO_UNDO} />
              <span className="v" dir="auto">{one.what}{!when && one.when && <small>, {one.when}</small>}{!isLater && one.later && <small>, can’t change later</small>}</span>
            </span>
          ))}
          {shown.length < all.length && <span className="v">and {all.length - shown.length} more</span>}
          {only?.more && <span className="n" dir="auto">{only.more}</span>}
        </span>
      </span>
      <Go />
    </Press>
  );
}

// ---- What opens ----

function Part({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return <section className="part">{title && <h3>{title}</h3>}{children}</section>;
}
/** What stood there before, in the open: nothing folds in a popup. */
function Before({ on }: { on: string }) {
  const news = useNews(on);
  if (!news || news.was === undefined) return null;
  const changed = fields(news);
  const was = news.was as Record<string, unknown>;
  const all = changed.length > 0 ? Object.fromEntries(changed.map((name) => [name, was[name] ?? "It wasn’t there"])) : { text: news.was };
  return <Part title="Before"><Rest of={all} but={[]} /></Part>;
}
/** The words of both sides on a place. What waits for an answer has its buttons on the screen itself. */
function Words({ on }: { on: string }) {
  const { screen } = useHere();
  const about = (at: string): boolean => {
    const line = screen.lines.find(({ n }) => at === `line/${n}`);
    return at === on || (!!line && about(line.on));
  };
  const lines = screen.lines.filter((line) => about(line.on) && line.did !== "taken back");
  if (lines.length === 0) return null;
  return (
    <Part title="What was said">
      {lines.map((line) => (
        <div className="talk" key={line.n}>
          <p dir="auto" className="text"><b>{line.by === "owner" ? "You" : "The agent"}: </b>{line.words}</p>
          {line.by === "owner" && line.how && <p dir="auto" className="text"><b>{line.did === "not" ? "The agent didn’t do it: " : "The agent: "}</b>{line.how}</p>}
          {line.by === "owner" && !line.closed && <p className="quiet">The agent has this now.</p>}
        </div>
      ))}
    </Part>
  );
}
function Typed({ name, children }: { name: string; children: string }) {
  const [draft] = useDraft(name);
  return <span className={draft ? "typed" : undefined}>{children}</span>;
}
const writes = (open: string, field: Writes): Does => ({ name: <Typed name={field.name}>{open}</Typed>, opens: <Field {...field} /> });
const about = (on: string, label: string) => writes("Say something", { name: on, label, send: "Send it to the agent", args: (words) => ({ on, words }) });

function usePages(): Page[] {
  const here = useHere();
  const { screen, can, now } = here;
  const say = useSay();
  const mayWrite = useCan();
  const plan = planOf(screen);
  const { decisions = [], contract = [], things = [], setup = [], steps = [] } = plan;
  const short = shortOf(screen);
  const { small } = decisionsOf(here);
  const pen = (does: Does[]) => (mayWrite ? does : []);
  const hard = hardOf(screen) ?? [];
  const holdsHere = Object.entries(screen.holds);
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions", "short"];
  const others = Object.fromEntries(Object.entries(screen.plan).filter(([name]) => !known.includes(name)));
  const thingOf = (key: string) => key.split("/")[0] ?? "";
  const keys = [...new Set(contract.map(({ key }) => thingOf(key)))];
  const name = (key: string) => (key === "project" ? "The whole project" : (things.find((one) => one.key === key)?.name ?? key));

  const whole: Page = {
    id: "whole",
    title: plan.title ?? "The whole plan",
    note: "This is what you approve. Press a line to read all of it.",
    body: (
      <>
        <Changes />
        {plan.about && <Part title="What it gives"><NewsTag on="about" /><Text>{plan.about}</Text><Before on="about" /><Words on="about" /></Part>}
        {(plan.why || plan.today) && (
          <Part title="Why, and how it is today">
            <NewsTag on="why" /><Text>{plan.why}</Text><Before on="why" />
            <NewsTag on="today" /><Text>{plan.today}</Text><Before on="today" />
          </Part>
        )}
        {decisions.length > 0 && (
          <Part title="What was decided">
            {decisions.map((d) => (
              <DecisionRow key={d.key} to={`decisions/${d.key}`} decision={d} />
            ))}
          </Part>
        )}
        {contract.length > 0 && (
          <Part title={many(contract.length, "requirement")}>
            {keys.map((key) => (
              <Fragment key={key}>
                <h4 dir="auto">{name(key)}</h4>
                {contract.filter((line) => thingOf(line.key) === key).map((line) => <LineRow key={line.key} line={line} />)}
              </Fragment>
            ))}
          </Part>
        )}
        {setup.length > 0 && (
          <Part title="Only you can set this up">
            {setup.map((one) => <Row key={one.key} to={`setup/${one.key}`}><span dir="auto">{one.what}</span> <NewsTag on={`setup/${one.key}`} /></Row>)}
          </Part>
        )}
        {(steps.length > 0 || plan.build) && (
          <Part title={`How it is built: ${many(steps.length, "step")}`}>
            <NewsTag on="build" /><Text>{plan.build}</Text><Before on="build" />
            {steps.map((step) => <Row key={step.key} to={`steps/${step.key}`}><span dir="auto">{step.title}</span> <NewsTag on={`steps/${step.key}`} /></Row>)}
          </Part>
        )}
        {things.length > 0 && <Part title="What it touches">{things.map((one) => <div key={one.key} className="one-thing"><h4 dir="auto">{one.name}</h4><OneThingOpen on={one.key} /></div>)}</Part>}
        {holdsHere.length > 0 && <Part title="What else holds here, and stays">{holdsHere.map(([key, one]) => <Text key={key}>{one.says}</Text>)}</Part>}
        {plan.assumes && plan.assumes.length > 0 && <Part title="What it takes as true"><NewsTag on="assumes" />{plan.assumes.map((one, n) => <Text key={n}>{one}</Text>)}<Before on="assumes" /></Part>}
        {plan.short && <Part title="In short"><NewsTag on="short" /><Shorts of={plan.short} /><Before on="short" /></Part>}
        {answers.length > 0 && (
          <Part title="What you said">
            {answers.map((line) => (
              <div className="talk" key={line.n}>
                <p dir="auto" className="text"><b>You: </b>{line.words}</p>
                <p dir="auto" className="text"><b>{line.did === "not" ? "The agent didn’t do it: " : "The agent: "}</b>{line.how}</p>
              </div>
            ))}
          </Part>
        )}
        {plan.extensions && <Part title="Settings of other programs"><Rest of={plan.extensions} but={[]} /></Part>}
        {Object.keys(others).length > 0 && <Part title="What else the agent wrote"><Rest of={others} but={[]} /></Part>}
        {can.includes("approve") && <Part><Row to="drop" className="hot">Drop this plan</Row></Part>}
      </>
    ),
  };
  const isDropped = now.screen.stage === "dropped";
  return [
    whole,
    ...decisions.map((d): Page => ({
      id: `decisions/${d.key}`,
      up: "whole",
      title: d.about,
      body: <OneDecision decision={d} />,
      does: pen([
        ...(d.instead?.length ? [{ name: "Take another way", opens: <Ways decision={d} /> }] : []),
        about(`decisions/${d.key}`, "What do you want otherwise?"),
      ]),
    })),
    ...contract.map((line): Page => {
      const on = `contract/${line.key}`;
      return {
        id: on,
        up: "whole",
        title: line.says,
        body: <OneRequirement line={line} />,
        does: pen([
          ...(now.parts.rewrite ? [writes("Write this line anew", {
            name: `says ${on}`, label: "How it should be", hint: "Your sentence stands at once. The agent makes the rest fit it.",
            first: line.says, send: "This is how it should be", args: (says) => ({ on, says, saw: markOf(here, on) }),
          })] : []),
          about(on, "About this line"),
        ]),
      };
    }),
    ...setup.map((one): Page => ({
      id: `setup/${one.key}`,
      up: "whole",
      title: one.what,
      body: (
        <>
          {one.how && <Part title="How"><Text>{one.how}</Text></Part>}
          <Rest of={one} but={["key", "what", "how", "name"]} />
          <Before on={`setup/${one.key}`} /><Words on={`setup/${one.key}`} />
        </>
      ),
      note: now.parts.setup ? "Mark it on the screen when it is there. The building waits for it." : "The building doesn’t wait for it.",
      does: pen([about(`setup/${one.key}`, "About this")]),
    })),
    ...steps.map((step): Page => ({
      id: `steps/${step.key}`,
      up: "whole",
      title: step.title,
      body: (
        <>
          {step.inside && <Part title="For whoever builds it, a guess"><Text>{step.inside}</Text></Part>}
          {step.checks && step.checks.length > 0 && <Part title="How it is tried">{step.checks.map((check, n) => <Fragment key={n}><Text>{`${check.does}: ${check.gives}`}</Text><Rest of={check} but={["does", "gives"]} /></Fragment>)}</Part>}
          {step.depends_on && step.depends_on.length > 0 && <Part title="After">{step.depends_on.map((key) => <Text key={key}>{steps.find((one) => one.key === key)?.title ?? key}</Text>)}</Part>}
          {step.files && step.files.length > 0 && <Part title="Files, a guess"><p className="files">{step.files.join("\n")}</p></Part>}
          <Rest of={step} but={["key", "title", "depends_on", "files", "inside", "checks"]} />
          <Before on={`steps/${step.key}`} /><Words on={`steps/${step.key}`} />
        </>
      ),
      does: pen([about(`steps/${step.key}`, "About this step")]),
    })),
    {
      id: "drop",
      up: "whole",
      title: "Drop this plan",
      body: <p>Dropping is for good. The plan stays to read, and nobody can go on with it.</p>,
      does: [{ name: "Drop it for good", is: "ghost hot", isOff: isDropped, isPressed: isDropped, onClick: () => say("drop") }],
    },
    {
      id: "chose",
      title: `The agent chose ${many(small.length, "thing")}`,
      note: "Press one to see why.",
      body: small.map((d) => <DecisionRow key={d.key} to={`chose/${d.key}`} decision={d} />),
    },
    ...(small.length > 1 ? small : []).map((d): Page => ({
      id: `chose/${d.key}`,
      up: "chose",
      title: d.about,
      body: <OneDecision decision={d} />,
      does: pen([
        ...(d.instead?.length ? [{ name: "Take another way", opens: <Ways decision={d} /> }] : []),
        about(`decisions/${d.key}`, "What do you want otherwise?"),
      ]),
    })),
    {
      id: "examples",
      title: `${many(short.shows?.length ?? 0, "example")}, now and then`,
      body: short.shows?.map((one, n) => <div className="part" key={n}><Shown {...one} /></div>),
    },
    {
      id: "hard",
      title: hard.every(({ later }) => later) ? "Can’t change later" : "Can’t be undone",
      body: hard.map((one, n) => (
        <Part key={n} title={<span dir="auto">{one.what}</span>}>
          {one.when && <p dir="auto">When: {one.when}</p>}
          {one.more && <Text>{one.more}</Text>}
          {one.later && <p>Nothing is lost, but it can’t be changed later.</p>}
        </Part>
      )),
    },
    {
      id: "ask",
      title: "Ask, or say what you want",
      note: "The answer comes with the plan. You approve after that.",
      body: <><Words on="plan" /><Field name="plan" label="About the whole plan" send="Send it to the agent" args={(words) => ({ on: "plan", words })} /></>,
    },
  ];
}

function OneThingOpen({ on }: { on: string }) {
  const thing = planOf(useHere().screen).things?.find(({ key }) => key === on);
  return thing ? <OneThing thing={thing} isOpen /> : null;
}

/** What stands, and in one line how far the owner is with it. */
function DecisionRow({ decision, to }: { decision: Decision; to: string }) {
  const { standing, sends, fails, looked } = decisionsOf(useHere());
  const { took, stands, isTheirs } = standing(decision);
  const says = fails(decision) !== undefined ? "Not saved" : sends(decision).length > 0 ? "On its way"
    : took !== undefined ? "Your way" : isTheirs && stands === undefined ? CHANGED : looked(decision) ? "You looked at it" : "Not looked at";
  return (
    <Row to={to}>
      <small dir="auto">{decision.about}</small>
      <b dir="auto">{stands ?? took ?? decision.decided}</b>
      <span>
        {decision.lasting && <span className="tag hot">Can’t be undone</span>}
        <NewsTag on={`decisions/${decision.key}`} />
        <span className="tag">{says}</span>
      </span>
    </Row>
  );
}

function LineRow({ line }: { line: Line }) {
  const { screen } = useHere();
  const on = `contract/${line.key}`;
  const news = useNews(on);
  const today = screen.today[line.key];
  const was = (news?.was as Line | undefined)?.says;
  const { setting } = line;
  return (
    <Row to={on}>
      <span dir="auto" className={line.ends ? "text ends" : "text"}>{line.says}</span>
      <span>
        {line.ends && <span className="tag hot">Holds no more</span>}
        {screen.wrote[line.key]?.says === line.says && <span className="tag mine">Your words</span>}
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
    </Row>
  );
}

function OneRequirement({ line }: { line: Line }) {
  const { steps } = planOf(useHere().screen);
  const on = `contract/${line.key}`;
  return (
    <>
      {line.check && (
        <>
          <Part title="Try it"><Text>{line.check.does}</Text></Part>
          <Part title="You get"><Text>{line.check.gives}</Text></Part>
          <Rest of={line.check} but={["does", "gives"]} />
        </>
      )}
      {line.no_check && <Text>{`It can’t be tried: ${line.no_check}`}</Text>}
      {line.detail && <Part title="What other code relies on"><Text>{line.detail}</Text></Part>}
      {line.setting && <Rest of={line.setting} but={["name", "type", "default", "secret"]} />}
      {line.step && <Part title={line.already ? "The step that could break it" : "The step that does it"}><Text>{steps?.find((one) => one.key === line.step)?.title ?? line.step}</Text></Part>}
      <Rest of={line} but={["key", "says", "detail", "already", "ends", "step", "check", "no_check", "setting"]} />
      <Before on={on} /><Words on={on} />
    </>
  );
}

function OneDecision({ decision }: { decision: Decision }) {
  const here = useHere();
  const { screen, now } = here;
  const on = `decisions/${decision.key}`;
  const say = useSay();
  const can = useCan();
  const { looked, small } = decisionsOf(here);
  // To open a small one is to look at it. The large ones they go through one by one.
  const isOpen = location.hash.split("/").slice(-2).map(decodeURIComponent).some((id) => id === on || id === `chose/${decision.key}`);
  const sees = isOpen && can && now.screen.stage === "with the owner" && small.includes(decision) && !looked(decision);
  useEffect(() => {
    if (sees) say({ on, seen: true, saw: screen.marks[on] ?? "" });
    // oxlint-disable-next-line react/exhaustive-deps
  }, [sees]);
  const lines = (planOf(screen).contract ?? []).filter((line) => decision.settles?.includes(line.key));
  const lost = decision.settles?.filter((key) => !lines.some((line) => line.key === key)) ?? [];
  return (
    <>
      <p className="marks">
        <span className="tag">{decision.weight === "small" ? "Small" : "Large"}</span>
        {decision.lasting && <span className="tag hot">Can’t be undone</span>}
        <NewsTag on={on} />
      </p>
      {decision.story && <Text>{decision.story}</Text>}
      {decision.today && <Text>{decision.today}</Text>}
      <Part title="The agent chose"><p dir="auto"><b>{decision.decided}</b></p><Text>{decision.why}</Text><ForAndAgainst of={decision} /></Part>
      {decision.instead?.map((way) => (
        <Part key={way.says} title="Another way">
          <p dir="auto"><b>{way.says}</b></p><Text>{way.means}</Text><ForAndAgainst of={way} />
          <Rest of={way} but={["says", "means", ...SHORT]} />
        </Part>
      ))}
      {(lines.length > 0 || lost.length > 0) && (
        <Part title="In the plan">{lines.map((line) => <Text key={line.key}>{line.says}</Text>)}{lost.map((key) => <p key={key}><code>{key}</code> isn’t in the contract</p>)}</Part>
      )}
      <Rest of={decision} but={["key", "about", "decided", "why", "today", "instead", "weight", "lasting", "settles", ...SHORT]} />
      <Before on={on} /><Words on={on} />
    </>
  );
}

/** The ways to choose from, the agent's own among them, so that whoever took another one can go back. */
function Ways({ decision }: { decision: Decision }) {
  const here = useHere();
  const { screen } = here;
  const { standing, sends, fails } = decisionsOf(here);
  const say = useSay();
  const on = `decisions/${decision.key}`;
  const { stands, took } = standing(decision);
  const going = sends(decision).at(-1);
  const failed = fails(decision);
  const [STAYS, MINE, GOES, NOT_SAVED] = ["It stays as the agent chose.", "The agent writes the plan for your way.", "What you press is on its way.", "Your last press here isn’t saved."];
  return (
    <div className="ways">
      {[{ ...decision, says: decision.decided }, ...(decision.instead ?? [])].map((way) => (
        <Press
          key={way.says}
          className="way"
          aria-pressed={stands === way.says}
          data-going={going === way.says || undefined}
          onClick={() => (going ?? (failed === undefined ? stands : undefined)) !== way.says && say({ on, choose: way.says, saw: screen.marks[on] ?? "" })}
        >
          <b dir="auto">{way.says}</b>
          {way.lost && <span className="lost"><Icon d={NO_UNDO} /><span dir="auto">{way.lost}</span></span>}
        </Press>
      ))}
      <p className="quiet" role="status">
        <Swap all={[STAYS, MINE, CHANGED]} is={took !== undefined ? MINE : stands === decision.decided ? STAYS : CHANGED} />{" "}
        <Swap all={[GOES, NOT_SAVED]} is={going !== undefined ? GOES : failed !== undefined ? NOT_SAVED : undefined} />
      </p>
    </div>
  );
}
