// What stands around every screen: where somebody is, whether the parts are there, and what to say when something isn't.
import { type ComponentProps, type ReactNode, useRef, useState } from "react";
import { useBlueprint } from "./blueprint.ts";

/**
 * `isAsking`: nobody knows yet which screen comes, and it may have something else where a link would stand.
 * `isShort`: on a phone it takes one line, from the start.
 */
export function Top({ path, isAsking, isShort }: { path: { name: string; to?: string | undefined }[]; isAsking?: boolean; isShort?: boolean }) {
  const line = isShort ? "top short" : "top";
  if (isAsking) return <nav className={line} aria-label="Where you are"><span>Blueprint</span>{path.map(({ name }, n) => <span key={n} dir="auto">{name}</span>)}</nav>;
  return (
    <nav className={line} aria-label="Where you are">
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
        {props.does && <div className="do">{props.does}</div>}
      </div>
    </footer>
  );
}

/** The list of the projects has its first heading above what stands there. At the address of a plan the card has it. */
const isPlan = () => /^#\/[^/]+\/./.test(location.hash);
const Title = ({ children }: { children: ReactNode }) => (isPlan() ? <h1>{children}</h1> : <h2>{children}</h2>);
const Part = ({ children }: { children: ReactNode }) => (isPlan() ? <h2>{children}</h2> : <h3>{children}</h3>);

/** Nothing is there yet. Asking looks different from away. */
export function Waiting({ away }: { away: boolean }) {
  return (
    <main>
      <div className="card start" role="status">
        {away ? <><Title>Blueprint is away</Title><p>This page asks again by itself. Start it in a terminal:</p><pre>blueprint up</pre></> : <p className="asking">Asking Blueprint…</p>}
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

const CAN = ["Copy", "Copied", "Marked"] as const;
/** Something to run or to say, with a button that copies it. Where the browser doesn't let the page do that, it is marked instead. */
function Command({ says }: { says: string }) {
  const [now, setNow] = useState<(typeof CAN)[number]>("Copy");
  const text = useRef<HTMLPreElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(says);
      setNow("Copied");
    } catch {
      if (text.current) getSelection()?.selectAllChildren(text.current);
      setNow("Marked");
    }
  };
  return (
    <div className="run">
      <pre ref={text}>{says}</pre>
      <Press aria-label={`${now}: ${says}`} onClick={() => void copy()}>
        <span className="swap">{CAN.map((one) => <span key={one} style={one === now ? undefined : { visibility: "hidden" }}>{one}</span>)}</span>
      </Press>
    </div>
  );
}

/** `isDone`: what the page can see. Without it, it can't know. Nothing in a step moves when it is done. */
function Step({ title, isDone, children }: { title: string; isDone?: boolean | "asking"; children: ReactNode }) {
  return (
    <li>
      <h3>{title}{isDone !== "asking" && <> <small className={isDone ? "did" : undefined}>{isDone === undefined ? "This page can’t see it" : isDone ? "✓ Done" : "Not yet"}</small></>}</h3>
      {children}
    </li>
  );
}

/**
 * From nothing to the first plan, for a key that no project knows, and until that plan is there. `projects`: those that are there already.
 * The steps are the same ones all the way, so what somebody opened or copied in them stays. Only the list of the projects has them,
 * because only it sees how far somebody is.
 */
export function Start({ projects }: { projects: ReactNode }) {
  const { health } = useBlueprint();
  const hasProject = !!projects;
  return (
    <main>
      <section className="card start">
        <h2>Get started</h2>
        <p className="swap">
          <b style={hasProject ? { visibility: "hidden" } : undefined}>This browser has a key. Now add your first project</b>
          <b style={hasProject ? undefined : { visibility: "hidden" }}>Your project is in. Now ask for your first plan</b>
        </p>
        <ol className="begin">
          <Step title="Start Blueprint" isDone={health === undefined ? "asking" : health !== "away"}>
            <p>In a terminal. Leave it open:</p>
            <Command says="blueprint up" />
          </Step>
          <Step title="Connect Claude Code">
            <details>
              <summary>Three commands, only once</summary>
              <p>In a second terminal, in the folder of Blueprint itself:</p>
              <Command says="cargo install --path app --locked" />
              <Command says={'claude plugin marketplace add "$PWD"'} />
              <Command says="claude plugin install blueprint@blueprint" />
            </details>
          </Step>
          <Step title="Add your project" isDone={hasProject}>
            <p>In the folder of your project, in a terminal of your own:</p>
            <Command says="blueprint add" />
            <p>It asks for a name, and whether all is right. Answer that yourself, and not through an agent.</p>
          </Step>
          <Step title="Ask for your first plan" isDone={false}>
            <p>In the same folder, start a new session of Claude Code:</p>
            <Command says="claude" />
            <p>Then say this to it:</p>
            <Command says="Run blueprint guide. Then ask me what I want, and write a plan for it." />
            <p>When the plan is there, “Show the new one” stands at the bottom of this page. Press it.</p>
          </Step>
        </ol>
      </section>
      {projects || <p className="quiet">You added a project already? Then this key may be an old one. Start Blueprint again, and it opens this page with the new one.</p>}
    </main>
  );
}

/** Without a key nothing here can be pressed: another tab may get in, and then something else stands here by itself. */
export function NotLetIn() {
  const { entered } = useBlueprint();
  return (
    <main>
      <section className="card start">
        <Title>This browser isn’t let in yet</Title>
        {entered === "wrong" && <p>The code that opened this page was used already, or is older than a minute.</p>}
        <p>Blueprint lets a browser in when it starts: the one that it opens on its own computer. A phone or another computer can’t get in by itself yet.</p>
        <ol className="begin">
          <li>
            <Part>Stop Blueprint</Part>
            <p>On its computer, press Ctrl-C in the terminal where it runs. What is saved stays. If it doesn’t run, go on.</p>
          </li>
          <li>
            <Part>Start it again</Part>
            <pre>blueprint up</pre>
          </li>
          <li>
            <Part>Go on in the page that opens</Part>
            <p>Only the browser that it opens in is let in.</p>
          </li>
        </ol>
        {isPlan() && <p>If that is this browser, the plan then opens here by itself.</p>}
      </section>
    </main>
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
