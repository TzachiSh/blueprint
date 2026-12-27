// For whoever connects to Blueprint from a browser: `ask`, and hearing the bell. Nothing here decides.
import { type NatsConnection, wsconnect } from "@nats-io/nats-core";
import type { Answer, Ask, Capability } from "./contract/asks.ts";

export type * from "./contract/asks.ts";
export type { Plan } from "./contract/plan.ts";

const VERSION = "0.9" satisfies Ask["v"];

/** Whoever has these is the owner. The type is the contract's, so another name there doesn't build here. */
export const ANSWERS: Capability = "answer";
export const APPROVES: Capability = "approve";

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

export class Client {
  readonly #address: string;
  readonly #key: string;

  constructor(address: string, key: string) {
    this.#address = address;
    this.#key = key;
  }

  /**
   * Sends an ask and gives back the answer. A refusal is an answer too. When the connection is lost, the same `id`
   * goes again, and in the end it throws: the ask may have been saved, and the same one with that `id` tells.
   * `last`: the window closes, so it goes out once and nobody waits for it.
   */
  async ask(ask: Asked, last = false): Promise<Answer> {
    const headers = { "content-type": "application/json", authorization: `Bearer ${this.#key}` };
    const body = JSON.stringify({ ...ask, id: ask.id ?? crypto.randomUUID(), v: VERSION });
    for (let again = 0; ; again++) {
      try {
        const got = await fetch(`${this.#address}/ask`, { method: "POST", headers, body, keepalive: last });
        return (await got.json()) as Answer;
      } catch (e) {
        if (last || again === 2) throw e;
        await pause(500);
      }
    }
  }

  /** The page's key, for the code that `blueprint up` put after the `#`. Nothing when the code is wrong or used. */
  async enter(code: string): Promise<string | undefined> {
    const headers = { "content-type": "application/json" };
    const body = JSON.stringify({ code });
    const got = await fetch(`${this.#address}/enter`, { method: "POST", headers, body });
    return ((await got.json()) as { key?: string }).key;
  }

  async health(): Promise<Health> {
    // The store may need five seconds to say that it is away.
    const signal = AbortSignal.timeout(9000);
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
