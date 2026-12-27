// One plan. What is on the screen stays as it is until the owner goes on. What happens meanwhile, and what they do, is in the bar.
import type { Asked, ListGives, Screen } from "blueprint-sdk";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isOut as isOutside, press, refusal, useBlueprint, useLook } from "./blueprint.ts";
import { places } from "./compare.ts";
import { Whole } from "./contract.tsx";
import { DecisionCard, decisionsOf } from "./decision.tsx";
import { type Decision, type Here, link, many, planOf, Stays, type Still, told, unsaved, useDraft, useHere, useOut, useSay, Where } from "./here.tsx";
import { drafts, version, watch } from "./kept.ts";
import { arrive, hasChanged, newsOf, see } from "./saw.ts";
import { inTurn, isOut, isUnsaved, leave, type Said, saidOn, useSaid } from "./said.ts";
import { Bar, NotIn, Press, Problem, Top, Waiting } from "./shell.tsx";

/** A plan that is built is shown with where its steps stand. */
const isBuilt = ({ stage }: Screen) => stage === "approved" || stage === "done";
const agentHas = (screen: Screen) => screen.lines.filter((line) => line.by === "owner" && !line.closed).length;

/** What somebody typed at a place where the whole plan has no field for it. */
function typedElsewhere(at: string, { screen, parts, can }: Here["now"], said: readonly Said[]): string[] {
  const all = places(screen.plan);
  const hasField = (name: string) => {
    if (name.startsWith("says ")) return parts.rewrite && name.slice("says ".length) in all;
    if (name === "plan" || (name in all && !name.startsWith("decisions/"))) return true;
    if (screen.gone.some((one) => name === ("decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`))) return true;
    return screen.lines.some((line) => line.by === "agent" && !line.closed && name === `line/${line.n}`);
  };
  // What is on its way goes out of its field by itself.
  const goes = (name: string) => said.some((one) => one.field === name && !one.why && one.ended === undefined);
  return drafts(at).filter((name) => !goes(name)).filter((name) => can.length === 0 || !hasField(name)).sort();
}

export function PlanPage({ project, plan, view }: { project: string; plan: string; view: string[] }) {
  const { got, no, away, began, again } = useLook([{ do: "read", project, plan }, { do: "list", project }]);
  const { entered } = useBlueprint();
  const [kept, setKept] = useState<Still & { of: string; turn: number }>();
  const at = `${encodeURIComponent(project)}/${plan}`;
  const said = useSaid(at);
  const of = view.join("/");
  const known = got?.[1] as unknown as ListGives | undefined;
  const now = useMemo(() => known && { screen: got?.[0]?.result as Screen, parts: known.parts, can: known.can, began }, [got, known, began]);
  /** The owner went on, or asks for the new one. */
  const take = () => {
    if (!now) return;
    const { screen, parts, can } = now;
    const base = arrive(at, screen);
    const { first } = decisionsOf({ screen, parts, now, said });
    setKept({ of, turn: (kept?.turn ?? 0) + 1, screen, parts, can, news: newsOf(screen, base), isAll: base.baseAll, typed: typedElsewhere(at, now, said), first });
  };
  // Only the answer got lost: Blueprint has the choice after all.
  useLayoutEffect(() => {
    const has = (one: Said) => began > (one.ended ?? began) && !!now?.screen.lines.some((line) => line.on === one.on && !line.closed && line.words === one.way);
    if (said.some((one) => one.why && has(one))) leave(at, has);
  }, [at, said, now, began]);
  const still = kept?.of === of ? kept : undefined;
  if (now && !still) take();

  const title = kept ? (planOf(kept.screen).title ?? plan) : plan;
  useEffect(() => {
    document.title = `${title} · Blueprint`;
    return () => void (document.title = "Blueprint");
  }, [title]);
  const show = () => {
    take();
    scrollTo(0, 0);
  };
  return (
    <>
      <Top path={[{ name: project, to: "#/" }, { name: title, to: kept && view[0] === "decide" ? link(project, plan, "plan") : undefined }]} />
      {now && still ? (
        <Where.Provider value={{ ...still, project, plan, at, now, again, said, trouble: unsaved(at, said) ?? (no && told(no)), show }}>
          <Inside view={view} turn={still.turn} />
        </Where.Provider>
      ) : isOutside(entered, no) ? (
        <NotIn />
      ) : no ? (
        <Problem title={no.field === "plan" || no.field === "project" ? "There is no such plan here" : "This can’t be shown"}>
          <p dir="auto">{no.says}.</p>
          <p><a href="#/">All projects</a></p>
        </Problem>
      ) : (
        <Waiting away={away} />
      )}
    </>
  );
}

function Inside({ view, turn }: { view: string[]; turn: number }) {
  const { project, plan, screen, now, at, first } = useHere();
  const whole = link(project, plan, "plan");
  // The address of a plan alone leads to where the owner goes on.
  const to = screen.stage === "with the owner" && first ? link(project, plan, "decide", first.key) : whole;
  const alone = view.length === 0;
  useEffect(() => {
    if (alone) location.replace(to);
  }, [alone, to]);
  const deciding = view[0] === "decide";
  const decision = deciding ? planOf(screen).decisions?.find((d) => d.key === view[1]) : undefined;
  const key = decision?.key;
  // What the agent is still writing isn't something that the owner saw.
  const isSeen = !alone && (!deciding || !!key) && now.screen.stage !== "writing" && !hasChanged(screen, now.screen);
  useEffect(() => {
    if (!isSeen) return;
    const mark = () => document.visibilityState === "visible" && see(at, screen, key ? [`decisions/${key}`, "title"] : undefined);
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [isSeen, key, screen, at]);
  if (alone) return <Waiting away={false} />;
  return (
    <>
      <header className="head">
        <h1 dir="auto">{planOf(screen).title ?? plan}</h1>
        <p><Stands /></p>
      </header>
      <main>
        <Stays key={`${view.join("/")} ${turn}`}>
          {!deciding ? <Whole /> : decision ? (
            <>
              <Way decision={decision} />
              <DecisionCard decision={decision} />
            </>
          ) : (
            <Problem title="This decision isn’t in the plan any more"><p><a href={whole}>The whole plan</a></p></Problem>
          )}
        </Stays>
      </main>
      {!deciding ? <ApproveBar key="plan" /> : decision ? <NextBar key={decision.key} decision={decision} /> : <PlanBar key="gone" does={<></>}>{null}</PlanBar>}
    </>
  );
}

/** Something that only the owner can set up isn't marked, or was written anew since. */
const setupMissing = (screen: Screen) =>
  (planOf(screen).setup ?? []).some((one) => screen.ready[one.key]?.saw !== screen.marks[`setup/${one.key}`]);

/** Where the plan stands, in one sentence. */
function Stands() {
  const { screen, parts } = useHere().now;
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
  const here = useHere();
  const { project, plan } = here;
  const { led, looked, chosen } = decisionsOf(here);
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

/** The bar of a plan. It says when the plan isn't any more what stands on the screen. */
function PlanBar({ children, ...others }: { children: ReactNode; trouble?: string | undefined; jump?: (() => void) | undefined; undo?: (() => void) | undefined; stop?: (() => void) | undefined; does?: ReactNode }) {
  const { screen, now, trouble, show } = useHere();
  const isOld = hasChanged(screen, now.screen);
  return (
    <Bar trouble={trouble} {...others} show={isOld || isBuilt(screen) !== isBuilt(now.screen) ? show : undefined}>
      {isOld ? <b>There is a newer plan. What you see is from before.</b> : children}
    </Bar>
  );
}

/** Next leaves the decision as it is, and waits for nothing. When something is typed, it is sent first. */
function NextBar({ decision }: { decision: Decision }) {
  const here = useHere();
  const { project, plan, at: name, screen, can, now } = here;
  const { led, looked, chosen, sends } = decisionsOf(here);
  const say = useSay();
  const on = `decisions/${decision.key}`;
  const [draft] = useDraft(on);
  const at = led.findIndex((d) => d.key === decision.key);
  const next = [...led.slice(at + 1), ...led.slice(0, Math.max(at, 0))].find((d) => !looked(d) && !chosen(d));
  const whole = link(project, plan, "plan");
  const to = next ? link(project, plan, "decide", next.key) : whole;
  const isGoing = useOut((one) => one.field === on);
  const go = () => {
    leave(name, (one) => one.on === on && one.way !== undefined);
    if (can.length > 0 && now.screen.stage !== "dropped") {
      if (draft.trim() && !isGoing) void say({ on, words: draft.trim() }, on);
      if (!looked(decision)) void say({ on, seen: true, saw: screen.marks[on] ?? "" });
    }
    location.hash = to;
  };
  return (
    <PlanBar
      does={
        <>
          <a className="alt to-end" href={whole}>To the end</a>
          <Press className="main to-next" onClick={go}>{draft.trim() ? "Send, and next" : "Next"}</Press>
        </>
      }
    >
      {draft.trim() ? "What you wrote is sent to the agent." : sends(decision).length > 0 ? "What you press is on its way." : chosen(decision) ? "Your way stays." : "Next leaves it like this."}
    </PlanBar>
  );
}

/** To what keeps the owner from approving. It opens whatever is closed around it. */
function jump(to: string, show: () => void) {
  const one = document.querySelector(to);
  if (!one) return show();
  const closed: Element[] = [];
  for (let at = one.closest("details"); at; at = at.parentElement?.closest("details") ?? null) if (!at.open) closed.unshift(at);
  for (const fold of closed) fold.querySelector("summary")?.click();
  one.scrollIntoView({ block: "center" });
}

/** So long the owner can take an approval back before it is sent. */
const UNDO = 5000;

function ApproveBar() {
  const here = useHere();
  const { project, plan, first, screen, now, can, at, again, said, trouble, show } = here;
  const say = useSay();
  const [problem, setProblem] = useState<string>();
  const [saw, setSaw] = useState<string>();
  /** The yes is out. `says` is there when it was refused, or its answer got lost. What is so stands in the plan, in a look that began after `at`. */
  const [doubt, setDoubt] = useState<{ at: number; says?: string }>();
  useSyncExternalStore(watch, version);
  const { stage } = now.screen;

  // The page sends it after five seconds, and at once when it closes or the owner goes elsewhere: they did press.
  const stop = useRef(() => {});
  useEffect(() => {
    if (saw === undefined) return;
    const ask: Asked = { do: "approve", project, plan, args: { saw } };
    let sent = false;
    const send = (last: boolean) => {
      if (sent) return;
      sent = true;
      const ends = (says?: string) => {
        setSaw(undefined);
        setDoubt({ at: performance.now(), says });
        again();
      };
      // It goes out after all that they said before, and not at all when some of that isn't saved.
      inTurn(at, async () => (saidOn(at).some((one) => isUnsaved(at, one)) ? undefined : press(ask, saw, last))).then(
        (answer) => {
          if (!answer) return ends("Something that you said isn’t saved, so nothing is approved.");
          const no = refusal(answer);
          if (!no) return ends();
          ends(no.field === "saw" ? "The plan changed since you looked, so nothing is approved. Look at the new one." : told(no));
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
  }, [saw, project, plan, at, again]);
  useEffect(() => {
    if (!doubt || now.began < doubt.at) return;
    setDoubt(undefined);
    // Approved after all: by this press, or in another tab.
    if (stage !== "approved" && stage !== "done") setProblem(doubt.says);
  }, [doubt, now.began, stage]);
  const undo = () => {
    stop.current();
    setSaw(undefined);
  };
  useEffect(() => setProblem(undefined), [stage]);

  const missing = now.parts.setup && setupMissing(now.screen);
  const theirs = agentHas(now.screen);
  const open = now.screen.lines.filter((line) => line.by === "agent" && !line.closed).length;
  const unsent = drafts(at).length;
  const isGoing = said.some((one) => isOut(one, now.began));
  const lost = said.findLast((one) => one.why && one.way !== undefined);
  const why =
    hasChanged(screen, now.screen) ? "" // The bar says it.
    : isGoing ? "What you said is on its way. You approve when it is saved."
    : lost ? "Your choice isn’t saved. You approve after you looked at it again."
    : theirs > 0 ? `The agent still works on ${many(theirs, "thing")} you said. You approve after that.`
    : open > 0 ? "The agent says something that waits for you."
    : unsent > 0 ? "You wrote something and didn’t send it."
    : undefined;
  const mayApprove = can.includes("approve");
  const isWaiting = saw !== undefined || !!doubt;
  const says = () => {
    if (stage === "writing") return <b>The agent is writing. You approve when it sends the plan.</b>;
    if (stage === "done") return <b>This is done.</b>;
    if (stage === "dropped") return <b>You dropped this plan. Nobody goes on with it.</b>;
    if (stage === "approved") {
      const { approved } = now.screen;
      const unseen = approved?.not_looked_at.length ?? 0;
      return (
        <>
          <b>You approved this. {missing ? "The building waits for you." : "The agent builds it."}</b>
          <small>{approved && new Date(approved.at).toLocaleString()}{unseen > 0 && `. You didn’t look at ${many(unseen, "decision")}`}</small>
        </>
      );
    }
    if (saw !== undefined) return <b>Your yes goes out in five seconds.</b>;
    if (doubt?.says) return <b>Blueprint didn’t say yes or no. The page looks whether it is approved.</b>;
    if (why !== undefined) return <b>{why}</b>;
    if (!mayApprove) return <b>This page may answer here, and not approve.</b>;
    const not = unlooked(now.screen);
    return (
      <>
        <b>Your yes covers all of it: {many(planOf(screen).contract?.length ?? 0, "line")} of the contract.</b>
        <small>
          {not > 0 && `You didn’t look at ${many(not, "decision")}. `}
          {now.screen.stopped ? "The agent goes on where it was." : missing ? "It is built as soon as you have set up what only you can." : "The agent builds it then, without asking again."}
        </small>
      </>
    );
  };
  const isTheirs = stage === "with the owner";
  const jumps =
    !isTheirs || !why || isWaiting || isGoing ? undefined
    : lost ? () => void (location.hash = link(project, plan, "decide", lost.on.slice("decisions/".length)))
    : theirs === 0 ? () => jump(open > 0 ? "#waits" : ".unsent", show)
    : undefined;
  return (
    <PlanBar
      trouble={problem ?? trouble}
      jump={jumps}
      undo={saw === undefined ? undefined : undo}
      stop={stage === "approved" && now.parts.stop && can.length > 0 && !isGoing ? () => say({ on: "plan", stop: true }) : undefined}
      does={
        <>
          {first && !isBuilt(screen) && screen.stage !== "dropped" && <a className="alt to-decide" href={link(project, plan, "decide", first.key)}>Decisions</a>}
          <Press
            className="main yes"
            isAway={!mayApprove || !(isTheirs || stage === "approved")}
            isOff={!isTheirs || isWaiting || why !== undefined}
            onClick={() => {
              setProblem(undefined);
              setSaw(now.screen.view);
            }}
          >
            {stage === "approved" ? "Approved" : "Approve"}
          </Press>
        </>
      }
    >
      {says()}
    </PlanBar>
  );
}

const unlooked = (screen: Screen) =>
  (planOf(screen).decisions ?? []).filter((d) => screen.seen[d.key]?.saw !== screen.marks[`decisions/${d.key}`]).length;
