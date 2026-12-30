// All connections of the page fall silent: none ends, and none answers any more.
import { type AddressInfo, connect, createServer, type Server, type Socket } from "node:net";
import { chromium, expect, test } from "@playwright/test";
import { plan, Trial, whole } from "./trial.ts";

/** Stands between the browser and a port. While it is silent it takes every connection. None of those ever answers, also not later. */
class Between {
  readonly #server: Server;
  /** Those that aren't silent. */
  readonly #all = new Set<Socket>();
  isSilent = false;

  constructor(port: string) {
    this.#server = createServer((from) => {
      const to = connect(Number(port), "127.0.0.1");
      for (const [one, other] of [[from, to], [to, from]] as const) {
        this.#all.add(one);
        one.on("data", (data) => this.#all.has(one) && other.write(data));
        // The browser may end one that is silent. It never hears that Blueprint did.
        one.on("close", () => (one === from || this.#all.has(one)) && other.destroy());
        one.on("error", () => {});
      }
      if (this.isSilent) this.silence();
    });
  }
  async port(): Promise<number> {
    await new Promise<void>((done) => this.#server.listen(0, "127.0.0.1", done));
    return (this.#server.address() as AddressInfo).port;
  }
  silence(): void {
    this.isSilent = true;
    this.#all.clear();
  }
  close(): void {
    this.#server.close();
  }
}

test("the page hears again by itself after all its connections were silent for five minutes", async () => {
  test.setTimeout(90_000);
  const trial = new Trial();
  const agent = await trial.project("silent");
  const at = await agent.sends("one", plan());
  const { host, port } = new URL(trial.page);
  const between = new Between(port);
  // The page has the same address as always, and its connections go through here. A route of Playwright holds none.
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${host} 127.0.0.1:${await between.port()}`] });
  try {
    const page = await browser.newPage();
    await trial.known(page);
    // The minutes are those of the page's own clock. Its time limits go by the same one.
    await page.clock.install();
    await page.addInitScript(() => {
      AbortSignal.timeout = (ms) => {
        const ends = new AbortController();
        setTimeout(() => ends.abort(new DOMException("It took too long", "TimeoutError")), ms);
        return ends.signal;
      };
    });
    /** Two seconds at a time, so that what comes over the network has its turn between them: `real` milliseconds for each two seconds. */
    const pass = async (seconds: number, real = 20) => {
      for (let gone = 0; gone < seconds; gone += 2) {
        await page.clock.runFor(2000);
        await page.waitForTimeout(real);
      }
    };
    await page.goto(`${at}/plan`);
    await expect(whole(page)).toBeVisible();

    between.silence();
    const away = page.locator(".bar").getByText("Can’t save. Blueprint doesn’t answer.", { exact: true });
    await pass(300);
    await expect(away).toBeVisible();

    // From now on each new connection works.
    between.isSilent = false;
    await agent.run({ do: "write", plan: "one", args: { rev: 1, set: { title: "Another title" } } });
    // An answer that takes 0.15 real seconds would come after the limit of the page, which goes by its own clock.
    await pass(60, 250);
    await expect(away).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible();
  } finally {
    await browser.close();
    between.close();
  }
});
