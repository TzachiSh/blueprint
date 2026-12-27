// The plan that is on the screen, what the owner presses on it, and the small pieces that every part of it is made of.
import type { Approve, Asked, Capability, Parts, Say, Screen } from "blueprint-sdk";
import { ANSWERS, type Plan } from "blueprint-sdk";
import { type ComponentProps, createContext, type ReactNode, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { press, type Refusal, refusal } from "./blueprint.ts";
import { fields, isObject, type News, places } from "./compare.ts";
import { isText, keep, kept, version, watch } from "./kept.ts";
import { wrote } from "./saw.ts";

export type Here = {
  project: string;
  plan: string;
  /** The name of the plan among what this browser keeps. */
  at: string;
  screen: Screen;
  parts: Parts;
  can: Capability[];
  /** What the agent wrote anew since the owner saw it: every place that isn't as it was. */
  news: News[];
  /** They saw the whole plan before, so whatever isn't in `news` is as it was. */
  isAll: boolean;
  /** Until then a press may be meant for what stood there a moment ago. */
  quiet: { current: number };
  /** The owner's own presses in this tab, so that what they lead to isn't taken for something that moved by itself. */
  own: { start: () => void; end: (refused: boolean) => void };
  /** The marks of the decisions that Next left in this tab. The plan that says so may come a moment later. */
  passed: Set<string>;
  /** The newest that this page got, and when that look began. It isn't on the screen when the agent changed the plan. */
  newest: Screen;
  began: number;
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
export function told(no: Refusal): string {
  if (no.field === "saw") return "The agent wrote this anew since you looked. This is the new text. What you typed is still here.";
  if (no.field === "store") return "Blueprint can’t save right now. Nothing is lost: press again in a moment.";
  if (no.field === "connection") return "Blueprint doesn’t know this page any more. Start it again: blueprint up.";
  return `This was refused: ${no.says}.`;
}

/** The browser counts how often somebody pressed the same spot. A second press was meant for what the first one found there. */
export const isSecond = (e: { detail: number }) => e.detail > 1;

/**
 * Every button of a plan. `isOff`: it stays there, and does nothing now. The keyboard goes on at the block around it,
 * if that has a `tabIndex`, so the next key never meets a button that took the place of this one.
 */
export function Press({ isOff, onClick, ...others }: ComponentProps<"button"> & { isOff?: boolean }) {
  return (
    <button
      type="button"
      {...others}
      aria-disabled={isOff || undefined}
      // It doesn't take the keyboard either.
      onMouseDown={(e) => isSecond(e) && e.preventDefault()}
      onClick={(e) => {
        if (isOff || isSecond(e)) return e.preventDefault();
        e.currentTarget.closest<HTMLElement>("[tabindex='-1']")?.focus({ preventScroll: true });
        onClick?.(e);
      }}
    />
  );
}
/** Every link inside a plan. */
export function To(props: ComponentProps<"a">) {
  return <a {...props} onClick={(e) => isSecond(e) && e.preventDefault()} />;
}

export type SayArgs = Say["args"];
export function usePress() {
  const here = useHere();
  const [isSending, setSending] = useState(false);
  const [answered, setAnswered] = useState(0);
  // Until the page shows what the press led to.
  const busy = isSending || here.began < answered;
  const [trouble, setTrouble] = useState<string>();
  /** `true` when it is saved. */
  const go = async (ask: Asked): Promise<boolean> => {
    if (busy) return false;
    if (performance.now() < here.quiet.current) {
      setTrouble("This changed just now. Look again, and press once more.");
      return false;
    }
    setSending(true);
    setTrouble(undefined);
    here.own.start();
    let wasRefused = false;
    try {
      const answer = await press(ask, here.screen.view);
      setAnswered(performance.now());
      const no = refusal(answer);
      if (no) {
        setTrouble(told(no));
        wasRefused = true;
        return false;
      }
      if (ask.do === "say" && "says" in ask.args) {
        // As the core writes it: a line that the owner writes holds, and is new.
        const { on, says } = ask.args;
        const line = places(here.screen.plan)[on];
        const { already: _, ends: __, ...others } = isObject(line) ? line : {};
        wrote(here.at, on, { ...others, says });
      }
      return true;
    } catch {
      setTrouble(AWAY);
      return false;
    } finally {
      here.own.end(wasRefused);
      setSending(false);
    }
  };
  const of = { project: here.project, plan: here.plan };
  return {
    busy,
    trouble,
    say: (args: SayArgs) => go({ do: "say", ...of, args }),
    approve: (args: Approve["args"]) => go({ do: "approve", ...of, args }),
    drop: () => go({ do: "drop", ...of }),
  };
}

/** Whether the owner can say something here. */
export function useCan(): boolean {
  const { can, screen } = useHere();
  return can.includes(ANSWERS) && screen.stage !== "dropped";
}

/** What went wrong with a press. It is read out. */
export function Trouble({ text }: { text: string | undefined }) {
  return <p role="alert" className="trouble">{text}</p>;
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
/** What the owner threw away on this screen, or sent from the list, stays in its place until they leave the screen. */
export function Stays({ children }: { children: ReactNode }) {
  return <Leaves.Provider value={useState<Record<string, Left>>({})}>{children}</Leaves.Provider>;
}
export const useAllLeft = () => useContext(Leaves)[0];
export function useLeft(name: string) {
  const [text, setText] = useDraft(name);
  const [all, setAll] = useContext(Leaves);
  return {
    left: text ? undefined : all[name],
    leave: (isSent: boolean) => {
      setAll((all) => ({ ...all, [name]: { text, isSent } }));
      setText("");
    },
  };
}
export function ThrownAway({ name, text }: { name: string; text: string }) {
  const [, setText] = useDraft(name);
  return (
    <>
      <s dir="auto" className="text">{text}</s>
      <div className="row">
        <Press className="ghost" onClick={() => setText(text)}>Put it back</Press>
        <span role="status">You threw this away.</span>
      </div>
    </>
  );
}

/** Where the owner writes. It is open when something stands in it already. */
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
  const [draft, setDraft] = useDraft(props.name);
  const [opened, setOpened] = useState(false);
  const { busy, trouble, say } = usePress();
  const field = useRef<HTMLTextAreaElement>(null);
  const { left, leave } = useLeft(props.name);
  const id = useId();
  useEffect(() => {
    if (opened) field.current?.focus();
  }, [opened]);
  /** What stands in the field when nobody wrote anything: only spaces, or what stood there at first. */
  const [blank, setBlank] = useState<string>();
  if (!opened && !draft) {
    const isThrown = left && !left.isSent;
    return (
      <div className={isThrown ? "pen" : undefined} tabIndex={-1}>
        <Press className="link" onClick={() => setOpened(true)}>{props.open}</Press>
        {isThrown && <ThrownAway name={props.name} text={left.text} />}
      </div>
    );
  }
  const text = draft || (blank ?? props.first ?? "");
  const close = () => {
    setBlank(undefined);
    setOpened(false);
  };
  const send = async () => {
    if (!(await say(props.args(text.trim())))) return;
    setDraft("");
    close();
  };
  return (
    <div className="pen" tabIndex={-1}>
      <label htmlFor={id}>{props.label}</label>
      {props.hint && <p className="quiet">{props.hint}</p>}
      <textarea
        id={id}
        ref={field}
        dir="auto"
        value={text}
        onChange={(e) => {
          const { value } = e.target;
          const isBlank = ["", props.first?.trim()].includes(value.trim());
          setBlank(isBlank ? value : undefined);
          setDraft(isBlank ? "" : value);
          setOpened(true);
        }}
      />
      <Trouble text={trouble} />
      <div className="row">
        <Press className="main" disabled={!draft} isOff={busy} onClick={send}>{props.send}</Press>
        <Press
          className="ghost"
          onClick={() => {
            if (draft) leave(false);
            close();
          }}
        >
          {draft ? "Throw it away" : "Close"}
        </Press>
      </div>
    </div>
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

/** One line of either side. One of the agent that is open has two answers. After that it says which one it got. */
export function OneLine({ n }: { n: number }) {
  const { screen } = useHere();
  const can = useCan();
  const { busy, trouble, say } = usePress();
  const line = screen.lines.find((x) => x.n === n);
  if (!line) return null;
  const mine = line.by === "owner";
  const open = !line.closed;
  return (
    <div className={open && !mine ? "talk hot" : "talk"} id={`line-${n}`} tabIndex={-1}>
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
        <>
          <Trouble text={trouble} />
          <div className="row">
            <Press className="main" isOff={busy} onClick={() => say({ on: `line/${n}`, taken: true })}>All right</Press>
            <Pen
              name={`line/${n}`}
              open="Answer it"
              label="Your answer"
              send="Send it"
              args={(words) => ({ on: `line/${n}`, words })}
            />
          </div>
        </>
      )}
      {!mine && !open && <p className="quiet row">{screen.lines.some((x) => x.on === `line/${n}`) ? "You answered this." : "You said: all right."}</p>}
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
