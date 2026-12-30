// A plan that waits for a yes: what it changes, what only the owner can do, what the agent decided, and what changed since. The rest opens
// in a popup, one subject at a time. Approve opens a window with what is lost for good, and one more press there approves. Then the
// progress stands on top.
import type { Screen } from "blueprint-sdk";
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { fields, headOf, kindOf, type News, places } from "./compare.ts";
import { useBlueprint } from "./blueprint.ts";
import { OneThing, Unsent } from "./contract.tsx";
import { decisionsOf } from "./decision.tsx";
import { afterColon, allChanges, placeOf as reasonOn, together, type Change, type Hard, hardOf, lostWith, nameOf, reasonsOf, shortOf, standOf } from "./facts.ts";
import { type Decision, Field, type Here, isAccepted, type Line, link, markOf, Pen, planOf, Rest, Swap, Text, unsaved, useCan, useDraft, useHere, useNews, useOut, useSay, type Writes } from "./here.tsx";
import { aboutPages, Head } from "./head.tsx";
import { IdRow } from "./id.tsx";
import { isText, kept, names, version, watch } from "./kept.ts";
import { argsOf, hurry, isBefore, isInDoubt, isLost, isWaiting as isWaitingNow, isYes, leave, type Said } from "./said.ts";
import { Undo } from "./undo.tsx";
import { hasChanged } from "./saw.ts";
import { back, Comes, CROSS, Danger, type Does, Go, Icon, onceCalm, open, type Page, Pop, rest, Row, Unfold, WARNS } from "./pop.tsx";
import { Progress, Stopped } from "./progress.tsx";
import { Removed, Rule, Says, Stand } from "./rule.tsx";
import { Press } from "./shell.tsx";
import { Unsaved } from "./unsaved.tsx";
import { SHORT } from "./short.tsx";
import { type Label, t } from "./texts.ts";

/** So many losses stand in the window of Approve before "Show all". */
const FEW = 3;

const MARKS = { new: "M12 5v14M5 12h14", replaced: "M5 8h13l-3.5-3.5M19 16H6l3.5 3.5", removed: CROSS } as const;
/** What became of a line. */
const Mark = ({ is, on }: { is: keyof typeof MARKS; /** The place that isn't as they last saw it. */ on?: string | undefined }) => <span className={`mark ${is}`} data-on={on}><Icon d={MARKS[is]} />{t(is)}</span>;
/** The places that stand on the card of another one, such as a step below its requirement. Both count as one, so only the first has the mark that counts. */
const besides = ({ screen, news }: Here) => new Set(together(allChanges(screen, news), news).flatMap((some) => some.slice(1).map(({ on }) => on)));
/** Of a place that is new, or not as it was. What is gone stands by itself. */
function NewsMark({ on }: { on: string }) {
  const here = useHere();
  const news = useNews(on);
  return news?.now !== undefined ? <Mark is={news.was === undefined ? "new" : "replaced"} on={besides(here).has(on) ? undefined : on} /> : null;
}
/** They haven't approved yet that it ends. */
const isEnding = ({ isGone, isEnds }: Change) => isGone && !!isEnds;
/** A requirement goes by the same changes as its card, so the whole plan and the screen tell the same. */
function LineMark({ on }: { on: string }) {
  const here = useHere();
  const change = allChanges(here.screen, here.news).find((one) => one.on === on);
  if (!change) return <NewsMark on={on} />;
  const its = besides(here).has(on) ? undefined : on;
  return isEnding(change) ? <Removed line={change.key} on={its} /> : <Mark is={isMarked(change)} on={its} />;
}
/** The headings that the whole plan has for these. */
const PARTS: Record<string, Label> = { title: "title", about: "aboutPart", why: "context", today: "context", assumes: "assumptions", build: "steps", short: "shortTexts" };
const partOf = (on: string): string => (PARTS[on] ? t(PARTS[on]) : on.startsWith("contract/") ? t("requirement") : (kindOf(on) ?? headOf(on, undefined)));
/** The places that aren't as they were and have their mark on top of the whole plan: what is gone, and what has no part of its own below. */
function onTopOf({ news, screen }: Here): News[] {
  const marked = /^(decisions|contract|things|setup|steps)\/|^(about|why|today|assumes|build|short)$/;
  return news.filter(({ on, now }) => (now === undefined ? !goneAt(screen, on) : !marked.test(on)));
}
function OtherNews() {
  const here = useHere();
  return onTopOf(here).map(({ on, was, now }) => {
    const isWords = typeof (now ?? was) === "string";
    return (
      <Part key={on}>
        <Mark is={now === undefined ? "removed" : was === undefined ? "new" : "replaced"} on={besides(here).has(on) ? undefined : on} />
        <p className="quiet">{partOf(on)}</p>
        {isWords ? (
          <>
            {was !== undefined && <p className="text" dir="auto"><s>{was as string}</s></p>}
            {now !== undefined && <Text>{now}</Text>}
          </>
        ) : now === undefined ? <p className="text" dir="auto"><s>{headOf(on, was)}</s></p> : <Before on={on} />}
      </Part>
    );
  });
}
/** To the first of the marks further down. */
function MoreBelow({ all }: { all: number }) {
  const here = useHere();
  const top = onTopOf(here).filter(({ on }) => !besides(here).has(on)).length;
  if (all <= top) return null;
  const goes = (from: Element) => {
    const mark = from.closest(".in")?.querySelectorAll<HTMLElement>(".mark[data-on]")[top];
    if (!mark) return;
    // The keyboard goes on from there too.
    const row = mark.closest("button");
    if (!row) mark.tabIndex = -1;
    (row ?? mark).focus({ preventScroll: true });
    mark.scrollIntoView({ block: "center" });
  };
  return <Press className="link" onClick={(e) => goes(e.currentTarget)}>{t(top > 0 ? "moreBelow" : "allBelow", { n: all - top })}</Press>;
}
/** What changed and has no card, by its name and in the order of the whole plan, which has all of it. */
function Others({ all, changes }: { all: string[]; /** One of these is told as its card would. */ changes: Change[] }) {
  const here = useHere();
  const { news, screen } = here;
  const top = onTopOf(here).map(({ on }) => on);
  return (
    <ul className="read">
      {all.toSorted((a, b) => Number(top.includes(b)) - Number(top.includes(a))).map((on) => {
        const change = changes.find((one) => one.on === on);
        if (change) return <li key={on}><OneLess of={change} label={partOf(on)} /></li>;
        const { was, now } = news.find((one) => one.on === on) ?? { was: places(screen.approved?.plan ?? {})[on], now: places(screen.plan)[on] };
        const of = on.startsWith("decisions/") ? (now ?? was) as Decision : undefined;
        const says = (value: unknown) => (typeof value === "string" ? value : value === undefined || headOf(on, value) === headOf(on, undefined) ? undefined : headOf(on, value));
        const [old, is] = [says(was), says(now)];
        return (
          <li key={on}>
            <Mark is={now === undefined ? "removed" : was === undefined ? "new" : "replaced"} />
            <span className="quiet" dir="auto">{of?.about ?? partOf(on)}</span>
            {old !== undefined && old !== is && <s dir="auto">{old}</s>}
            {is !== undefined && (on.startsWith("contract/") ? <Rule line={now as Line} /> : <span dir="auto">{is}</span>)}
          </li>
        );
      })}
    </ul>
  );
}
const othersOf = (n: number) => (n === 1 ? t("otherOne") : t("otherMany", { n }));
const Heading = ({ label, n, children }: { label: Label; n?: number; children?: ReactNode }) => (
  <div className="head-of"><h2>{t(label)}</h2>{n !== undefined && <span className="n">{n}</span>}{children}</div>
);
/** Names and what stands beside them. */
type Pair = [label: string, says: ReactNode, is?: string];
const Pairs = ({ all }: { all: Pair[] }) => (
  <dl className="pairs">{all.map(([label, says, is], n) => <div key={n}><dt>{label}</dt><dd dir="auto" className={is}>{says}</dd></div>)}</dl>
);

type Gone = Screen["gone"][number];
const onOf = (one: Gone) => ("decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`);
const goneAt = ({ gone }: Screen, on: string) => gone.find((one) => onOf(one) === on);
/** What stood there, when they saw or approved it. Blueprint itself keeps only one sentence of what is gone. */
const oldOf = ({ news, screen }: Here, on: string) => (news.find((one) => one.on === on)?.was ?? places(screen.approved?.plan ?? {})[on]) as unknown;
/** The plan would have ended it and leaves it out now, so it holds on. */
const hasStayed = (here: Here, on: string) => on.startsWith("contract/") && standOf({ was: oldOf(here, on) as Line | undefined }) === "stays";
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

type Is = "given" | "stopped" | "asks";
/**
 * Which page stands there: with the progress after the yes, with "Stopped", or the one that asks. It doesn't change during a press,
 * nor while the keyboard is in the progress, unless they ended it there themselves. Whoever saw the progress is brought to the top, and
 * whoever reads further down stays at what they read.
 */
function useTurn(wants: Is): [Is, () => void] {
  const { mayUndo } = useNow();
  const { said } = useHere();
  const [is, setIs] = useState(wants);
  const isEnded = useRef(false);
  // The Stop didn't arrive, so nothing ended.
  if (said.some((one) => isLost(one) && argsOf(one).stop)) isEnded.current = false;
  const from = useRef<{ one: Element; top: number } | "top">(undefined);
  useLayoutEffect(() => {
    if (wants === is) return;
    const turn = () => {
      const card = document.querySelector(".progress");
      const box = card?.getBoundingClientRect();
      const one = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find((at) => at.closest(".approval") && !at.closest(".progress"));
      from.current = mayUndo || (box && box.bottom > 0 && box.top < innerHeight) || !one ? "top" : { one, top: one.getBoundingClientRect().top };
      isEnded.current = false;
      // After their yes Undo is there, and it counts at once: nothing that changes something lies where they pressed Approve.
      if (wants !== "given" && from.current === "top") rest();
      setIs(wants);
    };
    return onceCalm(".progress", turn, () => isEnded.current);
  }, [wants, is, mayUndo]);
  useLayoutEffect(() => {
    const was = from.current;
    from.current = undefined;
    if (!was) return;
    if (was !== "top") {
      if (was.one.isConnected) scrollBy(0, was.one.getBoundingClientRect().top - was.top);
      return;
    }
    scrollTo(0, 0);
    document.querySelector<HTMLElement>(".plan-title")?.focus({ preventScroll: true });
  }, [is]);
  return [is, () => void (isEnded.current = true)];
}

/** All that isn't as it was, each place once. The screen, the window of Approve and the whole plan have it from here. */
type Changes = { changes: Change[]; /** Those with a card on the screen, by card. */ cards: Change[][]; /** The places without one. */ others: string[]; all: Set<string> };
function useChanges(): Changes {
  const here = useHere();
  const { screen, news, at } = here;
  const changes = allChanges(screen, news);
  // What became of a sentence of their own stands above with its own words, until they took or answered it.
  const theirs = wroteAt(screen.lines);
  const shown = changes.filter((change) => !theirs.some(({ on }) => on === change.on));
  // What they never approved, and saw or wrote on before the agent took it out.
  const [seen] = useState(() => screen.gone.filter((one) => {
    const on = onOf(one);
    if (changes.some((change) => change.on === on) || hasStayed(here, on)) return false;
    return news.some((other) => other.on === on) || screen.lines.some((line) => line.by === "owner" && line.on === on) || kept(`draft/${at}/${on}`, isText) !== undefined;
  }));
  const cards = together([...shown, ...seen.map((one): Change => ({ key: onOf(one), on: onOf(one), isGone: true, isSeen: true, differs: [{ was: goneName(here, one) }] }))], news);
  const all = new Set([...changes, ...cards.flat(), ...news].map(({ on }) => on));
  return { changes, cards, others: [...all].filter((on) => !cards.flat().some((one) => one.on === on)), all };
}

export function Approval({ path }: { path: string[] }) {
  const here = useHere();
  const { screen, project, plan, at, now } = here;
  const { title } = planOf(screen);
  const { gets, shows = [] } = shortOf(screen);
  const changed = useChanges();
  // All of them, also those that they looked at: this is the plan, and not what is left to look at.
  const { led, small } = decisionsOf(here);
  const chose = [...led, ...small];
  const pages = usePages(chose, changed, path.at(-1));
  const { label } = useNow();
  const isGiven = label !== t("approve");
  const isAsked = path[0] === "approve";
  // Also when they approved in another tab. There is nothing left to ask.
  useEffect(() => {
    if (isAsked && isGiven) back(path.length);
  }, [isAsked, isGiven, path.length]);
  const [is, end] = useTurn(isGiven && !isAsked ? "given" : now.screen.stopped ? "stopped" : "asks");
  // An address may name a page that this plan doesn't have any more.
  const isThere = path.every((id) => pages.some((page) => page.id === id));
  useEffect(() => {
    if (!isThere) location.replace(link(project, plan, "plan"));
  }, [isThere, project, plan]);
  // They opened this version, and the bar tells of a yes for the one before.
  useEffect(() => () => leave(at, (one) => isYes(one) && isBefore(one, screen)), [at, screen]);
  const { approved } = screen;
  const isChanged = !!approved || changed.cards.flat().some(isEnding);
  const overview = (
    <div className="over">
      <div className="side">
        <Summary shows={shows} />
        {is !== "given" && <Setup />}
      </div>
      <Chose all={chose} />
    </div>
  );
  return (
    <>
      <Head title={gets ?? title ?? plan} />
      <main className="approval" data-is={is}>
        {is === "given" && <Progress onEnd={end} />}
        {is === "stopped" && <Stopped />}
        <Waits changes={changed.changes} />
        <Unsent title={t("notSent")} />
        {/* Whoever approved it before looks for what is otherwise now. A rule that ends stands on top the first time too. */}
        {!isChanged && overview}
        {is !== "given" && <Changed all={changed.cards} others={changed.others.length} />}
        {isChanged && overview}
      </main>
      <ApprovalBar />
      <Pop pages={pages} path={isThere ? path : []} told={useTold(path)} />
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
  const known = lostBefore(screen);
  const [show] = shows;
  if (!show && alone.length === 0) return null;
  return (
    <section className="card">
      <Heading label="summary" />
      {show && <Shown {...show} />}
      {shows.length > 1 && <Row to="examples">{t("examples", { n: shows.length })}</Row>}
      {alone.length > 0 && <ul className="alone">{alone.map((one, n) => <li key={n}><span dir="auto">{one.what}</span> <span className="marks"><Danger />{known && !known.has(one.what) && <NewLoss />}</span></li>)}</ul>}
    </section>
  );
}

/** What only they can do. They mark it here, before or after their yes. */
function Setup() {
  const { screen, now } = useHere();
  const { setup = [] } = planOf(screen);
  if (setup.length === 0) return null;
  return (
    <section className="card">
      <Heading label="setup" n={setup.length} />
      {now.parts.setup && <p className="blocks" style={now.screen.not_ready.length === 0 ? { visibility: "hidden" } : undefined}>{t("setupBlocks")}</p>}
      <SetupRows hasMarks />
    </section>
  );
}
/** What they have to do now is new since their yes, or not what it was. */
function SetupMark({ on }: { on: string }) {
  const news = useNews(on);
  return useHere().screen.approved && news?.now !== undefined ? <Mark is={news.was === undefined ? "new" : "replaced"} /> : null;
}
/** `hasMarks`: on the plan, what is new to them. Their yes covers it, and the mark leaves its room behind, so nothing moves. */
export function SetupRows({ hasMarks = false }: { hasMarks?: boolean }) {
  const { screen, now } = useHere();
  const can = useCan();
  const say = useSay();
  const isGiven = useNow().label !== t("approve");
  return planOf(screen).setup?.map((one) => {
    const on = `setup/${one.key}`;
    const saw = screen.marks[on] ?? "";
    const isReady = now.screen.ready[one.key]?.saw === saw;
    const name = one.name ?? one.what;
    return (
      <div className="part-of" key={one.key} id={on}>
        <label><input type="checkbox" aria-label={t("setupDone", { name })} checked={isReady} disabled={!can || !now.parts.setup} onChange={() => say({ on, ready: !isReady, saw })} /></label>
        <Row to={on}>{hasMarks && <span className="its-mark" style={isGiven ? { visibility: "hidden" } : undefined}><SetupMark on={on} /></span>}<span dir="auto">{name}</span></Row>
      </div>
    );
  });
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
      {limit && <Pairs all={[[t("forNow"), limit]]} />}
    </section>
  );
}

/** How a requirement was, and how it is now. One that is gone or new has only one text. */
function Differs({ change: { differs, isGone, isNew } }: { change: Change }) {
  return differs.map(({ of, was, now, isEnded }, n) => (
    <Fragment key={n}>
      {of && <p className={was === undefined && now === undefined ? "text" : "quiet"} dir="auto">{isEnded ? <s>{of}</s> : of}</p>}
      {isNew ? <p className="text" dir="auto">{now}</p>
        : isGone ? <p className="text" dir="auto"><s>{was}</s></p>
        : (was !== undefined || now !== undefined) && <Pairs all={[[t("before"), was === undefined ? t("notThere") : <s>{was}</s>], [t("after"), isEnded && now !== undefined ? <s>{now}</s> : now ?? t("notThere"), "is"]]} />}
    </Fragment>
  ));
}
/** What became of it, and what it says of itself. */
function Marks({ of }: { of: Change }) {
  return (
    <span className="marks">
      {!(of.isAlready && of.isFree) && !isEnding(of) && <Mark is={isMarked(of)} />}
      {of.isAlready && <span className="mark">{t("already")}</span>}
      {of.isEnds && <Removed line={of.key} />}
      {of.isMine && <span className="mark mine">{t("yourWords")}</span>}
    </span>
  );
}
const isMarked = ({ isNew, isGone }: Change) => (isNew ? "new" : isGone ? "removed" : "replaced");
/** Whether they ask for what stood there. A line about a decision from before `back` has only the words. */
const isBack = ({ on, words, back }: { on?: string | undefined; words?: string | undefined; back?: boolean | undefined }) => back === true || (!!on?.startsWith("decisions/") && words === t("restoreWords"));
/** Whether they asked for what stood at `to`, and whether that is on its way. */
function asksBack({ now, said }: Here, to: string) {
  const isMine = (one: Parameters<typeof isBack>[0]) => one.on === to && isBack(one);
  return { has: now.screen.lines.some((line) => line.by === "owner" && !line.closed && isMine(line)), goes: said.some((one) => !one.why && isMine(argsOf(one))) };
}
/** The button that asks for what stood there. `to` is where the words go. */
function useBack(to: string, isGone: boolean, isNarrow: boolean): Does {
  const here = useHere();
  const say = useSay(true);
  const { has, goes } = asksBack(here, to);
  const does = t(isGone ? "restore" : "revert");
  const asked = isNarrow ? t("sent") : t(isGone ? "restoreAsked" : "revertAsked");
  return {
    name: <Swap all={[does, t("sending"), asked]} is={has ? asked : goes ? t("sending") : does} />,
    isOff: has || goes,
    isPressed: has || goes,
    onClick: () => say({ on: to, words: isGone ? t("restoreWords") : t("revertWords"), back: true }),
  };
}
function PutBack({ to, isGone, isOff, isNarrow = false }: { to: string; isGone: boolean; isOff?: boolean; /** Beside two others in a window. */ isNarrow?: boolean }) {
  const does = useBack(to, isGone, isNarrow);
  const isOpen = useWaiting();
  // After their yes it is off, and it goes with the whole screen. By itself it would move what stands below it.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen && !wasOpen) setWasOpen(true);
  if (!useCan() || !wasOpen) return null;
  return <Press className="ghost" aria-pressed={does.isPressed} isOff={!isOpen || (isOff ?? false) || (does.isOff ?? false)} onClick={does.onClick}>{does.name}</Press>;
}

/** The Undo of Restore, Revert and Accept at a place. */
const isAt = (to: string) => (one: Said) => argsOf(one).on === to && (isBack(argsOf(one)) || !!argsOf(one).taken);
const undoAt = (said: Said[], to: string) => ({ is: <Undo fits={isAt(to)} />, isThere: said.some((one) => isWaitingNow(one) && isAt(to)(one)) });

type Lines = Screen["lines"];
/** A line of the agent about a change of what they approved: without a reason, or they want it back and it isn't. */
const isAbout = ({ on }: Change) => (line: Lines[number]) => line.change !== undefined && !line.rewritten && line.on === on;
/** What stands at a place, by its own words: also one that is gone. An answer of theirs is about the place of the line that it answers. */
export function nameAt(here: Here, on: string): string | undefined {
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
/** Whether it waits for their yes now. After it nothing is there to answer, and after Stop it is again. */
function useWaiting(): boolean {
  const { screen, now } = useHere();
  const { label } = useNow();
  // While the agent writes the next one, this one is still what they look at, so nothing goes from beside their finger.
  const { stage } = now.screen;
  return (stage === "with the owner" || (stage === "writing" && screen.stage === "with the owner")) && label === t("approve");
}
/** The agent said that it is back, and it isn't. */
function inVainAt({ lines, approved }: Screen, change: Change): Lines[number] | undefined {
  if (change.isNew) return undefined;
  return lines.findLast((one) => one.by === "owner" && one.back && one.did === "done" && one.rev >= (approved?.rev ?? 0) && (one.on === change.on || lines.some((line) => isAbout(change)(line) && one.on === `line/${line.n}`)));
}
/**
 * Why it is otherwise, and what they said to that. That they left it out or kept it is said only when they had a line about it since
 * they approved, and took it. Nobody may have told them: a plan can wait from before Blueprint wrote such lines. "You" stands here
 * only with words or a press of theirs on this very place.
 * `isOpen`: in the details, with all that was said.
 */
function whysOf(screen: Screen, change: Change, isOpen: boolean): Pair[] {
  const { lines, approved } = screen;
  const { on, why, isGone, isNew, isSeen, isExample } = change;
  if (change.isMine) {
    const [now, wrote] = [planOf(screen).contract?.find(({ key }) => key === change.key)?.says, screen.wrote[change.key]?.says];
    if (isNew || wrote === undefined || now === wrote) return [];
    const isTaken = lines.some((line) => line.by === "agent" && line.closed && line.rewritten && line.on === on);
    return [[t("changedByYou"), `“${wrote}”`], [isGone ? t("removedByAgent") : t("changedByAgent"), why ?? t("noReason")], ...(isTaken ? [[t("you"), t("accepted")] satisfies Pair] : [])];
  }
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
  const inVain = inVainAt(screen, change);
  const taken = about?.closed && !lines.some((one) => one.on === `line/${about.n}`) ? [[t("you"), t("accepted")] satisfies Pair] : [];
  if (inVain && answer === undefined) return [[byAgent, why ?? t("noReason")], ...(isOpen ? mine(inVain) : []), ...taken];
  if (why !== undefined) return [[byAgent, why], ...(answer && (isOpen || !isBack(answer) || answer.closed) ? mine(answer) : [])];
  // On the card its button says that already.
  if (answer) return !isOpen && isBack(answer) && !answer.closed ? [[byAgent, t("noReason")]] : mine(answer);
  if (isExample) return [];
  if (isSeen || change.isStep) return [[byAgent, t("noReason")]];
  return [[byAgent, t("noReason")], ...(about?.closed ? [[t("you"), t("accepted")] satisfies Pair] : [])];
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
  const here = useHere();
  const { now, said } = here;
  const can = useCan();
  const say = useSay(true);
  const on = `line/${n}`;
  const goes = useOut((one) => argsOf(one).on === on);
  const isClosed = !!now.screen.lines.find((one) => one.n === n)?.closed;
  return (
    <article className="change" id={`line-${n}`}>
      {children}
      {can && (
        <div className="row">
          <Press className="ghost" aria-pressed={isAccepted(here, n)} isOff={goes || isClosed} onClick={() => say({ on, taken: true }, undefined, take)}>{take}</Press>
          <Pen name={on} open={t("answer")} label={t("answer")} send={t("send")} args={(words) => ({ on, words })} undo={undoAt(said, on)} />
        </div>
      )}
    </article>
  );
}

/** What isn't as it was, in the open. What the agent gave no reason for stands first, and Approve waits for it. */
function Changed({ all, others }: { all: Change[][]; /** So many places that have no card. */ others: number }) {
  const { screen } = useHere();
  // A press answers one, and it keeps its place. In a new order they come only when the page is opened anew.
  const [turn] = useState(() => inTurn(screen, all).map(([one]) => one?.on));
  const placeIn = ([one]: Change[]) => (turn.includes(one?.on) ? turn.indexOf(one?.on) : turn.length);
  if (all.length + others === 0) return null;
  return (
    <section className="changed" aria-label={t("changes")}>
      <Heading label="changes" n={all.length}>
        {/* What ends is a change of what holds, also in a plan that they see for the first time. */}
        {(screen.approved || !all.flat().some(isEnding)) && <small>{t(screen.approved ? "sinceApproval" : "sinceView")}</small>}
        {others > 0 && <Press className="link" onClick={() => open("whole")}>{othersOf(others)}</Press>}
      </Heading>
      {all.toSorted((a, b) => placeIn(a) - placeIn(b)).map((some) => (
        <article key={some[0]?.on} className={some.length > 1 ? "change together" : "change"}>{some.map((change) => <OneChange key={change.on} change={change} />)}</article>
      ))}
    </section>
  );
}
/** What waits for them first, then what is removed, replaced and new. */
function inTurn({ lines }: Screen, all: Change[][]): Change[][] {
  const turn = (some: Change[]) => Math.min(...some.map((one) => (askedAt(lines, one) ? 0 : 4) + (one.isGone ? 1 : one.isNew ? 3 : 2)));
  return all.toSorted((a, b) => turn(a) - turn(b));
}
function OneChange({ change }: { change: Change }) {
  const here = useHere();
  const { screen, now } = here;
  const can = useCan();
  const say = useSay(true);
  const { on, isGone, isNew, isExample, isStep, isFree } = change;
  const mayGoBack = !isNew && !isExample && !isFree;
  const line = askedAt(screen.lines, change);
  const to = line ? `line/${line.n}` : backAt(screen, change);
  const isAnswered = !!line && now.screen.lines.some((one) => one.on === to);
  const isClosed = !!line && !!now.screen.lines.find(({ n }) => n === line.n)?.closed && !isAnswered;
  const isTaken = !!line && isAccepted(here, line.n);
  const goes = useOut((one) => argsOf(one).on === to);
  const inVain = inVainAt(screen, change);
  return (
    // All of the card opens the details. Its button reaches to the edges, and the two others lie above it.
    <div className={line ? "one asks" : "one"} id={`was-${on}`}>
      <Press className="cover" data-to={on} onClick={() => open(on)}><Marks of={change} /><Go /></Press>
      <div className="beside-undo">
        <div>
          {inVain && <Missed isGone={isGone} />}
          {isStep && <p className="quiet">{t("step")}</p>}
          <Differs change={change} />
          <Whys change={change} />
        </div>
        {/* In the head of the card, or as far up as it is in sight. It stays above the buttons, over what only opens the details. */}
        {can && (mayGoBack || line) && <div className="rail"><Undo fits={isAt(to)} /></div>}
      </div>
      {(mayGoBack || (line && can)) && (
        <div className="row">
          {mayGoBack && <PutBack to={to} isGone={isGone} isOff={isClosed} />}
          {line && can && <Press className="ghost" aria-pressed={isTaken} isOff={goes || isClosed || isAnswered} onClick={() => say({ on: to, taken: true }, undefined, t("accept"))}><Swap all={[t("accept"), t("accepted")]} is={isTaken ? t("accepted") : t("accept")} /></Press>}
        </div>
      )}
    </div>
  );
}
const Missed = ({ isGone }: { isGone: boolean }) => <p className="missed"><Icon d={WARNS} />{t(isGone ? "notRestored" : "notReverted")}</p>;
function Whys({ change, isOpen = false }: { change: Change; isOpen?: boolean }) {
  const { screen } = useHere();
  // Of a step, and of what is so today, nobody asks why. So there it only says who did it.
  const said = whysOf(screen, change, isOpen);
  const all = change.isFree ? said.filter(([, says]) => says !== t("noReason")) : said;
  const who = change.isFree && !change.isNew && all.length === 0 && t(change.isGone ? "removedByAgent" : "changedByAgent");
  return (
    <>
      {who && <p className="quiet">{who}</p>}
      {isOpen && inVainAt(screen, change) && <><Missed isGone={change.isGone} /><p>{t(change.isGone ? "stillGone" : "stillThere")}</p></>}
      {all.length > 0 && <Pairs all={all} />}
    </>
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
export function useNow(): Now & { mayApprove: boolean; mayUndo: boolean; label: string } {
  const { now, screen, can, at, said, typed } = useHere();
  useSyncExternalStore(watch, version);
  const { stage, lines } = now.screen;
  // Once a Stop is saved they may approve again, also when that hasn't come back yet.
  const goes = said.some((one) => !one.why && !isYes(one) && (stage === "approved" || !argsOf(one).stop) && !("seen" in argsOf(one)));
  const isUnsaved = said.some(isLost);
  const yes = said.findLast((one) => isYes(one) && (!one.why || isInDoubt(one, now.began)));
  const open_ = lines.filter((line) => line.by === "agent" && !line.closed);
  const [unsent] = names(`draft/${at}/`);
  const mayUndo = !!yes && !yes.isOut && yes.ended === undefined;
  const to = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "center" });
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
  const is = (says: string, more: Partial<ReturnType<typeof useNow>> = {}) => ({ says, mayApprove: false, mayUndo, label: t("approve"), ...more });
  if (stage === "dropped") return is(t("dropped"));
  if (stage === "writing") return is(t("draft"));
  if (stage === "approved" && goes) return is(t("sending"), { label: t("approved") });
  if (stage === "approved") return is(unsent === undefined ? "" : t("notSent"), { label: t("approved"), jump: toIt });
  if (stage === "done") return is(t("done"), { label: t("approved") });
  if (hasChanged(screen, now.screen)) return is(t("newer"));
  if (mayUndo) return is("", { label: t("approving") });
  if (yes) return is(yes.why ? t("unknownYet") : t("sending"), { label: t("approving") });
  if (goes) return is(t("sending"));
  const asked = lines.filter((line) => line.by === "owner" && !line.closed);
  if (asked.length > 0) return is(`${t(asked.every((line) => isBack(line) || line.chosen) ? "changeRequested" : "sent")} · ${t("waitsAgent")}`);
  const [first] = open_;
  if (first) {
    // What isn't about a change of the agent has its own part above them.
    const says = open_.some((line) => line.change === undefined || line.rewritten || !/^(contract|decisions)\//.test(line.on)) ? t("needsAnswer") : open_.length === 1 ? t("needsOne") : t("needsMany", { n: open_.length });
    return is(says, { jump: () => to(document.getElementById("waits") ? "waits" : (document.querySelector(".change .asks")?.id ?? "")) });
  }
  if (unsent !== undefined) return is(notSent, { jump: toIt });
  if (!can.includes("approve")) return is(t("mayNot"));
  if (isUnsaved) return is(t("unsavedBlocks"));
  return is("", { mayApprove: true });
}

function useAway(): string | undefined {
  const { health } = useBlueprint();
  return health === "away" ? t("away")
    : health !== undefined && !health.store ? t("storeAway") : undefined;
}
/** The bar is behind a popup, so that says it too. */
function useTold(path: string[]): string | undefined {
  const { at, said, now } = useHere();
  const id = path.at(-1);
  // Only what they pressed here. The bar has the rest, and the window of what isn't saved names each by itself.
  const place = id?.replace(/^chose\//, "decisions/");
  const isHere = (one: Said): boolean => {
    const { on = "", stop } = argsOf(one);
    if (id === "approve") return isYes(one);
    if (id === "drop") return one.ask.do === "drop";
    if (id === "ask") return on === "plan" && !stop;
    return on === place || now.screen.lines.some((line) => on === `line/${line.n}` && line.on === place);
  };
  const isFor = id !== undefined && id !== "unsaved" && !(id === "approve" || id === "drop");
  return useAway() ?? (id === "unsaved" ? undefined : unsaved(at, said.filter(isHere), now, isFor));
}

let restsUntil = 0;
/** Approve comes where Next was. A second press that comes at once does nothing there, and a late one only opens a window. */
export const barRests = () => void (restsUntil = performance.now() + 333);

/**
 * The two buttons of a plan, on every screen in the same place, and what has to be told. On a phone that lies over the page above the
 * two, so they never move. Each link has a place of its own: to what keeps them from approving, to what isn't saved, and to a newer plan.
 */
export function ActBar({ says, jump, isOld, children }: { says?: string | undefined; jump?: (() => void) | undefined; isOld: boolean; children: ReactNode }) {
  const { trouble, show, said } = useHere();
  const away = useAway();
  const lost = said.filter(isLost).length;
  // While one of them goes out again, the link keeps its place.
  const isGoing = said.some((one) => !one.why && !("seen" in argsOf(one)));
  const [hasLost, setHasLost] = useState(false);
  if (hasLost !== (lost > 0 || (hasLost && isGoing))) setHasLost(!hasLost);
  const [no, more] = away || trouble ? [away ?? trouble, jump ? says : undefined] : [undefined, says];
  // It stays the same link while something is on its way.
  const [way, setWay] = useState<string>();
  if (jump && more && way !== more) setWay(more);
  // Both have the same place. Whichever comes second stands a row higher, so the first one doesn't move.
  const [below, setBelow] = useState<"lost" | "new">();
  if (below ? !hasLost && !isOld : hasLost || isOld) setBelow(below ? undefined : hasLost ? "lost" : "new");
  // What is there when the page opens stands there from the start.
  const [isFirst, setFirst] = useState(true);
  useEffect(() => setFirst(false), []);
  const stops = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (performance.now() >= restsUntil) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <footer className="bar yes-bar" onClickCapture={stops}>
      <div className="box act">
        <div className={["says", ...(no || more || isOld || lost > 0 ? [] : ["none"]), ...(hasLost ? ["lost-too"] : [])].join(" ")}>
          <div className="told" role="status" tabIndex={no ? 0 : undefined}>{no && <p role={away ? undefined : "alert"} className="trouble">{no}</p>}</div>
          <div className="more-of" role="status">
            {way && <span className="jump"><Comes key={way} isAway={!jump || !more} isKnown={isFirst} onClick={() => jump?.()}>{way}</Comes></span>}
            {more && !jump && <p>{more}</p>}
          </div>
          <div className={below === "new" ? "to-lost up" : "to-lost"} hidden={!hasLost} style={lost > 0 ? undefined : { visibility: "hidden" }}><span className="n">{lost}</span><Comes isThere={hasLost} isKnown={isFirst} isAway={lost === 0} onClick={() => open("unsaved")}>{t("notSaved")}</Comes></div>
          {isOld && <div className={below === "lost" ? "to-new up" : "to-new"}><Comes isKnown={isFirst} onClick={show}>{t("showUpdate")}</Comes></div>}
        </div>
        {children}
      </div>
    </footer>
  );
}

function ApprovalBar() {
  const { at, screen, now } = useHere();
  const can = useCan();
  const { says, jump, mayApprove, label } = useNow();
  // Whoever goes elsewhere has no Undo there.
  useEffect(() => () => hurry(at), [at]);
  const away = useAway();
  return (
    <ActBar says={says} jump={jump} isOld={hasChanged(screen, now.screen) || now.screen.stage === "done"}>
      <Press className="ghost ask" isAway={!can} onClick={() => open("ask")}>{t("change")}</Press>
      <Press className="main yes" isOff={!mayApprove || !!away} onClick={() => open("approve")}><Swap all={[t("approve"), t("approving"), t("approved")]} is={label} /></Press>
    </ActBar>
  );
}

/** What is lost for good with the ways that stand now, also one that they just pressed. The window of Approve and each mark have it from here. */
function useHard(): { all: (Hard & { isNew: boolean })[]; isStated: boolean } {
  const here = useHere();
  const { sends, standing } = decisionsOf(here);
  const { all, isStated } = hardOf(here.screen, (d) => sends(d).at(-1) ?? standing(d).stands);
  const known = lostBefore(here.screen);
  return { all: all.map((one) => ({ ...one, isNew: !!known && !known.has(one.what) })), isStated };
}
/** What they approved to lose, with the ways that stood then. */
function lostBefore(screen: Screen): Set<string> | undefined {
  const { approved, lines } = screen;
  if (!approved) return undefined;
  const took = ({ key }: Decision) => lines.findLast((line) => line.on === `decisions/${key}` && line.chosen && line.at <= approved.at)?.words;
  return new Set(hardOf({ ...screen, plan: approved.plan }, (d) => took(d) ?? d.decided).all.map(({ what }) => what));
}
const NewLoss = () => <Mark is="new" />;
/** All of what is lost for good, by when it happens. The first few stand there at once. */
function Lost({ all, isStated }: ReturnType<typeof useHard>) {
  const { decisions = [] } = planOf(useHere().screen);
  const unknown = !isStated && <h3 className="warns"><Icon d={WARNS} />{t("lostUnknown")}</h3>;
  if (unknown && all.length === 0) return unknown;
  if (all.length === 0) return <p className="calm">{t("lostNothing")}</p>;
  // Each under its heading, in the order of the agent. What can't be changed later isn't lost, so it comes after the rest.
  const heads = [...new Set(all.toSorted((a, b) => Number(!!a.later) - Number(!!b.later)).map(({ later, when }) => JSON.stringify([!!later, when ?? ""])))];
  const turns = heads.flatMap((head) => all.filter(({ later, when }) => JSON.stringify([!!later, when ?? ""]) === head).map((one) => ({ head, one })));
  // Each heading once, also where the rest goes on under one that stands there.
  const list = (some: typeof turns, last?: string) => heads.filter((head) => some.some((one) => one.head === head)).map((head) => {
    const [isLater, when] = JSON.parse(head) as [boolean, string];
    return (
      <Fragment key={head}>
        {head !== last && when && <h4 dir="auto">{when}</h4>}
        {head !== last && <p className="quiet">{t(isLater ? "fixed" : "lost")}</p>}
        <ul className="losses">
          {some.filter((one) => one.head === head).map(({ one: { what, more, by = [], isNew } }) => {
            const its = decisions.filter((d) => by.includes(d.key));
            const head = <span>{isNew && <NewLoss />}<span dir="auto">{what}</span></span>;
            return (
              <li key={`${what} ${more}`}>
                {more || its.length > 0 ? (
                  <Unfold head={head}>
                    <div className="opened-in">
                      {more && <p dir="auto">{more}</p>}
                      {its.map((d) => <p key={d.key} className="quiet" dir="auto">{t("decided")}: {nameOf(d)}</p>)}
                    </div>
                  </Unfold>
                ) : <span className="unfold">{head}</span>}
              </li>
            );
          })}
        </ul>
      </Fragment>
    );
  });
  const few = turns.slice(0, FEW);
  return (
    <section>
      {unknown}
      <div className="head-of"><h3 className="warns"><Icon d={WARNS} />{t("danger")}</h3><span className="n">{all.length}</span></div>
      {list(few)}
      {/* The rest opens below it, as everywhere. So a second press of a quick double one finds the same line. */}
      {turns.length > FEW && <Unfold className="link all" head={(isOpen) => <Swap all={[t("showAll", { n: turns.length }), t("showLess")]} is={isOpen ? t("showLess") : t("showAll", { n: turns.length })} />}>{list(turns.slice(FEW), few.at(-1)?.head)}</Unfold>}
    </section>
  );
}
/** Beside a change in the window: what its card says of the agent's reason, or else what they asked for there. */
function Reason({ of }: { of: Change }) {
  const said = whysOf(useHere().screen, of, false);
  const [, why] = said.find(([who]) => who === t("removedByAgent") || who === t("changedByAgent")) ?? said[0] ?? [];
  return why === undefined || (of.isFree && why === t("noReason")) ? null : <span className="quiet" dir="auto">{why}</span>;
}
/** A change in the window, with less than its card says. */
function OneLess({ of: one, label }: { of: Change; label?: string | false | undefined }) {
  return (
    <>
      <Marks of={one} />
      {label && <span className="quiet">{label}</span>}
      {one.differs.map(({ of, was, now, isEnded }, n) => (
        <Fragment key={n}>{of && <span dir="auto">{isEnded ? <s>{of}</s> : of}</span>}{was !== undefined && <s dir="auto">{was}</s>}{now !== undefined && <span dir="auto">{isEnded ? <s>{now}</s> : now}</span>}</Fragment>
      ))}
      <Reason of={one} />
    </>
  );
}
/** What they approve with the next press: what is lost, and one line each for the rest. */
function BeforeYes({ changes, cards, others }: { changes: Change[]; /** Those with a card on the screen. */ cards: Change[][]; /** The other places that changed. */ others: string[] }) {
  const here = useHere();
  const { screen, now } = here;
  const { all, reviewed, standing } = decisionsOf(here);
  const hard = useHard();
  const { contract = [] } = planOf(screen);
  // Of a plan that they never approved, only what they would end with it.
  const its = screen.approved ? cards : cards.map((some) => some.filter(isEnding)).filter(({ length }) => length > 0);
  // One that ends and has no card, such as a sentence of their own that they took a moment ago, stands among the others and says so.
  const holds = contract.filter((line) => !its.flat().some(({ on }) => on === `contract/${line.key}`));
  const waits = (planOf(screen).setup ?? []).filter(({ key }) => now.screen.not_ready.includes(key));
  const unseen = all.filter((d) => !reviewed(d) && standing(d).took === undefined);
  const isNews = ({ key }: { key: string }) => here.news.some(({ on }) => on === `setup/${key}`);
  const part = (label: Label, n: number, inside: ReactNode, mark?: ReactNode) => n > 0 && <section><Unfold head={<><b>{t(label)}</b> <span className="n">{n}</span>{mark}</>}>{inside}</Unfold></section>;
  return (
    <div className="before-yes">
      <Lost {...hard} />
      <div className="both">
      {part("changes", its.length, (
        <ul className="read">
          {inTurn(screen, its).map((some) => (
            <li key={some[0]?.on}>
              {some.map((one) => <OneLess key={one.on} of={one} label={one.isStep && t("step")} />)}
            </li>
          ))}
        </ul>
      ))}
      {screen.approved && others.length > 0 && <section><Unfold head={<b>{othersOf(others.length)}</b>}><Others all={others} changes={changes} /></Unfold></section>}
      </div>
      {/* The first time they approve all that the plan says. What ends stands above. */}
      {!screen.approved && part("requirements", holds.length, <ul className="read">{holds.map((line) => <li key={line.key}><Rule line={line} /></li>)}</ul>)}
      {part("notReviewed", unseen.length, <ul className="read">{unseen.map((d) => <li key={d.key} dir="auto">{nameOf(d)}</li>)}</ul>)}
      {part("setup", waits.length, (
        <>
          <p className="quiet">{t("setupBlocks")}</p>
          <ul className="read">{waits.map((one) => <li key={one.key}><SetupMark on={`setup/${one.key}`} /><span dir="auto">{one.name ?? one.what}</span></li>)}</ul>
        </>
      ), waits.slice().sort((a, b) => Number(isNews(b)) - Number(isNews(a))).slice(0, 1).map(({ key }) => <SetupMark key={key} on={`setup/${key}`} />))}
    </div>
  );
}

/** The whole plan and the window of the "i" on the other screens of a plan. */
export function ToRead({ path }: { path: string[] }) {
  const { project, plan } = useHere();
  const pages = usePages([], useChanges(), path.at(-1)).filter(({ id }) => id !== "approve");
  const isThere = path.every((id) => pages.some((page) => page.id === id));
  useEffect(() => {
    if (!isThere) location.replace(link(project, plan, "plan"));
  }, [isThere, project, plan]);
  return <Pop pages={pages} path={isThere ? path : []} told={useTold(path)} />;
}

// ---- What opens ----

function Part({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return <section className="part">{title && <h3>{title}</h3>}{children}</section>;
}
/** What stood there before, in the open: nothing folds in a popup. */
function Before({ on }: { on: string }) {
  const news = useNews(on);
  if (!news || news.was === undefined || news.now === undefined) return null;
  const changed = fields(news);
  const was = news.was as Record<string, unknown>;
  const all = changed.length > 0 ? Object.fromEntries(changed.map((name) => [name, was[name] ?? t("notThere")])) : { text: news.was };
  return <Part title={t("old")}><Rest of={all} but={[]} /></Part>;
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
      {lines.map((line) => <Told key={line.n} line={line} />)}
    </Part>
  );
}
const Told = ({ line }: { line: Lines[number] }) => (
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

function usePages(chose: Decision[], { changes, cards, others, all }: Changes, page: string | undefined): Page[] {
  const here = useHere();
  const { screen, can, now } = here;
  const say = useSay();
  const [write, about] = [writes(here.at), abouts(here.at)];
  const mayWrite = useCan();
  const { mayApprove, says, label } = useNow();
  const away = useAway();
  const plan = planOf(screen);
  const { decisions = [], contract = [], things = [], setup = [], steps = [] } = plan;
  const { gets, shows = [] } = shortOf(screen);
  // Without a yes to give it is only to read. What they typed before that can still be sent.
  const pen = (does: Does[]) => (!mayWrite ? [] : isWaiting ? does : does.filter((one) => one.typed));
  const isWaiting = useWaiting();
  const holdsHere = Object.entries(screen.holds);
  const answers = screen.lines.filter((line) => line.by === "owner" && line.how);
  const known = ["v", "id", "title", "about", "why", "today", "decisions", "things", "contract", "steps", "setup", "assumes", "build", "extensions", "short"];
  const texts = Object.fromEntries(Object.entries(screen.plan).filter(([name]) => !known.includes(name)));
  const thingOf = (key: string) => key.split("/")[0] ?? "";
  const keys = [...new Set(contract.map(({ key }) => thingOf(key)))];
  const name = (key: string) => (key === "project" ? t("project") : (things.find((one) => one.key === key)?.name ?? key));

  const goneHere = (kind: "line" | "decision") => screen.gone.filter((one) => kind in one).map((one) => (
    <Row key={onOf(one)} to={onOf(one)}>
      {all.has(onOf(one)) && <Mark is={hasStayed(here, onOf(one)) ? "replaced" : "removed"} on={besides(here).has(onOf(one)) ? undefined : onOf(one)} />}
      {hasStayed(here, onOf(one)) ? <><span dir="auto" className="text">{goneName(here, one)}</span><span className="quiet">{t("stays")}</span></> : <s dir="auto">{goneName(here, one)}</s>}
    </Row>
  ));
  const backOf = (on: string) => {
    const change = changes.find((one) => one.on === on && !one.isNew && !one.isExample && !one.isFree);
    if (!change || !isWaiting) return undefined;
    const line = askedAt(screen.lines, change);
    const to = line ? `line/${line.n}` : backAt(screen, change);
    return { change, does: <PutBack to={to} isGone={change.isGone} isNarrow />, undo: undoAt(here.said, to) };
  };
  const whole: Page = {
    id: "whole",
    title: gets ?? plan.title ?? t("plan"),
    body: (
      <>
        {all.size > 0 && <Heading label="changes" n={cards.length + others.length} />}
        <OtherNews />
        <MoreBelow all={cards.length + others.length} />
        {gets && plan.title && plan.title !== gets && !all.has("title") && <Part title={t("title")}><Text>{plan.title}</Text></Part>}
        {plan.about && <Part title={t("aboutPart")}><NewsMark on="about" /><Text>{plan.about}</Text><Before on="about" /><Words on="about" /></Part>}
        {(plan.why || plan.today) && (
          <Part title={t("context")}>
            <NewsMark on="why" /><Text>{plan.why}</Text><Before on="why" />
            <NewsMark on="today" /><Text>{plan.today}</Text><Before on="today" />
          </Part>
        )}
        {decisions.length + goneHere("decision").length > 0 && (
          <Part title={t("decisionsPart")}>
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
        {answers.length > 0 && <Part title={t("messages")}>{answers.map((line) => <Told key={line.n} line={line} />)}</Part>}
        {plan.extensions && <Part title={t("otherSettings")}><Rest of={plan.extensions} but={[]} /></Part>}
        {Object.keys(texts).length > 0 && <Part title={t("otherTexts")}><Rest of={texts} but={[]} /></Part>}
        {can.includes("approve") && <Part><Row to="drop" className="hot">{t("drop")}</Row></Part>}
      </>
    ),
  };
  const isDropped = now.screen.stage === "dropped";
  const ofDecision = (d: Decision, id: string, up?: string): Page => ({
    id,
    ...(up && { up }),
    title: d.about,
    body: <OneDecision decision={d} at={id} change={changes.find((one) => one.on === `decisions/${d.key}`)} />,
    note: backOf(`decisions/${d.key}`) && t("backNote"),
    first: backOf(`decisions/${d.key}`)?.does,
    does: pen([{ ...about(`decisions/${d.key}`), undo: backOf(`decisions/${d.key}`)?.undo }]),
  });
  return [
    whole,
    ...aboutPages(here),
    ...decisions.map((d) => ofDecision(d, `decisions/${d.key}`, "whole")),
    ...contract.map((line): Page => {
      const on = `contract/${line.key}`;
      const its = backOf(on);
      return {
        id: on,
        up: "whole",
        title: <Says line={line} />,
        body: <><OneRequirement line={line} change={changes.find((one) => one.on === on)} /><IdRow on={on} /></>,
        note: its && t("backNote"),
        first: its?.does,
        does: pen([
          { ...about(on), undo: its?.undo },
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
        title: hasStayed(here, on) ? goneName(here, one) : <s>{goneName(here, one)}</s>,
        body: (
          <>
            {hasStayed(here, on) ? <span className="marks"><Mark is="replaced" /><span className="quiet">{t("stays")}</span></span> : <Mark is="removed" />}
            {change && <Whys change={change} isOpen />}
            {old !== undefined && <Part title={t("old")}>{"line" in one ? <><Stand line={old as Line} /><Requirement line={old as Line} /></> : <Decided decision={old as Decision} />}</Part>}
            <Words on={on} />
            <IdRow on={on} />
          </>
        ),
        note: isWaiting && t("backNote"),
        first: backOf(on)?.does ?? <PutBack to={on} isGone isNarrow />,
        does: pen([{ ...about(on), undo: backOf(on)?.undo ?? undoAt(here.said, on) }]),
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
          <Before on={`setup/${one.key}`} /><Words on={`setup/${one.key}`} /><IdRow on={`setup/${one.key}`} />
        </>
      ),
      note: now.parts.setup ? t("setupNote") : t("setupFree"),
      does: pen([about(`setup/${one.key}`)]),
    })),
    ...changes.filter((one) => one.isStep && one.isGone).map((change): Page => {
      const { on } = change;
      const { title, ...old } = oldOf(here, on) as typeof steps[number];
      return {
        id: on,
        up: "whole",
        title: <s>{title}</s>,
        body: (
          <>
            <Mark is="removed" />
            <Whys change={change} isOpen />
            <Part title={t("old")}><OneStep step={{ title, ...old }} /></Part>
            <Words on={on} /><IdRow on={on} />
          </>
        ),
        does: pen([about(on)]),
      };
    }),
    ...steps.map((step): Page => ({
      id: `steps/${step.key}`,
      up: "whole",
      title: step.title,
      body: (
        <>
          {changes.filter((one) => one.on === `steps/${step.key}`).map((change) => <Fragment key={change.on}><Mark is={isMarked(change)} /><Whys change={change} isOpen /></Fragment>)}
          <OneStep step={step} />
          <Before on={`steps/${step.key}`} /><Words on={`steps/${step.key}`} /><IdRow on={`steps/${step.key}`} />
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
      body: <><p className="beside">{t("changeNote")}</p>{(now.screen.stage === "approved" || now.screen.stopped) && <p><b>{t("changeStops")}</b></p>}<Words on="plan" /><Field name="plan" label={t("changeField")} send={t("send")} args={(words) => ({ on: "plan", words })} /></>,
    },
    // It lists what isn't saved when it opens.
    { id: "unsaved", isApart: true, title: t("notSaved"), body: <Unsaved key={String(page === "unsaved")} isAway={!!away} /> },
    {
      id: "approve",
      isSure: true,
      ahead: screen.approved ? [cards.length > 0 && `${t("changes")} ${cards.length}`, others.length > 0 && othersOf(others.length)].filter(Boolean).join(" · ") : "",
      title: t("approveTitle"),
      // It opens each time as it is at first.
      body: <BeforeYes key={String(page === "approve")} changes={changes} cards={cards} others={others} />,
      note: label === t("approve") && says,
      does: [
        { name: t("cancel"), is: "ghost cancel", onClick: () => back(1) },
        { name: t("approve"), is: "main", isOff: !mayApprove || !!away, onClick: () => say("approve") },
      ],
    },
  ];
}

function OneStep({ step }: { step: NonNullable<ReturnType<typeof planOf>["steps"]>[number] }) {
  const { steps = [] } = planOf(useHere().screen);
  return (
    <>
      {step.inside && <Part title={t("inside")}><Text>{step.inside}</Text></Part>}
      {step.checks && step.checks.length > 0 && <Part title={t("tests")}>{step.checks.map((check, n) => <Fragment key={n}><Pairs all={[[t("test"), check.does], [t("expected"), check.gives]]} /><Rest of={check} but={["does", "gives"]} /></Fragment>)}</Part>}
      {step.depends_on && step.depends_on.length > 0 && <Part title={t("afterSteps")}>{step.depends_on.map((key) => <Text key={key}>{steps.find((one) => one.key === key)?.title ?? key}</Text>)}</Part>}
      {step.files && step.files.length > 0 && <Part title={t("files")}><p className="files">{step.files.join("\n")}</p></Part>}
      <Rest of={step} but={["key", "title", "depends_on", "files", "inside", "checks"]} />
    </>
  );
}
/** The texts that the first screen is made of, where all of the plan stands. */
function ShortTexts({ of: { gets, shows = [], limit, lost, was = [], ...others } }: { of: NonNullable<ReturnType<typeof planOf>["short"]> }) {
  const { screen } = useHere();
  return (
    <Part title={t("shortTexts")}>
      <NewsMark on="short" />
      <Pairs all={[
        ...(gets ? [[t("summary"), gets] satisfies Pair] : []),
        ...shows.flatMap(({ of, now, then }): Pair[] => [...(of ? [["", of, "quiet"] satisfies Pair] : []), [t("before"), now], [t("after"), then]]),
        ...(limit ? [[t("forNow"), limit] satisfies Pair] : []),
        ...(lost ?? []).map(({ what, when, more, later }): Pair => [t(later ? "fixed" : "lost"), [what, when, more].filter(Boolean).join(". ")]),
        ...was.map((one): Pair => {
          const on = reasonOn(one);
          return [one.name ?? headOf(on, places(screen.plan)[on] ?? places(screen.approved?.plan ?? {})[on]), one.why];
        }),
      ]} />
      <Rest of={others} but={[]} />
      {[...shows, ...(lost ?? []), ...was].map((one, n) => <Rest key={n} of={one} but={["of", "now", "then", "what", "when", "more", "later", "line", "decision", "step", "name", "why"]} />)}
      <Before on="short" />
    </Part>
  );
}

function OneThingOpen({ on }: { on: string }) {
  const thing = planOf(useHere().screen).things?.find(({ key }) => key === on);
  return thing ? <><NewsMark on={`things/${on}`} /><OneThing thing={thing} isOpen /><Before on={`things/${on}`} /></> : null;
}

/** What stands, whose it is, and apart from that what became of the last press. All that may come has its room from the start. */
function DecisionRow({ decision, to, isShort }: { decision: Decision; to: string; /** By its name, when the agent gave it one. */ isShort?: boolean }) {
  const { standing, sends, fails, reviewed } = decisionsOf(useHere());
  const { known, took, stands, isTheirs } = standing(decision);
  // What the agent does with its own way is told in the bar, and the text that they read here stays.
  const text = isTheirs ? (stands ?? t(took === undefined ? "changedHere" : "tookElse")) : decision.decided;
  const ways: { says: string; name?: string }[] = [{ says: decision.decided, ...(decision.name && { name: decision.name }) }, ...(decision.instead ?? [])];
  const named = (way: string) => (isShort ? ways.find(({ says }) => says === way)?.name : undefined) ?? way;
  const mine = took !== undefined && text === took ? t("yourChoice") : undefined;
  // Their yes covers it from then on.
  const isAsking = useNow().label === t("approve");
  const whose = mine ?? (reviewed(decision) || !isAsking ? undefined : t("notReviewed"));
  const lost = useHard().all.filter(({ by }) => by?.includes(decision.key));
  const loses = lost.length > 0;
  const mayLose = ways.some(({ says }) => lostWith(decision, says).length > 0);
  const before = lostBefore(useHere().screen);
  const mayBeNew = !!before && ways.some(({ says }) => lostWith(decision, says).some((what) => !before.has(what)));
  const press = sends(decision).length > 0 ? t("sending") : fails(decision) !== undefined ? t("notSaved") : undefined;
  const names = [...new Set([...known, t("tookElse"), t("changedHere")].map(named))];
  const marks = isShort ? [t("yourChoice"), t("notReviewed"), t("sending"), t("notSaved")] : [t("yourChoice"), t("sending"), t("notSaved")];
  const about = !(isShort && decision.name) && <small dir="auto">{decision.about}</small>;
  return (
    <Row to={to}>
      {!isShort && <NewsMark on={`decisions/${decision.key}`} />}
      <span className="one-of">
        <span>
          {about}
          <b><Swap all={names} is={named(text)} /></b>
          <span className="marks">
            {mayLose && <span style={loses ? undefined : { visibility: "hidden" }}><Danger /></span>}
            {mayBeNew && <span style={lost.some(({ isNew }) => isNew) ? undefined : { visibility: "hidden" }}><NewLoss /></span>}
            {isShort ? <Swap className="mark" all={marks} is={press ?? whose} /> : (
              <>
                <Swap className="mark" all={[t("yourChoice")]} is={mine} />
                <Swap className="mark" all={[t("sending"), t("notSaved")]} is={press} />
              </>
            )}
          </span>
        </span>
        {/* A name that may come can be longer. This keeps its room below the marks, and has no words of its own. */}
        <span className="room" aria-hidden="true">
          {decision.about && about && <small data-says={decision.about} />}
          <b className="swap">{names.map((name) => <span key={name} data-says={name} />)}</b>
          <span className="marks">
            {mayLose && <span><span className="mark danger"><Icon d={WARNS} /><span data-says={t("danger")} /></span></span>}
            {mayBeNew && <span><span className="mark new"><Icon d={MARKS.new} /><span data-says={t("new")} /></span></span>}
            {(isShort ? [marks] : [marks.slice(0, 1), marks.slice(1)]).map((some) => <span key={some[0]} className="mark"><span className="swap">{some.map((one) => <span key={one} data-says={one} />)}</span></span>)}
          </span>
        </span>
      </span>
    </Row>
  );
}

function LineRow({ line }: { line: Line }) {
  const { screen, news } = useHere();
  const on = `contract/${line.key}`;
  const today = screen.today[line.key];
  const was = ((useNews(on)?.was ?? places(screen.approved?.plan ?? {})[on]) as Line | undefined)?.says;
  const change = allChanges(screen, news).find((one) => one.on === on);
  // Its sentence is as it was, so the row names what isn't. The page behind it has the old and the new one.
  const what = change && !change.isNew && was === line.says ? change.differs.flatMap(({ of, was, now }) => (of && (was !== undefined || now !== undefined) ? [of] : [])) : [];
  const { setting } = line;
  const isMine = screen.wrote[line.key]?.says === line.says;
  return (
    <Row to={on}>
      <LineMark on={on} />
      {what.length > 0 && <span className="quiet" dir="auto">{what.join(", ")}</span>}
      {was !== undefined && was !== line.says && <s dir="auto">{was}</s>}
      {!(change && isEnding(change)) && <Stand line={line} />}
      <Says line={line} />
      {(line.already || isMine) && <span className="marks">{line.already && <span className="mark">{t("already")}</span>}{isMine && <span className="mark mine">{t("yourWords")}</span>}</span>}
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
      {change ? <Marks of={change} /> : <Stand line={line} />}
      {change && !change.isNew && !change.isFree && <Differs change={change} />}
      {change && <Whys change={change} isOpen />}
      <Requirement line={line} />
      {old && <Part title={t("old")}><Stand line={old} /><Requirement line={old} /></Part>}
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
    {lost && <div className="lost"><Danger /><small>{t("lost")}</small><p dir="auto">{lost}</p></div>}
  </>
);
/** What the agent chose, and against what. `uses`: the button of a way, where they can take another one here. `first`: the way that they took. */
function Decided({ decision, uses, first }: { decision: Decision; uses?: (way: string) => ReactNode; first?: string | undefined }) {
  const own = (
    <section className={uses ? "part way-of" : "part own"} key="own">
      <h3>{t("decided")}</h3>
      <p dir="auto"><b>{decision.decided}</b></p><Text>{decision.why}</Text><ForAndAgainst of={decision} />
      {uses && (decision.instead?.length ?? 0) > 0 && uses(decision.decided)}
    </section>
  );
  const others = (decision.instead ?? []).map((way) => (
    <section key={way.says} className="part way-of">
      <h3>{t(way.says === first ? "yourChoice" : "anotherWay")}</h3>
      <p dir="auto"><b>{way.says}</b></p><Text>{way.means}</Text><ForAndAgainst of={way} />
      <Rest of={way} but={["says", "means", ...SHORT]} />
      {uses?.(way.says)}
    </section>
  ));
  return (
    <>
      {decision.lasting && !decision.lost && <Danger />}
      {decision.story && <Text>{decision.story}</Text>}
      {decision.today && <Text>{decision.today}</Text>}
      {others.filter(({ key }) => key === first)}{own}{others.filter(({ key }) => key !== first)}
      <Rest of={decision} but={["key", "about", "decided", "why", "today", "instead", "weight", "lasting", "settles", ...SHORT]} />
    </>
  );
}
/** Takes this way. At the agent's own it can be pressed once they took another one, so that they can go back. */
function Use({ decision, way }: { decision: Decision; way: string }) {
  const here = useHere();
  const { standing, sends, fails } = decisionsOf(here);
  const say = useSay(true);
  const on = `decisions/${decision.key}`;
  const { stands } = standing(decision);
  const going = sends(decision).at(-1);
  // One that couldn't be saved can be pressed again.
  const isTaken = (going ?? (fails(decision) === undefined ? stands : undefined)) === way;
  const isOwn = way === decision.decided;
  const taken = t(isOwn ? "inPlan" : "requested");
  const says = going === way ? t("sending") : isTaken ? taken : t("useThis");
  return (
    <div className="uses">
    <Press
      className="ghost use"
      isOff={isTaken}
      aria-pressed={stands === way}
      onClick={() => say({ on, choose: way, saw: here.screen.marks[on] ?? "" })}
    >
      <Swap all={[t("useThis"), t("sending"), taken]} is={says} />
    </Press>
    <Undo fits={(one) => argsOf(one).on === on && argsOf(one).choose === way} />
    </div>
  );
}
/** `at`: the page that it stands on. */
function OneDecision({ decision, at, change }: { decision: Decision; at: string; /** It goes another way than they approved. */ change: Change | undefined }) {
  const here = useHere();
  const { screen, now } = here;
  const on = `decisions/${decision.key}`;
  const say = useSay();
  const can = useCan();
  const isWaiting = useWaiting();
  const { looked, standing, sends } = decisionsOf(here);
  const stands = sends(decision).at(-1) ?? standing(decision).stands ?? decision.decided;
  const isElse = stands !== decision.decided;
  // They looked at it once they go on from it. To open it isn't enough: a late second press on the row before can do that.
  const isOpen = location.hash.split("/").at(-1) === encodeURIComponent(at);
  // Their own way comes first when the window opens. It doesn't go there under their finger.
  const first = isElse ? stands : undefined;
  const [turn, setTurn] = useState({ isOpen, first });
  if (turn.isOpen !== isOpen) setTurn({ isOpen, first });
  const tells = useRef(() => {});
  useLayoutEffect(() => {
    tells.current = () => {
      if (can && now.screen.stage === "with the owner" && !looked(decision)) say({ on, seen: true, saw: screen.marks[on] ?? "" });
    };
  });
  useEffect(() => {
    if (!isOpen) return;
    return () => tells.current();
  }, [isOpen]);
  const lines = (planOf(screen).contract ?? []).filter((line) => decision.settles?.includes(line.key));
  const lost = decision.settles?.filter((key) => !lines.some((line) => line.key === key)) ?? [];
  return (
    <>
      <span className="marks"><NewsMark on={on} /><span className="mark">{t(decision.weight === "large" ? "large" : "small")}</span></span>
      {change && <><Differs change={{ ...change, differs: change.differs.map(({ was, now }) => ({ was, now })) }} /><Whys change={change} isOpen /></>}
      <Decided
        decision={decision}
        first={turn.first}
        {...(can && isWaiting && { uses: (way: string) => <Use decision={decision} way={way} /> })}
      />
      {(lines.length > 0 || lost.length > 0) && (
        <Part title={<Swap all={[t("inPlan"), t("inPlanUntil")]} is={t(isElse ? "inPlanUntil" : "inPlan")} />}>{lines.map((line) => <p key={line.key} className="text"><Rule line={line} /></p>)}{lost.map((key) => <p key={key}><code>{key}</code> {t("lineMissing")}</p>)}</Part>
      )}
      <Before on={on} /><Words on={on} />
      <IdRow on={on} />
    </>
  );
}
