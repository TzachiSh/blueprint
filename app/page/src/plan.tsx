// One plan. What is on the screen stays as it is until the owner goes on. What happens meanwhile, and what they do, is in the bar.
import type { ListGives, Screen } from "blueprint-sdk";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { isOut, useBlueprint, useLook } from "./blueprint.ts";
import { places } from "./compare.ts";
import { Whole } from "./contract.tsx";
import { DecisionCard, decisionsOf } from "./decision.tsx";
import { type Decision, type Here, link, many, mayAnswer, planOf, refused, Stays, type Still, unsaved, useDraft, useHere, useSay, Where } from "./here.tsx";
import { isText, kept as keptAt, names } from "./kept.ts";
import { arrive, changes, look, newsOf, see } from "./saw.ts";
import { argsOf, hurry, isBefore, isGood, isNeeded, isOpening, isWaiting, isYes, leave, openOf, type Said, textOf, undo, useSaid, whyNot } from "./said.ts";
import { Bar, NotIn, Press, Problem, Top, Waiting } from "./shell.tsx";

/** A plan that is built is shown with where its steps stand. */
const isBuilt = ({ stage }: Screen) => stage === "approved" || stage === "done";
const agentHas = (screen: Screen) => screen.lines.filter((line) => line.by === "owner" && !line.closed).length;

/** What somebody typed at a place where the whole plan has no field for it. */
function typedElsewhere(at: string, now: Here["now"], said: Said[]): string[] {
  const { screen, parts } = now;
  const all = places(screen.plan);
  const hasField = (name: string) => {
    if (name.startsWith("says ")) return parts.rewrite && name.slice("says ".length) in all;
    if (name === "plan" || (name in all && !name.startsWith("decisions/"))) return true;
    if (screen.gone.some((one) => name === ("decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`))) return true;
    return screen.lines.some((line) => line.by === "agent" && !line.closed && name === `line/${line.n}`);
  };
  // What is on its way goes out of its field by itself.
  const goes = (name: string) => said.some((one) => one.field === name && isGood(one) && textOf(one) === keptAt(`draft/${at}/${name}`, isText)?.trim());
  return names(`draft/${at}/`).filter((name) => !goes(name)).filter((name) => !mayAnswer(now) || !hasField(name)).sort();
}

export function PlanPage({ project, plan, view }: { project: string; plan: string; view: string[] }) {
  const { got, no, away, began, again } = useLook([{ do: "read", project, plan }, { do: "list", project }]);
  const { entered } = useBlueprint();
  const [kept, setKept] = useState<Still & { of: string; turn: number }>();
  const at = `${encodeURIComponent(project)}/${plan}`;
  const of = view.join("/");
  const known = got?.[1] as unknown as ListGives | undefined;
  const now = useMemo(() => known && { screen: got?.[0]?.result as Screen, parts: known.parts, can: known.can, began }, [got, known, began]);
  const [said, isSettled] = useSaid(at, now);
  // What became of it shows only in a look that begins after its end.
  const isBehind = said.some((one) => isBefore(one, began));
  useEffect(() => {
    if (isBehind) again();
  }, [isBehind, began, again]);
  useEffect(() => {
    if (now) look(at, now.screen);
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
  if (now && !still && isSettled) take();

  const title = kept ? (planOf(kept.screen).title ?? plan) : plan;
  useEffect(() => {
    document.title = `${title} · Blueprint`;
    return () => void (document.title = "Blueprint");
  }, [title]);
  const show = () => {
    take();
    scrollTo(0, 0);
  };
  const open = openOf(at, said);
  const trouble = [unsaved(at, said, open, began), no && refused(no)].filter(Boolean).join(" ") || undefined;
  return (
    <>
      <Top path={[{ name: project, to: "#/" }, { name: title, to: kept && view[0] === "decide" ? link(project, plan, "plan") : undefined }]} />
      {now && still ? (
        <Where.Provider value={{ ...still, project, plan, at, now, said, open, changed: changes(still.screen, now.screen), trouble, show }}>
          <Inside view={view} turn={still.turn} />
        </Where.Provider>
      ) : isOut(entered, no) ? (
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
  const { project, plan, screen, now, at, first, changed } = useHere();
  const whole = link(project, plan, "plan");
  // The address of a plan alone leads to where the owner goes on.
  const to = screen.stage === "with the owner" && first ? link(project, plan, "decide", first.key) : whole;
  const alone = view.length === 0;
  useEffect(() => {
    if (alone) location.replace(to);
  }, [alone, to]);
  // An address may name a part of the whole plan, such as plan/setup. It leads there once, and then it is the address of the
  // whole plan: a reload and Back don't move the owner again.
  const part = view[0] === "plan" ? view[1] : undefined;
  useEffect(() => {
    if (!part) return;
    document.getElementById(part)?.scrollIntoView();
    history.replaceState(null, "", whole);
  }, [part, whole]);
  const deciding = view[0] === "decide";
  const decision = deciding ? planOf(screen).decisions?.find((d) => d.key === view[1]) : undefined;
  const key = decision?.key;
  // What the agent is still writing isn't something that the owner saw.
  const isSeen = !alone && (!deciding || !!key) && now.screen.stage !== "writing" && !changed.owner && !changed.agent;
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

/**
 * The bar of a plan. `children` speak of the plan on the screen, and stand there only while it is the plan. `open` is what the
 * owner said or wrote and the plan doesn't have. It always stands there, and nothing takes its place.
 */
function PlanBar({ open, children, ...others }: { open: string | undefined; children: ReactNode; jump?: (() => void) | undefined; undo?: (() => void) | undefined; stop?: (() => void) | undefined; does?: ReactNode }) {
  const { screen, now, changed, trouble, show } = useHere();
  const isOld = changed.owner || changed.agent;
  const its = open && <b>{open}</b>;
  return (
    <Bar trouble={trouble} {...others} show={isOld || isBuilt(screen) !== isBuilt(now.screen) ? show : undefined}>
      {isOld ? <>{its} <b>{changed.agent ? "There is a newer plan." : "A line you wrote is saved."} What you see is from before.</b></> : <>{children} {its}</>}
    </Bar>
  );
}

/** Next leaves the decision as it is, and waits for nothing. When something is typed, it is sent first. One that is gone is left in the same way. */
function NextBar({ on, decision }: { on: string; decision: Decision | undefined }) {
  const here = useHere();
  const { project, plan, at: name, screen, now, said } = here;
  const { led, looked, chosen, sends, fails, doubts } = decisionsOf(here);
  const say = useSay();
  const [draft] = useDraft(on);
  const may = mayAnswer(now);
  const words = decision ? draft.trim() : "";
  const out = said.find((one) => one.field === on && textOf(one) === words && isGood(one));
  const isNew = may && !!words && !out;
  const open =
    isNew ? "Next sends what you wrote to the agent."
    : out?.is === "going" || (decision && sends(decision).length > 0) ? "What you said is on its way."
    : out ? "What you said is saved."
    : words ? "What you wrote here isn’t sent."
    : undefined;
  const at = led.findIndex((d) => d === decision);
  const next = [...led.slice(at + 1), ...led.slice(0, Math.max(at, 0))].find((d) => !looked(d));
  const whole = link(project, plan, "plan");
  const go = () => {
    leave(name, (one) => argsOf(one).on === on && !!argsOf(one).choose);
    if (decision && may) {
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
      open={open}
    >
      {!decision ? "Next goes on without it."
        : now.screen.stage === "dropped" ? "You dropped this plan."
        : open ? undefined
        : doubts(decision) !== undefined ? "You can go on, and still hear of it."
        : fails(decision) !== undefined ? "Next goes on without your last press."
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
  const { project, plan, first, screen, now, can, at, said, open, changed, show } = useHere();
  const say = useSay();
  const { stage } = now.screen;
  // Whoever goes elsewhere has no Undo there.
  useEffect(() => () => hurry(at), [at]);

  const missing = now.screen.not_ready.length > 0;
  const theirs = agentHas(now.screen);
  const asked = now.screen.lines.filter((line) => line.by === "agent" && !line.closed).length;
  const isGoing = open.going.length > 0;
  const isSaved = open.saved.length > 0;
  const isTyped = open.typed.length > 0;
  const lost = open.lost.findLast(isNeeded);
  const isUnknown = open.maybe.some(isNeeded);
  /** The yes that isn't refused: on its way, saved and in no look yet, or nobody knows. */
  const yes = said.findLast((one) => isYes(one) && !whyNot(one));
  const mayUndo = !!yes && isWaiting(yes);
  // The plan is known to be another one than the one on the screen, and the page didn't look yet.
  const isOther = said.some((one) => {
    const why = whyNot(one);
    return isYes(one) && isBefore(one, now.began) && typeof why === "object" && ["saw", "plan"].includes(why.field);
  });
  const mayApprove = can.includes("approve");
  const isTheirs = stage === "with the owner";
  const isFree = isTheirs && !changed.owner && !changed.agent && !yes && !isOther && !isGoing && !isSaved;
  const toLost = ({ field, ...one }: Said) => {
    const { on = "" } = argsOf(one);
    if (field !== undefined) return jump(document.querySelector(".unsent"), show);
    if (on.startsWith("decisions/")) return void (location.hash = link(project, plan, "decide", on.slice("decisions/".length)));
    // They see there that it isn't so, and press again if they want it.
    leave(at, ({ id }) => id === one.id);
    jump(document.getElementById(on.replace("line/", "line-")), show);
  };
  /** What else keeps them from approving, and the way there. */
  const why: { says: string; to?: () => void } | undefined =
    lost ? { says: "Look at it, then approve.", to: () => toLost(lost) }
    : isUnknown ? { says: "You approve after that." }
    : theirs > 0 ? { says: `The agent still works on ${many(theirs, "thing")} you said. You approve after that.` }
    : asked > 0 ? { says: "The agent says something that waits for you.", to: () => jump(document.querySelector("#waits"), show) }
    : undefined;
  /** What they said or wrote and the plan doesn't have, but for what isn't saved: the bar names that. */
  const isntIn = [
    mayUndo ? (isGoing ? "Your yes goes out when what you said is saved, and not before five seconds." : isUnknown ? "Your yes waits until that is saved." : "Your yes goes out in five seconds.")
    : yes && { going: "Your yes is on its way.", saved: "Your yes is saved.", unknown: "Blueprint didn’t say yes or no. The page looks whether it is approved.", not: "" }[yes.is],
    isGoing && !mayUndo && "What you said is on its way.",
    isSaved && !isGoing && "What you said is saved.",
    isTyped && (mayAnswer(now) ? "You wrote something and didn’t send it." : "What you wrote and didn’t send stays here."),
  ].filter(Boolean).join(" ") || undefined;
  const says = () => {
    if (stage === "writing") return <b>The agent is writing. You approve when it sends the plan.</b>;
    if (stage === "done") return <b>This is done.</b>;
    if (stage === "dropped") return <b>You dropped this plan. Nobody goes on with it.</b>;
    if (stage === "approved") {
      const { approved } = now.screen;
      const unseen = approved?.not_looked_at.length ?? 0;
      // It may be open again, so nobody can say what the agent does. What is said of a Stop says that.
      const maybe = [...open.maybe, ...open.saved].filter(isOpening);
      if (maybe.length > 0) return !maybe.some((one) => argsOf(one).stop) && <b>You approved this.</b>;
      return (
        <>
          <b>You approved this. {missing ? "The building waits for you." : "The agent builds it."}</b>
          {!isntIn && <small>{approved && new Date(approved.at).toLocaleString()}{unseen > 0 && `. You didn’t look at ${many(unseen, "decision")}`}</small>}
        </>
      );
    }
    if (why || isntIn) return !yes && why && <b>{why.says}</b>;
    if (!mayApprove) return <b>This page may answer here, and not approve.</b>;
    const not = now.screen.not_looked_at.length;
    return (
      <>
        <b>Your yes covers all of it: {many(planOf(screen).contract?.length ?? 0, "line")} of the contract.</b>
        <small>
          {not > 0 && `You didn’t look at ${many(not, "decision")}. `}
          {now.screen.stopped ? "The agent goes on where it was." : missing ? "It is built as soon as you have set up what only you can." : "After your yes the agent builds it, without asking again."}
        </small>
      </>
    );
  };
  return (
    <PlanBar
      jump={!isFree ? undefined : why ? why.to : isTyped ? () => jump(document.querySelector(".unsent"), show) : undefined}
      undo={mayUndo ? () => undo(at) : undefined}
      stop={stage === "approved" && now.parts.stop && can.length > 0 && !isGoing && !isSaved ? () => say({ on: "plan", stop: true }) : undefined}
      does={
        <>
          {first && !isBuilt(screen) && screen.stage !== "dropped" && <a className="alt to-decide" href={link(project, plan, "decide", first.key)}>Decisions</a>}
          <Press
            className="main yes"
            isAway={!mayApprove || !(isTheirs || stage === "approved")}
            isOff={!isFree || !!why || isTyped}
            onClick={() => say("approve")}
          >
            {stage === "approved" ? "Approved" : "Approve"}
          </Press>
        </>
      }
      open={isntIn}
    >
      {says()}
    </PlanBar>
  );
}
