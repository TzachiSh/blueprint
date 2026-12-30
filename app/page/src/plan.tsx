// One plan. What is on the screen stays as it is until the owner goes on. What happens meanwhile, and what they do, is in the bar.
import type { ListGives, Screen } from "blueprint-sdk";
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLook, useSteps } from "./blueprint.ts";
import { places } from "./compare.ts";
import { Approval, shownOn, ToRead } from "./approval.tsx";
import { Whole } from "./contract.tsx";
import { DecisionCard, decisionsOf } from "./decision.tsx";
import { type Decision, type Here, Keeps, link, many, planOf, Stays, type Still, told, unsaved, useDraft, useHere, useOut, useSay, Where } from "./here.tsx";
import { Head } from "./head.tsx";
import { isText, kept as keptAt, names, version, watch } from "./kept.ts";
import { arrive, hasChanged, look as looked, newsOf, see } from "./saw.ts";
import { argsOf, hurry, isInDoubt, isLost, isYes, leave, type Said, textOf, undo, useSaid } from "./said.ts";
import { Bar, NotLetIn, Press, Problem, State, Top, Waiting } from "./shell.tsx";

/** A plan that is built is shown with where its steps stand. */
const isBuilt = ({ stage }: Screen) => stage === "approved" || stage === "done";
const agentHas = (screen: Screen) => screen.lines.filter((line) => line.by === "owner" && !line.closed).length;

/** It waits for the yes of the owner, or for the agent before that. Or it has the yes, and shows how far it is. */
const isForAYes = ({ stage }: Screen) => stage === "with the owner" || stage === "approved";

/** What somebody typed at a place where the whole plan has no field for it. */
function typedElsewhere(at: string, { screen, parts, can }: Here["now"], said: Said[]): string[] {
  const all = places(screen.plan);
  const hasField = (name: string) => {
    if (name.startsWith("says ")) return parts.rewrite && name.slice("says ".length) in all;
    if (name === "plan" || (name in all && (isForAYes(screen) || !name.startsWith("decisions/")))) return true;
    if (screen.gone.some((one) => name === ("decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`))) return true;
    return screen.lines.some((line) => line.by === "agent" && !line.closed && name === `line/${line.n}`);
  };
  // What is on its way goes out of its field by itself.
  const goes = (name: string) => said.some((one) => one.field === name && !one.why && textOf(one) === keptAt(`draft/${at}/${name}`, isText)?.trim());
  return names(`draft/${at}/`).filter((name) => !goes(name)).filter((name) => can.length === 0 || !hasField(name)).sort();
}

export function PlanPage({ project, plan, view }: { project: string; plan: string; view: string[] }) {
  const look = useLook([{ do: "read", project, plan }, { do: "list", project }]);
  const { got, no, away, began, again } = look;
  const [kept, setKept] = useState<Still & { of: string; turn: number }>();
  const at = `${encodeURIComponent(project)}/${plan}`;
  // A popup of the whole plan has an address of its own, and stands on the same screen.
  const of = view[0] === "plan" ? "plan" : view.join("/");
  const known = got?.[1] as unknown as ListGives | undefined;
  const now = useMemo(() => known && { screen: got?.[0]?.result as Screen, parts: known.parts, can: known.can, began }, [got, known, began]);
  const [said, isSettled] = useSaid(at, now);
  // What became of it shows only in a look that begins after its end.
  const isBehind = said.some((one) => (one.ended ?? 0) > began);
  useEffect(() => {
    if (isBehind) again();
  }, [isBehind, began, again]);
  useEffect(() => {
    if (now) looked(at, now.screen);
  }, [at, now]);
  /** The owner went on, or asks for the new one. */
  const take = () => {
    if (!now) return;
    const { screen, parts, can } = now;
    const base = arrive(at, screen);
    const { first } = decisionsOf({ screen, parts, now, said });
    setKept({ of, turn: (kept?.turn ?? 0) + 1, screen, parts, can, news: newsOf(screen, base), isAll: base.baseAll, typed: typedElsewhere(at, now, said), first });
  };
  const still = kept?.of === of ? kept : undefined;
  const [steps, goOn] = useSteps(look, false, !!kept);
  if (now && !still && isSettled && !steps) take();

  // The head of a plan stands on it whatever became of it.
  const isHead = !!still && view[0] === "plan";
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
      {!isHead && <Top isAsking={!still && !steps && !no} isShort={view[0] === "decide"} path={[{ name: project, to: "#/" }, { name: title, to: kept && view[0] === "decide" ? link(project, plan, "plan") : undefined }]} />}
      {now && still ? (
        <Where.Provider value={{ ...still, project, plan, at, now, said, trouble: unsaved(at, said, now) ?? (no && told(no)), show }}>
          <Inside view={view} turn={still.turn} />
        </Where.Provider>
      ) : steps ? (
        <>
          {steps === "without a key" ? <NotLetIn /> : (
            <NotShown title="This plan didn’t open">When this page asked for it, no project knew the key of this browser. The list of all projects says what comes next.</NotShown>
          )}
          <Bar show={now && goOn}>{now ? <b>The plan is here.</b> : <State />}</Bar>
        </>
      ) : no ? (
        <NotShown title={no.field === "plan" || no.field === "project" ? "There is no such plan here" : "This can’t be shown"}>{no.says}.</NotShown>
      ) : (
        <Waiting away={away} />
      )}
    </>
  );
}

/** Why the plan isn't there, and the way on. */
function NotShown({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main>
      <section className="card start">
        <h1>{title}</h1>
        <p dir="auto">{children}</p>
        <p><a href="#/">All projects</a></p>
      </section>
    </main>
  );
}

function Inside({ view, turn }: { view: string[]; turn: number }) {
  const { project, plan, screen, news, now, at, first } = useHere();
  const whole = link(project, plan, "plan");
  // The address of a plan alone leads to where the owner goes on.
  const to = screen.stage === "with the owner" && first ? link(project, plan, "decide", first.key) : whole;
  const alone = view.length === 0;
  useEffect(() => {
    if (alone) location.replace(to);
  }, [alone, to]);
  // An address may name a part of the whole plan, such as plan/setup. It leads there once, and then it is the address of the
  // whole plan: a reload and Back don't move the owner again.
  const isApproval = view[0] === "plan" && isForAYes(screen);
  const opens = view[1] === "whole" || view[1] === "about";
  const part = view[0] === "plan" && !isApproval && !opens ? view[1] : undefined;
  useEffect(() => {
    if (!part) return;
    document.getElementById(part)?.scrollIntoView();
    history.replaceState(null, "", whole);
  }, [part, whole]);
  const deciding = view[0] === "decide";
  const decision = deciding ? planOf(screen).decisions?.find((d) => d.key === view[1]) : undefined;
  const key = decision?.key;
  // The screen where they approve shows little by itself. The rest counts when it is opened.
  const shown = isApproval ? shownOn({ screen, news }, view.at(-1))?.join("\n") : undefined;
  // What the agent is still writing isn't something that the owner saw.
  const isSeen = !alone && (!deciding || !!key) && now.screen.stage !== "writing" && !hasChanged(screen, now.screen);
  useEffect(() => {
    if (!isSeen) return;
    const mark = () => document.visibilityState === "visible" && see(at, screen, key ? [`decisions/${key}`, "title"] : shown?.split("\n"));
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [isSeen, key, shown, screen, at]);
  if (alone) return <Waiting away={false} />;
  if (isApproval) return <Keeps key={`plan ${turn}`}><Approval path={view.slice(1)} /></Keeps>;
  return (
    <>
      {!deciding && <Head title={planOf(screen).title ?? plan} />}
      <header className="head">
        {deciding && <h1 dir="auto">{planOf(screen).title ?? plan}</h1>}
        <p><Stands /></p>
      </header>
      <main>
        <Stays key={`${deciding ? view.join("/") : "plan"} ${turn}`}>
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
      {!deciding && <Keeps key={`read ${turn}`}><ToRead path={opens ? view.slice(1) : []} /></Keeps>}
      {!deciding ? <ApproveBar key="plan" /> : <NextBar key={view[1]} on={`decisions/${view[1]}`} decision={decision} />}
    </>
  );
}

/** Where the plan stands, in one sentence. */
function Stands() {
  const { screen } = useHere().now;
  const says = {
    writing: "The agent is writing it",
    "with the owner": agentHas(screen) > 0 ? "The agent works on what you said" : screen.stopped ? "You stopped the building" : "It waits for you",
    approved: "Approved",
    done: "Done",
    dropped: "Dropped",
  }[screen.stage];
  const waits = screen.stage === "approved" && screen.not_ready.length > 0;
  return <>{says}{waits && ". The building waits for what only you can set up"}</>;
}

/** Which decision this is, of those that the owner is led through. */
function Way({ decision }: { decision: Decision }) {
  const here = useHere();
  const { project, plan } = here;
  const { led, looked } = decisionsOf(here);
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
              className={looked(d) ? "seen" : undefined}
              aria-label={`${n + 1}. ${d.about}${looked(d) ? ", looked at" : ""}`}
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
function PlanBar({ children, ...others }: { children: ReactNode; jump?: (() => void) | undefined; undo?: (() => void) | undefined; stop?: (() => void) | undefined; does?: ReactNode }) {
  const { screen, now, trouble, show } = useHere();
  const isOld = hasChanged(screen, now.screen);
  return (
    <Bar trouble={trouble} {...others} show={isOld || isBuilt(screen) !== isBuilt(now.screen) ? show : undefined}>
      {isOld ? <b>There is a newer plan. What you see is from before.</b> : children}
    </Bar>
  );
}

/** Next leaves the decision as it is, and waits for nothing. When something is typed, it is sent first. One that is gone is left in the same way. */
function NextBar({ on, decision }: { on: string; decision: Decision | undefined }) {
  const here = useHere();
  const { project, plan, at: name, screen, can, now } = here;
  const { led, looked, chosen, sends } = decisionsOf(here);
  const say = useSay();
  const [draft] = useDraft(on);
  const words = decision ? draft.trim() : "";
  const isGoing = useOut((one) => one.field === on && textOf(one) === words);
  const isNew = !!words && !isGoing;
  const at = led.findIndex((d) => d === decision);
  const next = [...led.slice(at + 1), ...led.slice(0, Math.max(at, 0))].find((d) => !looked(d));
  const whole = link(project, plan, "plan");
  const go = () => {
    leave(name, (one) => argsOf(one).on === on && !!argsOf(one).choose);
    if (decision && can.length > 0 && now.screen.stage !== "dropped") {
      if (isNew) say({ on, words }, on);
      if (!looked(decision)) say({ on, seen: true, saw: screen.marks[on] ?? "" });
    }
    location.hash = next ? link(project, plan, "decide", next.key) : whole;
  };
  return (
    <PlanBar
      does={
        <>
          <a className="alt to-end" href={whole}>To the end</a>
          <Press className="main to-next" onClick={go}>{isNew ? "Send, and next" : "Next"}</Press>
        </>
      }
    >
      {!decision ? "Next goes on without it."
        : isNew ? "Next sends what you wrote to the agent."
        : isGoing || sends(decision).length > 0 ? "What you said is on its way."
        : chosen(decision) ? "Your way stays."
        : "Next leaves it like this."}
    </PlanBar>
  );
}

/** To what keeps the owner from approving. It opens whatever is closed around it. */
function jump(one: Element | null, show: () => void) {
  if (!one) return show();
  const closed: Element[] = [];
  for (let at = one.closest("details"); at; at = at.parentElement?.closest("details") ?? null) if (!at.open) closed.unshift(at);
  for (const fold of closed) fold.querySelector("summary")?.click();
  one.scrollIntoView({ block: "center" });
}

function ApproveBar() {
  const { project, plan, first, screen, now, can, at, said, show } = useHere();
  const say = useSay();
  useSyncExternalStore(watch, version);
  const { stage } = now.screen;
  // Whoever goes elsewhere has no Undo there.
  useEffect(() => () => hurry(at), [at]);

  const missing = now.screen.not_ready.length > 0;
  const theirs = agentHas(now.screen);
  const open = now.screen.lines.filter((line) => line.by === "agent" && !line.closed).length;
  const unsent = names(`draft/${at}/`).length;
  const isGoing = said.some((one) => !one.why && !isYes(one));
  const lost = said.findLast(isLost);
  /** The yes on its way, or in doubt. */
  const yes = said.findLast((one) => isYes(one) && (!one.why || isInDoubt(one, now.began)));
  const mayUndo = !!yes && !yes.isOut && yes.ended === undefined;
  const why =
    hasChanged(screen, now.screen) ? "" // The bar says it.
    : isGoing ? "What you said is on its way. You approve when it is saved."
    : lost ? "Something that you said isn’t saved. You approve after you looked at it again."
    : theirs > 0 ? `The agent still works on ${many(theirs, "thing")} you said. You approve after that.`
    : open > 0 ? "The agent says something that waits for you."
    : unsent > 0 ? "You wrote something and didn’t send it."
    : undefined;
  const mayApprove = can.includes("approve");
  const says = () => {
    if (stage === "writing") return <b>The agent is writing. You approve when it sends the plan.</b>;
    if (stage === "done") return <b>This is done.</b>;
    if (stage === "dropped") return <b>You dropped this plan. Nobody goes on with it.</b>;
    if (stage === "approved") {
      if (isGoing) return <b>What you said is on its way.</b>;
      const { approved } = now.screen;
      const unseen = approved?.not_looked_at.length ?? 0;
      return (
        <>
          <b>You approved this. {missing ? "The building waits for you." : "The agent builds it."}</b>
          <small>{approved && new Date(approved.at).toLocaleString()}{unseen > 0 && `. You didn’t look at ${many(unseen, "decision")}`}</small>
        </>
      );
    }
    if (mayUndo) return <b>{isGoing ? "Your yes goes out when what you said is saved, and not before five seconds." : "Your yes goes out in five seconds."}</b>;
    if (yes) return <b>{yes.why ? "Blueprint didn’t say yes or no. The page looks whether it is approved." : "Your yes is on its way."}</b>;
    if (why !== undefined) return <b>{why}</b>;
    if (!mayApprove) return <b>This page may answer here, and not approve.</b>;
    const not = now.screen.not_looked_at.length;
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
  const toLost = ({ field, ...one }: Said) => {
    const { on = "" } = argsOf(one);
    if (field !== undefined) return jump(document.querySelector(".unsent"), show);
    if (on.startsWith("decisions/")) return void (location.hash = link(project, plan, "decide", on.slice("decisions/".length)));
    // They see there that it isn't so, and press again if they want it.
    leave(at, ({ id }) => id === one.id);
    jump(document.getElementById(on.replace("line/", "line-")), show);
  };
  const jumps =
    !isTheirs || !why || yes || isGoing ? undefined
    : lost ? () => toLost(lost)
    : theirs === 0 ? () => jump(document.querySelector(open > 0 ? "#waits" : ".unsent"), show)
    : undefined;
  return (
    <PlanBar
      jump={jumps}
      undo={mayUndo ? () => undo(at) : undefined}
      stop={stage === "approved" && now.parts.stop && can.length > 0 && !isGoing ? () => say({ on: "plan", stop: true }) : undefined}
      does={
        <>
          {first && !isBuilt(screen) && screen.stage !== "dropped" && <a className="alt to-decide" href={link(project, plan, "decide", first.key)}>Decisions</a>}
          <Press
            className="main yes"
            isAway={!mayApprove || !(isTheirs || stage === "approved")}
            isOff={!isTheirs || !!yes || why !== undefined}
            onClick={() => say("approve")}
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
