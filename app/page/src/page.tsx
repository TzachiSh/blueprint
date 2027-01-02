// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: app/page/checks/plan.spec.ts
import type { Answer, Asked, Listed, ProjectsGives, Stage } from "blueprint-sdk";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useBlueprint, useFirst, useLook, useSteps } from "./blueprint.ts";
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
    // The second click of a double one is for the screen where the first one was. It does nothing on the one that it led to, and in a
    // window on the page that it turned to. Of one that closed a window, pop.tsx knows.
    let first = location.hash;
    let dialog: HTMLDialogElement | null = null;
    const press = (e: MouseEvent) => {
      if (e.detail < 2) [first, dialog] = [location.hash, (e.target as Element).closest("dialog")];
      else if (first !== location.hash && (!dialog || dialog.open)) {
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
/** What a plan waits for, when that is the owner. What holds up an agent has the first turn. `why` says only what the list tells. */
function waitsFor(it: NonNullable<Listed["waits"]>, fate: Fate | undefined): Waits {
  if (it.for === "answer") {
    return { says: "Waits for your answer", why: "The agent says:", ...(it.words && { words: it.words }), ...(it.count > 1 && { more: `And ${many(it.count - 1, "more thing")}.` }), does: "Answer the agent", to: ["plan"], turn: 0 };
  }
  if (it.for === "setup") {
    return { says: "Waits for your setup", why: `You approved it. The building waits for ${many(it.count, "thing")} that only you can set up.`, does: "Set it up", to: ["plan", "setup"], turn: 1 };
  }
  if (fate && fate !== "open") {
    const says = notIn(fate);
    if (isLate(fate)) return { says, why: "There is a newer version, and your yes was for the one before. It isn’t approved.", does: "Open the new one", to: ["plan"], turn: -1 };
    const why = fate === "past" ? "something that you said before isn’t saved" : typeof fate === "object" ? "Blueprint couldn’t save it" : "Blueprint was away";
    return { says, why: `You pressed Approve, and ${why}. It isn’t approved.`, does: "Approve it again", to: ["plan"], turn: -1 };
  }
  return { says: "Waits for your yes", why: `${it.handled ? "The agent worked on what you said. " : ""}Nobody builds it before your yes.`, does: "Go through it", to: [], turn: 2 };
}

type Line = ProjectsGives["result"][number];
/** So many of those that are done or dropped at once. The others come all: the owner may have to do something on each. */
const ENDED = 100;
const list = (args: object, page_token?: string): Asked => ({ do: "list", args: { ...args, ...(page_token && { page_token }) } });
const open = (page_token?: string) => list({ page_size: 500 }, page_token);
const endedPage = (page_token?: string) => list({ done: true, page_size: ENDED }, page_token);

/** The pages since the list began again, because the token of the next one was refused, as after an update of Blueprint. */
const pagesOf = (got: Answer[]) => got.slice(got.findLastIndex((one) => !one.ok) + 1) as unknown as ProjectsGives[];
/** The newest of the first pages: the one after all the others, or the only one. */
const firstOf = (pages: ProjectsGives[]) => pages[pages.findIndex((one) => !one.next_page_token) + 1] ?? pages[0];
/** Nobody began or stopped to wait while these were asked for, so each plan is in there. */
const isWhole = (pages: ProjectsGives[]) => !pages.some((one) => one.start_again);
/**
 * All pages once. When a later one says to start again, the first one once more: what began to wait meanwhile is at the front. That may
 * happen all the time, so the look ends there, also when a plan may still be in none of them. The next look finds it.
 */
function nextOf(got: Answer[]): Asked[] {
  const pages = pagesOf(got);
  const last = pages.at(-1);
  const isAgain = firstOf(pages) !== pages[0];
  return last?.next_page_token && !isAgain ? [open(last.next_page_token)] : last && (isAgain || isWhole(pages)) ? [] : [open()];
}

type Can = NonNullable<ProjectsGives["projects"]>[string];
const canRead = (can?: Can) => Array.isArray(can) && can.includes("read");

/** What its line says. */
type Says = { says: string; isHot: boolean };
/**
 * `isOver`: it isn't open any more. `isAbove`: it waits for the owner, or did when it ended. `isOpen`: nobody knows what became of their yes.
 * `ends`: what the line of a yes says that was on its way until now. `wasOpen`: it was on its way when this was drawn, so the card on top
 * can't tell whether the plan waits.
 */
type Row = { project: string; plan: string; title: string; stage: Stage | "left"; unreadable: boolean; isOpen: boolean; wasOpen: boolean; waits: Waits | undefined; line: Says; ends: Says; isOver: boolean; isAbove: boolean };
const atOf = (one: { project?: string; plan: string }) => `${encodeURIComponent(one.project ?? "")}/${one.plan}`;
const quiet = (stage: Stage | "left"): Says => ({ says: STAGES[stage], isHot: false });
const endsOf = (fate: Fate | undefined, line: Says): Says => (fate && fate !== "open" ? { says: notIn(fate), isHot: true } : line);
const leftRow = (row: Omit<Row, "stage" | "unreadable" | "line" | "ends" | "isOver">, fate?: Fate): Row =>
  ({ ...row, stage: "left", unreadable: false, isOpen: false, wasOpen: false, waits: undefined, line: quiet("left"), ends: endsOf(fate, quiet("left")), isOver: true });
function rowOf(one: Line, isOver: boolean, fate?: Fate): Row {
  const row = { project: one.project ?? "", plan: one.plan, title: one.plan, isOpen: false, wasOpen: false, waits: undefined, isAbove: false };
  if ("unreadable" in one) return { ...leftRow(row), unreadable: true, isOver };
  const { stage } = one;
  // Nobody knows yet what became of the yes, unless the list says by now that the plan is approved or over.
  const isOpen = fate === "open" && (stage === "writing" || stage === "with the owner");
  // Nor does anybody know then whether the plan still waits for one.
  const waits = one.waits && !(isOpen && one.waits.for === "approve") ? waitsFor(one.waits, fate) : undefined;
  const line = isOpen ? { says: t("yesGoing"), isHot: false } : waits ? { says: waits.says, isHot: true } : quiet(stage);
  const ends = stage === "approved" ? quiet(stage) : endsOf(fate, line);
  return { ...row, title: one.title ?? one.plan, stage, unreadable: false, isOpen, wasOpen: isOpen, waits, line, ends, isOver, isAbove: !!waits };
}

/**
 * What stands in the list, above the first “Show more”. `first`: the first page of those that are done or dropped. `isWhole`: the
 * last look was, so no open plan is missing here. `hasAllThatWaits`: at least none that waits is.
 */
type Shown = { projects: NonNullable<ProjectsGives["projects"]>; rows: Map<string, Row>; first: ProjectsGives | undefined; isWhole: boolean; hasAllThatWaits: boolean };
/**
 * What stands there after the next press on "Show the new one". It is made from what stands there now: no plan goes that the owner saw.
 * One that isn't among the open ones any more is done or dropped, and keeps its place. In a project that can't be read nobody knows that,
 * so its plans stay as they were, unseen, until it can. Nor does anybody know it when the look wasn't whole.
 */
function nextShown(was: Shown | undefined, open: ProjectsGives[], became: Record<string, Fate>, first?: ProjectsGives): Shown {
  const newest = firstOf(open);
  const projects = newest?.projects ?? {};
  const isAllThere = isWhole(open);
  const rows = new Map<string, Row>();
  for (const [at, row] of was?.rows ?? []) {
    const isSame = row.isOver || !isAllThere || !canRead(projects[row.project]);
    rows.set(at, isSame ? row : leftRow(row, became[at]));
  }
  for (const one of first?.result ?? []) if (!rows.has(atOf(one))) rows.set(atOf(one), rowOf(one, true));
  // One that changed while the page asked can come twice. The later one is newer.
  for (const one of open.flatMap(({ result }) => result)) rows.set(atOf(one), rowOf(one, false, became[atOf(one)]));
  const waiting = [...rows.values()].filter((row) => !row.isOver && row.waits && canRead(projects[row.project])).length;
  return { projects, rows, first, isWhole: isAllThere, hasAllThatWaits: isAllThere || waiting === newest?.waiting };
}
/**
 * What stands there now, with what became of each yes that was on its way. Only the line of its plan says it. The rest waits for a press,
 * also what the plan needs of them once it is approved. The same object when there is none.
 */
function withFates(shown: Shown, next: Shown): Shown {
  const ended = [...shown.rows].flatMap(([at, row]): [string, Row][] => {
    const is = row.isOpen && next.rows.get(at);
    return is && !is.isOpen && !is.unreadable ? [[at, { ...row, isOpen: false, line: is.ends }]] : [];
  });
  return ended.length === 0 ? shown : { ...shown, rows: new Map([...shown.rows, ...ended]) };
}
const byProject = (rows: Iterable<Row>) => {
  const of = new Map<string, Row[]>();
  for (const row of rows) {
    const mine = of.get(row.project);
    if (mine) mine.push(row);
    else of.set(row.project, [row]);
  }
  return of;
};
/** Nothing is done or dropped anywhere. Only then is it known of a project without an open plan that it has none at all. */
const isNone = (first?: ProjectsGives) => !!first && first.result.length === 0 && !first.next_page_token;

/** The card of each project. The plans that wait for the owner come first. */
function drawn({ projects, rows, first, isWhole, hasAllThatWaits }: Shown) {
  const of = byProject(rows.values());
  return Object.entries(projects).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, can]) => {
    // What was known of one that can't be read now is old.
    const plans = canRead(can) ? (of.get(name) ?? []) : [];
    plans.sort((a, b) => Number(b.isAbove) - Number(a.isAbove) || (a.plan < b.plan ? -1 : 1));
    // Whoever may not approve isn't told what waits for a yes, and nobody knows what a plan waits for that can't be read.
    const may = Array.isArray(can) ? can : [];
    const isAll = hasAllThatWaits && canRead(can) && may.includes("answer") && may.includes("approve") && !plans.some((one) => one.wasOpen || one.unreadable);
    const none = !canRead(can) || plans.length > 0 || !isWhole ? undefined : isNone(first) ? "No plan yet." : "No open plan.";
    return { name, plans, isAll, none, no: Array.isArray(can) ? undefined : can.why.says };
  });
}
/** What one press on “Show more” brought, without what stands above it. */
const drawnMore = ({ projects, rows }: Shown, page: ProjectsGives) =>
  [...byProject(page.result.filter((one) => !rows.has(atOf(one)) && canRead(projects[one.project ?? ""])).map((one) => rowOf(one, true)))]
    .map(([name, plans]): OfProject => ({ name, plans, isAll: true, none: undefined, no: undefined }));
type Drawn = ReturnType<typeof drawn>;
type OfProject = Drawn[number];

/** Nowhere is a plan, and that is known. */
const hasNoPlan = (all?: Drawn) => !!all?.every(({ none }) => none === "No plan yet.");

function Projects() {
  const { health } = useBlueprint();
  const look = useLook([open()], nextOf, fates);
  const { got, began, again, first: became } = look;
  /**
   * The pages of those that are done or dropped. Each is asked for once, and stays as it came. How many the owner wants is in `wants`. When
   * they begin again, all that is in none of those before makes one page more.
   */
  const [lastEnded, setEnded] = useState<{ got?: Answer[]; pages: ProjectsGives[] }>({ pages: [] });
  const wants = useRef(1);
  const has = useRef(lastEnded.pages);
  // Asked for after the open ones: a plan that isn't open by then is in here, and none can fall between the two.
  const rest = useLook([], (got) => {
    // As long as there are none at all, the first page is asked for again with any news.
    const before = isNone(has.current[0]) ? [] : has.current;
    const came = pagesOf(got);
    const pages = came.length < got.length ? came : [...before, ...came];
    const last = pages.at(-1);
    return pages.length >= wants.current || (last && !last.next_page_token) ? [] : [endedPage(last?.next_page_token)];
  }, undefined, { isReady: !!got });
  let ended = lastEnded;
  if (rest.got && rest.got !== ended.got) {
    const came = pagesOf(rest.got);
    const last = came.at(-1);
    const pages = last && isNone(ended.pages[0]) ? [] : ended.pages;
    const had = new Set(pages.flatMap(({ result }) => result.map(atOf)));
    const result = came.flatMap((one) => one.result).filter((one) => !had.has(atOf(one)));
    setEnded((ended = { got: rest.got, pages: last ? [...pages, { ...last, result }] : pages }));
  }
  useLayoutEffect(() => void (has.current = ended.pages), [ended]);
  // Each is told, and none holds up the other.
  const isOld = look.isOld || rest.isOld || (!!look.got && !rest.got && (rest.away || !!rest.no));
  const no = look.no ?? (look.got && rest.no);
  const broke = useFirst(look, rest);
  // What one list got no answer to hides no error of the other. Its words are of the error that the button copies.
  const refused = [look, rest].filter((one) => one.no && !one.away);
  const wrong = refused.find((one) => one.broke?.code === broke?.code) ?? refused[0];
  const away = look.away || rest.away;
  const isSlow = look.isSlow || rest.isSlow;
  useEffect(() => {
    let isHere = true;
    for (const one of became?.open ?? []) void one.then(() => isHere && again());
    return () => void (isHere = false);
  }, [became, again]);
  // As with news that comes during a look: the next one begins when it is over.
  useEffect(() => {
    if (got && !isWhole(pagesOf(got))) again();
  }, [got, again]);
  // So that they don't come one after the other. The open ones wait no longer than for a slow answer.
  const hasBoth = rest.got !== undefined || rest.isSlow || rest.away || rest.no !== undefined;
  // As with a plan: what is on the screen stays until the owner wants the new one.
  const [shown, setShown] = useState<Shown>();
  const [first] = ended.pages;
  const next = useMemo(() => (got && became ? nextShown(shown, pagesOf(got), became.all, first) : undefined), [shown, got, became, first]);
  const now = useMemo(() => next && drawn(next), [next]);
  const still = useMemo(() => shown && drawn(shown), [shown]);
  const [steps, goOn] = useSteps(look, hasNoPlan(still ?? now), !!still);
  // Projects without a plan come below the steps. For a plan the steps go, so that waits for a press.
  if (!still && now && hasBoth && now.length > 0 && (!steps || hasNoPlan(now))) setShown(next);
  const known = shown && next && withFates(shown, next);
  if (known !== shown) setShown(known);
  const hold = useStay();
  // What more brings comes below the press by itself, and nothing above it changes.
  const later = shown?.first && shown.first === first ? ended.pages.slice(1) : [];
  const hasMore = !!(later.at(-1) ?? shown?.first)?.next_page_token;
  const more = () => {
    wants.current = ended.pages.length + 1;
    rest.again();
  };
  const projects = still && (
    <>
      <Now projects={still} />
      {still.map((one) => <OneProject key={one.name} project={one} />)}
      {[...later, ...(hasMore ? [undefined] : [])].map((page, n) => (
        // The same place before and after the press: a late one there finds nothing to press.
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={n}>
          <div className="more-rows">
            {page ? <p className="quiet">More that are done or dropped</p> : <Press onClick={more}>Show more that are done or dropped</Press>}
          </div>
          {page && shown && drawnMore(shown, page).map((one) => <OneProject key={one.name} project={one} />)}
        </Fragment>
      ))}
    </>
  );
  const says =
    steps === "without a key" ? <NotLetIn />
    : steps ? <Start projects={projects} />
    : projects ? <main>{projects}</main>
    : broke ? <NotLooked broke={broke} />
    : no ? <main><Problem title="This can’t be shown"><p>{no.says}.</p></Problem></main>
    : <Waiting away={away || health === "away"} />;
  // While Blueprint is away the bar says it by itself.
  const isTold = isOld && health !== "away";
  const trouble = isOld && wrong?.no ? { says: told(wrong.no), broke: wrong.broke && broke } : isTold ? { says: "Blueprint doesn’t answer everything right now." } : undefined;
  const take = () => {
    hold();
    setShown(next);
    goOn();
  };
  // Before the first project there is nothing new to show.
  const show = now && next && (still ? !same(seen(still, next.isWhole), seen(now, next.isWhole)) : now.length > 0) ? take : undefined;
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
 * Gives what to call before the list changes with a press on "Show the new one". As many of the rows in sight as can stay are then where they
 * were: how far each one went is measured, and the page scrolls by what most of them went. Below the list room is made for that.
 */
function useStay(): () => void {
  const held = useRef<{ scrolled: number; rows: [Element, number][] }>(undefined);
  useLayoutEffect(() => {
    if (!held.current) return;
    const { scrolled, rows } = held.current;
    held.current = undefined;
    const went = rows.filter(([one]) => one.isConnected).map(([one, was]) => Math.round(one.getBoundingClientRect().top + scrollY - was)).filter((by) => scrolled + by >= 0);
    const alike = (by: number) => went.filter((one) => one === by).length;
    const most = Math.max(...went.map(alike));
    // Whoever is at the top sees what waits, and stays there.
    const top = scrolled && scrolled + (went.find((by) => alike(by) === most) ?? 0);
    const main = document.querySelector("main")!;
    main.style.minHeight = "";
    const lacks = top + innerHeight - document.documentElement.scrollHeight;
    if (lacks > 0) main.style.minHeight = `${main.offsetHeight + lacks}px`;
    scrollTo({ top, behavior: "instant" });
  });
  return () => {
    const end = document.querySelector(".bar")!.getBoundingClientRect().top;
    const inSight = [...document.querySelectorAll(".project h2, .project .go, .more-rows")].map((one) => ({ one, at: one.getBoundingClientRect() })).filter(({ at }) => at.bottom > 0 && at.top < end);
    held.current = { scrolled: scrollY, rows: inSight.map(({ one, at }) => [one, at.top + scrollY]) };
  };
}

const STAGES: Record<Stage | "left", string> = {
  writing: "The agent writes",
  "with the owner": "With the agent",
  approved: "Approved",
  done: "Done",
  dropped: "Dropped",
  left: "Done or dropped",
};

/** All that the screen says of these projects. Nothing else is worth a press. That a look can’t tell which project is empty is no news. */
const seen = (projects: OfProject[], isWhole: boolean) => ({
  card: cardOf(projects),
  projects: projects.map(({ name, plans, none, no }) => ({ name, none: isWhole && none, no, plans: plans.map(({ plan, title, line, unreadable }) => (unreadable ? { plan } : { plan, title, line })) })),
});
/** What the card on top says. */
function cardOf(projects: OfProject[]) {
  const plans = projects.flatMap(({ name, plans }) => plans.map((one) => ({ ...one, project: name })));
  const waiting = plans.flatMap(({ waits, ...one }) => (waits ? [{ ...one, ...waits }] : [])).sort((a, b) => a.turn - b.turn);
  const [first] = waiting;
  const isAll = projects.every((one) => one.isAll);
  if (!first) {
    const open = plans.filter(({ stage }) => !["done", "dropped", "left"].includes(stage)).length;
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
function Now({ projects }: { projects: OfProject[] }) {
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

function OneProject({ project: { name, plans, none, no } }: { project: OfProject }) {
  return (
    <section className="card project">
      <h2 dir="auto">{name}</h2>
      {no && <p className="hot">{no}.</p>}
      {none && <p className="quiet">{none} Ask your agent for something, and its plan stands here.</p>}
      <ul className="plain">
        {plans.filter((one) => !one.unreadable).map((one) => <OnePlan key={one.plan} plan={one} />)}
      </ul>
      {plans.filter((one) => one.unreadable).map(({ plan }) => <p key={plan} className="hot">{plan}: this plan can’t be read.</p>)}
    </section>
  );
}

function OnePlan({ plan: { project, plan, title, isOpen, line } }: { plan: Row }) {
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
