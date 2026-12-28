// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: app/page/checks/plan.spec.ts
import type { Asked, Item, ListGives, ProjectsGives, Stage, TodoGives } from "blueprint-sdk";
import { useEffect, useState } from "react";
import { isOut, useBlueprint, useLook } from "./blueprint.ts";
import { same } from "./compare.ts";
import { link } from "./here.tsx";
import { PlanPage } from "./plan.tsx";
import { resume } from "./said.ts";
import { Bar, NotIn, Problem, State, Top, Waiting } from "./shell.tsx";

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

/** What a plan waits for, when that is the owner. */
function waitsFor(what: Item[]): string | undefined {
  if (what.length === 0) return undefined;
  const has = (name: string) => what.some((one) => name in one);
  return has("line") ? "Waits for your answer" : has("approve") ? "Waits for your yes" : has("set up") ? "Waits for your setup" : "Waits for you";
}

/** What stands there of one project. Those that wait for the owner come first. */
function drawn(name: string, list: ListGives, todo: TodoGives) {
  const yours = new Map(todo.result.map((one) => [one.plan, waitsFor(one.what)]));
  const plans = list.result.map(({ plan, title, stage }) => ({ plan, title: title ?? plan, stage, waits: yours.get(plan) }));
  return { name, plans: plans.sort((a, b) => Number(!!b.waits) - Number(!!a.waits)), unreadable: list.unreadable ?? [] };
}
type Drawn = ReturnType<typeof drawn>;

function Projects() {
  const { entered, health } = useBlueprint();
  const list = useLook([{ do: "list" }]);
  const names = Object.keys((list.got?.[0] as unknown as ProjectsGives | undefined)?.projects ?? {}).sort();
  const each = useLook(names.flatMap((project): Asked[] => [{ do: "list", project }, { do: "todo", project }]));
  const now = list.got && each.got && names.map((name, n) => drawn(name, each.got?.[2 * n] as unknown as ListGives, each.got?.[2 * n + 1] as unknown as TodoGives));
  // As with a plan: what is on the screen stays until the owner wants the new one.
  const [still, setStill] = useState<Drawn[]>([]);
  if (still.length === 0 && now && now.length > 0) setStill(now);
  const no = list.no ?? each.no;
  let says = <Waiting away={list.away || each.away || health === "away"} />;
  if (still.length > 0) {
    says = <main>{still.map((one) => <OneProject key={one.name} project={one} />)}</main>;
  } else if (isOut(entered, no) || now) {
    says = <NotIn />;
  } else if (no) {
    says = <Problem title="This can’t be shown"><p>{no.says}.</p></Problem>;
  }
  return (
    <>
      <Top path={[]} />
      <header className="head"><h1>Projects</h1></header>
      {says}
      <Bar show={now && still.length > 0 && !same(still, now) ? () => setStill(now) : undefined}><State /></Bar>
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

function OneProject({ project: { name, plans, unreadable } }: { project: Drawn }) {
  return (
    <section className="card project">
      <h2 dir="auto">{name}</h2>
      {plans.length === 0 && <p className="quiet">No plan yet. Ask your agent for something, and its plan stands here.</p>}
      <ul className="plain">
        {plans.map(({ plan, title, stage, waits }) => (
          <li key={plan}>
            <a className="go" href={link(name, plan)}>
              <b dir="auto">{title}</b>
              <span className={waits ? "tag hot" : "tag"}>{waits ?? STAGES[stage]}</span>
            </a>
          </li>
        ))}
      </ul>
      {unreadable.map((id) => <p key={id} className="hot">{id}: this plan can’t be read.</p>)}
    </section>
  );
}
