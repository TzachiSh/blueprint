// One plan. What is on the screen stays as it is until the owner goes on. What happens meanwhile, and what they do, is in the bar.
import type { ListGives, Screen } from "blueprint-sdk";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useLook, useSteps } from "./blueprint.ts";
import { NotLooked } from "./broke.tsx";
import { places } from "./compare.ts";
import { ActBar, Approval, barRests, shownOn, ToRead } from "./approval.tsx";
import { Whole } from "./contract.tsx";
import { DecisionCard, decisionsOf } from "./decision.tsx";
import { type Decision, type Here, Keeps, link, planOf, Stays, type Still, told, unsaved, useDraft, useHere, useOut, useSay, Where } from "./here.tsx";
import { Head } from "./head.tsx";
import { isText, kept as keptAt, names } from "./kept.ts";
import { withoutMoves, withoutReasons } from "./facts.ts";
import { arrive, hasChanged, look as looked, newsOf, see } from "./saw.ts";
import { brokenOf, isBehind as isBehindIt, type Said, textOf, useSaid } from "./said.ts";
import { t } from "./texts.ts";
import { Bar, NotLetIn, Press, Problem, State, Top, Waiting } from "./shell.tsx";

/** A plan that is built is shown with where its steps stand. */
const isBuilt = ({ stage }: Screen) => stage === "approved" || stage === "done";
const agentHas = (screen: Screen) => screen.lines.filter((line) => line.by === "owner" && !line.closed).length;

/** It waits for the yes of the owner, or for the agent before that. Or it has the yes, and shows how far it is. */
const isForAYes = ({ stage }: Screen) => stage === "with the owner" || stage === "approved";

/** What stands there now isn't what is on the screen: another text, or another screen for it. */
const isElse = (screen: Screen, now: Screen) => hasChanged(screen, now) || isForAYes(screen) !== isForAYes(now) || isBuilt(screen) !== isBuilt(now);

/** What somebody typed at a place where the whole plan has no field for it. */
function typedElsewhere(at: string, { screen, parts, can }: Here["now"], said: Said[]): string[] {
  const all = places(screen.plan);
  const hasField = (name: string) => {
    if (name.startsWith("says ")) return parts.rewrite && name.slice("says ".length) in all;
    if (name === "plan" || (name in all && (isForAYes(screen) || !name.startsWith("decisions/")))) return true;
    if (screen.approved && name in places(screen.approved.plan)) return true;
    if (screen.gone.some((one) => name === ("decision" in one ? `decisions/${one.decision}` : `contract/${one.line}`))) return true;
    return screen.lines.some((line) => line.by === "agent" && !line.closed && name === `line/${line.n}`);
  };
  // What is on its way goes out of its field by itself.
  const goes = (name: string) => said.some((one) => one.field === name && !one.why && textOf(one) === keptAt(`draft/${at}/${name}`, isText)?.trim());
  return names(`draft/${at}/`).filter((name) => !goes(name)).filter((name) => can.length === 0 || !hasField(name)).sort();
}

export function PlanPage({ project, plan, view }: { project: string; plan: string; view: string[] }) {
  const look = useLook([{ do: "read", project, plan }, { do: "list", project }]);
  const { got, no, broke, away, began, again } = look;
  const [kept, setKept] = useState<Still & { of: string; turn: number }>();
  const at = `${encodeURIComponent(project)}/${plan}`;
  // A popup of the whole plan has an address of its own, and stands on the same screen.
  const of = view[0] === "plan" ? "plan" : view.slice(0, 2).join("/");
  const known = got?.[1] as unknown as ListGives | undefined;
  const now = useMemo(() => known && { screen: got?.[0]?.result as Screen, parts: known.parts, can: known.can, began }, [got, known, began]);
  const [said, isSettled] = useSaid(at, now);
  // What became of it shows only in a look that begins after its end.
  const isBehind = said.some((one) => isBehindIt(one, began));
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
    setKept({ of, turn: (kept?.turn ?? 0) + 1, screen, parts, can, news: withoutReasons(screen, withoutMoves(newsOf(screen, base))), isAll: base.baseAll, typed: typedElsewhere(at, now, said), first });
  };
  const still = kept?.of === of ? kept : undefined;
  const [steps, goOn] = useSteps(look, false, !!kept);
  if (now && !still && isSettled && !steps) take();

  // The head of a plan stands on it whatever became of it.
  const isHead = !!still && view.length > 0;
  const title = kept ? (planOf(kept.screen).title ?? plan) : plan;
  useEffect(() => {
    document.title = `${title} · Blueprint`;
    return () => void (document.title = "Blueprint");
  }, [title]);
  const show = () => {
    take();
    scrollTo(0, 0);
  };
  const lost = now && unsaved(at, said, now);
  return (
    <>
      {!isHead && <Top isAsking={!still && !steps && !no} path={[{ name: project, to: "#/" }, { name: title }]} />}
      {now && still ? (
        <Where.Provider value={{ ...still, project, plan, at, now, said, trouble: lost ?? (no && told(no)), broke: lost ? brokenOf(said, now.began) : broke, show }}>
          <Inside view={view} turn={still.turn} />
        </Where.Provider>
      ) : steps ? (
        <>
          {steps === "without a key" ? <NotLetIn /> : (
            <NotShown title="This plan didn’t open">When this page asked for it, no project knew the key of this browser. The list of all projects says what comes next.</NotShown>
          )}
          <Bar show={now && goOn}>{now ? <b>The plan is here.</b> : <State />}</Bar>
        </>
      ) : broke ? (
        <NotLooked broke={broke} />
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
  const opens = ["whole", "about", "unsaved"].includes(view[1] ?? "");
  const part = view[0] === "plan" && !isApproval && !opens ? view[1] : undefined;
  useEffect(() => {
    if (!part) return;
    document.getElementById(part)?.scrollIntoView();
    history.replaceState(null, "", whole);
  }, [part, whole]);
  const deciding = view[0] === "decide";
  useLayoutEffect(() => (deciding ? barRests : undefined), [deciding]);
  const decision = deciding ? planOf(screen).decisions?.find((d) => d.key === view[1]) : undefined;
  const key = decision?.key;
  // The screen where they approve shows little by itself. The rest counts when it is opened.
  const shown = isApproval ? shownOn({ screen, news }, view.at(-1))?.join("\n") : undefined;
  // What the agent is still writing isn't something that the owner saw.
  const isSeen = !alone && (!deciding || !!key) && now.screen.stage !== "writing" && isForAYes(screen) === isForAYes(now.screen) && !hasChanged(screen, now.screen);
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
      <Head title={planOf(screen).title ?? plan} />
      {!deciding && <header className="head"><p><Stands /></p></header>}
      <main>
        <Stays key={`${deciding ? view.slice(0, 2).join("/") : "plan"} ${turn}`}>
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
      <Keeps key={`read ${turn}`}><ToRead path={deciding ? view.slice(2) : opens ? view.slice(1) : []} /></Keeps>
      {!deciding ? <ReadBar /> : <NextBar key={view[1]} on={`decisions/${view[1]}`} decision={decision} />}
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

/** Next leaves the decision as it is, and waits for nothing. When something is typed, it is sent first. One that is gone is left in the same way. */
function NextBar({ on, decision }: { on: string; decision: Decision | undefined }) {
  const here = useHere();
  const { project, plan, screen, can, now } = here;
  const { led, looked } = decisionsOf(here);
  const say = useSay();
  const [draft] = useDraft(on);
  const words = decision ? draft.trim() : "";
  const isGoing = useOut((one) => one.field === on && textOf(one) === words);
  const isNew = !!words && !isGoing;
  // What is typed has no other place that says it. A way tells of its own press.
  const isOut = useOut((one) => one.field === on);
  const at = led.findIndex((d) => d === decision);
  const next = [...led.slice(at + 1), ...led.slice(0, Math.max(at, 0))].find((d) => !looked(d));
  const whole = link(project, plan, "plan");
  const go = () => {
    if (decision && can.length > 0 && now.screen.stage !== "dropped") {
      if (isNew) say({ on, words }, on);
      if (!looked(decision)) say({ on, seen: true, saw: screen.marks[on] ?? "" });
    }
    location.hash = next ? link(project, plan, "decide", next.key) : whole;
  };
  return (
    <ActBar says={isOut ? t("outGoing") : undefined} isOld={hasChanged(screen, now.screen) || isBuilt(screen) !== isBuilt(now.screen)}>
      <a className="ghost to-end" href={whole}>To the end</a>
      <Press className="main to-next" onClick={go}>{isNew ? "Send, and next" : "Next"}</Press>
    </ActBar>
  );
}

/**
 * Under a plan that is only to read: the agent writes it, or it is over. Nobody approves here. When it waits for a yes, the screen for
 * that is another one, and the link leads to it.
 */
function ReadBar() {
  const { project, plan, first, screen, now } = useHere();
  const { stage } = now.screen;
  const isOther = isElse(screen, now.screen);
  return (
    <ActBar says={isOther ? undefined : t(stage === "done" ? "done" : stage === "dropped" ? "dropped" : "draft")} isOld={isOther}>
      {first && stage === "writing" && <a className="ghost to-decide" href={link(project, plan, "decide", first.key)}>{t("decisions")}</a>}
    </ActBar>
  );
}
