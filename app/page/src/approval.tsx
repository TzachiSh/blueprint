// A plan that waits for a yes: what it changes, what only the owner can do, what the agent decided, and what changed since. The rest opens
// in a popup, one subject at a time. Approve opens a window with what is lost for good, and one more press there approves.
import type { Screen } from "blueprint-sdk";
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { fields, type News, places } from "./compare.ts";
import { useBlueprint } from "./blueprint.ts";
import { OneThing, Unsent } from "./contract.tsx";
import { decisionsOf } from "./decision.tsx";
import { afterColon, allChanges, type Change, day, type Hard, hardOf, lostWith, reasonsOf, shortOf } from "./facts.ts";
import { type Decision, Field, type Here, type Line, link, markOf, Pen, planOf, Rest, Swap, Text, useCan, useDraft, useHere, useNews, useOut, useSay, type Writes } from "./here.tsx";
import { isText, kept, names, version, watch } from "./kept.ts";
import { argsOf, goesOn, holds, hurry, isBefore, isInDoubt, isLost, isYes, leave, type Said as Pressed, undo } from "./said.ts";
import { hasChanged } from "./saw.ts";
import { back, type Does, Go, Icon, open, type Page, Pop, Row } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { SHORT } from "./short.tsx";
import { type Label, t } from "./texts.ts";

/** What the window of Approve says first is the owner's to choose. */
const FIRST = ["lost", "changes", "setup"] as const;

const WARNS = "M12 3.4 21.6 20H2.4ZM12 9.6v4.6M12 17v.1";
const MARKS = { new: "M12 5v14M5 12h14", replaced: "M5 8h13l-3.5-3.5M19 16H6l3.5 3.5", removed: "M6 6l12 12M18 6L6 18" } as const;
/** What became of a line. */
const Mark = ({ is }: { is: keyof typeof MARKS }) => <span className={`mark ${is}`}><Icon d={MARKS[is]} />{t(is)}</span>;
const Danger = () => <span className="mark danger"><Icon d={WARNS} />{t("danger")}</span>;
/** Of a place that is new, or not as it was. */
function NewsMark({ on }: { on: string }) {
  const news = useNews(on);
  return news ? <Mark is={news.was === undefined ? "new" : "replaced"} /> : null;
}
const Heading = ({ label, n, children }: { label: Label; n?: number; children?: ReactNode }) => (
  <div className="head-of"><h2>{t(label)}</h2>{n !== undefined && <span className="n">{n}</span>}{children}</div>
);
/** Names and what stands beside them. */
type Pair = [label: string, says: ReactNode, is?: string];
const Pairs = ({ all }: { all: Pair[] }) => (
  <dl className="pairs">{all.map(([label, says, is], n) => <div key={n}><dt>{label}</dt><dd dir="auto" className={is}>{says}</dd></div>)}</dl>
);

/** The agent says this of a line of theirs that it didn't do. Nothing else ties the two together. */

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
export function shownOn({ screen, news }: { screen: Screen; news: News[] }, page: string | undefined): string[] | undefined {
  if (page === "whole") return undefined;
  const open = page?.replace(/^chose\//, "decisions/");
  return ["title", "short", ...allChanges(screen, news).map(({ on }) => on), ...(open && open in places(screen.plan) ? [open] : [])];
}

export function Approval({ path }: { path: string[] }) {
  const here = useHere();
  const { screen, project, plan, at, isAll, news } = here;
  const { title } = planOf(screen);
  const { gets, shows = [] } = shortOf(screen);
  const changes = allChanges(screen, news);
  // What they didn't answer as it is written now stands as the agent chose it. It stays there while they look at it.
  const [chose] = useState(() => {
    const { led, looked, small } = decisionsOf(here);
    return [...led.filter((d) => !looked(d)), ...small];
  });
  const pages = usePages(chose, changes, path[0] === "approve");
  // An address may name a page that this plan doesn't have any more.
  const isThere = path.every((id) => pages.some((page) => page.id === id));
  useEffect(() => {
    if (!isThere) location.replace(link(project, plan, "plan"));
  }, [isThere, project, plan]);
  // Undo is under the popup, so the seconds wait for it. The window of Approve has its own.
  const isOpen = path.length > 0 && path[0] !== "approve";
  useEffect(() => {
    if (!isOpen) return;
    holds(at);
    return () => goesOn(at);
  }, [isOpen, at]);
  // They opened this version, and the bar tells of a yes for the one before.
  useEffect(() => () => leave(at, (one) => isYes(one) && isBefore(one, screen)), [at, screen]);
  const others = news.filter(({ on }) => !shownOn(here, undefined)?.includes(on) && !goneAt(screen, on)).length;
  const { approved } = screen;
  const overview = (
    <div className="over">
      <div className="side">
        <Summary shows={shows} />
        <Setup />
      </div>
      <Chose all={chose} />
    </div>
  );
  return (
    <>
      <div className="newer"><NewOne /></div>
      <nav className="way-back" aria-label={t("whereYouAre")}>
        <a href="#/"><Icon d="M15 5l-7 7 7 7" />{t("plans")}</a>
        <b dir="auto">{project}</b>
      </nav>
      <main className="approval">
        <h1 dir="auto">{gets ?? title ?? plan}</h1>
        <Waits changes={changes} />
        <Unsent title={t("notSent")} />
        {/* Whoever approved it before looks for what is otherwise now. */}
        {!approved && overview}
        <Changed changes={changes} others={isAll ? others : 0} />
        {approved && overview}
        <div className="links">
          <Press className="ghost whole-plan" onClick={() => open("whole")}>{t("wholePlan")}<Go /></Press>
          {approved && (changes.length > 0 || news.length > 0) && <span className="beside">{t("replaces", { day: day(new Date(approved.at).toISOString()) })}</span>}
          <Stop />
        </div>
      </main>
      <ApprovalBar />
      <Pop pages={pages} path={isThere ? path : []} told={useTrouble()} />
    </>
  );
}

const Shown = ({ of, now, then }: { of?: string; now: string; then: string }) => (
  <>
    {of && <p className="quiet" dir="auto">{of}</p>}
    <Pairs all={[[t("before"), now], [t("after"), then, "is"]]} />
  </>
);
/** What can't be undone and belongs to no decision has its line here. */
function Summary({ shows }: { shows: NonNullable<ReturnType<typeof shortOf>["shows"]> }) {
  const { screen } = useHere();
  const { decisions = [] } = planOf(screen);
  const alone = (shortOf(screen).lost ?? []).filter(({ what }) => !decisions.some((d) => lostWith(d).includes(what)));
  const [show] = shows;
  if (!show && alone.length === 0) return null;
  return (
    <section className="card">
      <Heading label="summary" />
      {show && <Shown {...show} />}
      {shows.length > 1 && <Row to="examples">{t("examples", { n: shows.length })}</Row>}
      {alone.length > 0 && <ul className="alone">{alone.map((one, n) => <li key={n}><span dir="auto">{one.what}</span> <Danger /></li>)}</ul>}
    </section>
  );
}

/** What only they can do. They mark it here, before or after their yes. */
function Setup() {
  const { screen, now } = useHere();
  const can = useCan();
  const say = useSay();
  const { setup = [] } = planOf(screen);
  if (setup.length === 0) return null;
  return (
    <section className="card">
      <Heading label="setup" n={setup.length} />
      {now.parts.setup && <p className="blocks" style={now.screen.not_ready.length === 0 ? { visibility: "hidden" } : undefined}>{t("setupBlocks")}</p>}
      {setup.map((one) => {
        const on = `setup/${one.key}`;
        const saw = screen.marks[on] ?? "";
        const isReady = now.screen.ready[one.key]?.saw === saw;
        const name = one.name ?? one.what;
        return (
          <div className="part-of" key={one.key} id={on}>
            <label><input type="checkbox" aria-label={t("setupDone", { name })} checked={isReady} disabled={!can || !now.parts.setup} onChange={() => say({ on, ready: !isReady, saw })} /></label>
            <Row to={on}>
              <span dir="auto">{name}</span>
            </Row>
          </div>
        );
      })}
    </section>
  );
}

/** What the agent decided without leading them through it, each with its name. An older plan has none, so there it says what it is about. */
function Chose({ all }: { all: Decision[] }) {
  const here = useHere();
  const { limit } = shortOf(here.screen);
  if (all.length === 0 && !limit) return null;
  return (
    <section className="card">
      <Heading label="decisions" n={all.length} />
      {all.map((d) => <DecisionRow key={d.key} to={`chose/${d.key}`} decision={d} isShort />)}
      {limit && <Pairs all={[[t("limit"), limit]]} />}
    </section>
  );
}

const isWritten = ({ differs: [first] }: Change) => first?.of === undefined;
/** How a requirement was, and how it is now. One that is gone or new has only one text. */
function Differs({ change: { differs, isGone, isNew } }: { change: Change }) {
  return differs.map(({ of, was, now }, n) => (
    <Fragment key={n}>
      {of && <p className={was === undefined && now === undefined ? "text" : "quiet"} dir="auto">{of}</p>}
      {isNew ? <p className="text" dir="auto">{now}</p>
        : isGone ? <p className="text" dir="auto"><s>{was}</s></p>
        : (was !== undefined || now !== undefined) && <Pairs all={[[t("before"), was === undefined ? t("notThere") : <s>{was}</s>], [t("after"), now ?? t("notThere"), "is"]]} />}
    </Fragment>
  ));
}
const isMarked = ({ isNew, isGone }: Change) => (isNew ? "new" : isGone ? "removed" : "replaced");
/** Whether they ask for what stood there. Blueprint holds `done` against that for a requirement only: a decision has just the words. */
const isBack = ({ on, words, back }: { on?: string | undefined; words?: string | undefined; back?: boolean | undefined }) => back === true || (!!on?.startsWith("decisions/") && words === t("restoreWords"));
/** Whether they asked for what stood at `to`, and whether that is on its way. */
function asksBack({ now, said }: Here, to: string) {
  const isMine = (one: Parameters<typeof isBack>[0]) => one.on === to && isBack(one);
  return { has: now.screen.lines.some((line) => line.by === "owner" && !line.closed && isMine(line)), goes: said.some((one) => !one.why && isMine(argsOf(one))) };
}
/** The button that asks for what stood there. `to` is where the words go. */
function useBack(to: string, isGone: boolean, isNarrow: boolean): Does {
  const here = useHere();
  const say = useSay();
  const { has, goes } = asksBack(here, to);
  const does = t(isGone ? "restore" : "revert");
  const asked = isNarrow ? t("sent") : t(isGone ? "restoreAsked" : "revertAsked");
  return {
    name: <Swap all={[does, t("sending"), asked]} is={has ? asked : goes ? t("sending") : does} />,
    isOff: has || goes,
    isPressed: has || goes,
    onClick: () => say({ on: to, words: isGone ? t("restoreWords") : t("revertWords"), ...(!to.startsWith("decisions/") && { back: true }) }),
  };
}
function PutBack({ to, isGone, isOff, isNarrow = false }: { to: string; isGone: boolean; isOff?: boolean; /** Beside two others in a window. */ isNarrow?: boolean }) {
  const { screen } = useHere();
  const does = useBack(to, isGone, isNarrow);
  if (!useCan() || screen.stage !== "with the owner") return null;
  return <Press className="ghost" aria-pressed={does.isPressed} isOff={(isOff ?? false) || (does.isOff ?? false)} onClick={does.onClick}>{does.name}</Press>;
}

type Lines = Screen["lines"];
/** A line of the agent about a change of what they approved: without a reason, or they want it back and it isn't. */
const isAbout = ({ on }: Change) => (line: Lines[number]) => line.change !== undefined && !line.rewritten && line.on === on;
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
 * Why it is otherwise, and what they said to that. That they left it out or kept it is said only when they had a line about it since
 * they approved, and took it. Nobody may have told them: a plan can wait from before Blueprint wrote such lines. "You" stands here
 * only with words or a press of theirs on this very place.
 */
function whysOf({ lines, approved }: Screen, change: Change): Pair[] {
  const { on, why, isGone, isNew, isSeen } = change;
  if (isNew) return [];
  const since = approved?.rev ?? 0;
  const [byAgent, byYou] = isGone ? [t("removedByAgent"), t("removedByYou")] : [t("changedByAgent"), t("changedByYou")];
  const mine = (line: Lines[number]): Pair[] => [
    [t("you"), isBack(line) ? t(isGone ? "restoreAsked" : "revertAsked") : `“${line.words}”`],
    ...(line.how ? [[t("agent"), line.did === "not" ? t("notDone", { how: line.how }) : line.how] satisfies Pair] : []),
  ];
  const about = lines.findLast((line) => isAbout(change)(line) && line.rev > since && line.did !== "taken back");
  const answer = lines.findLast((one) => one.by === "owner" && !one.rewritten && one.rev > since && ((!!about && one.on === `line/${about.n}`) || (one.on === on && one.n > (about?.n ?? 0))));
  // They asked for it on this very line, and the agent did something about that.
  const isTheirs = answer?.did === "done" && !isBack(answer);
  if (isTheirs) return [[byYou, `“${answer.words}”`], ...(why ?? answer.how ? [[t("agent"), why ?? answer.how] satisfies Pair] : [])];
  // The agent said that it is back, and it isn't.
  const inVain = lines.findLast((one) => one.by === "owner" && one.back && one.did === "done" && one.rev >= since && (one.on === on || lines.some((line) => isAbout(change)(line) && one.on === `line/${line.n}`)));
  const taken = about?.closed && !lines.some((one) => one.on === `line/${about.n}`) ? [[t("you"), t(isGone ? "leftOut" : "kept")] satisfies Pair] : [];
  if (inVain && answer === undefined) return [[byAgent, why ?? t("noReason")], ...mine(inVain), [t("blueprint"), t("notBack"), "is"], ...taken];
  if (why !== undefined) return [[byAgent, why], ...(answer ? mine(answer) : [])];
  if (answer) return mine(answer);
  if (isSeen) return [[byAgent, t("noReason")]];
  return [[byAgent, t("noReason")], ...(about?.closed ? [[t("you"), t(isGone ? "leftOut" : "kept")] satisfies Pair] : [])];
}
const askedAt = (lines: Lines, change: Change) => lines.findLast((line) => !line.closed && isAbout(change)(line));
/** The open lines of the agent about a sentence that they wrote themselves, and that reads differently now. A reason doesn't spare them that. */
const wroteAt = (lines: Lines) => lines.filter((line) => line.by === "agent" && !line.closed && line.rewritten && line.change !== undefined);

/** Where Restore and Revert go: to the agent's line about this change when they took that already, or else to the place. */
function backAt({ lines }: Screen, change: Change): string {
  const line = lines.findLast((line) => isAbout(change)(line) && line.did !== "taken back");
  return line ? `line/${line.n}` : change.on;
}

/** What the agent answered, and what waits for a word of theirs before they can approve. A change without a reason stands under Changes. */
function Waits({ changes }: { changes: Change[] }) {
  const { screen } = useHere();
  const { lines } = screen;
  const asks = changes.map((change) => askedAt(lines, change));
  const waits = lines.filter((line) => line.by === "agent" && !line.closed && !asks.includes(line));
  const theirs = wroteAt(lines);
  // Of what it did, only its last round.
  const round = Math.max(0, ...lines.map((line) => line.handled_rev ?? 0));
  // What isn't back stands under Changes, with what the agent said.
  const isInVain = ({ on, back }: Lines[number]) => back && changes.some((change) => change.on === (lines.find(({ n }) => on === `line/${n}`)?.on ?? on));
  const done = lines.filter((line) => !isInVain(line) && line.handled_rev === round && line.did === "done" && line.how && round > (screen.approved?.rev ?? 0));
  return (
    <>
      {waits.length > 0 && (
        <section className="waits" id="waits">
          <Heading label="needsAnswer" n={waits.length} />
          {waits.map((line) => {
            const mine = lines.find(({ n }) => n === line.answers);
            return (
              <Answers key={line.n} n={line.n} take={theirs.includes(line) ? t("takeIt") : t("allRight")}>
                {mine ? (
                  <>
                    <Name on={mine.on} />
                    <Pairs all={[[t("you"), mine.words], [t("agent"), t("notDone", { how: mine.how ?? line.words })]]} />
                  </>
                ) : (
                  <>
                    {!theirs.includes(line) && <Name on={line.on} />}
                    <p dir="auto" className="text">{line.words}</p>
                    {theirs.includes(line) && <Why line={line.on.replace(/^contract\//, "")} />}
                  </>
                )}
              </Answers>
            );
          })}
        </section>
      )}
      {done.length > 0 && (
        <section className="answered">
          <Heading label="answers" n={done.length} />
          {done.map((line) => (
            <article className="change" key={line.n}>
              <Name on={line.on} />
              <Pairs all={[[t("you"), line.words], [t("agent"), line.how]]} />
            </article>
          ))}
        </section>
      )}
    </>
  );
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
          <Pen name={on} open={t("answer")} label={t("answer")} send={t("send")} args={(words) => ({ on, words })} />
        </div>
      )}
    </article>
  );
}

/** What isn't as it was, in the open. What the agent gave no reason for stands first, and Approve waits for it. */
function Changed({ changes, others }: { changes: Change[]; /** So many places that aren't requirements. */ others: number }) {
  const here = useHere();
  const { screen, news, at } = here;
  const theirs = wroteAt(screen.lines);
  const shown = changes.filter((change) => !theirs.some(({ on }) => on === change.on));
  // What they never approved, and saw or wrote on before the agent took it out.
  const [seen] = useState(() => screen.gone.filter((one) => {
    const on = onOf(one);
    if (changes.some((change) => change.on === on)) return false;
    return news.some((other) => other.on === on) || screen.lines.some((line) => line.by === "owner" && line.on === on) || kept(`draft/${at}/${on}`, isText) !== undefined;
  }));
  const all = [...shown, ...seen.map((one): Change => ({ key: onOf(one), on: onOf(one), isGone: true, isSeen: true, differs: [{ was: goneName(here, one) }] }))];
  if (all.length + others === 0) return null;
  return (
    <section className="changed" aria-label={t("changes")}>
      <Heading label="changes" n={all.length}>
        <small>{t(screen.approved ? "sinceApproval" : "sinceView")}</small>
        {others > 0 && <Press className="link" onClick={() => open("whole")}>{t("otherChanges", { n: others })}</Press>}
      </Heading>
      {inTurn(screen, all).map((change) => <OneChange key={change.on} change={change} />)}
    </section>
  );
}
/** What waits for them first, then what is removed, replaced and new. */
function inTurn({ lines }: Screen, all: Change[]): Change[] {
  const turn = (one: Change) => (askedAt(lines, one) ? 0 : 4) + (one.isGone ? 1 : one.isNew ? 3 : 2);
  return all.toSorted((a, b) => turn(a) - turn(b));
}
function OneChange({ change }: { change: Change }) {
  const { screen, now } = useHere();
  const can = useCan();
  const say = useSay();
  const { on, isGone, isNew } = change;
  const line = askedAt(screen.lines, change);
  const to = line ? `line/${line.n}` : backAt(screen, change);
  const isAnswered = !!line && now.screen.lines.some((one) => one.on === to);
  const isTaken = !!line && !!now.screen.lines.find(({ n }) => n === line.n)?.closed && !isAnswered;
  const goes = useOut((one) => argsOf(one).on === to);
  const take = t(isGone ? "leaveOut" : "keepChange");
  return (
    <article className={line ? "change asks" : "change"} id={`was-${on}`}>
      <Mark is={isMarked(change)} />
      <Differs change={change} />
      <Whys change={change} />
      <div className="row">
        {!isNew && <PutBack to={to} isGone={isGone} isOff={isTaken} />}
        {line && can && <Press className="ghost" aria-pressed={isTaken} isOff={goes || isTaken || isAnswered} onClick={() => say({ on: to, taken: true }, undefined, take)}>{take}</Press>}
        <Press className="link" data-to={on} onClick={() => open(on)}>{t("details")}</Press>
      </div>
    </article>
  );
}
function Whys({ change }: { change: Change }) {
  const all = whysOf(useHere().screen, change);
  return all.length > 0 ? <Pairs all={all} /> : null;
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
  const toLost = (one: Pressed) => {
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
  const notSent = isAsk ? `${t("notSent")}: ${t("change")}` : t("notSent");
  const toIt = unsent !== undefined && !isAsk ? () => toUnsent(unsent) : undefined;
  const missing = setup.filter(({ key }) => not_ready.includes(key));
  const [part] = missing;
  const approved = missing.length > 1 ? t("waitsForMany", { n: missing.length }) : part ? t("waitsFor", { name: part.name ?? part.what }) : t("approved");
  const is = (says: string, more: Partial<ReturnType<typeof useNow>> = {}) => ({ says, mayApprove: false, mayUndo, label: t("approve"), ...more });
  if (stage === "dropped") return is(t("dropped"));
  if (stage === "writing") return is(t("draft"));
  if (stage === "approved" && goes) return is(t("sending"), { label: t("approved") });
  if (stage === "approved") return is(unsent === undefined ? approved : t("approvedNotSent"), { label: t("approved"), jump: toIt });
  if (stage === "done") return is(t("done"), { label: t("approved") });
  if (hasChanged(screen, now.screen)) return is(t("newer"));
  if (mayUndo) return is("", { label: t("approving") });
  if (yes) return is(yes.why ? t("unknownYet") : t("sending"), { label: t("approving") });
  if (goes) return is(t("sending"));
  if (lost) return lost.field === "plan" ? is(`${t("notSaved")}: ${t("change")}`) : is(t("notSaved"), { jump: () => toLost(lost) });
  if (lines.some((line) => line.by === "owner" && !line.closed)) return is(t("waitsAgent"));
  if (open_) return is(t("needsAnswer"), { jump: () => to(document.getElementById(`line-${open_.n}`) ? "waits" : `was-${open_.on}`) });
  if (unsent !== undefined) return is(notSent, { jump: toIt });
  if (!can.includes("approve")) return is(t("mayNot"));
  return is(stopped ? t("stopped") : "", { mayApprove: true });
}

/** Stop stands beside the links. Its place is kept until there is something to stop. */
function Stop({ is = "lk stop" }: { is?: string }) {
  const { now, can, said } = useHere();
  const say = useSay();
  const goes = said.some((one) => !one.why && !isYes(one));
  return <Press className={is} isAway={now.screen.stage !== "approved" || !now.parts.stop || can.length === 0} isOff={goes} onClick={() => say({ on: "plan", stop: true })}>{t("stop")}</Press>;
}

/** It has a place of its own, far from what they press on this plan. */
function Undo({ is, isAway }: { is: string; isAway: boolean }) {
  const { at } = useHere();
  return <Press className={is} isAway={isAway} onClick={() => undo(at)}><span>{t("undo")}</span> <small>{t("seconds")}</small></Press>;
}
function NewOne() {
  const { screen, now, show } = useHere();
  const isElse = hasChanged(screen, now.screen) || now.screen.stage === "approved" || now.screen.stage === "done";
  return <Press className="ghost" isAway={!isElse} onClick={show}>{t("showUpdate")}</Press>;
}

function useAway(): string | undefined {
  const { health } = useBlueprint();
  return health === "away" ? t("away")
    : health !== undefined && !health.store ? t("storeAway") : undefined;
}
/** The bar is behind a popup, so that says it too. */
function useTrouble(): string | undefined {
  const { trouble } = useHere();
  return useAway() ?? trouble;
}

/**
 * What keeps them from approving, or what is so now, and below it Change and Approve. The places in it never change hands. A low window
 * has one more, for the button that stands at the top elsewhere.
 */
function ApprovalBar() {
  const { trouble, at } = useHere();
  const can = useCan();
  const { says, jump, mayApprove, mayUndo, label } = useNow();
  // Whoever goes elsewhere has no Undo there.
  useEffect(() => () => hurry(at), [at]);
  const away = useAway();
  return (
    <footer className="bar yes-bar">
      <div className="box act">
        <div className={jump ? "says beside-it" : "says"} role="status" tabIndex={0} style={mayUndo && !away && !trouble ? { visibility: "hidden" } : undefined}>
          {away && <p className="trouble">{away}</p>}
          {trouble && <p role="alert" className="trouble">{trouble}</p>}
          {says && <p>{says}</p>}
        </div>
        <Undo is="undo" isAway={!mayUndo} />
        <Press className="ghost jump" isAway={!jump} onClick={jump}>{t("show")}</Press>
        <div className="new-here"><NewOne /></div>
        <Press className="ghost ask" isAway={!can} onClick={() => open("ask")}>{t("change")}</Press>
        <Press className="main yes" isOff={!mayApprove || !!away} onClick={() => open("approve")}><Swap all={[t("approve"), t("approving"), t("approved")]} is={label} /></Press>
      </div>
    </footer>
  );
}

/** What is lost for good with the ways that stand now, also one that they just pressed. The window of Approve and each mark have it from here. */
function useHard(): Hard[] | undefined {
  const here = useHere();
  const { sends, standing } = decisionsOf(here);
  return hardOf(here.screen, (d) => sends(d).at(-1) ?? standing(d).stands);
}
/** All of what is lost for good, by when it happens. */
function Lost({ all }: { all: Hard[] | undefined }) {
  if (!all) return <section className="never none"><h3><Icon d={WARNS} />{t("lostUnknown")}</h3></section>;
  if (all.length === 0) return <p className="calm">{t("lostNothing")}</p>;
  return (
    <section className="never">
      <div className="head-of"><h3><Icon d={WARNS} />{t("danger")}</h3><span className="n">{all.length}</span></div>
      {([false, true] as const).map((isFixed) => {
        const these = all.filter(({ later }) => !!later === isFixed);
        return these.length > 0 && (
          <Fragment key={String(isFixed)}>
            <h4>{t(isFixed ? "fixed" : "lost")}</h4>
            {[...new Set(these.map(({ when }) => when))].map((when) => (
              <Fragment key={when ?? ""}>
                <ul>{these.filter((one) => one.when === when).map(({ what, more }, n) => <li key={n}><span dir="auto">{what}</span>{more && <small dir="auto">{more}</small>}</li>)}</ul>
                {when && <p className="when" dir="auto">{when}</p>}
              </Fragment>
            ))}
          </Fragment>
        );
      })}
    </section>
  );
}
/** What they approve with the next press. Here it is only read. */
function BeforeYes({ changes, isDone }: { changes: Change[]; /** Approved. Then it has what comes next. */ isDone: boolean }) {
  const here = useHere();
  const { screen, now } = here;
  const hard = useHard();
  const waits = (planOf(screen).setup ?? []).filter(({ key }) => now.screen.not_ready.includes(key));
  const parts = {
    lost: <Lost all={hard} />,
    changes: changes.length > 0 && (
      <section>
        <div className="head-of"><h3>{t("changes")}</h3><span className="n">{changes.length}</span><small>{t(screen.approved ? "sinceApproval" : "sinceView")}</small></div>
        <ul className="read">
          {inTurn(screen, changes).map((one) => (
            <li key={one.on}>
              <Mark is={isMarked(one)} />
              {one.differs.map(({ of, was, now }, n) => (
                <Fragment key={n}>{of && <span dir="auto">{of}</span>}{was !== undefined && <s dir="auto">{was}</s>}{now !== undefined && <span dir="auto">{now}</span>}</Fragment>
              ))}
            </li>
          ))}
        </ul>
      </section>
    ),
    setup: waits.length > 0 && (
      <section>
        <div className="head-of"><h3>{t("setup")}</h3><span className="n">{waits.length}</span></div>
        <p className="blocks">{t("setupBlocks")}</p>
        <ul className="read">{waits.map((one) => <li key={one.key} dir="auto">{one.name ?? one.what}</li>)}</ul>
      </section>
    ),
  };
  return <div className="before-yes">{(isDone ? (["setup"] as const) : FIRST).map((name) => <Fragment key={name}>{parts[name]}</Fragment>)}</div>;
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
  const all = changed.length > 0 ? Object.fromEntries(changed.map((name) => [name, was[name] ?? t("notThere")])) : { text: news.was };
  return <Part title={t("before")}><Rest of={all} but={[]} /></Part>;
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
    <Part title={t("messages")}>
      {lines.map((line) => <Said key={line.n} line={line} />)}
    </Part>
  );
}
const Said = ({ line }: { line: Lines[number] }) => (
  <Pairs all={[
    [t(line.by === "owner" ? "you" : "agent"), line.words],
    ...(line.by === "owner" && line.how ? [[t("agent"), line.did === "not" ? t("notDone", { how: line.how }) : line.how] satisfies Pair] : []),
    ...(line.by === "owner" && !line.closed ? [[t("agent"), t("waitsAgent"), "quiet"] satisfies Pair] : []),
  ]} />
);
function Typed({ name, children }: { name: string; children: string }) {
  const [draft] = useDraft(name);
  return <span className={draft ? "typed" : undefined}>{children}</span>;
}
const writes = (at: string) => (open: string, field: Writes): Does => ({ typed: kept(`draft/${at}/${field.name}`, isText), name: <Typed name={field.name}>{open}</Typed>, opens: <Field {...field} /> });
const abouts = (at: string) => (on: string) => writes(at)(t("change"), { name: on, label: t("changeField"), send: t("send"), args: (words) => ({ on, words }) });

function usePages(chose: Decision[], changes: Change[], isAsked: boolean): Page[] {
  const here = useHere();
  const { screen, can, now } = here;
  const say = useSay();
  const [write, about] = [writes(here.at), abouts(here.at)];
  const mayWrite = useCan();
  const { mayApprove, mayUndo, says, label } = useNow();
  // They pressed Approve in the window, and it is open since. Whatever stood under their finger is gone then.
  const [isPressed, setPressed] = useState(false);
  if (isPressed && !isAsked) setPressed(false);
  const isGiven = label !== t("approve");
  const away = useAway();
  const plan = planOf(screen);
  const { decisions = [], contract = [], things = [], setup = [], steps = [] } = plan;
  const { shows = [] } = shortOf(screen);
  const pen = (does: Does[]) => (mayWrite ? does : []);
  const isWaiting = screen.stage === "with the owner";
  const holdsHere = Object.entries(screen.holds);
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions", "short"];
  const others = Object.fromEntries(Object.entries(screen.plan).filter(([name]) => !known.includes(name)));
  const thingOf = (key: string) => key.split("/")[0] ?? "";
  const keys = [...new Set(contract.map(({ key }) => thingOf(key)))];
  const name = (key: string) => (key === "project" ? t("project") : (things.find((one) => one.key === key)?.name ?? key));

  const goneHere = (kind: "line" | "decision") => screen.gone.filter((one) => kind in one).map((one) => (
    <Row key={onOf(one)} to={onOf(one)}><Mark is="removed" /><s dir="auto">{goneName(here, one)}</s></Row>
  ));
  const backOf = (on: string) => {
    const change = changes.find((one) => one.on === on && !one.isNew);
    return change && isWaiting ? { change, does: <PutBack to={askedAt(screen.lines, change) ? `line/${askedAt(screen.lines, change)?.n}` : backAt(screen, change)} isGone={change.isGone} isNarrow /> } : undefined;
  };
  const whole: Page = {
    id: "whole",
    // Its room is there from the start, also for a press that failed.
    note: t("wholeNote"),
    title: plan.title ?? t("wholePlan"),
    body: (
      <>
        {plan.about && <Part title={t("about")}><NewsMark on="about" /><Text>{plan.about}</Text><Before on="about" /><Words on="about" /></Part>}
        {(plan.why || plan.today) && (
          <Part title={t("context")}>
            <NewsMark on="why" /><Text>{plan.why}</Text><Before on="why" />
            <NewsMark on="today" /><Text>{plan.today}</Text><Before on="today" />
          </Part>
        )}
        {decisions.length + goneHere("decision").length > 0 && (
          <Part title={t("allDecisions")}>
            {decisions.map((d) => (
              <DecisionRow key={d.key} to={`decisions/${d.key}`} decision={d} />
            ))}
            {goneHere("decision")}
          </Part>
        )}
        {contract.length + goneHere("line").length > 0 && (
          <Part title={t("requirements")}>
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
          <Part title={t("setup")}>
            {setup.map((one) => <Row key={one.key} to={`setup/${one.key}`}><NewsMark on={`setup/${one.key}`} /><span dir="auto">{one.what}</span></Row>)}
          </Part>
        )}
        {(steps.length > 0 || plan.build) && (
          <Part title={t("steps")}>
            <NewsMark on="build" /><Text>{plan.build}</Text><Before on="build" />
            {steps.map((step) => <Row key={step.key} to={`steps/${step.key}`}><NewsMark on={`steps/${step.key}`} /><span dir="auto">{step.title}</span></Row>)}
          </Part>
        )}
        {things.length > 0 && <Part title={t("things")}>{things.map((one) => <div key={one.key} className="one-thing"><h4 dir="auto">{one.name}</h4><OneThingOpen on={one.key} /></div>)}</Part>}
        {holdsHere.length > 0 && <Part title={t("alsoHolds")}>{holdsHere.map(([key, one]) => <Text key={key}>{one.says}</Text>)}</Part>}
        {plan.assumes && plan.assumes.length > 0 && <Part title={t("assumptions")}><NewsMark on="assumes" />{plan.assumes.map((one, n) => <Text key={n}>{one}</Text>)}<Before on="assumes" /></Part>}
        {plan.short && <ShortTexts of={plan.short} />}
        {answers.length > 0 && <Part title={t("messages")}>{answers.map((line) => <Said key={line.n} line={line} />)}</Part>}
        {plan.extensions && <Part title={t("otherSettings")}><Rest of={plan.extensions} but={[]} /></Part>}
        {Object.keys(others).length > 0 && <Part title={t("otherTexts")}><Rest of={others} but={[]} /></Part>}
        {can.includes("approve") && <Part><Row to="drop" className="hot">{t("drop")}</Row></Part>}
      </>
    ),
  };
  const isDropped = now.screen.stage === "dropped";
  const ofDecision = (d: Decision, id: string, up?: string): Page => ({
    id,
    ...(up && { up }),
    title: d.about,
    body: <OneDecision decision={d} at={id} />,
    does: pen([...(d.instead?.length ? [{ name: t("anotherWay"), opens: <Ways decision={d} /> }] : []), about(`decisions/${d.key}`)]),
  });
  return [
    whole,
    ...decisions.map((d) => ofDecision(d, `decisions/${d.key}`, "whole")),
    ...contract.map((line): Page => {
      const on = `contract/${line.key}`;
      const its = backOf(on);
      return {
        id: on,
        up: "whole",
        title: line.says,
        body: <OneRequirement line={line} change={changes.find((one) => one.on === on)} />,
        note: its && t("backNote"),
        first: its?.does,
        does: pen([
          about(on),
          ...(now.parts.rewrite ? [write(t("rewrite"), {
            name: `says ${on}`, label: t("rewriteField"), hint: t("rewriteHint"),
            first: line.says, send: t("rewriteSend"), args: (says) => ({ on, says, saw: markOf(here, on) }),
          })] : []),
        ]),
      };
    }),
    ...screen.gone.map((one): Page => {
      const on = onOf(one);
      const old = oldOf(here, on);
      const change = changes.find((other) => other.on === on);
      return {
        id: on,
        up: "whole",
        title: <s>{goneName(here, one)}</s>,
        body: (
          <>
            <Mark is="removed" />
            {change && <Whys change={change} />}
            {old !== undefined && <Part title={t("before")}>{"line" in one ? <Requirement line={old as Line} /> : <Decided decision={old as Decision} />}</Part>}
            <Words on={on} />
          </>
        ),
        note: isWaiting && t("backNote"),
        first: backOf(on)?.does ?? <PutBack to={on} isGone isNarrow />,
        does: pen([about(on)]),
      };
    }),
    ...setup.map((one): Page => ({
      id: `setup/${one.key}`,
      up: "whole",
      title: one.what,
      body: (
        <>
          {one.how && <Part title={t("how")}><Text>{one.how}</Text></Part>}
          <Rest of={one} but={["key", "what", "how", "name"]} />
          <Before on={`setup/${one.key}`} /><Words on={`setup/${one.key}`} />
        </>
      ),
      note: now.parts.setup ? t("setupNote") : t("setupFree"),
      does: pen([about(`setup/${one.key}`)]),
    })),
    ...steps.map((step): Page => ({
      id: `steps/${step.key}`,
      up: "whole",
      title: step.title,
      body: (
        <>
          {step.inside && <Part title={t("inside")}><Text>{step.inside}</Text></Part>}
          {step.checks && step.checks.length > 0 && <Part title={t("tests")}>{step.checks.map((check, n) => <Fragment key={n}><Pairs all={[[t("test"), check.does], [t("expected"), check.gives]]} /><Rest of={check} but={["does", "gives"]} /></Fragment>)}</Part>}
          {step.depends_on && step.depends_on.length > 0 && <Part title={t("afterSteps")}>{step.depends_on.map((key) => <Text key={key}>{steps.find((one) => one.key === key)?.title ?? key}</Text>)}</Part>}
          {step.files && step.files.length > 0 && <Part title={t("files")}><p className="files">{step.files.join("\n")}</p></Part>}
          <Rest of={step} but={["key", "title", "depends_on", "files", "inside", "checks"]} />
          <Before on={`steps/${step.key}`} /><Words on={`steps/${step.key}`} />
        </>
      ),
      does: pen([about(`steps/${step.key}`)]),
    })),
    {
      id: "drop",
      up: "whole",
      title: t("drop"),
      body: <p>{t("dropText")}</p>,
      does: [{ name: t("dropSure"), is: "ghost hot", isOff: isDropped, isPressed: isDropped, onClick: () => say("drop") }],
    },
    ...chose.map((d) => ofDecision(d, `chose/${d.key}`)),
    { id: "examples", title: t("examplesTitle"), body: shows.map((one, n) => <div className="part" key={n}><Shown {...one} /></div>) },
    {
      id: "ask",
      title: t("change"),
      note: <></>,
      body: <><p className="beside">{t("changeNote")}</p><Words on="plan" /><Field name="plan" label={t("changeField")} send={t("send")} args={(words) => ({ on: "plan", words })} /></>,
    },
    {
      id: "approve",
      isSure: true,
      title: isGiven ? label : t("approveTitle"),
      body: <BeforeYes changes={changes} isDone={label === t("approved")} />,
      note: label !== t("approved") && says,
      turn: `${isPressed} ${label}`,
      // Undo and Stop have places of their own, where only text stood.
      // They are there from the start, so that each time they stand at the same place.
      top: (
        <div className="after-yes" hidden={!isGiven}>
          <Stop is="ghost" />
          <Undo is="ghost" isAway={!mayUndo} />
        </div>
      ),
      does: [
        { name: t("cancel"), isAway: isPressed || isGiven, onClick: () => back(1) },
        {
          name: t("approve"), is: "main", isAway: isGiven || (isPressed && !mayApprove), isOff: !mayApprove || !!away,
          onClick: () => {
            say("approve");
            setPressed(true);
          },
        },
      ],
    },
  ];
}

/** The texts that the first screen is made of, where all of the plan stands. */
function ShortTexts({ of: { gets, shows = [], limit, lost, was = [], ...others } }: { of: NonNullable<ReturnType<typeof planOf>["short"]> }) {
  const { contract = [] } = planOf(useHere().screen);
  return (
    <Part title={t("shortTexts")}>
      <NewsMark on="short" />
      <Pairs all={[
        ...(gets ? [[t("summary"), gets] satisfies Pair] : []),
        ...shows.flatMap(({ of, now, then }): Pair[] => [...(of ? [["", of, "quiet"] satisfies Pair] : []), [t("before"), now], [t("after"), then]]),
        ...(limit ? [[t("limit"), limit] satisfies Pair] : []),
        ...(lost ?? []).map(({ what, when, more, later }): Pair => [t(later ? "fixed" : "lost"), [what, when, more].filter(Boolean).join(". ")]),
        ...was.map(({ line, name, why }): Pair => [name ?? contract.find(({ key }) => key === line)?.says ?? line, why]),
      ]} />
      <Rest of={others} but={[]} />
      {[...shows, ...(lost ?? []), ...was].map((one, n) => <Rest key={n} of={one} but={["of", "now", "then", "what", "when", "more", "later", "line", "name", "why"]} />)}
      <Before on="short" />
    </Part>
  );
}

function OneThingOpen({ on }: { on: string }) {
  const thing = planOf(useHere().screen).things?.find(({ key }) => key === on);
  return thing ? <OneThing thing={thing} isOpen /> : null;
}

/** What stands, whose it is, and apart from that what became of the last press. All that may come has its room from the start. */
function DecisionRow({ decision, to, isShort }: { decision: Decision; to: string; /** By its name, when the agent gave it one. */ isShort?: boolean }) {
  const { standing, sends, fails, looked } = decisionsOf(useHere());
  const { known, took, stands, isTheirs } = standing(decision);
  // What the agent does with its own way is told in the bar, and the text that they read here stays.
  const text = isTheirs ? (stands ?? t(took === undefined ? "changedHere" : "tookElse")) : decision.decided;
  const ways: { says: string; name?: string }[] = [{ says: decision.decided, ...(decision.name && { name: decision.name }) }, ...(decision.instead ?? [])];
  const named = (way: string) => (isShort ? ways.find(({ says }) => says === way)?.name : undefined) ?? way;
  const mine = took !== undefined && text === took ? t("yourChoice") : undefined;
  const whose = mine ?? (looked(decision) ? undefined : t("notReviewed"));
  const loses = !!useHard()?.some(({ by }) => by?.includes(decision.key));
  const mayLose = ways.some(({ says }) => lostWith(decision, says).length > 0);
  const press = sends(decision).length > 0 ? t("sending") : fails(decision) !== undefined ? t("notSaved") : undefined;
  return (
    <Row to={to}>
      {!isShort && <NewsMark on={`decisions/${decision.key}`} />}
      {!(isShort && decision.name) && <small dir="auto">{decision.about}</small>}
      <b><Swap all={[...known, t("tookElse"), t("changedHere")].map(named)} is={named(text)} /></b>
      <span className="marks">
        {mayLose && <span style={loses ? undefined : { visibility: "hidden" }}><Danger /></span>}
        {isShort ? <Swap className="mark" all={[t("yourChoice"), t("notReviewed"), t("sending"), t("notSaved")]} is={press ?? whose} /> : (
          <>
            <Swap className="mark" all={[t("yourChoice")]} is={mine} />
            <Swap className="mark" all={[t("sending"), t("notSaved")]} is={press} />
          </>
        )}
      </span>
    </Row>
  );
}

function LineRow({ line }: { line: Line }) {
  const { screen } = useHere();
  const on = `contract/${line.key}`;
  const today = screen.today[line.key];
  const was = (useNews(on)?.was as Line | undefined)?.says;
  const { setting } = line;
  const isMine = screen.wrote[line.key]?.says === line.says;
  return (
    <Row to={on}>
      <NewsMark on={on} />
      {was !== undefined && was !== line.says && <s dir="auto">{was}</s>}
      <span dir="auto" className="text">{line.ends ? <s>{line.says}</s> : line.says}</span>
      {(line.ends || isMine) && <span className="marks">{line.ends && <span className="mark danger">{t("ends")}</span>}{isMine && <span className="mark mine">{t("yourWords")}</span>}</span>}
      {setting && (
        <span className="setting">
          <code>{setting.name}</code> {setting.type}
          {setting.secret ? `. ${t("secret")}` : setting.default !== undefined && <>. {t("default")} <code>{setting.default}</code></>}
        </span>
      )}
      {today && today.says !== line.says && <span className="quiet text" dir="auto">{t("holdsToday", { says: today.says })}</span>}
    </Row>
  );
}

/** One that was replaced shows both, and its old example only under Before. */
function OneRequirement({ line, change }: { line: Line; change: Change | undefined }) {
  const { news, screen } = useHere();
  const on = `contract/${line.key}`;
  const old = change && !change.isNew ? ((places(screen.approved?.plan ?? {})[on] ?? news.find((one) => one.on === on)?.was) as Line | undefined) : undefined;
  return (
    <>
      {change && <Mark is={isMarked(change)} />}
      {change && !change.isNew && <Differs change={change} />}
      {change && <Whys change={change} />}
      <Requirement line={line} />
      {old && <Part title={t("before")}><Requirement line={old} /></Part>}
      {!change && <Before on={on} />}
      <Words on={on} />
    </>
  );
}
function Requirement({ line }: { line: Line }) {
  const { steps } = planOf(useHere().screen);
  return (
    <>
      <Pairs all={[
        ...(line.check ? [[t("test"), line.check.does] satisfies Pair, [t("expected"), line.check.gives] satisfies Pair] : []),
        ...(line.no_check ? [[t("noTest"), line.no_check] satisfies Pair] : []),
        ...(line.detail ? [[t("reliesOn"), line.detail] satisfies Pair] : []),
        ...(line.step ? [[t("step"), steps?.find((one) => one.key === line.step)?.title ?? line.step] satisfies Pair] : []),
      ]} />
      {line.check && <Rest of={line.check} but={["does", "gives"]} />}
      {line.setting && <Rest of={line.setting} but={["secret"]} />}
      <Rest of={line} but={["key", "says", "detail", "already", "ends", "step", "check", "no_check", "setting"]} />
    </>
  );
}

/** What a way gives, what it costs, and what is lost with it. */
const ForAndAgainst = ({ of: { good, bad, lost } }: { of: { good?: string; bad?: string; lost?: string } }) => (
  <>
    {(good || bad) && <Pairs all={[...(good ? [[t("good"), good] satisfies Pair] : []), ...(bad ? [[t("bad"), bad] satisfies Pair] : [])]} />}
    {lost && <div className="lost"><Danger /><p dir="auto">{lost}</p></div>}
  </>
);
/** What the agent chose, and against what. */
function Decided({ decision }: { decision: Decision }) {
  return (
    <>
      {decision.lasting && !decision.lost && <Danger />}
      {decision.story && <Text>{decision.story}</Text>}
      {decision.today && <Text>{decision.today}</Text>}
      <Part title={t("decided")}><p dir="auto"><b>{decision.decided}</b></p><Text>{decision.why}</Text><ForAndAgainst of={decision} /></Part>
      {decision.instead?.map((way) => (
        <Part key={way.says} title={t("anotherWay")}>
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
      <NewsMark on={on} />
      <Decided decision={decision} />
      {(lines.length > 0 || lost.length > 0) && (
        <Part title={t("inPlan")}>{lines.map((line) => <Text key={line.key}>{line.says}</Text>)}{lost.map((key) => <p key={key}><code>{key}</code> {t("lineMissing")}</p>)}</Part>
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
  const [STAYS, MINE, CHANGED, GOES, NOT_SAVED] = [t("agentsStands"), t("yoursStands"), t("changedHere"), t("wayGoes"), t("wayFails")];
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
          {way.lost && <span className="lost"><Danger /><span dir="auto">{way.lost}</span></span>}
        </Press>
      ))}
      <p className="quiet" role="status">
        <Swap all={[STAYS, MINE, CHANGED]} is={took !== undefined ? MINE : stands === decision.decided ? STAYS : CHANGED} />{" "}
        <Swap all={[GOES, NOT_SAVED]} is={going !== undefined ? GOES : failed !== undefined ? NOT_SAVED : undefined} />
      </p>
    </div>
  );
}
