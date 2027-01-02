// The asks of the page, and whether the parts of Blueprint are there.
import { type Answer, type Asked, Client, type Health, listen } from "blueprint-sdk";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { same } from "./compare.ts";
import { isText, keep, kept } from "./kept.ts";

declare global {
  interface Window {
    /** The code that index.html took out of the address. */
    enterWith?: string;
  }
}

let key = kept("key", isText) ?? "";
let client = new Client("", key);
/** A list is answered or refused within ten seconds. Whatever takes longer hangs. */
const forLists = () => new Client("", key, { longest: 12_000 });
let lists = forLists();
const opens = (now: string) => {
  key = now;
  client = new Client("", key);
  lists = forLists();
};
/** The owner hears soon of a server that hangs. Blueprint may need eight seconds to say that its store is away. */
const quick = new Client("", "", { longest: 9_000 });

/** What everybody on the page looks at. */
export type State = {
  /** Nothing while it is still asked. */
  health?: Health | "away";
  /** Goes up whenever Blueprint or its store is found away. What was asked before that may be old. */
  aways: number;
  /** Nothing while it is still tried. */
  hears?: boolean;
  /** Goes up whenever somebody should look again. */
  news: number;
  /** `wrong`: the code was wrong, used or too old. */
  entered: "not yet" | "yes" | "wrong";
};
let state: State = { aways: 0, news: 0, entered: window.enterWith ? "not yet" : "yes" };
const all = new Set<() => void>();
function set(more: Partial<State>) {
  state = { ...state, ...more };
  for (const tell of all) tell();
}
const again = () => set({ news: state.news + 1 });
const hasKey = () => key !== "";

export function useBlueprint(): State {
  return useSyncExternalStore(
    (tell) => {
      all.add(tell);
      return () => all.delete(tell);
    },
    () => state,
  );
}

/** The code works once. A wrong one leaves the key that is there. */
async function enter() {
  const code = window.enterWith;
  delete window.enterWith;
  if (!code) return;
  for (;;) {
    try {
      const got = await client.enter(code);
      if (got) {
        opens(got);
        keep("key", key);
      }
      set({ entered: got ? "yes" : "wrong" });
      return again();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

/** Once, for as long as the page is open: the parts every ten seconds, the bell, and a look by itself each minute. */
export function begin(): void {
  let bell = "";
  let stop: (() => void) | undefined;
  const look = async () => {
    const before = state.health;
    let health: State["health"];
    try {
      health = await quick.health();
      if (health.bell !== bell) {
        bell = health.bell;
        stop?.();
        stop = listen(bell, again, (hears) => set({ hears }));
      }
    } catch {
      health = "away";
    }
    const up = (health: State["health"]) => health !== undefined && health !== "away" && health.store;
    set(up(health) ? { health } : { health, aways: state.aways + 1 });
    if (before !== undefined && !up(before) && up(health)) again();
    setTimeout(look, up(health) ? 10_000 : 2_000);
  };
  void enter();
  void look();
  setInterval(again, 60_000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && again());
  addEventListener("online", again);
  // Another tab got a key.
  addEventListener("storage", (e) => {
    if (e.key !== "blueprint/key") return;
    opens(kept("key", isText) ?? "");
    set({ entered: "yes" });
    again();
  });
  // Somebody opened the file of `blueprint up` in this tab: index.html takes the code from here.
  addEventListener("hashchange", () => location.hash.startsWith("#code=") && location.reload());
}

/** A program goes by `code`, and never by a sentence. */
export type Refusal = { code: string; field: string; says: string; instead: string; /** The owner can't mend it alone. errors.json says which. */ copy?: true };
/** An ask that broke, for whoever looks for the cause. */
export type Broke = { code: string; ask: Asked; id: string; at: number };
export const refusal = (answer?: Answer): Refusal | undefined =>
  answer && !answer.ok ? (answer.why as Refusal) : undefined;

export type Look = {
  /** Whether this browser had a key when the look began. */
  hadKey: boolean;
  /** The last answers that were none of them a refusal. They stay when a later look is refused. */
  got?: Answer[];
  no?: Refusal;
  /** The ask that was refused, when something broke. What stands on the screen of it comes from `useFirst`. */
  broke?: Broke | undefined;
  away: boolean;
  /** When the look began that gave `got`. What the owner said after it isn't in there, however often a later one is refused. */
  began: number;
  again: () => void;
  /** Nobody knows whether `got` is still so: what was found out last was no good answer. */
  isOld: boolean;
  /** The look that is under way takes longer than usual. What it finds may be something else than `got`. */
  isSlow: boolean;
};

/** Only with an error that has the button. */
export const brokeOf = ({ copy, code }: Refusal, ask: Asked, id: string, at: number): Broke | undefined => (copy ? { code, ask, id, at } : undefined);

class Refused extends Error {
  readonly no: Refusal;
  readonly broke: Broke | undefined;
  constructor(no: Refusal, ask: Asked, id: string) {
    super(no.says);
    this.no = no;
    this.broke = brokeOf(no, ask, id, Date.now());
  }
}
/** What the owner knows of it. Which page of a list it was says nothing to them, and that can change while the same error goes on. */
const named = (broke?: Broke) => broke && { ...broke.ask, args: undefined, code: broke.code };
/** The answers to all of these, or the first thing that went wrong. A token that Blueprint doesn't know any more is an answer: whoever sent it begins again. */
const answers = (asks: Asked[], ends: AbortController[]): Promise<Answer[]> =>
  Promise.all(asks.map(async (ask) => {
    const mine = new AbortController();
    ends.push(mine);
    const got = await (ask.do === "list" ? lists : client).ask(ask, { ends: mine.signal });
    const no = refusal(got);
    if (no && no.code !== "page_token_unknown") throw new Refused(no, ask, got.id);
    return got;
  }));

/**
 * Nobody waits for these any more. The browser sends only six at a time, and what is asked next would stand behind them. The last ones end
 * first: they still wait in the browser, and each would go out in the place of one that ended before it.
 */
const over = (ends: AbortController[]) => ends.toReversed().forEach((one) => one.abort());

/** A look that takes so long is told as slow. */
const SLOW = 6000;
/** So long the page waits before it asks once more for what it got no answer to. */
export const AGAIN = 3000;

/**
 * Asks all of these together, once `before` gave its `first`, then what `more` makes of all answers so far, until that is nothing, and again
 * whenever there is news. All that is one look: it is good when every answer is, and what became of it stays until the next one ends.
 * `isReady`: no look begins before.
 * What a component asks first is what it asks for as long as it is there, and other asks later are ignored: give it a `key` of what it asks
 * about, as `PlanPage` has. While Blueprint is away the last answer stays. News that comes during a look waits for its end: when each one
 * began the look anew, many of them at once would leave the page without any. When the look is over, or the component goes, what it still
 * asks ends.
 */
export function useLook<First = undefined>(asks: Asked[], more?: (got: Answer[]) => Asked[], before?: () => Promise<First>, { isReady = true } = {}): Look & { first?: First | undefined } {
  const { news, entered, aways } = useBlueprint();
  const [mine, setMine] = useState(0);
  const [look, setLook] = useState<Omit<Look, "again" | "isOld" | "isSlow"> & { aways: number; first?: First | undefined }>({ hadKey: hasKey(), away: false, began: 0, aways: 0 });
  const [isSlow, setIsSlow] = useState(false);
  const [what] = useState({ asks, more, before });
  /** The look that is under way, and whether there was news since it began. */
  const now = useRef<{ hasNews: boolean; ends: AbortController[]; slow: ReturnType<typeof setTimeout> }>(undefined);
  const again = useCallback(() => setMine((n) => n + 1), []);
  useEffect(() => () => {
    if (now.current) over(now.current.ends);
    clearTimeout(now.current?.slow);
    now.current = undefined;
  }, []);
  useEffect(() => {
    if (entered === "not yet" || !isReady) return;
    if (now.current) {
      now.current.hasNews = true;
      return;
    }
    let began = Date.now();
    const { aways } = state;
    const hadKey = hasKey();
    const me = { hasNews: false, ends: [] as AbortController[], slow: setTimeout(setIsSlow, SLOW, true) };
    now.current = me;
    const end = (isAway: boolean) => {
      over(me.ends);
      clearTimeout(me.slow);
      setIsSlow(false);
      now.current = undefined;
      if (isAway) setTimeout(again, AGAIN);
      else if (me.hasNews) again();
    };
    const whole = async () => {
      const first = await what.before?.();
      // They left in the meantime, and nobody would end what is asked now.
      if (now.current !== me) return { first, got: [] };
      if (what.before) began = Date.now();
      const got = await answers(what.asks, me.ends);
      for (let next = what.more?.(got); next?.length; next = what.more?.(got)) got.push(...(await answers(next, me.ends)));
      return { first, got };
    };
    whole().then(
      ({ first, got }) => {
        if (now.current !== me) return;
        setLook({ first, got, hadKey, away: false, began, aways });
        end(false);
      },
      (e: unknown) => {
        if (now.current !== me) return;
        const { no, broke } = e instanceof Refused ? e : {};
        const busy = no?.field === "store";
        setLook((old) => (!no ? { ...old, no, broke, away: true } : busy && old.got ? { ...old, away: true } : { ...old, no, broke, hadKey, away: busy }));
        end(!no || busy);
      },
    );
  }, [what, news, mine, entered, again, isReady]);
  const isOld = look.got !== undefined && (look.away || look.no !== undefined || aways !== look.aways);
  return { ...look, again, isOld, isSlow };
}

/** What the button copies: while the same error goes on, in any of these looks, it stays the first one. They may be copying it. */
export function useFirst(...looks: Look[]): Broke | undefined {
  const [first, setFirst] = useState<Broke>();
  const all = looks.flatMap(({ broke }) => broke ?? []);
  const now = all.some((one) => same(named(one), named(first))) ? first : all[0];
  if (now !== first) setFirst(now);
  return now;
}

export type Steps = "without a key" | "with a key";
/**
 * The steps of getting in that stand there, and what takes them away when the owner goes on. `isEmpty`: the look was good, and there is no
 * plan in it. `hasMore`: what it gave before is on the screen, and stays there. While Blueprint is away nobody can tell more, so the steps
 * stay. With a key there is something to press, and nothing takes its place without a press.
 */
export function useSteps({ hadKey, no, away }: Look, isEmpty: boolean, hasMore: boolean): [Steps | undefined, () => void] {
  const { entered, health } = useBlueprint();
  const [steps, setSteps] = useState<Steps>();
  const isOut = !hasMore && ((!hadKey && (entered === "wrong" || no !== undefined)) || no?.field === "connection");
  const stays = steps === "with a key" || away || health === "away";
  const now = isEmpty ? "with a key" : isOut ? (hadKey ? "with a key" : "without a key") : stays ? steps : undefined;
  if (now !== steps) setSteps(now);
  return [now, () => setSteps(undefined)];
}

/** Something that the owner says. It throws when Blueprint is away. */
export const ask = (ask: Asked, last?: boolean): Promise<Answer> => client.ask(ask, { last });
