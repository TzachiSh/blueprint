// The plan that is on the screen, what the owner presses on it, and the small pieces that every part of it is made of.
import type { Capability, Parts, Plan, Say, Screen } from "blueprint-sdk";
import { createContext, type ReactNode, type Ref, useCallback, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { Broke, Refusal } from "./blueprint.ts";
import { Trouble } from "./broke.tsx";
import { fieldName, fields, type News, places } from "./compare.ts";
import { version, watch } from "./kept.ts";
import { argsOf, brokenOf, hasWords, isBefore, isInDoubt, isYes, passes, type Press as Pressed, type Said, say, textOf, type, unsentOn, wordsIn } from "./said.ts";
import { isTheirs } from "./saw.ts";
import { Press } from "./shell.tsx";
import { t } from "./texts.ts";

/** What is on the screen. It stays as it is until the owner goes on, so nothing in it moves by itself. */
export type Still = {
  screen: Screen;
  parts: Parts;
  can: Capability[];
  /** What the agent changed since the owner saw it: every place that isn't as it was. */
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
  /** What went wrong. It stands in the bar, on whichever screen they are by then. */
  trouble: Wrong | undefined;
  show: () => void;
};
/** What went wrong, in one text. `broke` is the ask that it is about, when the owner can't mend that alone. */
export type Wrong = { says: string; broke?: Broke | undefined };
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

/** What isn't saved only for now. */
function unsure(one: Said, began: number): string | undefined {
  const is = passes(one, began);
  return is && t(is === "cant" ? "outCant" : "outMaybe");
}
export function told(no: Refusal | "away" | "old"): string {
  // An answer that got lost looks the same as an ask that never arrived.
  if (no === "away") return t("outAway");
  if (no === "old") return t("outOld");
  if (no.field === "saw") return t("outChanged");
  if (no.field === "connection") return t("outPage");
  return t("outRefused", { says: no.says });
}
/** What they pressed or wrote, by itself. */
export function pressed(one: Said): string {
  const { choose, ready, taken, stop } = argsOf(one);
  if (stop) return t("stop");
  if (taken) return one.about ?? t("allRight");
  if (ready !== undefined) return t(ready ? "markSet" : "markTaken");
  const words = textOf(one);
  if (words === t("restoreWords") || words === t("revertWords")) return t(words === t("restoreWords") ? "restore" : "revert");
  return `“${choose ?? words ?? ""}”`;
}
function named(one: Said): string | undefined {
  const { choose, ready, taken, stop } = argsOf(one);
  if (stop) return t("itsStop");
  if (taken) return t("itsButton", { name: one.about ?? t("allRight") });
  if (one.ask.do === "drop") return t("itsDrop");
  if (choose !== undefined) return t("itsWay", { way: choose, about: one.about ?? "" });
  if (ready !== undefined) return t(ready ? "itsMark" : "itsNoMark", { about: one.about ?? "" });
  const words = textOf(one);
  return words && t("itsWords", { words });
}
/** Whether what they said still has somewhere to go. Words can be said on what is gone, and Restore is about that. */
export function hasPlace(screen: Screen, one: Said): boolean {
  const { on = "", choose, words } = argsOf(one);
  if (one.ask.do === "drop" || on === "plan") return true;
  if (on.startsWith("line/")) return screen.lines.some(({ n }) => on === `line/${n}`);
  if (words !== undefined && screen.approved && on in places(screen.approved.plan)) return true;
  if (words !== undefined && screen.gone.some((gone) => on === ("decision" in gone ? `decisions/${gone.decision}` : `contract/${gone.line}`))) return true;
  const place = places(screen.plan)[on] as unknown as Decision | undefined;
  return !!place && (choose === undefined || place.decided === choose || !!place.instead?.some(({ says }) => says === choose));
}
/** What isn't saved, in one text. All of it is named, because it may be on another screen by then. */
export function unsaved(at: string, said: Said[], { screen, began }: Here["now"], /** Beside the place itself, so it has no name. */ isThere = false): Wrong | undefined {
  const says: string[] = [];
  let broke: Broke | undefined;
  const all = said.filter((one) => one.why && !isYes(one));
  const last = all.findLast((one) => argsOf(one).choose) ?? all.at(-1);
  if (last?.why && last.why !== "past") {
    const known = all.flatMap((one) => named(one) ?? []);
    // More than one stands by name in the window that the link beside this opens. There each has "Try again".
    if (isThere) says.push(t("outNot"));
    else if (known.length === 1) says.push(t("outNotOf", { what: known[0] ?? "" }));
    if (hasPlace(screen, last)) broke = brokenOf(last);
    says.push(!hasPlace(screen, last) ? t("outNoPlace") : unsure(last, began) ?? told(last.why));
    if (typeof last.why === "object" && last.why.field === "saw" && !argsOf(last).choose) says.push(t("outNoCount"));
    if (unsentOn(at, said, screen).some((name) => name.replace(/^says /, "") === argsOf(last).on)) says.push(t("outTyped"));
  }
  const yes = said.findLast((one) => isYes(one) && one.why && !isInDoubt(one, began));
  const no = yes?.why;
  if (yes && isBefore(yes, screen)) says.push(t("outNewer"));
  else if (no === "past") says.push(t("outPast"));
  else if (no === "away") says.push(t("outYes"));
  else if (typeof no === "object") says.push(no.field === "saw" ? t("outNewer") : t("outYesNot", { why: yes && passes(yes, began) ? `${t("outCant")} ${t("outAgain")}` : told(no) }));
  if (yes && !isBefore(yes, screen)) broke ??= brokenOf(yes);
  return says.length > 0 ? { says: says.join(" "), broke } : undefined;
}

/** The mark of a line as the owner knows it: as it is on the screen, or as their own sentence left it since. */
export function markOf({ screen, now }: Pick<Here, "screen" | "now">, on: string): string {
  return (isTheirs(now.screen, on) ? now.screen : screen).marks[on] ?? "";
}

export type SayArgs = Say["args"];
/**
 * Says something to Blueprint. What becomes of it is in `said`. `field` is where its words stand, and `button` its name, where others do the same.
 * `hasUndo`: it goes out after five seconds, and an Undo stands at it until then.
 */
export function useSay(hasUndo = false): (args: SayArgs | "approve" | "drop", field?: string, button?: string) => void {
  const { project, plan, at, screen, now } = useHere();
  return (args, field, button) => {
    const ask: Pressed =
      args === "drop" ? { do: args, project, plan }
      : args === "approve" ? { do: args, project, plan, args: { saw: now.screen.view } }
      : { do: "say", project, plan, args };
    const on = typeof args === "object" ? args.on : "";
    const { decisions, setup } = planOf(screen);
    const about = button ?? decisions?.find((one) => on === `decisions/${one.key}`)?.about ?? setup?.find((one) => on === `setup/${one.key}`)?.what;
    say(at, ask, { rev: now.screen.rev, ...(args === "approve" && { was: now.screen.approved?.at }), about, field, ...(hasUndo && { hasUndo }) });
  };
}
/** Whether something like this is on its way. */
export const useOut = (fits: (one: Said) => boolean): boolean => useHere().said.some((one) => !one.why && fits(one));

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

/** Whether the agent changed this place. `was` is nothing when it is new. */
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
  return news && <span className="tag new">{t(news.was === undefined ? "new" : "replaced")}</span>;
}

/**
 * What only they can set up, as they left it: a press shows at once, and the next one takes it back. One that isn't saved shows no more,
 * and the bar tells it. It is busy until Blueprint has it.
 */
export function SetupBox({ of, label }: { of: string; label?: string }) {
  const { screen, now, said } = useHere();
  const can = useCan();
  const say = useSay();
  const on = `setup/${of}`;
  const saw = screen.marks[on] ?? "";
  const last = said.findLast((one) => !one.why && argsOf(one).on === on && argsOf(one).saw === saw && argsOf(one).ready !== undefined);
  const ready = last ? !!argsOf(last).ready : now.screen.ready[of]?.saw === saw;
  return <input type="checkbox" aria-label={label} aria-busy={!!last} checked={ready} disabled={!can || !now.parts.setup} onChange={() => say({ on, ready: !ready, saw })} />;
}

/** The fields that this page doesn't know, by their name and as text. */
export function Rest({ of, but }: { of: Record<string, unknown>; but: string[] }) {
  const others = Object.entries(of).filter(([name]) => !but.includes(name));
  if (others.length === 0) return null;
  return (
    <dl className="facts">
      {others.map(([name, value]) => (
        <div key={name}>
          <dt>{fieldName(name)}</dt>
          <dd dir="auto" className="text">{typeof value === "string" ? value : JSON.stringify(value, null, 1)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What somebody typed stays in the browser with each letter, until it is sent or they throw it away. What isn't saved stands there again. */
export function useDraft(name: string): [string, (text: string, isAnew: boolean) => void, /** All of it is sent already. */ boolean] {
  useSyncExternalStore(watch, version);
  const { at, said, now } = useHere();
  const { text = "", isSent = false } = wordsIn(at, said, now.screen, name) ?? {};
  return [text, (text, isAnew) => type(at, name, text, isAnew), isSent];
}

type Left = { text: string; isSent: boolean };
const Leaves = createContext<[Record<string, Left>, (change: (all: Record<string, Left>) => Record<string, Left>) => void]>([{}, () => {}]);
/** What stands here gets no shorter: when a fold is closed at the end of the page, the browser would push all of it down. */
export function Stays({ children }: { children: ReactNode }) {
  const keeps = (box: HTMLDivElement) => {
    const grows = new ResizeObserver(() => void (box.style.minHeight = `${box.offsetHeight}px`));
    grows.observe(box);
    return () => grows.disconnect();
  };
  return <Keeps><div className="stays" ref={useCallback(keeps, [])}>{children}</div></Keeps>;
}
/** What the owner sent or threw away on this screen stays in its place until they go on. */
export function Keeps({ children }: { children: ReactNode }) {
  const [all, setAll] = useState<Record<string, Left>>({});
  // Whatever is on its way, also from another screen or tab, stays in its field once it is saved.
  const goes = useHere().said.filter((one) => one.field !== undefined && !one.why);
  const ids = goes.map(({ id }) => id).join();
  useLayoutEffect(() => {
    if (ids) setAll((all) => ({ ...all, ...Object.fromEntries(goes.map((one) => [one.field, { text: textOf(one) ?? "", isSent: true }])) }));
    // oxlint-disable-next-line react/exhaustive-deps
  }, [ids]);
  return <Leaves.Provider value={[all, setAll]}>{children}</Leaves.Provider>;
}
/** What stands typed at a place, and what became of it. */
export function useTyped(name: string) {
  const [draft, setDraft, isSent] = useDraft(name);
  const [all, setAll] = useContext(Leaves);
  const leave = () => setAll((all) => ({ ...all, [name]: { text: draft, isSent: false } }));
  return { draft, setDraft, isSent, left: draft ? undefined : all[name], leave };
}

/** The buttons under what somebody typed. All of them stay, whichever was pressed. */
export function Sends({ name, send, args }: { name: string; send: string; args: (text: string) => SayArgs }) {
  const { draft, setDraft, isSent, left, leave } = useTyped(name);
  const say = useSay();
  const busy = useOut((one) => one.field === name);
  const throwAway = () => {
    leave();
    setDraft("", false);
  };
  return (
    <div className="row">
      <Press className="main" aria-pressed={!busy && (isSent || !!left?.isSent)} isOff={busy || !draft || isSent} onClick={() => say(args(draft.trim()), name)}>{send}</Press>
      <Press className="ghost" aria-pressed={left ? !left.isSent : false} isAway={!draft && !left} isOff={busy || !draft} onClick={throwAway}>{t("discard")}</Press>
      <Press className="link" isAway={!left || left.isSent} onClick={() => left && setDraft(left.text, true)}>{t("undoDiscard")}</Press>
    </div>
  );
}

export type Writes = {
  /** The name of what is kept. */
  name: string;
  label: string;
  send: string;
  /** What stands there at first. */
  first?: string;
  hint?: string;
  args: (text: string) => SayArgs;
};
/** Where the owner writes, and what becomes of it. */
export function Field({ field, ...props }: Writes & { field?: Ref<HTMLTextAreaElement> }) {
  const { draft, setDraft, isSent, left } = useTyped(props.name);
  /** The last that they typed here. Spaces make no other words of it, so only the field itself has them. */
  const [last, setLast] = useState<string>();
  const isBlank = (text: string) => ["", props.first?.trim()].includes(text.trim());
  const stands = draft || (left?.text ?? props.first ?? "");
  // That they emptied it here is over once there are words again, also from another tab.
  if (draft && last !== undefined && isBlank(last)) setLast(undefined);
  const value = last !== undefined && (isBlank(last) || last.trim() === stands.trim()) ? last : stands;
  const id = useId();
  const told = useContext(Told);
  return (
    <div className={draft && !isSent ? "pen unsent" : "pen"}>
      <label htmlFor={id}>{props.label}</label>
      {props.hint && <p className="quiet">{props.hint}</p>}
      <textarea
        id={id}
        ref={field}
        dir="auto"
        value={value}
        onChange={(e) => {
          const text = e.target.value;
          setLast(text);
          // The first letter of a new text took the place of all that stood there.
          const isAnew = isBlank(value) || (text.length === 1 && (e.nativeEvent as InputEvent).data === text);
          if (!isAnew && left?.isSent && text.trim() === left.text) return;
          setDraft(isBlank(text) ? "" : text, isAnew);
        }}
      />
      {told && <Trouble is={{ says: told.says }} scrolls />}
      <Sends name={props.name} send={props.send} args={props.args} />
    </div>
  );
}
/**
 * What went wrong with a press in this window. A field gives the sentence a part of its own room, so that it covers nothing. Its button
 * stands at the foot of the window, where nobody types.
 */
export const Told = createContext<Wrong | undefined>(undefined);
/** One place for a button that only opens something, and for an Undo. */
export const Shares = ({ undo, children }: { undo: { is: ReactNode } | undefined; children: ReactNode }) => (undo ? <span className="shares">{children}{undo.is}</span> : children);
/** It opens below its button, and is open when something stands in it already. */
export function Pen({ open: opens, undo, ...props }: Writes & { open: string; /** The Undo of the button beside it, in the place of this one while it is there. */ undo?: { is: ReactNode; isThere: boolean } }) {
  const { at, said } = useHere();
  const [isOpen, setOpen] = useState(() => hasWords(at, said, props.name));
  const field = useRef<HTMLTextAreaElement>(null);
  const open = () => {
    flushSync(() => setOpen(true));
    field.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <Shares undo={undo}><Press className="link" aria-expanded={isOpen} isAway={!!undo?.isThere} isOff={isOpen} onClick={open}>{opens}</Press></Shares>
      {isOpen && <Field {...props} field={field} />}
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

/** They took what the agent said there. Something else that they said there closes its line too, and that is no yes to it. */
export const isAccepted = ({ now }: Here, n: number) => {
  const line = now.screen.lines.find((one) => one.n === n);
  return !!line?.closed && line.did !== "taken back" && !now.screen.lines.some((one) => one.on === `line/${n}`);
};
const [HAS_THIS, TOOK_BACK] = ["The agent has this now.", "You took this back. The agent does nothing with it."];
/** One line of either side. One of the agent that is open has two answers. */
export function OneLine({ n }: { n: number }) {
  const here = useHere();
  const { screen, now } = here;
  const can = useCan();
  const say = useSay();
  const busy = useOut((one) => argsOf(one).on === `line/${n}`);
  const line = screen.lines.find((x) => x.n === n);
  if (!line) return null;
  const mine = line.by === "owner";
  const open = !line.closed;
  const isClosed = !!now.screen.lines.find((x) => x.n === n)?.closed;
  // They went back to what stood there, after this came on the screen.
  const isBack = now.screen.lines.find((x) => x.n === n)?.did === "taken back";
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
      {mine && open && <p className="quiet"><Swap all={[HAS_THIS, TOOK_BACK]} is={isBack ? TOOK_BACK : HAS_THIS} /></p>}
      {!mine && open && can && (
        <div className="row">
          <Press className="main" aria-pressed={isAccepted(here, n)} isOff={busy || isClosed} onClick={() => say({ on: `line/${n}`, taken: true })}>All right</Press>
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
