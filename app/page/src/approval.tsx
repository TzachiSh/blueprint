// A plan that waits for a yes. First in a few words: what the owner gets, what they accept for it, and right above Approve what can't be
// undone. The rest opens in a popup, one subject at a time. What the agent changed of what they had approved stands in the open.
import type { Screen } from "blueprint-sdk";
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { fields, places } from "./compare.ts";
import { useBlueprint } from "./blueprint.ts";
import { Changes, OneThing, Unsent } from "./contract.tsx";
import { decisionsOf, TOOK, CHANGED } from "./decision.tsx";
import { afterColon, type Change, changesOf, choseOf, day, hardOf, nameOf, namesOf, reasonsOf, shortOf, whenOf } from "./facts.ts";
import { type Decision, Field, type Here, type Line, link, many, markOf, NewsTag, OneLine, Pen, planOf, Rest, Swap, Text, useCan, useDraft, useHere, useNews, useOut, useSay, type Writes } from "./here.tsx";
import { isText, kept, names, version, watch } from "./kept.ts";
import { argsOf, goesOn, holds, hurry, isBefore, isInDoubt, isLost, isYes, leave, type Said, undo } from "./said.ts";
import { hasChanged } from "./saw.ts";
import { type Does, Go, Icon, open, type Page, Pop, Row } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { ForAndAgainst, SHORT, Shorts } from "./short.tsx";

const NO_UNDO = "M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3M4 21L20 3";
const Arrow = () => <svg className="i" viewBox="0 0 24 24" role="img" aria-label="Then:"><path d="M5 12h13M13 7l5 5-5 5" /></svg>;
/** The agent says this of a line of theirs that it didn't do. Nothing else ties the two together. */
const NOT_DONE = /^Not done, your line (\d+): /;

type Gone = Screen["gone"][number];
const onOf = (one: Gone) => ("decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`);
const goneAt = ({ gone }: Screen, on: string) => gone.find((one) => onOf(one) === on);
/** What stood there, when they saw or approved it. Blueprint itself keeps only one sentence of what is gone. */
const oldOf = ({ news, screen }: Here, on: string) => (news.find((one) => one.on === on)?.was ?? places(screen.approved?.plan ?? {})[on]) as unknown;
/** Of a decision also what it was about: what was decided says little by itself. */
function goneName(here: Here, one: Gone): string {
  const old = "decision" in one ? (oldOf(here, onOf(one)) as Decision | undefined) : undefined;
  return old ? `${old.about}: ${afterColon(old.decided)}` : one.was;
}
/** Every place whose text is on the screen, with this page open. Nothing: all of them, because the whole plan names whatever is new. */
export function shownOn(screen: Screen, page: string | undefined): string[] | undefined {
  if (page === "whole") return undefined;
  const open = page?.replace(/^chose\//, "decisions/");
  return ["title", "short", ...changesOf(screen).map(({ on }) => on), ...(open && open in places(screen.plan) ? [open] : [])];
}

export function Approval({ path }: { path: string[] }) {
  const here = useHere();
  const { screen, project, plan, at, isAll, news } = here;
  const { title, setup = [] } = planOf(screen);
  const { gets, shows = [], limit } = shortOf(screen);
  const changes = changesOf(screen);
  // What they didn't answer as it is written now stands as the agent chose it. It stays there while they look at it.
  const [chose] = useState(() => {
    const { led, looked, small } = decisionsOf(here);
    return [...led.filter((d) => !looked(d)), ...small];
  });
  const pages = usePages(chose);
  // An address may name a page that this plan doesn't have any more.
  const isThere = path.every((id) => pages.some((page) => page.id === id));
  useEffect(() => {
    if (!isThere) location.replace(link(project, plan, "plan"));
  }, [isThere, project, plan]);
  // Undo is under the popup, so the seconds wait for it.
  const isOpen = path.length > 0;
  useEffect(() => {
    if (!isOpen) return;
    holds(at);
    return () => goesOn(at);
  }, [isOpen, at]);
  // They opened this version, and the bar tells of a yes for the one before.
  useEffect(() => () => leave(at, (one) => isYes(one) && isBefore(one, screen)), [at, screen]);
  const [show] = shows;
  // What stands in the open by itself needs no number.
  const elsewhere = news.filter(({ on }) => !shownOn(screen, undefined)?.includes(on) && !goneAt(screen, on));
  const replaces = screen.approved && (changes.length > 0 || news.length > 0);
  const accepts = setup.length + changes.length + chose.length > 0 || !!limit;
  return (
    <>
      <div className="newer"><NewOne /></div>
      <nav className="way-back" aria-label="Where you are">
        <a href="#/"><Icon d="M15 5l-7 7 7 7" />Plans</a>
        <b dir="auto">{project}</b>
      </nav>
      <main className="approval">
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
                {chose.length > 0 && <Chose all={chose} isOpen={isOpen} />}
              </section>
            </>
          )}
        </article>
        <div className="links">
          <Press className="lk" onClick={() => open("whole")}>Whole plan<Go /></Press>
          {replaces && screen.approved && <span className="beside">Replaces your {day(new Date(screen.approved.at).toISOString())} plan</span>}
          {!replaces && isAll && elsewhere.length > 0 && <span className="beside">{many(elsewhere.length, elsewhere.length < news.length ? "more place" : "place")} new since you saw it</span>}
          <Stop />
        </div>
        <Changed changes={changes} />
      </main>
      <ApprovalBar />
      <Pop pages={pages} path={isThere ? path : []} told={useTrouble()} />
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

/** Each of them stands in the open below, or on top. */
function GoneRow({ changes: { length: n } }: { changes: Change[] }) {
  return <p className="val still"><span className="s">{many(n, "thing")} you approved {n === 1 ? "is" : "are"} <b>gone or different</b></span></p>;
}

/** One of these texts, with room for the longest from the start, so nothing below moves when another one takes its place. */
function OneOf({ all, is }: { all: ReactNode[]; is: number }) {
  return <span className="swap">{all.map((one, n) => <span key={n} style={n === is ? undefined : { visibility: "hidden" }}>{one}</span>)}</span>;
}

/** What the agent chose without leading them through it. Its row is behind the popup where they choose, and shows that when they come back. */
function Chose({ all, isOpen }: { all: Decision[]; isOpen: boolean }) {
  const { standing } = decisionsOf(useHere());
  const taken = () => all.map((d) => standing(d).took);
  const [shown, setShown] = useState(() => ({ isOpen, took: taken() }));
  if (shown.isOpen !== isOpen) setShown({ isOpen, took: taken() });
  const { took } = shown;
  const [one] = all;
  if (one && all.length === 1) {
    const [way] = took;
    const ways = [{ says: undefined, name: one.name ?? one.decided }, ...(one.instead ?? []).map(({ says, name }) => ({ says, name: name ?? says }))];
    if (way !== undefined && !ways.some(({ says }) => says === way)) ways.push({ says: way, name: way });
    return (
      <Press className="val" onClick={() => open(`chose/${one.key}`)}>
        {/* A name makes sense by itself. An older plan has none. */}
        {!one.name && <span className="n" dir="auto">{one.about}</span>}
        <span className="s"><OneOf all={ways.map(({ says, name }) => <Fragment key={name}>{says === undefined ? "The agent chose" : "You chose"}: <b dir="auto">{afterColon(name)}</b></Fragment>)} is={ways.findIndex(({ says }) => says === way)} /></span>
        <Go />
      </Press>
    );
  }
  const counts = Array.from({ length: all.length + 1 }, (_, mine) => choseOf(all.length, mine));
  const names = all.map(nameOf);
  return (
    <Press className="val" onClick={() => open("chose")}>
      <span className="s"><OneOf all={counts.map(([before, count, after]) => <Fragment key={before + count}>{before}<b>{count}</b>{after}</Fragment>)} is={took.filter((way) => way !== undefined).length} /></span>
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
/** Whether they asked for what stood at `to`, and whether that is on its way. */
function asksBack({ now, said }: Here, to: string) {
  const isMine = ({ on, words }: { on?: string | undefined; words?: string | undefined }) => on === to && words === PUT_BACK;
  return { has: now.screen.lines.some((line) => line.by === "owner" && !line.closed && isMine(line)), goes: said.some((one) => !one.why && isMine(argsOf(one))) };
}
const Asked = ({ has, goes }: ReturnType<typeof asksBack>) => <Swap all={[PUT_BACK, PUTS, HAS]} is={has ? HAS : goes ? PUTS : PUT_BACK} />;
/** The button that asks for what stood there. `to` is where the words go. */
function PutBack({ to, isOff }: { to: string; isOff?: boolean }) {
  const here = useHere();
  const say = useSay();
  const { has, goes } = asksBack(here, to);
  const { screen } = here;
  if (!useCan() || screen.stage !== "with the owner") return null;
  return (
    <Press className="ghost" aria-pressed={has || goes} isOff={(isOff ?? false) || has || goes} onClick={() => say({ on: to, words: PUT_BACK })}>
      <Asked has={has} goes={goes} />
    </Press>
  );
}

type Lines = Screen["lines"];
/** A line of the agent about a change without a reason. It is known by its place, because its words are for the terminal. */
const isAbout = ({ on, why }: Change) => (line: Lines[number]) => why === undefined && line.by === "agent" && line.on === on && !line.rewritten && !NOT_DONE.test(line.words);
/** What stands at a place, by its own words: also one that is gone. An answer of theirs is about the place of the line that it answers. */
function nameAt(here: Here, on: string): string | undefined {
  const { screen } = here;
  const line = screen.lines.find(({ n }) => on === `line/${n}`);
  if (line) return nameAt(here, line.on);
  const gone = goneAt(screen, on);
  if (gone) return goneName(here, gone);
  const one = (places(screen.plan)[on] ?? oldOf(here, on)) as { says?: string; about?: string; what?: string; title?: string } | undefined;
  return one?.says ?? one?.about ?? one?.what ?? one?.title;
}
const Name = ({ on }: { on: string }) => {
  const name = nameAt(useHere(), on);
  return name ? <h3 dir="auto">{name}</h3> : null;
};
/**
 * What became of a change without a reason. That they left it like this is said only when they had a line about it since they
 * approved, and took it. Nobody may have told them: a plan can wait from before Blueprint wrote such lines.
 */
function became({ lines, approved }: Screen, { on }: Change): string {
  const line = lines.findLast((line) => line.by === "agent" && line.on === on && line.rev > (approved?.rev ?? 0) && !NOT_DONE.test(line.words) && line.did !== "taken back");
  if (!line) return "The agent gave no reason.";
  const answer = lines.findLast((one) => one.by === "owner" && (one.on === `line/${line.n}` || (one.on === on && one.n > line.n)));
  if (!answer) return line.closed ? "The agent gave no reason. You left it like this." : "The agent gave no reason.";
  const said = answer.words === PUT_BACK ? "You asked for it back." : `You answered: “${answer.words}”`;
  if (!answer.how) return said;
  return `${said} ${answer.did === "not" ? "The agent didn’t do it" : "The agent"}: ${answer.how}`;
}
const askedAt = (lines: Lines, change: Change) => lines.findLast((line) => !line.closed && isAbout(change)(line));
/** The open lines of the agent about a sentence that they wrote themselves, and that reads differently now. A reason doesn't spare them that. */
const wroteAt = (lines: Lines) => lines.filter((line) => line.by === "agent" && !line.closed && line.rewritten && !NOT_DONE.test(line.words));

/** Where "Put it back" goes: to the agent's line about this change when they took that already, or else to the place. */
function backAt({ lines }: Screen, change: Change): string {
  const line = lines.findLast((line) => isAbout(change)(line) && line.did !== "taken back");
  return line ? `line/${line.n}` : change.on;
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
  const theirs = wroteAt(lines);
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
                    <LeaveOut name={change.isGone ? "Leave it out" : "Keep the change"} to={to} isClosed={!!is?.closed && !isAnswered} isOff={!!is?.closed || isAnswered} say={() => say({ on: to, taken: true }, undefined, change.isGone ? "Leave it out" : "Keep the change")} />
                    <PutBack to={to} isOff={!!is?.closed && !isAnswered} />
                  </div>
                )}
              </article>
            );
          })}
          {others.map((line) => {
            const mine = about(line.words);
            if (mine) {
              return (
                <Answers key={line.n} n={line.n} take="All right">
                  <Name on={mine.on} />
                  <p className="was" dir="auto"><span className="out">You: </span>{mine.words}</p>
                  <p dir="auto" className="text"><b>Not done: </b>{mine.how ?? line.words.replace(NOT_DONE, "")}</p>
                </Answers>
              );
            }
            if (!theirs.includes(line)) return <OneLine key={line.n} n={line.n} />;
            return (
              <Answers key={line.n} n={line.n} take="Take it">
                <p dir="auto" className="text">{line.words}</p>
                <Why line={line.on.replace(/^contract\//, "")} />
              </Answers>
            );
          })}
        </section>
      )}
      {done.length > 0 && (
        <section className="answered">
          <h2>The agent answered</h2>
          {done.map((line) => (
            <article className="change" key={line.n}>
              <Name on={line.on} />
              <p className="was" dir="auto">{line.words}</p>
              <p dir="auto" className="text">{line.how}</p>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
function LeaveOut({ name, to, isClosed, isOff, say }: { name: string; to: string; isClosed: boolean; isOff: boolean; say: () => void }) {
  const goes = useOut((one) => argsOf(one).on === to);
  return <Press className="ghost" aria-pressed={isClosed} isOff={isOff || goes} onClick={say}>{name}</Press>;
}
/** A line of the agent that they take or answer. */
function Answers({ n, take, children }: { n: number; take: string; children: ReactNode }) {
  const { now } = useHere();
  const can = useCan();
  const say = useSay();
  const on = `line/${n}`;
  const goes = useOut((one) => argsOf(one).on === on);
  const isClosed = !!now.screen.lines.find((one) => one.n === n)?.closed;
  const isAnswered = now.screen.lines.some((one) => one.on === on);
  return (
    <article className="change" id={`line-${n}`}>
      {children}
      {can && (
        <div className="row">
          <Press className="ghost" aria-pressed={isClosed && !isAnswered} isOff={goes || isClosed} onClick={() => say({ on, taken: true }, undefined, take)}>{take}</Press>
          <Pen name={on} open="Answer it" label="Your answer" send="Send it" args={(words) => ({ on, words })} />
        </div>
      )}
    </article>
  );
}

/** Each change to what they had approved, in the open, with the agent's reason. One that waits for them stands on top instead. */
function Changed({ changes }: { changes: Change[] }) {
  const here = useHere();
  const { screen, news, at } = here;
  const theirs = wroteAt(screen.lines);
  const shown = changes.filter((change) => !askedAt(screen.lines, change) && !theirs.some(({ on }) => on === change.on));
  // What they never approved, and saw or wrote on before the agent took it out.
  const [seen] = useState(() => screen.gone.filter((one) => {
    const on = onOf(one);
    if (changes.some((change) => change.on === on)) return false;
    return news.some((other) => other.on === on) || screen.lines.some((line) => line.by === "owner" && line.on === on) || kept(`draft/${at}/${on}`, isText) !== undefined;
  }));
  if (shown.length + seen.length === 0) return null;
  return (
    <section className="changed" aria-label="Gone or different">
      {shown.map((change) => (
        <article className="change" key={change.key} id={`was-${change.on}`}>
          <h3 dir="auto">{change.name ?? (change.isGone ? "Gone" : "Different")}</h3>
          <Differs change={change} />
          <p className="why" dir="auto">{change.why ?? became(screen, change)}</p>
          <PutBack to={backAt(screen, change)} />
        </article>
      ))}
      {seen.map((one) => (
        <article className="change" key={onOf(one)} id={`was-${onOf(one)}`}>
          <h3>Taken out</h3>
          <div className="lines">
            <span className="was" dir="auto">{goneName(here, one)}</span>
          </div>
          {"line" in one && <Why line={one.line} />}
          <PutBack to={onOf(one)} />
        </article>
      ))}
    </section>
  );
}

/** The agent's reason, where nothing else on the card has it. */
function Why({ line }: { line: string }) {
  const reason = reasonsOf(useHere().screen).findLast((one) => one.line === line);
  return reason ? <p className="why" dir="auto">{reason.why}</p> : null;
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
  const { now, screen, can, at, said, typed, project, plan } = useHere();
  useSyncExternalStore(watch, version);
  const { stage, lines, not_ready, stopped } = now.screen;
  const { setup = [] } = planOf(now.screen);
  // Once a Stop is saved they may approve again, also when that hasn't come back yet.
  const goes = said.some((one) => !one.why && !isYes(one) && (stage === "approved" || !argsOf(one).stop) && !("seen" in argsOf(one)));
  const lost = said.findLast(isLost);
  const yes = said.findLast((one) => isYes(one) && (!one.why || isInDoubt(one, now.began)));
  const open_ = lines.find((line) => line.by === "agent" && !line.closed);
  const [unsent] = names(`draft/${at}/`);
  const mayUndo = !!yes && !yes.isOut && yes.ended === undefined;
  const to = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "center" });
  const toLost = (one: Said) => {
    const { on = "" } = argsOf(one);
    const decision = !goneAt(screen, on) && on.startsWith("decisions/") && on.slice("decisions/".length);
    // They see there that it isn't so, and press again if they want it.
    if (one.field === undefined && !decision) leave(at, ({ id }) => id === one.id);
    if (decision && !planOf(screen).decisions?.some((d) => d.key === decision && one.field !== undefined)) return void (location.hash = link(project, plan, "decide", decision));
    const place = screen.lines.find(({ n }) => on === `line/${n}`)?.on ?? on;
    const card = one.field === undefined && (document.getElementById(on.replace("/", "-")) ?? document.getElementById(`was-${place}`));
    if (card) card.scrollIntoView({ block: "center" });
    else toUnsent(one.field ?? on);
  };
  /** Where the words are: under what has no field on this screen, in the popup with their field, or at the line of the agent that they answer. */
  const toUnsent = (name: string) => {
    if (typed.includes(name)) return document.querySelector(`.approval [data-name="${CSS.escape(name)}"]`)?.scrollIntoView({ block: "center" });
    const place = placeOf(name);
    if (place && (place[0] === "ask" || places(screen.plan)[place[1] ?? ""] || goneAt(screen, place[1] ?? ""))) return open(...place);
    (document.getElementById(name.replace("/", "-")) ?? document.getElementById("waits"))?.scrollIntoView({ block: "center" });
  };
  // Ask stands in the bar itself, and leads to the same field.
  const isAsk = unsent === "plan";
  const notSent = isAsk ? "You didn’t send what you wrote under Ask." : "You didn’t send what you wrote.";
  const toIt = unsent !== undefined && !isAsk ? () => toUnsent(unsent) : undefined;
  const missing = setup.filter(({ key }) => not_ready.includes(key));
  const approved = `Approved. ${missing.length > 1 ? `Waits for ${missing.length} things of yours.` : missing[0] ? `Waits for ${missing[0].name ?? "your part"}.` : "The agent can begin."}`;
  const is = (says: string, more: Partial<ReturnType<typeof useNow>> = {}) => ({ says, mayApprove: false, mayUndo, label: "Approve", ...more });
  if (stage === "dropped") return is("You dropped this plan. Nobody goes on with it.");
  if (stage === "writing") return is("The agent is writing.");
  if (stage === "approved" && goes) return is("On its way to the agent.", { label: "Approved" });
  if (stage === "approved") return is(unsent === undefined ? approved : `Approved. ${notSent}`, { label: "Approved", jump: toIt });
  if (stage === "done") return is("This is done.", { label: "Approved" });
  if (hasChanged(screen, now.screen)) return is("There is a newer plan.");
  if (mayUndo) return is("", { label: "Approving" });
  if (yes) return is(yes.why ? "Nobody knows yet if your yes arrived." : "Your yes is on its way.", { label: "Approving" });
  if (goes) return is("On its way to the agent.");
  if (lost) return lost.field === "plan" ? is("What you wrote under Ask isn’t saved.") : is("Something isn’t saved.", { jump: () => toLost(lost) });
  if (lines.some((line) => line.by === "owner" && !line.closed)) return is("The agent works on what you said.");
  if (open_) return is("Your answer first.", { jump: () => to("waits") });
  if (unsent !== undefined) return is(notSent, { jump: toIt });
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

/** It has a place of its own, far from what they press on this plan. */
function NewOne() {
  const { screen, now, show } = useHere();
  const isElse = hasChanged(screen, now.screen) || now.screen.stage === "approved" || now.screen.stage === "done";
  return <Press className="ghost" isAway={!isElse} onClick={show}>Show the new one</Press>;
}

function useAway(): string | undefined {
  const { health } = useBlueprint();
  return health === "away" ? "Blueprint is away. What you see is from before, and what you type stays here."
    : health !== undefined && !health.store ? "The store is away, so nothing can be saved right now. What you type stays here." : undefined;
}
/** The bar is behind a popup, so that says it too. */
function useTrouble(): string | undefined {
  const { trouble } = useHere();
  return useAway() ?? trouble;
}

/**
 * What can't be undone, right above Approve. The places in it never change hands: Ask, Undo or what is so now, Show it, Approve. A low
 * window has one more before Approve, for the button that stands at the top elsewhere.
 */
function ApprovalBar() {
  const { trouble, at } = useHere();
  const say = useSay();
  const can = useCan();
  const { says, jump, mayApprove, mayUndo, label } = useNow();
  // Whoever goes elsewhere has no Undo there.
  useEffect(() => () => hurry(at), [at]);
  const away = useAway();
  return (
    <footer className="bar yes-bar">
      <div className="box">
        <Hard />
        <div className="act">
          <Press className="ghost ask" isAway={!can} onClick={() => open("ask")}>Ask</Press>
          <div className={jump ? "says beside-it" : "says"} role="status" tabIndex={0} style={mayUndo && !away && !trouble ? { visibility: "hidden" } : undefined}>
            {away && <p className="trouble">{away}</p>}
            {trouble && <p role="alert" className="trouble">{trouble}</p>}
            {says && <p>{says}</p>}
          </div>
          <Press className="undo" isAway={!mayUndo} onClick={() => undo(at)}><span>Undo</span> <small>5 seconds</small></Press>
          <Press className="ghost jump" isAway={!jump} onClick={jump}>Show it</Press>
          <div className="new-here"><NewOne /></div>
          <Press className="main yes" isOff={!mayApprove} onClick={() => say("approve")}><Swap all={["Approve", "Approving", "Approved"]} is={label} /></Press>
        </div>
      </div>
    </footer>
  );
}

const MOST = 5;
/** How many of the rows have room above Approve. Each of them is there to be measured. When none has, their number stands there. */
function useFits(n: number) {
  const box = useRef<HTMLSpanElement>(null);
  const most = n > MOST ? MOST - 1 : n;
  const [fits, setFits] = useState(most);
  useLayoutEffect(() => {
    const look = () => {
      const strip = box.current;
      if (!strip) return;
      const rows = [...strip.children] as HTMLElement[];
      const were = rows.map((one) => one.hidden);
      for (const one of rows) one.hidden = false;
      const more = rows[most]?.offsetHeight ?? 0;
      const bar = strip.closest<HTMLElement>(".box");
      const others = (bar?.offsetHeight ?? 0) - strip.offsetHeight;
      const line = document.querySelector<HTMLElement>(".way-back");
      const nav = line && getComputedStyle(line).position === "sticky" ? line.offsetHeight : 0;
      // A quarter of the window is left to read, and the bar never grows over half of it.
      let room = Math.min(innerHeight * 0.5, innerHeight * 0.75 - nav) - others;
      let count = 0;
      for (const one of rows.slice(0, most)) {
        room -= one.offsetHeight;
        if (room < (count + 1 < n ? more : 0)) break;
        count++;
      }
      for (const [k, one] of rows.entries()) one.hidden = were[k] ?? false;
      setFits(count);
    };
    look();
    void document.fonts.ready.then(look);
    // In the same frame as the window.
    const resize = () => flushSync(look);
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, [n, most]);
  return { box, most, fits };
}
function Hard() {
  const { screen } = useHere();
  const all = hardOf(screen);
  const { box, most, fits } = useFits(all?.length ?? 0);
  if (!all) return <p className="calm">The agent didn’t say if something can’t be undone</p>;
  if (all.length === 0) return <p className="calm">Nothing is lost for good</p>;
  const when = whenOf(all);
  const isLater = all.every(({ later }) => later);
  const [only] = all.length === 1 ? all : [];
  return (
    <Press className="strip" onClick={() => open("hard")}>
      <span className="t">
        <span className="k"><b>{isLater ? "Can’t change later" : "Can’t be undone"}</b>{when && <span dir="auto">, {when}</span>}</span>
        <span className="what" ref={box}>
          {all.slice(0, most).map((one, n) => (
            <span className="ln" key={n} hidden={n >= fits}>
              <Icon d={NO_UNDO} />
              <span className="v" dir="auto">{one.what}{!when && one.when && <small>, {one.when}</small>}{!isLater && one.later && <small>, can’t change later</small>}</span>
            </span>
          ))}
          <span className="v" hidden={fits >= all.length}>{fits > 0 ? `and ${all.length - fits} more` : many(all.length, "thing")}</span>
        </span>
        {only?.more && <span className="n" dir="auto">{only.more}</span>}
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
const writes = (at: string) => (open: string, field: Writes): Does => ({ typed: kept(`draft/${at}/${field.name}`, isText), name: <Typed name={field.name}>{open}</Typed>, opens: <Field {...field} /> });
const abouts = (at: string) => (on: string, label: string) => writes(at)("Say something", { name: on, label, send: "Send it to the agent", args: (words) => ({ on, words }) });

function usePages(chose: Decision[]): Page[] {
  const here = useHere();
  const { screen, can, now } = here;
  const say = useSay();
  const [write, about] = [writes(here.at), abouts(here.at)];
  const mayWrite = useCan();
  const plan = planOf(screen);
  const { decisions = [], contract = [], things = [], setup = [], steps = [] } = plan;
  const short = shortOf(screen);
  const pen = (does: Does[]) => (mayWrite ? does : []);
  const hard = hardOf(screen) ?? [];
  const holdsHere = Object.entries(screen.holds);
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions", "short"];
  const others = Object.fromEntries(Object.entries(screen.plan).filter(([name]) => !known.includes(name)));
  const thingOf = (key: string) => key.split("/")[0] ?? "";
  const keys = [...new Set(contract.map(({ key }) => thingOf(key)))];
  const name = (key: string) => (key === "project" ? "The whole project" : (things.find((one) => one.key === key)?.name ?? key));

  const goneHere = (kind: "line" | "decision") => screen.gone.filter((one) => kind in one).map((one) => (
    <Row key={onOf(one)} to={onOf(one)}><s dir="auto">{goneName(here, one)}</s> <span><span className="tag hot">Taken out</span></span></Row>
  ));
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
        {decisions.length + goneHere("decision").length > 0 && (
          <Part title="What was decided">
            {decisions.map((d) => (
              <DecisionRow key={d.key} to={`decisions/${d.key}`} decision={d} />
            ))}
            {goneHere("decision")}
          </Part>
        )}
        {contract.length + goneHere("line").length > 0 && (
          <Part title={many(contract.length, "requirement")}>
            {keys.map((key) => (
              <Fragment key={key}>
                <h4 dir="auto">{name(key)}</h4>
                {contract.filter((line) => thingOf(line.key) === key).map((line) => <LineRow key={line.key} line={line} />)}
              </Fragment>
            ))}
            {goneHere("line")}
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
      body: <OneDecision decision={d} at={`decisions/${d.key}`} />,
      does: pen([
        ...(d.instead?.length ? [{ name: "Another way", opens: <Ways decision={d} /> }] : []),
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
          ...(now.parts.rewrite ? [write("Rewrite it", {
            name: `says ${on}`, label: "How it should be", hint: "Your sentence stands at once. The agent makes the rest fit it.",
            first: line.says, send: "This is how it should be", args: (says) => ({ on, says, saw: markOf(here, on) }),
          })] : []),
          about(on, "About this line"),
        ]),
      };
    }),
    ...screen.gone.map((one): Page => {
      const on = onOf(one);
      const { has, goes } = asksBack(here, on);
      const old = oldOf(here, on);
      return {
        id: on,
        up: "whole",
        title: goneName(here, one),
        body: (
          <>
            <span className="tag hot">Taken out</span>
            {old !== undefined && ("line" in one ? <Requirement line={old as Line} /> : <Decided decision={old as Decision} />)}
            <Words on={on} />
          </>
        ),
        does: pen([
          { name: <Asked has={has} goes={goes} />, isOff: has || goes, isPressed: has || goes, onClick: () => say({ on, words: PUT_BACK }) },
          write("Say something", { name: on, label: "About what was taken out", send: "Send it to the agent", args: (words) => ({ on, words }) }),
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
      title: `The agent chose ${many(chose.length, "thing")}`,
      note: "Press one to see why.",
      body: chose.map((d) => <DecisionRow key={d.key} to={`chose/${d.key}`} decision={d} />),
    },
    ...chose.map((d): Page => ({
      id: `chose/${d.key}`,
      ...(chose.length > 1 && { up: "chose" }),
      title: d.about,
      body: <OneDecision decision={d} at={`chose/${d.key}`} />,
      does: pen([
        ...(d.instead?.length ? [{ name: "Another way", opens: <Ways decision={d} /> }] : []),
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

const [YOURS, GOES, FAILED] = ["Your way", "Last press on its way", "Last press not saved"];
/** What stands, whose it is, and apart from that what became of the last press. All that may come has its room from the start. */
function DecisionRow({ decision, to }: { decision: Decision; to: string }) {
  const { standing, sends, fails } = decisionsOf(useHere());
  const { known, took, stands, isTheirs } = standing(decision);
  // What the agent does with its own way is told in the bar, and the text that they read here stays.
  const text = isTheirs ? (stands ?? (took === undefined ? CHANGED : TOOK)) : decision.decided;
  const press = sends(decision).length > 0 ? GOES : fails(decision) !== undefined ? FAILED : undefined;
  return (
    <Row to={to}>
      <small dir="auto">{decision.about}</small>
      <b><Swap all={[...known, TOOK, CHANGED]} is={text} /></b>
      <span>
        {decision.lasting && <span className="tag hot">Can’t be undone</span>}
        <NewsTag on={`decisions/${decision.key}`} />
        <Swap className="tag mine" all={[YOURS]} is={took !== undefined && text === took ? YOURS : undefined} />
        <Swap className="tag" all={[GOES, FAILED]} is={press} />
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
  const on = `contract/${line.key}`;
  return <><Requirement line={line} /><Before on={on} /><Words on={on} /></>;
}
function Requirement({ line }: { line: Line }) {
  const { steps } = planOf(useHere().screen);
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
    </>
  );
}

/** What the agent chose, and against what. */
function Decided({ decision }: { decision: Decision }) {
  return (
    <>
      {decision.lasting && <span className="tag hot">Can’t be undone</span>}
      {decision.story && <Text>{decision.story}</Text>}
      {decision.today && <Text>{decision.today}</Text>}
      <Part title="The agent chose"><p dir="auto"><b>{decision.decided}</b></p><Text>{decision.why}</Text><ForAndAgainst of={decision} /></Part>
      {decision.instead?.map((way) => (
        <Part key={way.says} title="Another way">
          <p dir="auto"><b>{way.says}</b></p><Text>{way.means}</Text><ForAndAgainst of={way} />
          <Rest of={way} but={["says", "means", ...SHORT]} />
        </Part>
      ))}
      <Rest of={decision} but={["key", "about", "decided", "why", "today", "instead", "weight", "lasting", "settles", ...SHORT]} />
    </>
  );
}
/** `at`: the page that it stands on. */
function OneDecision({ decision, at }: { decision: Decision; at: string }) {
  const here = useHere();
  const { screen, now } = here;
  const on = `decisions/${decision.key}`;
  const say = useSay();
  const can = useCan();
  const { looked } = decisionsOf(here);
  // They looked at it once they go on from it. To open it isn't enough: a late second press on the row before can do that.
  const isOpen = location.hash.split("/").at(-1) === encodeURIComponent(at);
  const tells = useRef(() => {});
  useLayoutEffect(() => {
    tells.current = () => {
      if (can && now.screen.stage === "with the owner" && !looked(decision)) say({ on, seen: true, saw: screen.marks[on] ?? "" });
    };
  });
  useEffect(() => {
    if (isOpen) return () => tells.current();
  }, [isOpen]);
  const lines = (planOf(screen).contract ?? []).filter((line) => decision.settles?.includes(line.key));
  const lost = decision.settles?.filter((key) => !lines.some((line) => line.key === key)) ?? [];
  return (
    <>
      <NewsTag on={on} />
      <Decided decision={decision} />
      {(lines.length > 0 || lost.length > 0) && (
        <Part title="In the plan">{lines.map((line) => <Text key={line.key}>{line.says}</Text>)}{lost.map((key) => <p key={key}><code>{key}</code> isn’t in the contract</p>)}</Part>
      )}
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
