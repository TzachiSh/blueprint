// What the owner sees. It speaks only through the sdk.
// In: answers. Out: asks. What it shows is in docs/spec.md, "The page".
// Check: app/page/checks/plan.spec.ts
import type { ListGives, ProjectsGives, Stage, TodoGives } from "blueprint-sdk";
import { useEffect, useState } from "react";
import { isOut, refusal, useBlueprint, useLook } from "./blueprint.ts";
import { link } from "./here.tsx";
import { PlanPage } from "./plan.tsx";
import { NotIn, Problem, State, Top, Waiting } from "./shell.tsx";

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
    addEventListener("hashchange", look);
    return () => removeEventListener("hashchange", look);
  }, []);
  return address;
}

export function Page() {
  const [project, plan, ...view] = useAddress();
  if (project && plan) return <PlanPage key={`${project}/${plan}`} project={project} plan={plan} view={view} />;
  return <Projects />;
}

function Projects() {
  const { entered, health } = useBlueprint();
  const look = useLook({ do: "list" });
  const no = refusal(look.got);
  const projects = no ? undefined : (look.got as unknown as ProjectsGives | undefined)?.projects;
  const names = projects && Object.keys(projects).sort();
  let says = <Waiting away={look.away || health === "away"} />;
  if (isOut(entered, no) || names?.length === 0) {
    says = <NotIn />;
  } else if (no) {
    says = <Problem title="This can’t be shown"><p>{no.says}.</p></Problem>;
  } else if (names) {
    says = <main>{names.map((name) => <OneProject key={name} name={name} />)}</main>;
  }
  return (
    <>
      <Top path={[]} />
      <header className="head"><h1>Projects</h1></header>
      {says}
      <State />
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

function OneProject({ name }: { name: string }) {
  const list = useLook({ do: "list", project: name });
  const todo = useLook({ do: "todo", project: name });
  const no = refusal(list.got);
  const plans = no ? undefined : (list.got as unknown as ListGives | undefined);
  const waits = refusal(todo.got) ? undefined : (todo.got as unknown as TodoGives | undefined);
  const yours = new Set(waits?.result.filter((one) => one.what.length > 0).map((one) => one.plan));
  const all = [...(plans?.result ?? [])].sort((a, b) => Number(yours.has(b.plan)) - Number(yours.has(a.plan)));
  return (
    <section className="card project">
      <h2 dir="auto">{name}</h2>
      {no && <p>{no.says}.</p>}
      {!list.got && <p className="asking">Asking Blueprint…</p>}
      {plans && all.length === 0 && <p className="quiet">No plan yet. Ask your agent for something, and its plan stands here.</p>}
      <ul className="plain">
        {all.map((plan) => (
          <li key={plan.plan}>
            <a className="go" href={link(name, plan.plan)}>
              <b dir="auto">{plan.title ?? plan.plan}</b>
              <span className={yours.has(plan.plan) ? "tag hot" : "tag"}>{yours.has(plan.plan) ? "Waits for you" : STAGES[plan.stage]}</span>
            </a>
          </li>
        ))}
      </ul>
      {plans?.unreadable?.map((id) => <p key={id} className="hot">{id}: this plan can’t be read.</p>)}
    </section>
  );
}
