// The plan that is on the screen, what the owner presses on it, and the small pieces that every part of it is made of.
import type { Capability, Parts, Plan, Say, Screen } from "blueprint-sdk";
import { createContext, type ReactNode, useCallback, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Refusal } from "./blueprint.ts";
import { fields, type News } from "./compare.ts";
import { isText, keep, kept, names, version, watch } from "./kept.ts";
import { argsOf, isBefore, isGood, isYes, leave as leaveUnsaved, type Open, type Press as Pressed, type Said, say, textOf, whyNot } from "./said.ts";
import { type Changes, isTheirs } from "./saw.ts";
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
  /** What they said and the plan doesn't have yet. */
  said: Said[];
  /** The same without their yes, and with what they typed and didn't send. */
  open: Open;
  /** How the plan isn't any more what stands on the screen. */
  changed: Changes;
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

/** What the last look was refused with. It is so now. */
export function refused(no: Refusal): string {
  if (no.field === "connection") return "Blueprint doesn’t know this page any more. Start it again: blueprint up.";
  return `This was refused: ${no.says}.`;
}
/** Why a press isn't saved. That is over, so nothing in it is about now: the bar has that from the last look, and from the parts. */
function because(one: Said): string {
  const why = whyNot(one);
  if (!why || why === "held" || why === "unsent") return "";
  if (why === "away") return "It didn’t arrive. Press again.";
  if (why === "gone") return `It isn’t ${argsOf(one).ready ? "there" : "so"} now. Press again.`;
  if (why === "old") return "You approved the plan after that, so it doesn’t count. Press again if you want it.";
  if (why.field === "saw") return `This was written anew before your press came.${argsOf(one).choose ? "" : " So this didn’t count."}`;
  if (why.field === "store") return "Blueprint couldn’t save it. Press again.";
  if (why.field === "connection") return "Blueprint didn’t know this page.";
  if (why.field === "blueprint") return "It broke in Blueprint. Press again.";
  return `This was refused: ${why.says}.`;
}
function named(one: Said): string | undefined {
  const { choose, ready, taken, stop, seen } = argsOf(one);
  if (seen) return `that you looked at “${one.about}”`;
  if (stop) return "your Stop";
  if (taken) return "your “All right”";
  if (one.ask.do === "drop") return "that you drop the plan";
  if (choose !== undefined) return `“${choose}” for “${one.about}”`;
  if (ready !== undefined) return `${ready ? "your mark" : "that you took your mark away"} on “${one.about}”`;
  return textOf(one) && `“${textOf(one)}”`;
}
/** The one of their yes. That nothing is approved is said only after a look that shows it: another tab may have approved. */
function notApproved(yes: Said, began: number): string {
  const why = whyNot(yes);
  const isNow = isBefore(yes, began);
  if (why === "held") return isNow ? "Your yes didn’t go out: something that you said wasn’t saved." : "Something that you said wasn’t saved, so nothing is approved.";
  if (why === "unsent" && isNow) return "Your yes didn’t go out. Press again.";
  if (why === "unsent" || why === "away") return "Your yes didn’t arrive: it isn’t approved. Press again.";
  if (typeof why === "object" && why.field === "saw") return isNow ? "Your yes didn’t count: the plan changed before it came." : "The plan changed before your yes came, so nothing is approved.";
  if (typeof why === "object" && why.field === "store" && isNow) return "Your yes didn’t count: Blueprint couldn’t save it. Press again.";
  return `${isNow ? "Your yes didn’t count" : "Nothing is approved"}. ${because(yes)}`;
}
/** What isn't saved, or may not be, in one text. All of it is named, because it may be on another screen by then. */
export function unsaved(at: string, said: Said[], { maybe, lost }: Open, began: number): string | undefined {
  const says: string[] = [];
  const all = [...lost, ...maybe];
  const namesOf = (some: Said[]) => some.flatMap((one) => named(one) ?? []).join(", ");
  const isStop = (one: Said) => !!argsOf(one).stop;
  // Each with its own reason.
  for (const why of new Set(lost.map(because))) says.push(`Not saved: ${namesOf(lost.filter((one) => because(one) === why))}.`, why);
  // When Blueprint says that nobody builds, nobody goes on.
  if (lost.some((one) => isStop(one) && isComing(one))) says.push("Until it arrives, the agent may go on building.");
  // An answer that got lost looks the same as an ask that never arrived. The next look tells.
  for (const isAnswered of [false, true]) {
    const those = maybe.filter((one) => one.is === "unknown" && (one.why !== "away") === isAnswered);
    const maybeNot = `Maybe this isn’t ${isAnswered ? "saved" : "sent"}: `;
    const others = those.filter((one) => !isStop(one));
    if (others.length > 0) says.push(`${maybeNot}${namesOf(others)}. ${isAnswered ? "Blueprint couldn’t tell" : "Blueprint didn’t answer"}. The page looks again.`);
    if (those.some(isStop)) says.push(`${maybeNot}your Stop. Until it ${isAnswered ? "is" : "arrives"}, the agent may go on building.`);
  }
  if (names(`draft/${at}/`).some((name) => all.some((one) => name.replace(/^says /, "") === argsOf(one).on))) says.push("What you typed is still here.");
  const yes = said.findLast((one) => isYes(one) && whyNot(one));
  if (yes) says.push(notApproved(yes, began));
  return says.length > 0 ? says.join(" ") : undefined;
}
/** Pressed again, it would still stop something. */
function isComing(one: Said): boolean {
  const why = whyNot(one);
  return why === "away" || (typeof why === "object" && ["store", "connection", "blueprint"].includes(why.field));
}

/** The mark of a line as the owner knows it: as it is on the screen, or as their own sentence left it since. */
export function markOf({ screen, now }: Pick<Here, "screen" | "now">, on: string): string {
  return (isTheirs(now.screen, on) ? now.screen : screen).marks[on] ?? "";
}

export type SayArgs = Say["args"];
/** Says something to Blueprint. What becomes of it is in `said`. `field` is where its words stand. */
export function useSay(): (args: SayArgs | "approve" | "drop", field?: string) => void {
  const { project, plan, at, screen, now } = useHere();
  return (args, field) => {
    const ask: Pressed =
      args === "drop" ? { do: args, project, plan }
      : args === "approve" ? { do: args, project, plan, args: { saw: now.screen.view } }
      : { do: "say", project, plan, args };
    const on = typeof args === "object" ? args.on : "";
    const { decisions, setup } = planOf(screen);
    const decision = decisions?.find((one) => on === `decisions/${one.key}`);
    const isOwn = (typeof args === "object" && "choose" in args && args.choose === decision?.decided) || undefined;
    const about = decision?.about ?? setup?.find((one) => on === `setup/${one.key}`)?.what;
    say(at, ask, { rev: now.screen.rev, about, field, isOwn });
  };
}
/** Whether something like this is on its way, or saved and in no look yet. */
export const useOut = (fits: (one: Said) => boolean): boolean => useHere().said.some((one) => isGood(one) && fits(one));

/** Whether the owner can say something on this plan. */
export const mayAnswer = ({ can, screen }: Pick<Still, "can" | "screen">): boolean => can.includes("answer") && screen.stage !== "dropped";
export const useCan = (): boolean => mayAnswer(useHere());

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
  const [first] = useState([...all, is]);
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
  const [all, setAll] = useState<Record<string, Left>>({});
  // Whatever is on its way, also from another screen or tab, stays in its field once it is saved.
  const goes = useHere().said.filter((one) => one.field !== undefined && isGood(one));
  const ids = goes.map(({ id }) => id).join();
  useLayoutEffect(() => {
    if (ids) setAll((all) => ({ ...all, ...Object.fromEntries(goes.map((one) => [one.field, { text: textOf(one) ?? "", isSent: true }])) }));
    // oxlint-disable-next-line react/exhaustive-deps
  }, [ids]);
  return (
    <Leaves.Provider value={[all, setAll]}>
      <div className="stays" ref={useCallback(keeps, [])}>{children}</div>
    </Leaves.Provider>
  );
}
/** What stands typed at a place, and what became of it. */
export function useTyped(name: string) {
  const [draft, setDraft] = useDraft(name);
  const [all, setAll] = useContext(Leaves);
  const leave = () => setAll((all) => ({ ...all, [name]: { text: draft, isSent: false } }));
  return { draft, setDraft, left: draft ? undefined : all[name], leave };
}

/** The buttons under what somebody typed. All of them stay, whichever was pressed. */
export function Sends({ name, send, args }: { name: string; send: string; args: (text: string) => SayArgs }) {
  const { draft, setDraft, left, leave } = useTyped(name);
  const { at } = useHere();
  const say = useSay();
  const busy = useOut((one) => one.field === name);
  const throwAway = () => {
    leave();
    leaveUnsaved(at, (one) => one.field === name);
    setDraft("");
  };
  return (
    <div className="row">
      <Press className="main" aria-pressed={!busy && !!left?.isSent} isOff={busy || !draft} onClick={() => say(args(draft.trim()), name)}>{send}</Press>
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
  const busy = useOut((one) => argsOf(one).on === `line/${n}`);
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
