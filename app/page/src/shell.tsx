// What stands around every screen: where somebody is, whether the parts are there, and what to say when something isn't.
import type { ComponentProps, ReactNode } from "react";
import { hasKey, useBlueprint } from "./blueprint.ts";

export function Top({ path }: { path: { name: string; to?: string | undefined }[] }) {
  return (
    <nav className="top" aria-label="Where you are">
      <a href="#/">Blueprint</a>
      {path.map((one, n) => (one.to ? <a key={n} href={one.to} dir="auto">{one.name}</a> : <b key={n} aria-current="page" dir="auto">{one.name}</b>))}
    </nav>
  );
}

/** Every button of a plan. `isOff`: it does nothing now. `isAway`: nobody sees it. In both its place is kept. */
export function Press({ isOff, isAway, onClick, ...others }: ComponentProps<"button"> & { isOff?: boolean; isAway?: boolean }) {
  return (
    <button
      type="button"
      {...others}
      style={isAway ? { visibility: "hidden" } : undefined}
      aria-disabled={isOff || undefined}
      onClick={(e) => !isOff && onClick?.(e)}
    />
  );
}

type Does = (() => void) | undefined;
/**
 * What is so now, and what the owner does. Only here something appears by itself, because the bar has one size, and
 * each of its buttons a place of its own.
 */
export function Bar(props: { trouble?: string | undefined; show?: Does; jump?: Does; undo?: Does; stop?: Does; children: ReactNode; does?: ReactNode }) {
  const { health } = useBlueprint();
  const { trouble, show, jump, undo, stop } = props;
  const more = Object.entries({ "Show the new one": show, "Show it": jump, Undo: undo, Stop: stop });
  return (
    <footer className="bar">
      <div>
        <div className="now">
          <div className="says" role="status" tabIndex={0}>
            {trouble && <p role="alert" className="trouble">{trouble}</p>}
            {health === "away" && <p className="trouble">Blueprint is away. What you see is from before, and what you type stays here.</p>}
            {health !== undefined && health !== "away" && !health.store && <p className="trouble">The store is away, so nothing can be saved right now. What you type stays here.</p>}
            {props.children}
          </div>
          <div className="more" hidden={more.every(([, does]) => !does)}>
            {more.map(([name, does]) => <Press key={name} isAway={!does} onClick={does}>{name}</Press>)}
          </div>
        </div>
        {props.does && (
          // Next leads to another screen, and what stands there in its place isn't for the second press of a double one.
          <div className="do" onClickCapture={(e) => e.detail > 1 && (e.preventDefault(), e.stopPropagation())}>{props.does}</div>
        )}
      </div>
    </footer>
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
