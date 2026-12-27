// One plan. It holds what is on the screen still while the owner decides, leads them through the decisions, and has the one Approve.
import { APPROVES, type Asked, type ListGives, type Screen } from "blueprint-sdk";
import { type ComponentProps, createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isOut, press, refusal, useBlueprint, useLook } from "./blueprint.ts";
import { Whole } from "./contract.tsx";
import { DecisionCard, useDecisions } from "./decision.tsx";
import { type Decision, type Here, link, many, planOf, told, Trouble, useDraft, useHere, usePress, Where } from "./here.tsx";
import { drafts, version, watch } from "./kept.ts";
import { arrive, type Base, hasChanged, newsOf, see } from "./saw.ts";
import { NotIn, Problem, Top, Waiting } from "./shell.tsx";

type Shown = Base & { screen: Screen };
const agentHas = (screen: Screen) => screen.lines.filter((line) => line.by === "owner" && !line.closed).length;

export function PlanPage({ project, plan, view }: { project: string; plan: string; view: string[] }) {
  const read = useLook({ do: "read", project, plan });
  const list = useLook({ do: "list", project });
  const newest = refusal(read.got) ? undefined : (read.got?.result as Screen | undefined);
  const known = refusal(list.got) ? undefined : (list.got as unknown as ListGives | undefined);
  const [shown, setShown] = useState<Shown>();
  const screen = shown?.screen;
  const { entered } = useBlueprint();
  const quiet = useRef(0);
  const [passed] = useState(() => new Set<string>());
  const at = `${encodeURIComponent(project)}/${plan}`;
  const { again, began } = read;

  // What the owner's presses in this tab lead to: until a look that began after the last one.
  const mine = useRef({ now: 0, since: 0, waits: false, refused: false });
  const own = useMemo(
    () => ({
      start: () => void mine.current.now++,
      end: (refused: boolean) => {
        const m = mine.current;
        mine.current = { now: m.now - 1, since: performance.now(), waits: true, refused: m.refused || refused };
        again();
      },
    }),
    [again],
  );

  // While the plan is theirs to decide, nobody changes something under the owner's finger: they say when they want the
  // new one. What the owner wrote themselves, here or in another tab, is shown at once.
  const keptNow = useSyncExternalStore(watch, version);
  const differs = useMemo(
    () => !!newest && !!screen && newest.view !== screen.view && hasChanged(at, screen, newest),
    // What the owner wrote in another tab comes through what is kept.
    [newest, screen, at, keptNow],
  );
  const held = differs && screen?.stage === "with the owner";
  const show = useCallback((next: Screen) => setShown({ ...arrive(at, next), screen: next }), [at]);
  useEffect(() => {
    const m = mine.current;
    // Until the answer to their press is there, nobody can say whose change it is.
    // A look that began before the end of it may have missed what they said.
    if (!newest || newest === screen || m.now > 0 || (m.waits && began < m.since)) return;
    const isAfter = m.waits;
    const wasRefused = isAfter && m.refused;
    if (isAfter) mine.current = { ...m, waits: false, refused: false };
    // After a refusal they have to see what is there now.
    if (held && !wasRefused) return;
    // It changed by itself: a press in this moment may be meant for what stood there.
    if (screen && (differs || screen.stage !== newest.stage) && !m.waits) quiet.current = performance.now() + 1000;
    show(newest);
  }, [newest, screen, held, differs, show, began]);
  const news = useMemo(() => (shown ? newsOf(shown.screen, shown) : []), [shown]);

  const no = refusal(read.got) ?? refusal(list.got);
  if (!shown || !screen || !known || !newest) {
    return (
      <>
        <Top path={[{ name: project, to: "#/" }, { name: plan }]} />
        {isOut(entered, no) ? (
          <NotIn />
        ) : no ? (
          <Problem title={no.field === "plan" || no.field === "project" ? "There is no such plan here" : "This can’t be shown"}>
            <p dir="auto">{no.says}.</p>
            <p><a href="#/">All projects</a></p>
          </Problem>
        ) : (
          <Waiting away={read.away || list.away} />
        )}
      </>
    );
  }
  const here: Here = { project, plan, at, screen, parts: known.parts, can: known.can, news, isAll: shown.baseAll, quiet, passed, own, newest, began };
  return (
    <Where.Provider value={here}>
      <Inside
        view={view}
        fresh={held}
        show={() => show(newest)}
      />
    </Where.Provider>
  );
}

function Inside({ view, fresh, show }: { view: string[]; fresh: boolean; show: () => void }) {
  const { project, plan, screen, at } = useHere();
  const { all, led, looked, chosen } = useDecisions();
  const leave = led.filter((d) => !looked(d) && !chosen(d));
  const whole = link(project, plan, "plan");
  // The address of a plan alone leads to where the owner goes on.
  const first = leave[0];
  const to = screen.stage === "with the owner" && first ? link(project, plan, "decide", first.key) : whole;
  const alone = view.length === 0;
  useEffect(() => {
    if (alone) location.replace(to);
  }, [alone, to]);

  const title = planOf(screen).title ?? plan;
  useEffect(() => {
    document.title = `${title} · Blueprint`;
    return () => void (document.title = "Blueprint");
  }, [title]);
  const deciding = view[0] === "decide";
  const decision = deciding ? all.find((d) => d.key === view[1]) : undefined;
  const key = decision?.key;
  useEffect(() => {
    // What the agent is still writing isn't something that the owner saw.
    if (alone || screen.stage === "writing" || (deciding && !key)) return;
    const mark = () => document.visibilityState === "visible" && see(at, screen, key ? [`decisions/${key}`, "title"] : undefined);
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [alone, deciding, key, screen, at]);
  if (alone) return <Waiting away={false} />;
  const news = fresh && (
    <div className="fresh" role="status">
      <span>This plan changed. What you see is from before.</span>
      <button type="button" className="main" onClick={show}>Show the new one</button>
    </div>
  );
  return (
    <>
      <Top path={[{ name: project, to: "#/" }, { name: title, to: deciding ? whole : undefined }]} />
      <header className="head">
        <h1 dir="auto">{title}</h1>
        <p><Stands /></p>
      </header>
      <main>
        {news}
        {deciding && !decision && (
          <Problem title="This decision isn’t in the plan any more"><p><a href={whole}>The whole plan</a></p></Problem>
        )}
        {decision && (
          <>
            <Way decision={decision} />
            <DecisionCard key={decision.key} decision={decision} />
          </>
        )}
        {!deciding && <Whole />}
      </main>
      {decision ? <NextBar decision={decision} /> : !deciding && <ApproveBar first={first} />}
    </>
  );
}

/** Something that only the owner can set up isn't marked, or was written anew since. */
const setupMissing = (screen: Screen) =>
  (planOf(screen).setup ?? []).some((one) => screen.ready[one.key]?.saw !== screen.marks[`setup/${one.key}`]);

/** Where the plan stands, in one sentence. */
function Stands() {
  const { screen, parts } = useHere();
  const says = {
    writing: "The agent is writing it",
    "with the owner": agentHas(screen) > 0 ? "The agent works on what you said" : screen.stopped ? "You stopped the building" : "It waits for you",
    approved: "Approved",
    done: "Done",
    dropped: "Dropped",
  }[screen.stage];
  const waits = screen.stage === "approved" && parts.setup && setupMissing(screen);
  return <>{says}{waits && ". The building waits for what only you can set up"}</>;
}

/** Which decision this is, of those that the owner is led through. */
function Way({ decision }: { decision: Decision }) {
  const { project, plan } = useHere();
  const { led, looked, chosen } = useDecisions();
  const at = led.findIndex((d) => d.key === decision.key);
  if (at < 0) return <p className="count">A small decision of the agent</p>;
  return (
    <nav className="way-bar" aria-label="Decisions">
      <ol>
        {led.map((d, n) => (
          <li key={d.key}>
            <a
              href={link(project, plan, "decide", d.key)}
              aria-current={n === at ? "step" : undefined}
              className={looked(d) || chosen(d) ? "seen" : undefined}
              aria-label={`${n + 1}. ${d.about}${looked(d) || chosen(d) ? ", looked at" : ""}`}
            >
              <i />
            </a>
          </li>
        ))}
      </ol>
      <span className="count">{at + 1} of {led.length}</span>
    </nav>
  );
}

/** So long after the bar or the plan changed no press in the bar counts: it may be the second one of a double press. */
const STILL = 800;
/** And so long after such a press. */
const AGAIN = 600;
const IsStill = createContext(false);
/** The last press was in a bar, also in one that is gone. */
let wasInBar = false;
/** Nobody pressed anything since the page was opened, so there is no second press that could come. */
let isUntouched = true;
for (const kind of ["pointerdown", "keydown"]) addEventListener(kind, () => (isUntouched = false), { capture: true, once: true });

/** `is` says which buttons are there, and what they are for. */
function Bar({ is, children, says }: { is: unknown[]; children: ReactNode; says: ReactNode }) {
  const { at, screen } = useHere();
  const now = JSON.stringify([at, screen.view, is]);
  const [open, setOpen] = useState<string>();
  const [first] = useState(() => (isUntouched ? now : undefined));
  const isStill = open !== now && first !== now;
  const until = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const footer = useRef<HTMLElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const rest = (ms: number) => {
    until.current = Math.max(until.current, performance.now() + ms);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(now), until.current - performance.now());
  };
  useEffect(() => {
    if (first === now) setOpen(now);
    else rest(STILL);
    // Whoever pressed here by keyboard goes on at the sentence, and not on a button that wasn't there.
    const active = document.activeElement;
    const isLost = wasInBar && (!active || active === document.body);
    if (isLost || footer.current?.contains(active)) text.current?.focus({ preventScroll: true });
    wasInBar = false;
    return () => clearTimeout(timer.current);
  }, [now, first]);
  return (
    <footer
      className="bar"
      ref={footer}
      // Such a press doesn't move the keyboard there either.
      onMouseDownCapture={(e) => isStill && e.preventDefault()}
      onClickCapture={(e) => {
        if (!isStill) {
          wasInBar = true;
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        rest(AGAIN);
      }}
    >
      <IsStill.Provider value={isStill}>
        <div>
          <div className="says" role="status" ref={text} tabIndex={-1}>{says}</div>
          <div className="do">{children}</div>
        </div>
      </IsStill.Provider>
    </footer>
  );
}

/** A button of the bar. `isOff`: it stays there, and does nothing now. */
function Press({ isOff, onClick, ...others }: ComponentProps<"button"> & { isOff?: boolean }) {
  const isStill = useContext(IsStill);
  return <button type="button" {...others} data-off={isOff || undefined} aria-disabled={isStill || isOff || undefined} onClick={isOff ? undefined : onClick} />;
}
/** A link of the bar. */
function To({ to, children }: { to: string; children: ReactNode }) {
  return <a className="alt" href={to} aria-disabled={useContext(IsStill) || undefined}>{children}</a>;
}

/** Next leaves the decision as it is. When something is typed, it is sent first. */
function NextBar({ decision }: { decision: Decision }) {
  const { project, plan, screen, can, passed } = useHere();
  const { led, looked, chosen } = useDecisions();
  const { busy, trouble, say } = usePress();
  const on = `decisions/${decision.key}`;
  const [draft, setDraft] = useDraft(on);
  const at = led.findIndex((d) => d.key === decision.key);
  const others = [...led.slice(at + 1), ...led.slice(0, Math.max(at, 0))];
  const markOf = (d: Decision) => screen.marks[`decisions/${d.key}`] ?? "";
  const next = others.find((d) => !looked(d) && !chosen(d) && !passed.has(markOf(d)));
  const whole = link(project, plan, "plan");
  const to = next ? link(project, plan, "decide", next.key) : whole;
  const took = chosen(decision);
  const says = draft.trim() ? "What you wrote is sent to the agent." : took ? "Your way stays." : "Next leaves it like this.";
  const go = async () => {
    const from = location.hash;
    const saw = screen.marks[on] ?? "";
    if (can.length > 0 && screen.stage !== "dropped") {
      if (draft.trim()) {
        if (!(await say({ on, words: draft.trim() }))) return;
        setDraft("");
      }
      if (!took && !looked(decision) && !(await say({ on, seen: true, saw }))) return;
      passed.add(saw);
    }
    // Unless they went elsewhere meanwhile.
    if (location.hash === from) location.hash = to;
  };
  return (
    <Bar is={["next", decision.key, !!draft.trim(), !!took]} says={trouble ? <Trouble text={trouble} /> : says}>
      <To key="end" to={whole}>To the end</To>
      <Press key="next" className="main" isOff={busy} onClick={go}>{draft.trim() ? "Send, and next" : "Next"}</Press>
    </Bar>
  );
}

/** So long the owner can take an approval back before it is sent. */
const UNDO = 5000;

function ApproveBar({ first }: { first: Decision | undefined }) {
  const here = useHere();
  const { project, plan, screen, newest, began, parts, can, at, own } = here;
  const { busy, trouble, say } = usePress();
  const [problem, setProblem] = useState<string>();
  const [saw, setSaw] = useState<string>();
  /** The yes was refused, or its answer got lost. What is so stands in the plan, in a look that began after `at`. */
  const [doubt, setDoubt] = useState<{ at: number; says: string }>();
  useSyncExternalStore(watch, version);

  // The page sends it after five seconds, and at once when it closes or the owner goes elsewhere: they did press.
  const stop = useRef(() => {});
  useEffect(() => {
    if (saw === undefined) return;
    const ask: Asked = { do: "approve", project, plan, args: { saw } };
    let sent = false;
    const send = (last: boolean) => {
      if (sent) return;
      sent = true;
      own.start();
      const ends = (says?: string, wasRefused = false) => {
        setSaw(undefined);
        if (says) setDoubt({ at: performance.now(), says });
        own.end(wasRefused);
      };
      press(ask, saw, last).then(
        (answer) => {
          const no = refusal(answer);
          if (!no) return ends();
          ends(no.field === "saw" ? "The plan changed since you looked, so nothing is approved. This is the new one." : told(no), true);
        },
        () => ends("Blueprint was away, and your yes didn’t arrive: it isn’t approved. Press again."),
      );
    };
    const timer = setTimeout(() => send(false), UNDO);
    const closes = () => send(true);
    addEventListener("pagehide", closes);
    // Undo stops it before this runs.
    stop.current = () => {
      sent = true;
    };
    return () => {
      clearTimeout(timer);
      removeEventListener("pagehide", closes);
      send(true);
    };
  }, [saw, project, plan, own]);
  useEffect(() => {
    if (!doubt || began < doubt.at) return;
    setDoubt(undefined);
    // Approved after all: by this press, or in another tab.
    if (newest.stage !== "approved" && newest.stage !== "done") setProblem(doubt.says);
  }, [doubt, began, newest]);
  const undo = () => {
    stop.current();
    setSaw(undefined);
  };
  useEffect(() => setProblem(undefined), [screen.stage]);

  const wrong = problem ?? trouble;
  const failed = wrong && <Trouble text={wrong} />;
  const missing = parts.setup && setupMissing(screen);
  if (screen.stage === "approved") {
    const by = screen.approved && new Date(screen.approved.at).toLocaleString();
    const unseen = screen.approved?.not_looked_at.length ?? 0;
    return (
      <Bar is={["approved"]} says={failed || <><b>You approved this. {missing ? "The building waits for you." : "The agent builds it."}</b><small>{by}{unseen > 0 && `. You didn’t look at ${many(unseen, "decision")}`}</small></>}>
        {parts.stop && can.length > 0 && (
          <Press key="stop" className="alt" isOff={busy} onClick={() => say({ on: "plan", stop: true })}>Stop</Press>
        )}
      </Bar>
    );
  }
  if (screen.stage !== "with the owner") {
    const says = { writing: "The agent is writing. You approve when it sends the plan.", done: "This is done.", dropped: "You dropped this plan. Nobody goes on with it." }[screen.stage];
    return <Bar is={[screen.stage]} says={failed || <b>{says}</b>}>{null}</Bar>;
  }
  const theirs = agentHas(screen);
  const open = screen.lines.filter((line) => line.by === "agent" && !line.closed).length;
  const unsent = drafts(at).length;
  const lines = planOf(screen).contract?.length ?? 0;
  const not = unlooked(here);
  const mayApprove = can.includes(APPROVES);
  const why =
    theirs > 0 ? <b>The agent still works on {many(theirs, "thing")} you said. You approve after that.</b>
    : open > 0 ? <><b>The agent says something that waits for you.</b><Jump to="waits" /></>
    : unsent > 0 ? <><b>You wrote something and didn’t send it.</b><Jump to="unsent" /></>
    : undefined;
  const yes = (
    <>
      <b>Your yes covers all of it: {many(lines, "line")} of the contract.</b>
      <small>
        {not > 0 && `You didn’t look at ${many(not, "decision")}. `}
        {screen.stopped ? "The agent goes on where it was." : missing ? "It is built as soon as you have set up what only you can." : "The agent builds it then, without asking again."}
      </small>
    </>
  );
  // Undo stands with the sentence, away from where Approve was pressed. Approve itself stays, and does nothing more.
  const going = saw !== undefined && (
    <div className="going">
      <b>Your yes goes out in five seconds.</b>
      <Press key="undo" className="undo" onClick={undo}>Undo</Press>
    </div>
  );
  const says = going
    || (doubt && <b>Blueprint didn’t say yes or no. The page looks whether it is approved.</b>)
    || failed || why || (mayApprove ? yes : <b>This page may answer here, and not approve.</b>);
  const isWaiting = saw !== undefined || !!doubt;
  return (
    <Bar is={["yes", isWaiting, !!why, !!first, unsent]} says={says}>
      {first && <To key="decisions" to={link(project, plan, "decide", first.key)}>Decisions</To>}
      {mayApprove && (
        <Press
          key="yes"
          className="main"
          disabled={!isWaiting && !!why}
          isOff={isWaiting || busy}
          onClick={() => {
            if (performance.now() < here.quiet.current) return setProblem("This changed just now. Look again, and press once more.");
            setProblem(undefined);
            setSaw(screen.view);
          }}
        >
          Approve
        </Press>
      )}
    </Bar>
  );
}

const unlooked = ({ screen }: Here) =>
  (planOf(screen).decisions ?? []).filter((d) => screen.seen[d.key]?.saw !== screen.marks[`decisions/${d.key}`]).length;

function Jump({ to }: { to: string }) {
  return <Press className="link" onClick={() => document.getElementById(to)?.scrollIntoView({ block: "center" })}>Show it</Press>;
}
