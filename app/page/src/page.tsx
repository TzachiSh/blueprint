// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: app/page/checks/plan.spec.ts
import type { Answer, Asked, Listed, ProjectsGives, Screen, Stage } from "blueprint-sdk";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useBlueprint, useLook, useSteps } from "./blueprint.ts";
import { same } from "./compare.ts";
import { link, many, told } from "./here.tsx";
import { PlanPage } from "./plan.tsx";
import { type Fate, fates, resume } from "./said.ts";
import { Bar, NotLetIn, Press, Problem, Start, State, Top, Waiting } from "./shell.tsx";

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

type Waits = { says: string; why: string; words?: string; more?: string; does: string; to: string[]; turn: number };
/** The list has only the start of longer words. */
const START = 200;
/** What a plan waits for, when that is the owner. What holds up an agent has the first turn. `why` says only what the list tells. */
function waitsFor(it: NonNullable<Listed["waits"]>, fate: Fate | undefined): Waits {
  if (it.for === "answer") {
    const words = it.words && [...it.words].length >= START ? `${it.words}…` : it.words;
    return { says: "Waits for your answer", why: "The agent says:", ...(words && { words }), ...(it.count > 1 && { more: `And ${many(it.count - 1, "more thing")}.` }), does: "Answer the agent", to: ["plan"], turn: 0 };
  }
  if (it.for === "setup") {
    return { says: "Waits for your setup", why: `You approved it. The building waits for ${many(it.count, "thing")} that only you can set up.`, does: "Set it up", to: ["plan", "setup"], turn: 1 };
  }
  if (fate === "before" || (typeof fate === "object" && fate.field === "saw")) {
    return { says: "Your yes didn’t count", why: "There is a newer version, and your yes was for the one before. It isn’t approved.", does: "Open the new one", to: ["plan"], turn: -1 };
  }
  if (fate) {
    const why = fate === "past" ? "something that you said before isn’t saved" : typeof fate === "object" ? "Blueprint couldn’t save it" : "Blueprint was away";
    return { says: "Your yes didn’t go out", why: `You pressed Approve, and ${why}. It isn’t approved.`, does: "Approve it again", to: ["plan"], turn: -1 };
  }
  return { says: "Waits for your yes", why: `${it.handled ? "The agent worked on what you said. " : ""}Nobody builds it before your yes.`, does: "Go through it", to: [], turn: 2 };
}

type Line = ProjectsGives["result"][number];
/** So many of those that are done or dropped at once. The others come all: the owner may have to do something on each. */
const ENDED = 100;
const list = (args: object, page_token?: string): Asked => ({ do: "list", args: { ...args, ...(page_token && { page_token }) } });
const open = (page_token?: string) => list({ page_size: 500 }, page_token);
const ended = (page_token?: string) => list({ done: true, page_size: ENDED }, page_token);
/** One that changed while the page asked can come twice. The later one is newer. */
const linesOf = (pages: ProjectsGives[]) =>
  new Map(pages.flatMap(({ result }) => result).map((one): [string, Line] => [`${encodeURIComponent(one.project ?? "")}/${one.plan}`, one]));

/**
 * The pages of the open plans, and behind the last one the plans that aren't open any more, each read by itself. When a page says so, they
 * begin again behind it: a plan that waits since the first one may be on none of those before.
 */
function pagesOf(all: Answer[]) {
  const got = all.slice(all.findLastIndex((one) => (one as unknown as ProjectsGives).start_again) + 1);
  const last = got.findIndex((one) => !(one as unknown as ProjectsGives).next_page_token);
  const count = last < 0 ? got.length : last + 1;
  return { pages: got.slice(0, count) as unknown as ProjectsGives[], isWhole: last >= 0, reads: got.slice(count) };
}
/** Of those that were open while this page is there. `left`: they aren't any more. */
type Past = { open: Map<string, Line>; left: Map<string, Line> };
/**
 * What the page asks for next. News doesn't load the done and dropped plans again, so one that just became that would be in neither list.
 * Only that one is read. Where its project can't be read now, that waits until it can.
 */
function nextOf(got: Answer[], past: Past): Asked[] {
  const { pages, isWhole, reads } = pagesOf(got);
  if (!isWhole) return [open(pages.at(-1)?.next_page_token)];
  const now = linesOf(pages);
  const canRead = ({ project = "" }: Line) => {
    const can = pages[0]?.projects?.[project];
    return Array.isArray(can) && can.includes("read");
  };
  const gone = [...past.open].filter(([at]) => !now.has(at));
  const readable = gone.filter(([, one]) => canRead(one));
  if (reads.length < readable.length) return readable.map(([, { project = "", plan }]) => ({ do: "read", project, plan }));
  for (const [n, [at, one]] of readable.entries()) {
    const screen = reads[n]?.result as Screen | undefined;
    if (screen && !("unreadable" in one)) past.left.set(at, { ...one, stage: screen.stage, title: (screen.plan as { title?: string }).title ?? one.title, waits: undefined });
  }
  for (const at of now.keys()) past.left.delete(at);
  past.open = new Map([...now, ...gone.filter(([, one]) => !canRead(one))]);
  return [];
}

/** What stands there of each project. Those that wait for the owner come first. */
function drawn(got: Answer[], ended: ProjectsGives[], { left }: Past, became: Record<string, Fate>) {
  const { pages } = pagesOf(got);
  const lines = new Map([...linesOf(ended), ...left, ...linesOf(pages)]);
  const of = new Map<string, [string, Line][]>();
  for (const [at, one] of lines) {
    const mine = of.get(one.project ?? "");
    if (mine) mine.push([at, one]);
    else of.set(one.project ?? "", [[at, one]]);
  }
  const projects = Object.entries(pages[0]?.projects ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, can]) => {
    const all = of.get(name) ?? [];
    const plans = all.flatMap(([at, one]) => {
      if ("unreadable" in one) return [];
      const { plan, title, stage, waits } = one;
      // With a yes on its way, nobody knows whether the plan still waits for one.
      const isOpen = waits?.for === "approve" && became[at] === "open";
      return [{ plan, title: title ?? plan, stage, isOpen, waits: waits && !isOpen ? waitsFor(waits, became[at]) : undefined }];
    });
    const unreadable = all.flatMap(([, one]) => ("unreadable" in one ? [one.plan] : []));
    // Whoever may not approve isn't told what waits for a yes, and nobody knows what a plan waits for that can't be read.
    const may = Array.isArray(can) ? can.map(String) : [];
    const isAll = may.includes("answer") && may.includes("approve") && unreadable.length === 0 && !plans.some((one) => one.isOpen);
    const byName = plans.sort((a, b) => Number(!!b.waits) - Number(!!a.waits) || (a.plan < b.plan ? -1 : 1));
    return { name, plans: byName, unreadable, isAll, no: Array.isArray(can) ? undefined : can.why.says };
  });
  return { projects, ended: ended.length, hasMore: ended.at(-1)?.next_page_token !== undefined };
}
type Drawn = ReturnType<typeof drawn>;
type OfProject = Drawn["projects"][number];

const hasNoPlan = (all?: Drawn) => !!all?.projects.every(({ plans, unreadable, no }) => plans.length === 0 && unreadable.length === 0 && !no);

function Projects() {
  const { health } = useBlueprint();
  const [past] = useState((): Past => ({ open: new Map(), left: new Map() }));
  const look = useLook([open()], (got) => nextOf(got, past), fates);
  const { got, began, again, first: became } = look;
  /** So many pages of those that are done or dropped. They come again only when the owner wants more. */
  const wants = useRef(1);
  const rest = useLook([ended()], (got) => {
    const { next_page_token } = got.at(-1) as unknown as ProjectsGives;
    return next_page_token && got.length < wants.current ? [ended(next_page_token)] : [];
  }, undefined, true);
  // Each is told, and none holds up the other.
  const isOld = look.isOld || rest.isOld || (!!look.got && !rest.got && (rest.away || !!rest.no));
  const no = look.no ?? (look.got && rest.no);
  const away = look.away || rest.away;
  const isSlow = look.isSlow || rest.isSlow;
  useEffect(() => {
    let isHere = true;
    for (const one of became?.open ?? []) void one.then(() => isHere && again());
    return () => void (isHere = false);
  }, [became, again]);
  const now = useMemo(() => got && became && drawn(got, (rest.got ?? []) as unknown as ProjectsGives[], past, became.all), [got, rest.got, past, became]);
  // So that they don't come one after the other. The open ones wait no longer than for a slow answer.
  const hasBoth = rest.got !== undefined || rest.isSlow || rest.away || rest.no !== undefined;
  // As with a plan: what is on the screen stays until the owner wants the new one.
  const [still, setStill] = useState<Drawn>();
  const [steps, goOn] = useSteps(look, hasNoPlan(still ?? now), !!still);
  // Projects without a plan come below the steps. For a plan the steps go, so that waits for a press.
  if (!still && now && hasBoth && now.projects.length > 0 && (!steps || hasNoPlan(now))) setStill(now);
  const hold = useStay();
  // They asked for more, and here it is.
  const hasCome = !!still && !!now && still.ended > 0 && still.ended < now.ended;
  useEffect(() => {
    if (!hasCome) return;
    hold();
    setStill(now);
  }, [hasCome, now, hold]);
  const more = () => {
    wants.current = (still?.ended ?? 0) + 1;
    rest.again();
  };
  const projects = still && (
    <>
      <Now projects={still.projects} />
      {still.projects.map((one) => <OneProject key={one.name} project={one} />)}
      {still.hasMore && <Press onClick={more}>Show more that are done or dropped</Press>}
    </>
  );
  const says =
    steps === "without a key" ? <NotLetIn />
    : steps ? <Start projects={projects} />
    : projects ? <main>{projects}</main>
    : no ? <main><Problem title="This can’t be shown"><p>{no.says}.</p></Problem></main>
    : <Waiting away={away || health === "away"} />;
  // While Blueprint is away the bar says it by itself.
  const isTold = isOld && health !== "away";
  const trouble = isOld && no && !away ? told(no) : isTold ? "Blueprint doesn’t answer everything right now." : undefined;
  const take = () => {
    hold();
    setStill(now);
    goOn();
  };
  const show = now && !same(still, now) ? take : undefined;
  const since = still && isSlow && !isOld && new Date(began).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <Top isAsking path={[]} />
      <header className="head"><h1>Projects</h1></header>
      {says}
      <Bar show={show} trouble={trouble}>
        {show ? <b>Something changed. What you see is from before.</b> : isTold ? <b>What you see is from before.</b> : since && <b>Still asking Blueprint. What you see is from {since}.</b>}
        <State />
      </Bar>
    </>
  );
}

/**
 * The place in the list stays when something comes or goes above it. Gives what to call before that. What was on the screen moves by the
 * same way, but for a plan that takes another place in its project. So the middle one of them says how far.
 */
function useStay(): () => void {
  const held = useRef<[Element, number][]>([]);
  useLayoutEffect(() => {
    const ways = held.current.filter(([one]) => one.isConnected).map(([one, top]) => one.getBoundingClientRect().top - top).sort((a, b) => a - b);
    held.current = [];
    const way = ways[Math.floor(ways.length / 2)];
    if (way) scrollBy({ top: way, behavior: "instant" });
  });
  return useCallback(() => {
    // Whoever is at the top sees what waits, and stays there.
    if (scrollY === 0) return;
    held.current = [...document.querySelectorAll(".project h2, .project .go")]
      .map((one): [Element, number] => [one, one.getBoundingClientRect().top]).filter(([, top]) => top >= 0 && top < innerHeight);
  }, []);
}

const STAGES: Record<Stage, string> = {
  writing: "The agent writes",
  "with the owner": "With the agent",
  approved: "Approved",
  done: "Done",
  dropped: "Dropped",
};

/** What the owner does next, over all projects: the first plan that waits, why, and one press that goes there. */
function Now({ projects }: { projects: OfProject[] }) {
  const plans = projects.flatMap(({ name, plans }) => plans.map((one) => ({ ...one, project: name })));
  const waiting = plans.flatMap(({ waits, ...one }) => (waits ? [{ ...one, ...waits }] : [])).sort((a, b) => a.turn - b.turn);
  const [first] = waiting;
  const isAll = projects.every((one) => one.isAll);
  if (!first) {
    const open = plans.filter(({ stage }) => stage !== "done" && stage !== "dropped").length;
    return (
      <section className="card start" id="now">
        <h2>{isAll ? "Nothing waits for you" : "This page can’t tell whether something waits for you"}</h2>
        {isAll && open > 0 && <p className="quiet">It is the agent’s turn on {many(open, "plan")}.</p>}
      </section>
    );
  }
  return (
    <section className="card start" id="now">
      <h2>{waiting.length === 1 ? "One plan waits" : `${waiting.length} plans wait`} for you</h2>
      <p className="text"><b dir="auto">{first.title}</b> <small dir="auto">{first.project}</small></p>
      <p className="why">{first.why}</p>
      {first.words && <p dir="auto" className="text words">{first.words}</p>}
      {first.more && <p>{first.more}</p>}
      <div className="row">
        <Press className="main" onClick={() => void (location.hash = link(first.project, first.plan, ...first.to))}>{first.does}</Press>
      </div>
      {!isAll && <p className="quiet">More may wait that this page can’t tell.</p>}
    </section>
  );
}

function OneProject({ project: { name, plans, unreadable, no } }: { project: OfProject }) {
  return (
    <section className="card project">
      <h2 dir="auto">{name}</h2>
      {no ? <p className="hot">{no}.</p> : plans.length === 0 && unreadable.length === 0 && <p className="quiet">No plan yet. Ask your agent for something, and its plan stands here.</p>}
      <ul className="plain">
        {plans.map(({ plan, title, stage, isOpen, waits }) => (
          <li key={plan}>
            <a className="go" href={link(name, plan)}>
              <b dir="auto">{title}</b>
              <span className={waits ? "tag hot" : "tag"}>{waits?.says ?? (isOpen ? "Your yes is on its way" : STAGES[stage])}</span>
            </a>
          </li>
        ))}
      </ul>
      {unreadable.map((id) => <p key={id} className="hot">{id}: this plan can’t be read.</p>)}
    </section>
  );
}
