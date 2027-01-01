// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: app/page/checks/plan.spec.ts
import type { Answer, Asked, Listed, ProjectsGives, Stage } from "blueprint-sdk";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
/** What a plan waits for, when that is the owner. What holds up an agent has the first turn. `why` says only what the list tells. */
function waitsFor(it: NonNullable<Listed["waits"]>, fate: Fate | undefined): Waits {
  if (it.for === "answer") {
    return { says: "Waits for your answer", why: "The agent says:", ...(it.words && { words: it.words }), ...(it.count > 1 && { more: `And ${many(it.count - 1, "more thing")}.` }), does: "Answer the agent", to: ["plan"], turn: 0 };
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
const endedPage = (page_token?: string) => list({ done: true, page_size: ENDED }, page_token);
/** One that changed while the page asked can come twice. The later one is newer. */
const linesOf = (pages: ProjectsGives[]) =>
  new Map(pages.flatMap(({ result }) => result).map((one): [string, Line] => [`${encodeURIComponent(one.project ?? "")}/${one.plan}`, one]));

/** When a page says so, the open plans begin again with the next one: a plan that waits since the first page may be on none of those before. */
function pagesOf(got: Answer[]) {
  const all = got as unknown as ProjectsGives[];
  return all.slice(all.findLastIndex((one) => one.start_again) + 1);
}
function nextOf(got: Answer[]): Asked[] {
  const pages = pagesOf(got);
  const last = pages.at(-1);
  return last && !last.next_page_token ? [] : [open(last?.next_page_token)];
}

/**
 * The open plans, as one look found them. `left`: those that were open in a look before and aren't any more, each with when that was found.
 * So they are done or dropped. `unsure`: the same, in projects that can't be read now, so nobody knows that of them.
 */
type Open = { got: Answer[]; projects: NonNullable<ProjectsGives["projects"]>; lines: Map<string, Line>; left: Map<string, { line: Line; at: number }>; unsure: Map<string, Line>; became: Record<string, Fate> };
function openOf(old: Open | undefined, got: Answer[], began: number, became: Record<string, Fate>): Open {
  const pages = pagesOf(got);
  const projects = pages[0]?.projects ?? {};
  const lines = linesOf(pages);
  const left = new Map(old?.left);
  const unsure = new Map<string, Line>();
  for (const [at, line] of [...(old?.unsure ?? []), ...(old?.lines ?? [])]) {
    if (canRead(projects[line.project ?? ""])) left.set(at, { line, at: began });
    else unsure.set(at, line);
  }
  for (const at of lines.keys()) left.delete(at);
  return { got, projects, lines, left, unsure, became };
}
/**
 * What is done or dropped, as far as it was asked for. News doesn't load it again, so it may be older than the open plans. `turn`: the press
 * on "Show more" that brought a plan, for all but those of the first page.
 */
type Ended = { got: Answer[]; lines: Map<string, Line>; turn: Map<string, number>; began: number; hasMore: boolean };
function endedOf(got: Answer[], began: number): Ended {
  const pages = got as unknown as ProjectsGives[];
  const turn = new Map(pages.flatMap((page, n) => [...linesOf([page]).keys()].map((at): [string, number] => [at, n])));
  return { got, lines: linesOf(pages), turn, began, hasMore: pages.at(-1)?.next_page_token !== undefined };
}
/** Nothing is done or dropped anywhere. Only then is it known of a project without an open plan that it has none at all. */
const isNone = (ended?: Ended) => !!ended && ended.lines.size === 0 && !ended.hasMore;

type Can = NonNullable<ProjectsGives["projects"]>[string];
const canRead = (can?: Can) => Array.isArray(can) && can.includes("read");

type OfPlan = { plan: string; title: string; stage: Stage | "left"; isOpen: boolean; waits: Waits | undefined };
const planOf = (one: Exclude<Line, { unreadable: true }>): OfPlan => ({ plan: one.plan, title: one.title ?? one.plan, stage: one.stage, isOpen: false, waits: undefined });
/** What stands there of each project. Those that wait for the owner come first. */
function drawn({ projects, lines, left, became }: Open, ended?: Ended) {
  const all = new Map<string, Line & { hasLeft?: true }>(ended?.lines);
  // Which of the two a plan became that left, only a list tells that was asked for later.
  for (const [at, one] of left) if (!ended || ended.began <= one.at || !all.has(at)) all.set(at, { ...one.line, hasLeft: true });
  for (const [at, line] of lines) all.set(at, line);
  const of = new Map<string, [string, Line & { hasLeft?: true }][]>();
  /** What each press on "Show more" brought. It stands below that press, so nothing comes where it was. */
  const more = (ended?.got.slice(1) ?? []).map(() => new Map<string, OfPlan[]>());
  for (const one of all) {
    const [at, line] = one;
    const { project = "" } = line;
    const later = more[(ended?.turn.get(at) ?? 0) - 1];
    if (later && !lines.has(at) && !left.has(at) && !("unreadable" in line)) {
      if (canRead(projects[project])) later.set(project, [...(later.get(project) ?? []), planOf(line)]);
      continue;
    }
    const mine = of.get(project);
    if (mine) mine.push(one);
    else of.set(project, [one]);
  }
  return {
    hasMore: !!ended?.hasMore,
    more: more.map((one) => [...one].map(([name, plans]) => ({ name, plans }))),
    projects: Object.entries(projects).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, can]) => {
      // What was known of one that can't be read now is old.
      const mine = canRead(can) ? (of.get(name) ?? []) : [];
      const plans = mine.flatMap(([at, one]): OfPlan[] => {
        if ("unreadable" in one) return one.hasLeft ? [{ plan: one.plan, title: one.plan, stage: "left", isOpen: false, waits: undefined }] : [];
        if (one.hasLeft) return [{ ...planOf(one), stage: "left" }];
        const { waits } = one;
        // With a yes on its way, nobody knows whether the plan still waits for one.
        const isOpen = waits?.for === "approve" && became[at] === "open";
        return [{ ...planOf(one), isOpen, waits: waits && !isOpen ? waitsFor(waits, became[at]) : undefined }];
      });
      // One that is over since the page is open stays where it was, so the rows below it do too.
      const waited = new Set(mine.flatMap(([at, one]) => {
        const was = left.get(at)?.line;
        return was && "waits" in was && was.waits ? [one.plan] : [];
      }));
      const isAbove = (one: OfPlan) => Number(!!one.waits || waited.has(one.plan));
      const unreadable = mine.flatMap(([, one]) => ("unreadable" in one && !one.hasLeft ? [one.plan] : []));
      // Whoever may not approve isn't told what waits for a yes, and nobody knows what a plan waits for that can't be read.
      const may = Array.isArray(can) ? can : [];
      const isAll = canRead(can) && may.includes("answer") && may.includes("approve") && unreadable.length === 0 && !plans.some((one) => one.isOpen);
      const byName = plans.sort((a, b) => isAbove(b) - isAbove(a) || (a.plan < b.plan ? -1 : 1));
      const none = !canRead(can) || mine.length > 0 ? undefined : isNone(ended) ? "No plan yet." : "No open plan.";
      return { name, plans: byName, unreadable, isAll, none, no: Array.isArray(can) ? undefined : can.why.says };
    }),
  };
}
type Drawn = ReturnType<typeof drawn>;
type OfProject = Drawn["projects"][number];

/** Nowhere is a plan, and that is known. */
const hasNoPlan = (all?: Drawn) => !!all?.projects.every(({ none }) => none === "No plan yet.");

function Projects() {
  const { health } = useBlueprint();
  const look = useLook([open()], nextOf, fates);
  const { got, began, again, first: became } = look;
  // What a look brought counts in this very drawing. Else what is kept on the screen below would be without it.
  const [lastOpened, setOpened] = useState<Open>();
  let opened = lastOpened;
  if (got && became && opened?.got !== got) setOpened((opened = openOf(opened, got, began, became.all)));
  /** So many pages of those that are done or dropped. They come again only when the owner wants more, or while there are none. */
  const wants = useRef(1);
  const [lastEnded, setEnded] = useState<Ended>();
  // Asked for after the open ones: a plan that isn't open by then is in here, and none can fall between the two.
  const rest = useLook([endedPage()], (got) => {
    const { next_page_token } = got.at(-1) as unknown as ProjectsGives;
    return next_page_token && got.length < wants.current ? [endedPage(next_page_token)] : [];
  }, undefined, { isOnce: !isNone(lastEnded), isReady: !!opened });
  let ended = lastEnded;
  if (rest.got && ended?.got !== rest.got) setEnded((ended = endedOf(rest.got, rest.began)));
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
  const now = useMemo(() => opened && drawn(opened, ended), [opened, ended]);
  // So that they don't come one after the other. The open ones wait no longer than for a slow answer.
  const hasBoth = rest.got !== undefined || rest.isSlow || rest.away || rest.no !== undefined;
  // As with a plan: what is on the screen stays until the owner wants the new one.
  const [shown, setShown] = useState<{ opened: Open; ended?: Ended | undefined }>();
  const still = useMemo(() => shown && drawn(shown.opened, shown.ended), [shown]);
  const [steps, goOn] = useSteps(look, hasNoPlan(still ?? now), !!still);
  // Projects without a plan come below the steps. For a plan the steps go, so that waits for a press.
  if (!still && opened && now && hasBoth && now.projects.length > 0 && (!steps || hasNoPlan(now))) setShown({ opened, ended });
  const hold = useStay();
  /** What was there when they asked for more that is done or dropped. Only that comes by itself then. The open ones stay as they are. */
  const [had, setHad] = useState<Ended>();
  useEffect(() => {
    if (!had || !ended || ended === had) return;
    hold();
    setHad(undefined);
    setShown((old) => old && { ...old, ended });
  }, [had, ended, hold]);
  const more = () => {
    wants.current = (shown?.ended?.got.length ?? 0) + 1;
    setHad(ended);
    rest.again();
  };
  const projects = still && (
    <>
      <Now projects={still.projects} />
      {still.projects.map((one) => <OneProject key={one.name} project={one} />)}
      {[...still.more, ...(still.hasMore ? [undefined] : [])].map((come, n) => (
        // The same place before and after the press: a late one there finds nothing to press.
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={n}>
          <div className="more-rows">
            {come ? <p className="quiet">More that are done or dropped</p> : <Press onClick={more}>Show more that are done or dropped</Press>}
          </div>
          {come?.map(({ name, plans }) => <OneProject key={name} project={{ name, plans, unreadable: [], isAll: true, none: undefined, no: undefined }} />)}
        </Fragment>
      ))}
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
    setShown(opened && { opened, ended });
    goOn();
  };
  // Before the first project there is nothing new to show.
  const show = now && (still ? !same(still, now) : now.projects.length > 0) ? take : undefined;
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
 * The place in the list stays when something comes or goes above it. Gives what to call before that. What holds it is the first row on the
 * screen that is still there and in its turn, and not one that went to another place in its project.
 */
function useStay(): () => void {
  const held = useRef<[Element, number][]>([]);
  useLayoutEffect(() => {
    const rows = held.current.filter(([one]) => one.isConnected).map(([one, was]) => ({ was, is: one.getBoundingClientRect().top }));
    held.current = [];
    /** With how many others it changed places. */
    const swaps = ({ was, is }: { was: number; is: number }) => rows.filter((one) => one.was < was !== one.is < is).length;
    const least = Math.min(...rows.map(swaps));
    const stays = rows.find((one) => swaps(one) === least);
    if (stays && stays.is !== stays.was) scrollBy({ top: stays.is - stays.was, behavior: "instant" });
  });
  return useCallback(() => {
    // Whoever is at the top sees what waits, and stays there.
    if (scrollY === 0) return;
    held.current = [...document.querySelectorAll(".project h2, .project .go")]
      .map((one): [Element, number] => [one, one.getBoundingClientRect().top]).filter(([, top]) => top >= 0 && top < innerHeight);
  }, []);
}

const STAGES: Record<Stage | "left", string> = {
  writing: "The agent writes",
  "with the owner": "With the agent",
  approved: "Approved",
  done: "Done",
  dropped: "Dropped",
  left: "Done or dropped",
};

/** What the owner does next, over all projects: the first plan that waits, why, and one press that goes there. */
function Now({ projects }: { projects: OfProject[] }) {
  const plans = projects.flatMap(({ name, plans }) => plans.map((one) => ({ ...one, project: name })));
  const waiting = plans.flatMap(({ waits, ...one }) => (waits ? [{ ...one, ...waits }] : [])).sort((a, b) => a.turn - b.turn);
  const [first] = waiting;
  const isAll = projects.every((one) => one.isAll);
  if (!first) {
    const open = plans.filter(({ stage }) => !["done", "dropped", "left"].includes(stage)).length;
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

function OneProject({ project: { name, plans, unreadable, none, no } }: { project: OfProject }) {
  return (
    <section className="card project">
      <h2 dir="auto">{name}</h2>
      {no && <p className="hot">{no}.</p>}
      {none && <p className="quiet">{none} Ask your agent for something, and its plan stands here.</p>}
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
