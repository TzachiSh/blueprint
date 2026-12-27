// The asks of the page, and whether the parts of Blueprint are there.
import { type Answer, type Asked, Client, type Health, listen } from "blueprint-sdk";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isObject } from "./compare.ts";
import { isText, keep, kept } from "./kept.ts";

declare global {
  interface Window {
    /** The code that index.html took out of the address. */
    enterWith?: string;
  }
}

let key = kept("key", isText) ?? "";
let client = new Client("", key);

/** What everybody on the page looks at. */
export type State = {
  /** Nothing while it is still asked. */
  health?: Health | "away";
  /** Nothing while it is still tried. */
  hears?: boolean;
  /** Goes up whenever somebody should look again. */
  news: number;
  /** `wrong`: the code was wrong, used or too old. */
  entered: "not yet" | "yes" | "wrong";
};
let state: State = { news: 0, entered: window.enterWith ? "not yet" : "yes" };
const all = new Set<() => void>();
function set(more: Partial<State>) {
  state = { ...state, ...more };
  for (const tell of all) tell();
}
const again = () => set({ news: state.news + 1 });
export const hasKey = () => key !== "";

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
        key = got;
        keep("key", key);
        client = new Client("", key);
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
      health = await client.health();
      if (health.bell !== bell) {
        bell = health.bell;
        stop?.();
        stop = listen(bell, again, (hears) => set({ hears }));
      }
    } catch {
      health = "away";
    }
    set({ health });
    const up = (health: State["health"]) => health !== undefined && health !== "away" && health.store;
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
    key = kept("key", isText) ?? "";
    client = new Client("", key);
    set({ entered: "yes" });
    again();
  });
  // Somebody opened the file of `blueprint up` in this tab: index.html takes the code from here.
  addEventListener("hashchange", () => location.hash.startsWith("#code=") && location.reload());
}

export type Refusal = { field: string; says: string; instead: string };
export const refusal = (answer?: Answer): Refusal | undefined =>
  answer && !answer.ok ? (answer.why as Refusal) : undefined;

/** This browser has no key, or one that nobody let in. */
export const isOut = (entered: State["entered"], no?: Refusal) =>
  (!hasKey() && (entered === "wrong" || no !== undefined)) || no?.field === "connection";

export type Look = {
  /** The last answers that were none of them a refusal. They stay when a later look is refused. */
  got?: Answer[];
  no?: Refusal;
  away: boolean;
  /** When this look began. */
  began: number;
  again: () => void;
};

/**
 * Asks all of these together, and again whenever there is news. While Blueprint is away the last answer stays. News that comes during a look
 * waits for its end: when each one began the look anew, many of them at once would leave the page without any.
 */
export function useLook(asks: Asked[]): Look {
  const { news, entered } = useBlueprint();
  const [mine, setMine] = useState(0);
  const [look, setLook] = useState<Omit<Look, "again"> & { of: string }>({ of: "", away: false, began: 0 });
  const what = JSON.stringify(asks);
  /** The look that is under way, and whether there was news since it began. */
  const now = useRef<{ of: string; hasNews: boolean; began: number }>(undefined);
  const again = useCallback(() => setMine((n) => n + 1), []);
  useEffect(() => () => void (now.current = undefined), [what]);
  useEffect(() => {
    if (entered === "not yet") return;
    // One that takes this long doesn't come back.
    if (now.current?.of === what && performance.now() - now.current.began < 30_000) {
      now.current.hasNews = true;
      return;
    }
    const began = performance.now();
    const me = { of: what, hasNews: false, began };
    now.current = me;
    const end = (isAway: boolean) => {
      now.current = undefined;
      if (isAway) setTimeout(again, 3000);
      else if (me.hasNews) again();
    };
    Promise.all((JSON.parse(what) as Asked[]).map((ask) => client.ask(ask))).then(
      (all) => {
        if (now.current !== me) return;
        const no = all.map(refusal).find((one) => one);
        const busy = no?.field === "store";
        setLook((old) => {
          const got = no ? (old.of === what ? old.got : undefined) : all;
          return busy && got ? { ...old, away: true } : { of: what, got, no, away: busy, began };
        });
        end(busy);
      },
      () => {
        if (now.current !== me) return;
        setLook((old) => ({ of: what, got: old.of === what ? old.got : undefined, away: true, began: old.began }));
        end(true);
      },
    );
  }, [what, news, mine, entered, again]);
  return look.of === what ? { ...look, again } : { away: false, began: 0, again };
}

type Sent = { id: string; at: number; on: string };
const isAllSent = (all: unknown): all is Record<string, Sent> =>
  isObject(all) && Object.values(all).every((one) => isObject(one) && isText(one.id) && isText(one.on) && typeof one.at === "number");
/** So long the same words on the same place are the ones that got lost, and not said once more. */
const LOST = 10 * 60_000;

/**
 * Something that the owner says. An ask whose answer never came keeps its `id`, also over a reload: pressed again, it
 * counts once. `view` is what stood on the screen: another press on another state is a new one. Words keep their `id`
 * also when the state is another, because they may be what changed it. An answer to a later press on the same place
 * settles the lost ones there. It throws when Blueprint is away.
 */
export async function press(ask: Asked, view: string, last = false): Promise<Answer> {
  const words = ask.do === "say" && "words" in ask.args;
  const what = JSON.stringify(words ? ask : [ask, view]);
  const on = JSON.stringify([ask.do, "project" in ask && ask.project, "plan" in ask && ask.plan, ask.do === "say" && ask.args.on, words]);
  const now = Date.now();
  const all = () => Object.entries(kept("sent", isAllSent) ?? {}).filter(([, sent]) => now - sent.at < LOST);
  const id = Object.fromEntries(all())[what]?.id ?? crypto.randomUUID();
  keep("sent", { ...Object.fromEntries(all()), [what]: { id, at: now, on } });
  const answer = await client.ask({ ...ask, id }, last);
  if (isAnswered(answer)) keep("sent", Object.fromEntries(all().filter(([, sent]) => sent.on !== on)));
  return answer;
}
/** After these two refusals nobody knows whether it was saved. Only the same `id` tells. */
export const isAnswered = (answer: Answer) => !["store", "blueprint"].includes(refusal(answer)?.field ?? "");
