// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: app/page/checks/plan.spec.ts
import type { Answer, Asked, Item, ListGives, ProjectsGives, Stage, TodoGives } from "blueprint-sdk";
import { useEffect, useState } from "react";
import { useBlueprint, useLook, useSteps } from "./blueprint.ts";
import { NotLooked } from "./broke.tsx";
import { same } from "./compare.ts";
import { link, many, told } from "./here.tsx";
import { PlanPage } from "./plan.tsx";
import { type Fate, fates, resume } from "./said.ts";
import { Bar, NotLetIn, Press, Problem, Start, State, Top, Waiting } from "./shell.tsx";
import { t } from "./texts.ts";

/** The address: #/<project>/<plan>, and what of it. */
function useAddress(): string[] {
  const read = () => {
    try {
      return location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
      return [];
    }
  };
  const [address, setAddress] = useState(read);
  useEffect(() => {
    const look = () => setAddress(read());
    // The second click of a double one is for the screen where the first one was. It does nothing on the one that it led to.
    let first = location.hash;
    const press = (e: MouseEvent) => {
      if (e.detail < 2) first = location.hash;
      else if (first !== location.hash) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    addEventListener("hashchange", look);
    addEventListener("click", press, true);
    return () => {
      removeEventListener("hashchange", look);
      removeEventListener("click", press, true);
    };
  }, []);
  return address;
}

export function Page() {
  const [project, plan, ...view] = useAddress();
  const { entered } = useBlueprint();
  useEffect(() => {
    if (entered !== "not yet") resume();
  }, [entered]);
  if (project && plan) return <PlanPage key={`${project}/${plan}`} project={project} plan={plan} view={view} />;
  return <Projects />;
}

/** The yes was for an earlier version. */
const isLate = (fate: Fate) => fate === "before" || (typeof fate === "object" && fate.field === "saw");
/** What the line says of a yes that isn't in the plan. */
const notIn = (fate: Exclude<Fate, "open">) => t(isLate(fate) ? "yesNoCount" : "yesNotOut");

type Waits = { says: string; why: string; words?: string; more?: string; does: string; to: string[]; turn: number };
/** What a plan waits for, when that is the owner. What holds up an agent has the first turn. `why` says only what `todo` tells. */
function waitsFor(what: Item[], fate: Fate | undefined): Waits | undefined {
  const words = what.flatMap((one) => ("line" in one ? [one.words] : []));
  const missing = what.flatMap((one) => ("set up" in one ? one["set up"] : []));
  const sent = what.find((one) => "approve" in one);
  if (words[0] !== undefined) {
    return { says: "Waits for your answer", why: "The agent says:", words: words[0], ...(words.length > 1 && { more: `And ${many(words.length - 1, "more thing")}.` }), does: "Answer the agent", to: ["plan"], turn: 0 };
  }
  if (missing.length > 0) {
    return { says: "Waits for your setup", why: `You approved it. The building waits for ${many(missing.length, "thing")} that only you can set up.`, does: "Set it up", to: ["plan", "setup"], turn: 1 };
  }
  if (sent && fate && fate !== "open") {
    const says = notIn(fate);
    if (isLate(fate)) return { says, why: "There is a newer version, and your yes was for the one before. It isn’t approved.", does: "Open the new one", to: ["plan"], turn: -1 };
    const why = fate === "past" ? "something that you said before isn’t saved" : typeof fate === "object" ? "Blueprint couldn’t save it" : "Blueprint was away";
    return { says, why: `You pressed Approve, and ${why}. It isn’t approved.`, does: "Approve it again", to: ["plan"], turn: -1 };
  }
  if (sent) {
    return { says: "Waits for your yes", why: `${sent.handled.length > 0 ? "The agent worked on what you said. " : ""}Nobody builds it before your yes.`, does: "Go through it", to: [], turn: 2 };
  }
  return what.length > 0 ? { says: "Waits for you", why: "The plan says what for.", does: "Open it", to: ["plan"], turn: 3 } : undefined;
}

/** What stands there of one project. Those that wait for the owner come first. */
function drawn(name: string, list: ListGives, todo: TodoGives, became: Record<string, Fate>) {
  const fateOf = (plan: string) => became[`${encodeURIComponent(name)}/${plan}`];
  // Nobody knows yet what became of the yes, unless the list says by now that the plan is approved or over.
  const open = new Set(list.result.filter(({ plan, stage }) => fateOf(plan) === "open" && (stage === "writing" || stage === "with the owner")).map(({ plan }) => plan));
  // Nor does anybody know then whether the plan still waits for one.
  const waits = new Map(todo.result.filter(({ plan, what }) => !(open.has(plan) && what.some((one) => "approve" in one))).map((one) => [one.plan, waitsFor(one.what, fateOf(one.plan))]));
  const plans = list.result.map(({ plan, title, stage }) => {
    const [fate, isOpen, waiting] = [fateOf(plan), open.has(plan), waits.get(plan)];
    const line = isOpen ? { says: t("yesGoing"), isHot: false } : { says: waiting?.says ?? STAGES[stage], isHot: !!waiting };
    /** What the line of a yes says that was on its way until now. */
    const ends = stage === "approved" ? { says: STAGES.approved, isHot: false } : fate && fate !== "open" ? { says: notIn(fate), isHot: true } : line;
    return { plan, title: title ?? plan, stage, isOpen, waits: waiting, line, ends };
  });
  const unreadable = list.unreadable ?? [];
  // Whoever may not approve isn't told what waits for a yes, and nobody knows what a plan waits for that can't be read.
  const isAll = list.can.includes("answer") && list.can.includes("approve") && unreadable.length === 0 && open.size === 0;
  return { name, plans: plans.sort((a, b) => Number(!!b.waits) - Number(!!a.waits)), unreadable, isAll };
}
type Drawn = ReturnType<typeof drawn>;

/**
 * The list on the screen, with what became of each yes that was on its way there. Only the line of its plan says it. The rest waits for a
 * press, also what the plan needs of them once it is approved.
 */
function withFates(still: Drawn[], now: Drawn[]): Drawn[] {
  return still.map((project) => {
    const plans = now.find(({ name }) => name === project.name)?.plans;
    return { ...project, plans: project.plans.map((one) => {
      const is = one.isOpen && plans?.find(({ plan }) => plan === one.plan);
      if (!is || is.isOpen) return one;
      return { ...one, isOpen: false, line: is.ends };
    }) };
  });
}

const namesOf = ([list]: Answer[]) => Object.keys((list as unknown as ProjectsGives | undefined)?.projects ?? {}).sort();
const eachOf = (got: Answer[]) => namesOf(got).flatMap((project): Asked[] => [{ do: "list", project }, { do: "todo", project }]);

const hasNoPlan = (all?: Drawn[]) => !!all?.every(({ plans, unreadable }) => plans.length === 0 && unreadable.length === 0);

function Projects() {
  const { health } = useBlueprint();
  const look = useLook([{ do: "list" }], eachOf, fates);
  const { got, no, broke, away, isOld, again, first: became } = look;
  useEffect(() => {
    let isHere = true;
    for (const one of became?.open ?? []) void one.then(() => isHere && again());
    return () => void (isHere = false);
  }, [became, again]);
  const now = !got || !became ? undefined : namesOf(got).map((name, n) => drawn(name, got[2 * n + 1] as unknown as ListGives, got[2 * n + 2] as unknown as TodoGives, became.all));
  // As with a plan: what is on the screen stays until the owner wants the new one.
  const [still, setStill] = useState<Drawn[]>([]);
  const [steps, goOn] = useSteps(look, hasNoPlan(still.length > 0 ? still : now), still.length > 0);
  // Projects without a plan come below the steps. For a plan the steps go, so that waits for a press.
  if (still.length === 0 && now && now.length > 0 && (!steps || hasNoPlan(now))) setStill(now);
  const known = now && withFates(still, now);
  if (known && !same(still, known)) setStill(known);
  const projects = still.length > 0 && <><Now projects={still} />{still.map((one) => <OneProject key={one.name} project={one} />)}</>;
  const says =
    steps === "without a key" ? <NotLetIn />
    : steps ? <Start projects={projects} />
    : projects ? <main>{projects}</main>
    : broke ? <NotLooked broke={broke} />
    : no ? <main><Problem title="This can’t be shown"><p>{no.says}.</p></Problem></main>
    : <Waiting away={away || health === "away"} />;
  // While Blueprint is away the bar says it by itself.
  const isTold = isOld && health !== "away";
  const trouble = isOld && no && !away ? { says: told(no), broke } : isTold ? { says: "Blueprint doesn’t answer everything right now." } : undefined;
  const take = () => {
    setStill(now ?? []);
    goOn();
  };
  const show = now && !same(shown(still), shown(now)) ? take : undefined;
  return (
    <>
      <Top isAsking path={[]} />
      <header className="head"><h1>Projects</h1></header>
      {says}
      <Bar show={show} trouble={trouble}>
        {show ? <b>Something changed. What you see is from before.</b> : isTold && <b>What you see is from before.</b>}
        <State />
      </Bar>
    </>
  );
}

const STAGES: Record<Stage, string> = {
  writing: "The agent writes",
  "with the owner": "With the agent",
  approved: "Approved",
  done: "Done",
  dropped: "Dropped",
};

/** All that the screen says of these projects. Nothing else is worth a press. */
const shown = (projects: Drawn[]) => ({
  card: cardOf(projects),
  projects: projects.map(({ name, plans, unreadable }) => ({ name, unreadable, plans: plans.map(({ plan, title, line }) => ({ plan, title, line })) })),
});
/** What the card on top says. */
function cardOf(projects: Drawn[]) {
  const plans = projects.flatMap(({ name, plans }) => plans.map((one) => ({ ...one, project: name })));
  const waiting = plans.flatMap(({ waits, ...one }) => (waits ? [{ ...one, ...waits }] : [])).sort((a, b) => a.turn - b.turn);
  const [first] = waiting;
  const isAll = projects.every((one) => one.isAll);
  if (!first) {
    const open = plans.filter(({ stage }) => stage !== "done" && stage !== "dropped").length;
    return {
      head: isAll ? "Nothing waits for you" : "This page can’t tell whether something waits for you",
      quiet: isAll && open > 0 ? `It is the agent’s turn on ${many(open, "plan")}.` : undefined,
    };
  }
  const { project, plan, title, why, words, more, does, to } = first;
  return {
    head: `${waiting.length === 1 ? "One plan waits" : `${waiting.length} plans wait`} for you`,
    first: { project, title, why, words, more, does, to: link(project, plan, ...to) },
    quiet: isAll ? undefined : "More may wait that this page can’t tell.",
  };
}

/** What the owner does next, over all projects: the first plan that waits, why, and one press that goes there. */
function Now({ projects }: { projects: Drawn[] }) {
  const { head, first, quiet } = cardOf(projects);
  return (
    <section className="card start" id="now">
      <h2>{head}</h2>
      {first && (
        <>
          <p className="text"><b dir="auto">{first.title}</b> <small dir="auto">{first.project}</small></p>
          <p className="why">{first.why}</p>
          {first.words && <p dir="auto" className="text words">{first.words}</p>}
          {first.more && <p>{first.more}</p>}
          <div className="row">
            <Press className="main" onClick={() => void (location.hash = first.to)}>{first.does}</Press>
          </div>
        </>
      )}
      {quiet && <p className="quiet">{quiet}</p>}
    </section>
  );
}

function OneProject({ project: { name, plans, unreadable } }: { project: Drawn }) {
  return (
    <section className="card project">
      <h2 dir="auto">{name}</h2>
      {plans.length === 0 && <p className="quiet">No plan yet. Ask your agent for something, and its plan stands here.</p>}
      <ul className="plain">
        {plans.map((one) => <OnePlan key={one.plan} project={name} plan={one} />)}
      </ul>
      {unreadable.map((id) => <p key={id} className="hot">{id}: this plan can’t be read.</p>)}
    </section>
  );
}

function OnePlan({ project, plan: { plan, title, isOpen, line } }: { project: string; plan: Drawn["plans"][number] }) {
  // Its line changes by itself, so the room for each that can come is there from the start.
  const [hasRoom, setRoom] = useState(isOpen);
  if (isOpen && !hasRoom) setRoom(true);
  return (
    <li>
      <a className="go" href={link(project, plan)}>
        <b dir="auto">{title}</b>
        <span className={["tag", line.isHot && "hot", hasRoom && "has-room"].filter(Boolean).join(" ")} data-going={t("yesGoing")} data-not-out={t("yesNotOut")}>
          <span>{line.says}</span>
        </span>
      </a>
    </li>
  );
}
