// The plan that is on the screen, what the owner presses on it, and the small pieces that every part of it is made of.
import type { Asked, Capability, Parts, Plan, Say, Screen } from "blueprint-sdk";
import { createContext, type ReactNode, useCallback, useContext, useId, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Refusal } from "./blueprint.ts";
import { fields, isObject, type News, places, same } from "./compare.ts";
import { drafts, isText, keep, kept, version, watch } from "./kept.ts";
import { isOut, leave as leaveUnsaved, type Said, say } from "./said.ts";
import { wrote } from "./saw.ts";
import { Press } from "./shell.tsx";

/** What is on the screen. It stays as it is until the owner goes on, so nothing in it moves by itself. */
export type Still = {
  screen: Screen;
  parts: Parts;
  can: Capability[];
  /** What the agent wrote anew since the owner saw it: every place that isn't as it was. */
  news: News[];
  /** They saw the whole plan before, so whatever isn't in `news` is as it was. */
  isAll: boolean;
  /** Where they had typed something that wasn't sent. */
  typed: string[];
  /** The first decision that they didn't look at. */
  first: Decision | undefined;
};
export type Here = Still & {
  project: string;
  plan: string;
  /** The name of the plan among what this browser keeps. */
  at: string;
  /** What is so now, from a look that began then. Whatever shows something of it keeps its size. */
  now: Pick<Still, "screen" | "parts" | "can"> & { began: number };
  again: () => void;
  /** What they said in this tab and isn't saved yet, or couldn't be. */
  said: readonly Said[];
  /** What went wrong. It stands in the bar, on whichever screen they are by then. */
  trouble: string | undefined;
  show: () => void;
};
export const Where = createContext<Here | undefined>(undefined);
export function useHere(): Here {
  const here = useContext(Where);
  if (!here) throw new Error("this stands in a plan");
  return here;
}

export type Decision = NonNullable<Plan["decisions"]>[number];
export type Line = NonNullable<Plan["contract"]>[number];
export type Thing = NonNullable<Plan["things"]>[number];
/** What the agent wrote. A plan that isn't sent yet may miss anything. */
export const planOf = (screen: Screen) => screen.plan as unknown as Partial<Plan>;

export const link = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join("/")}`;
export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// An answer that got lost looks the same as an ask that never arrived.
export const AWAY = "Blueprint is away. If this isn’t sent yet, nothing is lost: press again when it is back, and it counts once.";
export function told(no: Refusal | "away"): string {
  if (no === "away") return AWAY;
  if (no.field === "saw") return "The agent wrote this anew since you looked.";
  if (no.field === "store") return "Blueprint can’t save right now. Press again in a moment.";
  if (no.field === "connection") return "Blueprint doesn’t know this page any more. Start it again: blueprint up.";
  return `This was refused: ${no.says}.`;
}
/** What isn't saved, in one text. The choices are named, because they may be on another screen by then. */
export function unsaved(at: string, said: readonly Said[]): string | undefined {
  const all = said.filter((one) => one.why);
  const last = all.findLast((one) => one.way) ?? all.at(-1);
  if (!last?.why) return undefined;
  const choices = all.filter((one) => one.way).map((one) => `“${one.way}” for “${one.about}”`);
  const typed = drafts(at).some((name) => name.replace(/^says /, "") === last.on);
  return `${choices.length > 0 ? `Not saved: ${choices.join(", ")}. ` : ""}${told(last.why)}${last.way === undefined && last.why !== "away" && last.why.field === "saw" ? " So this didn’t count." : ""}${typed ? " What you typed is still here." : ""}`;
}

/** The plan as the page has it when the owner wrote this line: it holds, and is new. */
function written(screen: Screen, on: string, says: string): unknown {
  const line = places(screen.plan)[on];
  const { already: _, ends: __, ...others } = isObject(line) ? line : {};
  return { ...others, says };
}
/** The mark of a line as the owner knows it: as it is on the screen, or as their own sentence left it since. */
export function markOf({ screen, now }: Pick<Here, "screen" | "now">, on: string): string {
  const says = now.screen.wrote[on.slice("contract/".length)]?.says;
  const isTheirs = says !== undefined && same(places(now.screen.plan)[on], written(screen, on, says));
  return (isTheirs ? now.screen : screen).marks[on] ?? "";
}

export type SayArgs = Say["args"];
/** Says something to Blueprint, and gives `true` when it is saved. `field` is where its words stand. */
export function useSay(): (args: SayArgs | "drop", field?: string) => Promise<boolean> {
  const { project, plan, at, screen, now, again } = useHere();
  return async (args, field) => {
    const ask: Asked = args === "drop" ? { do: "drop", project, plan } : { do: "say", project, plan, args };
    const about = args !== "drop" && planOf(screen).decisions?.find((d) => args.on === `decisions/${d.key}`)?.about || undefined;
    const text = field === undefined ? "" : (kept(`draft/${at}/${field}`, isText) ?? "");
    const isSaved = await say(at, ask, now.screen.view, now.began, { about, field, text });
    if (isSaved && args !== "drop" && "says" in args) wrote(at, args.on, written(screen, args.on, args.says));
    again();
    return isSaved;
  };
}
/** Whether something like this is on its way. */
export function useOut(fits: (one: Said) => boolean): boolean {
  const { said, now } = useHere();
  return said.some((one) => fits(one) && isOut(one, now.began));
}

/** Whether the owner can say something here. */
export function useCan(): boolean {
  const { can, screen } = useHere();
  return can.includes("answer") && screen.stage !== "dropped";
}

/** A text of the plan: as text, in the direction of its own language. */
export function Text({ children, className }: { children: unknown; className?: string }) {
  return <p dir="auto" className={className ? `text ${className}` : "text"}>{String(children ?? "")}</p>;
}

export function Fold({ title, note, children, open }: { title: string; note?: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="fold" open={open}>
      <summary>
        <b>{title}</b> {note && <small>{note}</small>}
      </summary>
      <div>{children}</div>
    </details>
  );
}

/** Whether the agent wrote this place anew. `was` is nothing when it is new. */
export function useNews(on: string): News | undefined {
  return useHere().news.find((news) => news.on === on);
}
/** One of these texts, in the room of the longest of those that may come. So nothing around it moves when it changes. */
export function Swap({ all, is, className }: { all: (string | undefined)[]; is: string | undefined; className?: string }) {
  const [first] = useState(all);
  const texts = [...new Set([...first, is])].filter((one) => one !== undefined);
  if (texts.length === 0) return null;
  return (
    <span className="swap">
      {texts.map((one) => <span key={one} dir="auto" className={className} style={one === is ? undefined : { visibility: "hidden" }}>{one}</span>)}
    </span>
  );
}
/** The mark on a place that is new, or not as it was. */
export function NewsTag({ on }: { on: string }) {
  const news = useNews(on);
  return news && <span className="tag new">{news.was === undefined ? "New" : "Written anew"}</span>;
}

/** The fields that this page doesn't know, by their name and as text. */
export function Rest({ of, but }: { of: Record<string, unknown>; but: string[] }) {
  const others = Object.entries(of).filter(([name]) => !but.includes(name));
  if (others.length === 0) return null;
  return (
    <dl className="facts">
      {others.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd dir="auto" className="text">{typeof value === "string" ? value : JSON.stringify(value, null, 1)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What somebody typed stays in the browser with each letter, until it is sent or they throw it away. */
export function useDraft(name: string): [string, (text: string) => void] {
  useSyncExternalStore(watch, version);
  const key = `draft/${useHere().at}/${name}`;
  return [kept(key, isText) ?? "", (text) => keep(key, text || undefined)];
}

type Left = { text: string; isSent: boolean };
const Leaves = createContext<[Record<string, Left>, (change: (all: Record<string, Left>) => Record<string, Left>) => void]>([{}, () => {}]);
/** What the owner sent or threw away on this screen stays in its place until they go on. */
export function Stays({ children }: { children: ReactNode }) {
  // It gets no shorter either: when a fold is closed at the end of the page, the browser would push all of it down.
  const keeps = (box: HTMLDivElement) => {
    const grows = new ResizeObserver(() => void (box.style.minHeight = `${box.offsetHeight}px`));
    grows.observe(box);
    return () => grows.disconnect();
  };
  return (
    <Leaves.Provider value={useState<Record<string, Left>>({})}>
      <div className="stays" ref={useCallback(keeps, [])}>{children}</div>
    </Leaves.Provider>
  );
}
/** What stands typed at a place, and what became of it. */
export function useTyped(name: string) {
  const [draft, setDraft] = useDraft(name);
  const [all, setAll] = useContext(Leaves);
  const leave = (isSent: boolean) => setAll((all) => ({ ...all, [name]: { text: draft, isSent } }));
  return { draft, setDraft, left: draft ? undefined : all[name], leave };
}

/** The buttons under what somebody typed. All of them stay, whichever was pressed. */
export function Sends({ name, send, args }: { name: string; send: string; args: (text: string) => SayArgs }) {
  const { draft, setDraft, left, leave } = useTyped(name);
  const { at } = useHere();
  const say = useSay();
  const busy = useOut((one) => one.field === name);
  const throwAway = () => {
    leave(false);
    leaveUnsaved(at, (one) => one.field === name);
    setDraft("");
  };
  return (
    <div className="row">
      <Press className="main" aria-pressed={left?.isSent ?? false} isOff={busy || !draft} onClick={async () => (await say(args(draft.trim()), name)) && leave(true)}>{send}</Press>
      <Press className="ghost" aria-pressed={left ? !left.isSent : false} isOff={busy || !draft} onClick={throwAway}>Throw it away</Press>
      <Press className="link" isAway={!left || left.isSent} onClick={() => left && setDraft(left.text)}>Put it back</Press>
    </div>
  );
}

/** Where the owner writes. It opens below its button, and is open when something stands in it already. */
export function Pen(props: {
  /** The name of what is kept. */
  name: string;
  open: string;
  label: string;
  send: string;
  /** What stands there at first. */
  first?: string;
  hint?: string;
  args: (text: string) => SayArgs;
}) {
  const { draft, setDraft, left } = useTyped(props.name);
  const [isOpen, setOpen] = useState(!!draft);
  /** What stands in the field when nobody wrote anything: only spaces, or what stood there at first. */
  const [blank, setBlank] = useState<string>();
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const open = () => {
    flushSync(() => setOpen(true));
    field.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <Press className="link" aria-expanded={isOpen} isOff={isOpen} onClick={open}>{props.open}</Press>
      {isOpen && (
        <div className={draft ? "pen unsent" : "pen"}>
          <label htmlFor={id}>{props.label}</label>
          {props.hint && <p className="quiet">{props.hint}</p>}
          <textarea
            id={id}
            ref={field}
            dir="auto"
            value={draft || (left?.text ?? blank ?? props.first ?? "")}
            onChange={(e) => {
              const { value } = e.target;
              const isBlank = ["", props.first?.trim()].includes(value.trim());
              setBlank(isBlank ? value : undefined);
              setDraft(isBlank ? "" : value);
            }}
          />
          <Sends name={props.name} send={props.send} args={props.args} />
        </div>
      )}
    </>
  );
}

/** The words of both sides on a place, the newest last. */
export function Talk({ on }: { on: string }) {
  const { screen } = useHere();
  const about = (at: string): boolean => {
    if (at === on) return true;
    const line = /^line\/(\d+)$/.exec(at);
    const of = line && screen.lines.find((x) => x.n === Number(line[1]));
    return !!of && about(of.on);
  };
  const lines = screen.lines.filter((line) => about(line.on) && line.did !== "taken back");
  return lines.map((line) => <OneLine key={line.n} n={line.n} />);
}

/** One line of either side. One of the agent that is open has two answers. */
export function OneLine({ n }: { n: number }) {
  const { screen, now } = useHere();
  const can = useCan();
  const say = useSay();
  const busy = useOut((one) => one.on === `line/${n}`);
  const line = screen.lines.find((x) => x.n === n);
  if (!line) return null;
  const mine = line.by === "owner";
  const open = !line.closed;
  const isClosed = !!now.screen.lines.find((x) => x.n === n)?.closed;
  const isAnswered = now.screen.lines.some((x) => x.on === `line/${n}`);
  return (
    <div className={open && !mine ? "talk hot" : "talk"} id={`line-${n}`}>
      <p dir="auto" className="text">
        <b>{mine ? "You" : "The agent"}: </b>
        {line.words}
      </p>
      {mine && line.how && (
        <p dir="auto" className="text">
          <b>{line.did === "not" ? "The agent didn’t do it: " : "The agent: "}</b>
          {line.how}
        </p>
      )}
      {mine && open && <p className="quiet">The agent has this now.</p>}
      {!mine && open && can && (
        <div className="row">
          <Press className="main" aria-pressed={isClosed && !isAnswered} isOff={busy || isClosed} onClick={() => say({ on: `line/${n}`, taken: true })}>All right</Press>
          <Pen name={`line/${n}`} open="Answer it" label="Your answer" send="Send it" args={(words) => ({ on: `line/${n}`, words })} />
        </div>
      )}
      {!mine && !open && <p className="quiet">{isAnswered ? "You answered this." : "You said: all right."}</p>}
    </div>
  );
}

/** What stood there before, of each field that isn't as it was. */
export function Was({ news }: { news: News }) {
  if (news.was === undefined) return null;
  const changed = fields(news);
  const was = news.was as Record<string, unknown>;
  return (
    <Fold title="Before" note={changed.join(", ")}>
      {changed.length === 0 ? (
        <Text className="quiet">{typeof news.was === "string" ? news.was : JSON.stringify(news.was, null, 1)}</Text>
      ) : (
        <Rest of={Object.fromEntries(changed.map((name) => [name, was[name] ?? "It wasn’t there"]))} but={[]} />
      )}
    </Fold>
  );
}
