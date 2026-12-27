// For whoever connects to Blueprint from a browser: `ask`, and hearing the bell. Nothing here decides.
import { wsconnect } from "@nats-io/nats-core";
import type { Answer, Ask } from "./contract/asks.ts";

export type { Answer, Ask } from "./contract/asks.ts";
export type { Plan } from "./contract/plan.ts";

const VERSION = "0.9" satisfies Ask["v"];

type WithoutVersion<A> = A extends unknown ? Omit<A, "v"> : never;

export type Health = {
  ok: boolean;
  contract: string;
  store: boolean;
  events: boolean;
  bell: string;
};

export class Client {
  readonly #address: string;
  readonly #key: string;

  constructor(address: string, key: string) {
    this.#address = address;
    this.#key = key;
  }

  /** Sends an ask and gives back the answer. A refusal is an answer too. */
  async ask(ask: WithoutVersion<Ask>): Promise<Answer> {
    const headers = { "content-type": "application/json", authorization: `Bearer ${this.#key}` };
    const body = JSON.stringify({ ...ask, v: VERSION });
    const got = await fetch(`${this.#address}/ask`, { method: "POST", headers, body });
    return (await got.json()) as Answer;
  }

  /** The page's key, for the code that `blueprint up` put after the `#`. Nothing when the code is wrong or used. */
  async enter(code: string): Promise<string | undefined> {
    const headers = { "content-type": "application/json" };
    const body = JSON.stringify({ code });
    const got = await fetch(`${this.#address}/enter`, { method: "POST", headers, body });
    return ((await got.json()) as { key?: string }).key;
  }

  async health(): Promise<Health> {
    return (await (await fetch(`${this.#address}/health`)).json()) as Health;
  }
}

/** Calls `again` whenever something changed. The bell may get lost, so whoever listens also asks by itself. */
export async function listen(bell: string, again: () => void): Promise<() => Promise<void>> {
  const at = new URL(bell);
  const { username: user, password: pass } = at;
  const nats = await wsconnect({ servers: `${at.protocol}//${at.host}`, user, pass });
  nats.subscribe("blueprint.again", { callback: again });
  return () => nats.close();
}
