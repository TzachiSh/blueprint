// What the checks of the page need: an agent at the CLI, an owner's key that is made up, and a browser that has the page's key.
// Needs from scripts/up.sh: a Blueprint that runs, its BLUEPRINT_HOME, BLUEPRINT_PORTS, the CLI in BLUEPRINT_BIN, and an empty database `another`.
import { type ChildProcess, execFile, execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";

const given = (name: string): string => {
  const value = process.env[name];
  // No default: that would be the owner's own copy.
  if (!value) throw new Error(`${name} isn't set. Run scripts/up.sh, or say which copy to look at.`);
  return value;
};
const bin = given("BLUEPRINT_BIN");
const main = given("BLUEPRINT_HOME");
// These checks answer and approve with made-up keys. In the owner's own Blueprint nobody does that.
if (realpathSync(main) === join(homedir(), ".blueprint")) throw new Error("BLUEPRINT_HOME has to be a folder for the trial");

type Got = any;
const examples: Got[] = JSON.parse(readFileSync(new URL("../../../contract/examples.json", import.meta.url), "utf8"));
const seal = (key: string) => `sha256:${createHash("sha256").update(key).digest("hex")}`;

/** One Blueprint, with its folder of settings and keys. */
export class Trial {
  readonly home: string;
  readonly page: string;
  #runs: ChildProcess | undefined;

  constructor(home = main) {
    this.home = home;
    this.page = `http://${/^address = "(.+)"$/m.exec(this.file("config.toml"))?.[1]}`;
  }

  /** Another one beside the first, with keys of its own and the database `another`, so that a check can stop it. */
  static another(port = "5", store = "another"): Trial {
    const home = mkdtempSync(join(main, "another-"));
    const config = readFileSync(join(main, "config.toml"), "utf8");
    const address = `address = "127.0.0.1:${given("BLUEPRINT_PORTS")}${port}"`;
    writeFileSync(join(home, "config.toml"), config.replace(/^address = .+$/m, address).replace(/\/blueprint"$/m, `/${store}"`));
    return new Trial(home);
  }
  /** One that nobody started before: its store is empty. At first it has the port of `pnpm dev`, the only other one whose page hears the bell. */
  static first(port = "4"): Trial {
    const store = `first_${randomUUID().slice(0, 8)}`;
    const sql = `DOLT_CLI_PASSWORD=$DOLT_ROOT_PASSWORD dolt --host 127.0.0.1 --port 3306 --user root --no-tls sql -q 'create database ${store}'`;
    execFileSync("docker", ["compose", "exec", "-T", "dolt", "sh", "-c", sql], { cwd: fileURLToPath(new URL("../../..", import.meta.url)) });
    return Trial.another(port, store);
  }

  file(name: string): string {
    return readFileSync(join(this.home, name), "utf8");
  }
  key(whose: "owner" | "page" | "cli"): string {
    return this.file(`keys/${whose}`).trim();
  }

  async start(): Promise<void> {
    this.#runs = spawn(bin, ["up", "--no-open"], { env: { ...process.env, BLUEPRINT_HOME: this.home }, stdio: "ignore" });
    for (let tries = 0; tries < 80; tries++) {
      const up = await fetch(`${this.page}/health`).then((got) => got.json(), () => undefined);
      if ((up as Got)?.store) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("the other Blueprint didn't start");
  }
  async stop(): Promise<void> {
    const runs = this.#runs;
    this.#runs = undefined;
    if (!runs || runs.exitCode !== null) return;
    const ended = new Promise((resolve) => runs.once("exit", resolve));
    runs.kill("SIGTERM");
    await ended;
  }

  async ask(whose: "owner" | "page" | "cli", ask: object): Promise<Got> {
    const headers = { "content-type": "application/json", authorization: `Bearer ${this.key(whose)}` };
    const body = JSON.stringify({ v: "0.9", id: randomUUID(), ...ask });
    const answer: Got = await (await fetch(`${this.page}/ask`, { method: "POST", headers, body })).json();
    if (!answer.ok) throw new Error(JSON.stringify(answer));
    return answer;
  }

  /** Whether all of these asks came to Blueprint. Its telemetry has each as it comes in, before anything is saved. */
  hasCome(ids: string[]): boolean {
    const came = this.file("telemetry.jsonl");
    return ids.every((id) => came.includes(`"message":"in","id":"${id}"`));
  }

  /** What `blueprint add` does after the owner said yes. Here nobody sits at a terminal. */
  async project(name: string): Promise<Agent> {
    for (const to of ["page", "cli"] as const) {
      const can = examples.find((one) => one.ask.do === "grant" && one.ask.args.to === to)?.ask.args.can;
      await this.ask("owner", { do: "grant", project: name, args: { to, can, key: seal(this.key(to)) } });
    }
    // Many checks run at once, so none writes into a file that another one reads: each agent has settings of its own.
    const home = mkdtempSync(join(this.home, "agent-"));
    const folder = join(home, name);
    mkdirSync(folder);
    symlinkSync(join(this.home, "keys"), join(home, "keys"));
    const telemetry = `telemetry = ${JSON.stringify(join(this.home, "telemetry.jsonl"))}\n`;
    writeFileSync(join(home, "config.toml"), `${telemetry}${this.file("config.toml")}\n[[project]]\nname = "${name}"\nfolder = ${JSON.stringify(folder)}\n`);
    return new Agent(this, name, home, folder);
  }

  /** A browser that got the page's key before. */
  async known(page: Page): Promise<void> {
    await page.addInitScript((key) => localStorage.setItem("blueprint/key", JSON.stringify(key)), this.key("page"));
  }
}

/** Any open tab of a plan may take the turn to send, for all of them. A check with two tabs has to hold in both orders. */
export const TURNS = ["the pressed tab", "the other tab"] as const;
/** From its next page on, this tab comes a second too late for that turn. */
export const comesLate = (page: Page) =>
  page.addInitScript(() => {
    const real = navigator.locks.request.bind(navigator.locks) as (...all: unknown[]) => Promise<unknown>;
    navigator.locks.request = (async (name: string, ...more: unknown[]) => {
      if (name.startsWith("press/")) await new Promise((resolve) => setTimeout(resolve, 1000));
      return real(name, ...more);
    }) as typeof navigator.locks.request;
  });

/** An agent in a terminal: the real CLI, in the folder of its project. */
export class Agent {
  readonly #trial: Trial;
  readonly project: string;
  readonly #home: string;
  readonly #folder: string;
  constructor(trial: Trial, project: string, home: string, folder: string) {
    this.#trial = trial;
    this.project = project;
    this.#home = home;
    this.#folder = folder;
  }

  run({ do: command, plan, args }: { do: string; plan: string; args: object }): Promise<Got> {
    return this.#cli([command, plan, "-"], args);
  }
  /** What there is to do for the agent on this plan. */
  async todo(plan: string): Promise<Got[]> {
    const { result } = await this.#cli(["todo"]);
    return result.find((one: Got) => one.plan === plan)?.what ?? [];
  }
  #cli(words: string[], args?: object): Promise<Got> {
    const env = { ...process.env, BLUEPRINT_HOME: this.#home, CLAUDE_CODE_SESSION_ID: "w1" };
    return new Promise((resolve, reject) => {
      const run = execFile(bin, [...words, "--json"], { cwd: this.#folder, env }, (e, out, err) =>
        e ? reject(new Error(`blueprint ${words[0]}: ${out}${err}`)) : resolve(JSON.parse(out)),
      );
      run.stdin?.end(args && JSON.stringify(args));
    });
  }
  /** Writes a plan and sends it to the owner. Gives the address that the terminal shows. */
  async sends(plan: string, set: object): Promise<string> {
    const { rev } = await this.run({ do: "write", plan, args: { rev: 0, set } });
    return (await this.run({ do: "send", plan, args: { rev } })).page;
  }
  read(plan: string): Promise<Got> {
    return this.#trial.ask("page", { do: "read", project: this.project, plan }).then((got) => got.result);
  }
}

/** The plan of the example in the contract, whole. */
export function example(): Record<string, Got> {
  return examples.find((one) => one.ask.do === "write" && one.ask.args.set.build).ask.args.set;
}
/** The short texts that `send` needs, of a plan and of a way. */
export const SHORT = { gets: "A list", lost: [] };
export const inShort = (name: string) => ({ name, good: "Freer", bad: "Slower" });
/** One more large decision, so that there is something that stays as it is. */
export const plan = () => ({
  ...example(),
  "decisions/who": {
    about: "Who may delete",
    decided: "Only an admin",
    why: "A mistake here can't be taken back",
    instead: [{ says: "Whoever works here", means: "Nobody waits for an admin", ...inShort("Whoever works here may delete") }],
    ...inShort("Only an admin may delete"),
    weight: "large",
    settles: ["delete-user/admin"],
  },
});

export const card = (page: Page) => page.getByRole("article");
export const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true });
/** Approve in the bar. It opens the window. */
export const approve = (page: Page) => page.locator(".bar").getByRole("button", { name: "Approve", exact: true });
/** Approve in the window. This one is the yes. */
export const sure = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Approve", exact: true });
/** Somebody who comes to the bar from another screen sees it before they press. In its first third of a second it takes no press. */
export const comes = (page: Page) => page.waitForTimeout(400);
/** They approve. The window closes by itself, and Undo stands in the progress on top of the plan. */
export const approves = async (page: Page): Promise<void> => {
  await comes(page);
  await approve(page).click();
  await sure(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
};
/**
 * They press Change right after the yes, with the mouse, where it stands. `click` of Playwright may scroll the page before it presses,
 * though the bar is always in view. No finger does that, and then something of the plan lies where Approve was.
 */
export async function changesAtOnce(page: Page): Promise<void> {
  const { x, y } = (await page.getByRole("button", { name: "Change", exact: true }).boundingBox())!;
  await page.mouse.click(x + 5, y + 5);
}
/** What stands on top of the plan from the yes on: whose turn it is, Undo and then Stop, and the steps. */
export const progress = (page: Page) => page.locator(".progress");
/** The button that opens all of the plan, on the screen after the last question. The question screens have it too, and don't count here. */
export const whole = (page: Page) => page.locator("#page:has(.bar .yes) .plan-head").getByRole("button", { name: "Whole plan" });
/** A box under Setup shows a press at once, and is busy until Blueprint has it. So a checked box alone says only that somebody pressed. */
export const SAVED_BOX = "input[type=checkbox]:not([aria-busy=true])";
/** This box, once Blueprint has what it shows. */
export const savedBox = (box: Locator) => box.and(box.page().locator(SAVED_BOX));
/** In the whole plan: the mark at each place that isn't as they last saw it, with the place in `data-on`. */
export const marked = (page: Page) => page.locator(".pop > .page .mark[data-on]").filter({ visible: true });
/** What the page says of a yes that arrived. */
export const approved = (page: Page) => progress(page).getByText(/^Approved \w+ \d+, \d\d:\d\d$/);
/** The five seconds are over, of every press on this page that can be taken back. From then on it is as if it had gone out at once. */
export async function undone(page: Page): Promise<void> {
  const all = page.locator(".undo-one").filter({ visible: true });
  await expect(all.first()).toBeVisible();
  await expect(all).toHaveCount(0, { timeout: 10_000 });
}
/** The size of letters that somebody sets in the browser. While no page is open: what is open takes it at once, and all of it moves. */
export async function letters(page: Page, percent: number): Promise<void> {
  await page.goto("about:blank");
  const browser = await page.context().newCDPSession(page);
  await browser.send("Page.enable");
  await browser.send("Page.setFontSizes", { fontSizes: { standard: (16 * percent) / 100 } });
}
/** While Blueprint is away the page asks too, and gives up. Only then the same ask goes out anew, with another id. */
export async function givesUp(page: Page): Promise<void> {
  const asks = (not?: Got) =>
    page.waitForRequest((one) => one.method() === "POST" && (!not || (one.postDataJSON().do === not.do && one.postDataJSON().id !== not.id)));
  const asked = asks();
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await asks((await asked).postDataJSON());
}
/** Shows what the agent sent. The page offers it already while the agent writes, and once more when `send` changes something. */
export async function showSent(page: Page): Promise<void> {
  const shows = page.getByRole("button", { name: "Show the new one" });
  await expect(shows).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^The agent is writing( it|\.)$/)).toHaveCount(0, { timeout: 15_000 });
  await shows.click();
}
