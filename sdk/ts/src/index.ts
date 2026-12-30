// For whoever connects to Blueprint from a browser: `ask`, and hearing the bell. Nothing here decides.
import { type NatsConnection, wsconnect } from "@nats-io/nats-core";
import type { Answer, Ask } from "./contract/asks.ts";

export type * from "./contract/asks.ts";
export type { Plan } from "./contract/plan.ts";

const VERSION = "0.9" satisfies Ask["v"];

type WithoutVersion<A> = A extends unknown ? Omit<A, "v" | "id"> & { id?: string } : never;

/** An ask as somebody writes it. The version is put in here, and an `id` where there is none. */
export type Asked = WithoutVersion<Ask>;

export type Health = {
  ok: boolean;
  contract: string;
  store: boolean;
  events: boolean;
  bell: string;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The address as it is used. What is wrong with another one is said without it: a password may stand in it. */
function whole(address: string): string {
  const wrong = (why: string) => new TypeError(`The address ${why}. It is written like http://127.0.0.1:4780`);
  // A browser takes any other text for a path on the page's own server.
  if (!/^https?:\/\//i.test(address)) throw wrong("doesn't begin with http:// or https://");
  if (!URL.canParse(address)) throw wrong("is wrong");
  const at = new URL(address);
  if (at.username || at.password) throw wrong("has a name or a password in it");
  if (/[?#]/.test(address)) throw wrong("has a `?` or a `#` in it");
  return at.href.replace(/\/+$/, "");
}

export class Client {
  readonly #address: string;
  readonly #key: string;
  readonly #longest: number;

  /**
   * The address `""` is the page's own server. `longest`: nobody takes more milliseconds for an answer, on top of
   * the `wait` that an ask has. It throws when no ask can go out with this address or key.
   */
  constructor(address: string, key: string, { longest = 30_000 }: { longest?: number } = {}) {
    this.#address = address && whole(address);
    try {
      new Headers({ authorization: `Bearer ${key}` });
    } catch {
      // What the browser says has the key in it.
      throw new TypeError("The key has a line break in it, or another character that can't be sent");
    }
    this.#key = key;
    this.#longest = longest;
  }

  /**
   * Sends an ask and gives back the answer. A refusal is an answer too. When the connection is lost, the same `id`
   * goes again. When no answer comes in time, it ends. In the end it throws: the ask may have been saved, and the
   * same one with that `id` tells.
   * `last`: the window closes, so it goes out once and nobody waits for it.
   * `ends`: whoever asked doesn't need the answer any more. It throws then, and doesn't go again. Only for an ask that saves nothing:
   * nobody would hear whether the others were saved.
   */
  async ask(ask: Asked, { last = false, ends }: { last?: boolean; ends?: AbortSignal } = {}): Promise<Answer> {
    const headers = { "content-type": "application/json", authorization: `Bearer ${this.#key}` };
    const body = JSON.stringify({ ...ask, id: ask.id ?? crypto.randomUUID(), v: VERSION });
    const wait = (ask.do === "todo" && ask.args?.wait) || 0;
    const limit = () => {
      const late = AbortSignal.timeout(this.#longest + wait * 1000);
      return ends ? AbortSignal.any([late, ends]) : late;
    };
    let signal = limit();
    for (let again = 0; ; again++) {
      // One that waits begins its wait anew. For all others the time is over once.
      if (again > 0 && wait > 0) signal = limit();
      try {
        const got = await fetch(`${this.#address}/ask`, { method: "POST", headers, body, keepalive: last, signal });
        return (await got.json()) as Answer;
      } catch (e) {
        if (last || again === 2 || signal.aborted) throw e;
        await pause(500);
      }
    }
  }

  /** The page's key, for the code that `blueprint up` put after the `#`. Nothing when the code is wrong or used. */
  async enter(code: string): Promise<string | undefined> {
    const headers = { "content-type": "application/json" };
    const body = JSON.stringify({ code });
    const got = await fetch(`${this.#address}/enter`, { method: "POST", headers, body, signal: AbortSignal.timeout(this.#longest) });
    return ((await got.json()) as { key?: string }).key;
  }

  async health(): Promise<Health> {
    const signal = AbortSignal.timeout(this.#longest);
    return (await (await fetch(`${this.#address}/health`, { signal })).json()) as Health;
  }
}

/**
 * Calls `again` whenever something changed, and when it hears again after it didn't. `heard` says whether it hears.
 * The bell may get lost, so whoever listens also asks by itself. Gives a function that ends it.
 */
export function listen(bell: string, again: () => void, heard: (hears: boolean) => void): () => void {
  const at = new URL(bell);
  const servers = `${at.protocol}//${at.host}`;
  let ended = false;
  let nats: NatsConnection | undefined;
  const run = async () => {
    while (!ended) {
      try {
        const login = { user: at.username, pass: at.password };
        nats = await wsconnect({ servers, ...login, reconnect: false, pingInterval: 20_000, maxPingOut: 1 });
        if (ended) break;
        nats.subscribe("blueprint.again", { callback: again });
        heard(true);
        again();
        await nats.closed();
      } catch {
        // It is away. It is tried again, for as long as somebody listens.
      }
      if (ended) return;
      heard(false);
      await pause(3000);
    }
    await nats?.close();
  };
  void run();
  return () => {
    ended = true;
    void nats?.close();
  };
}
