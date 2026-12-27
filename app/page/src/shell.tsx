// What stands around every screen: where somebody is, whether the parts are there, and what to say when something isn't.
import type { ReactNode } from "react";
import { hasKey, useBlueprint } from "./blueprint.ts";

export function Top({ path }: { path: { name: string; to?: string | undefined }[] }) {
  const { health } = useBlueprint();
  return (
    <>
      <nav className="top" aria-label="Where you are">
        <a href="#/">Blueprint</a>
        {path.map((one) => (one.to ? <a key={one.name} href={one.to} dir="auto">{one.name}</a> : <b key={one.name} aria-current="page" dir="auto">{one.name}</b>))}
      </nav>
      <div role="status">
        {health === "away" && <p className="banner">Blueprint is away. What you see is from before, and what you type stays here. It is asked again and again.</p>}
        {health !== undefined && health !== "away" && !health.store && (
          <p className="banner">The store is away, so nothing can be saved right now. What you type stays here.</p>
        )}
      </div>
    </>
  );
}

/** Nothing is there yet. Asking looks different from away. */
export function Waiting({ away }: { away: boolean }) {
  return (
    <main>
      <div className="card start" role="status">
        {away ? <><h1>Blueprint is away</h1><p>This page asks again by itself. Start it in a terminal:</p><pre>blueprint up</pre></> : <p className="asking">Asking Blueprint…</p>}
      </div>
    </main>
  );
}

export function Problem({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card start">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** What to run, for whoever has no key, or a key that no project knows. */
export function NotIn() {
  const { entered } = useBlueprint();
  const plan = /^#\/[^/]+\/./.test(location.hash) && <p>After that, the plan opens here by itself.</p>;
  if (!hasKey()) {
    return (
      <Problem title="This page has no key yet">
        {entered === "wrong" ? (
          <p>The code that opened it was used already, or is older than a minute. Start Blueprint again in a terminal, and it opens this page with a new one:</p>
        ) : (
          <p>Blueprint opens this page with a code when it starts, and each browser needs that once. Stop it where it runs, with Ctrl-C, and start it again:</p>
        )}
        <pre>blueprint up</pre>
        {plan}
      </Problem>
    );
  }
  return (
    <Problem title="No project yet">
      <p>In the folder of your project, in a terminal of your own:</p>
      <pre>blueprint add</pre>
      {plan}
      <p className="quiet">You did that already? Then the key of this page is an old one. Start Blueprint again, and it opens this page with the new one.</p>
    </Problem>
  );
}

/** Each part by itself, and true for as long as the page is open. */
export function State() {
  const { health, hears } = useBlueprint();
  const asking = "still asking";
  const there = health !== undefined && health !== "away" ? health : undefined;
  const part = (up: boolean | undefined) => (health === undefined ? asking : up === undefined ? "nobody knows while the server is away" : up ? "up" : "away");
  const lines: [string, string][] = [
    ["Server", there ? `up, contract ${there.contract}` : health === undefined ? asking : "away"],
    ["Store", part(there?.store)],
    ["Events", part(there?.events)],
    ["Bell", hears === undefined ? asking : hears ? "heard" : "not heard. This page looks by itself every minute"],
  ];
  return (
    <section className="state" aria-label="The parts of Blueprint">
      <ul>
        {lines.map(([name, says]) => (
          <li key={name} className={says === asking ? "asking" : /^(up|heard)/.test(says) ? "ok" : "hot"}>{name}: {says}</li>
        ))}
      </ul>
    </section>
  );
}
