// Something broke, and the owner can't mend it alone: a button copies it for their agent, with nothing secret in it.
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { type AddressInfo, connect, createServer } from "node:net";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, approves, card, example, Trial } from "./trial.ts";

const trial = new Trial();
const COPY = "Copy for your agent";
/** The one that they can press: behind an open window the bar has one too. */
const button = (page: Page) => page.locator(":is(main, footer, dialog.pop[open])").getByRole("button", { name: COPY, exact: true }).filter({ visible: true }).last();
/** The page of the window that is open. */
const pop = (page: Page) => page.locator(".pop > .page").filter({ visible: true });
const byHand = (page: Page) => page.getByRole("dialog", { name: COPY });
const cantCopy = (page: Page) =>
  page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("not here"));
    document.execCommand = () => false;
  });
const bar = (page: Page) => page.locator(".bar");
/** What the button there gives them, on the clipboard or marked. Behind a window the bar may still say "Copied" from before. */
async function copied(where: Locator, isAllowed: boolean): Promise<string> {
  const page = where.page();
  if (isAllowed) {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(() => navigator.clipboard.writeText("nothing yet"));
  }
  const its = where.getByRole("button", { name: COPY, exact: true }).filter({ visible: true });
  await expect(its).toBeInViewport({ ratio: 1 });
  // It takes no press in its first moment.
  await expect(its).toBeEnabled();
  await its.click();
  if (isAllowed) {
    await expect(where.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
    // A screen reader says it, too.
    await expect(where.getByRole("status").filter({ hasText: /^Copied$/ })).toHaveCount(1);
    return page.evaluate(() => navigator.clipboard.readText());
  }
  const text = await byHand(page).locator("pre").innerText();
  expect(await page.evaluate(() => String(getSelection()))).toBe(text);
  await expect(byHand(page).getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  return text;
}
const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const SECRET = "hunter2-Sup3rSecret";
/** Every sentence of it has a secret. */
const secrets = () => ({ ...example(), title: `Title ${SECRET}`, about: `About ${SECRET}`, why: `password=${SECRET}`, today: `http://10.1.2.3/${SECRET}` });
/** Answers in Blueprint's place, as it would with this error. What it says has a secret in it, too. `does`: which ask breaks now, if any. */
const refuses = (page: Page, does: () => string | undefined, code: string, more: object = {}) =>
  page.route("**/ask", async (route) => {
    const ask = route.request().postDataJSON();
    if (ask.do !== does()) return route.fallback();
    await route.fulfill({ json: { id: ask.id, ok: false, why: { code, field: `blueprint/${SECRET}`, says: `It says ${SECRET}`, instead: `Do ${SECRET}`, details: { was: SECRET }, ...more } } });
  });

for (const [name, viewport] of Object.entries({ small: { width: 320, height: 640 }, phone: { width: 390, height: 780 }, wide: { width: 1440, height: 900 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      // The checks can run again on the same Blueprint.
      agent = await trial.project(`broke-${name}-${randomUUID().slice(0, 8)}`);
    });
    test.beforeEach(({ page }) => trial.known(page));
    const isClean = (text: string) => {
      for (const one of [SECRET, "10.1.2.3", "http", "127.0.0.1", trial.key("page"), trial.key("owner"), trial.key("cli")]) expect(text).not.toContain(one);
    };

    for (const isAllowed of [true, false]) {
      const way = isAllowed ? "on the clipboard" : "marked, where the browser doesn’t let the page copy";
      test(`a look that breaks gives its ask, ${way}`, async ({ page }) => {
        if (!isAllowed) await cantCopy(page);
        const plan = `look-${isAllowed}`;
        const at = await agent.sends(plan, secrets());
        let breaks: string | undefined = "read";
        await refuses(page, () => breaks, "broke", { copy: true });
        // With each news the page asks again.
        const asked: string[] = [];
        page.on("request", (one) => one.method() === "POST" && one.postDataJSON()?.do === "read" && asked.push(`Id: ${one.postDataJSON().id}`));
        await page.goto(at);
        await expect(page.getByRole("heading", { name: "This can’t be shown" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Load it again" })).toBeInViewport({ ratio: 1 });
        const text = await copied(page.locator("main"), isAllowed);
        for (const line of ["Code: broke", "Ask: read", `Project: "${agent.project}"`, `Plan: "${plan}"`]) expect(text.split("\n")).toContain(line);
        expect(asked).toContain(/^Id: .+$/m.exec(text)?.[0]);
        expect(text).toMatch(/^When: \d{4}-\d\d-\d\dT[\d:.]+Z$/m);
        expect(text).toContain("telemetry.jsonl");
        isClean(text);
        await fits(page);
        // Once the second look begins, the first one has ended.
        const looksAgain = async (why: string) => {
          for (const n of [1, 2]) {
            const before = asked.length;
            await agent.sends(`${plan}-${why}-${n}`, example());
            await expect.poll(() => asked.length).toBeGreaterThan(before);
          }
        };
        // It goes on breaking with each news, and what they copy stays as it is.
        await looksAgain("goes-on");
        if (isAllowed) await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible({ timeout: 100 });
        else expect(await byHand(page).locator("pre").innerText()).toBe(text);
        // Now another ask breaks. What they have in hand stays, and the next press gives the new one.
        breaks = "list";
        await looksAgain("other");
        if (!isAllowed) {
          expect(await byHand(page).locator("pre").innerText()).toBe(text);
          await byHand(page).getByRole("button", { name: "Close" }).click();
        }
        const other = await copied(page.locator("main"), isAllowed);
        expect(other.split("\n")).toContain("Ask: list");
        expect(other).not.toContain(/^Id: .+$/m.exec(text)?.[0]);
        isClean(other);
        if (!isAllowed) await byHand(page).getByRole("button", { name: "Close" }).click();
        // Blueprint is well again only when the page loads anew. Were it before, the page would show the plan by itself, and the button be gone.
        page.on("request", (one) => void (one.isNavigationRequest() && (breaks = undefined)));
        await page.getByRole("button", { name: "Load it again" }).click();
        await expect(button(page)).toHaveCount(0);
        await expect(page.getByText(`Title ${SECRET}`).first()).toBeVisible();
      });

      test(`a fault in the page itself gives its kind and its place, ${way}`, async ({ page }) => {
        if (!isAllowed) await cantCopy(page);
        const at = await agent.sends(`fault-${isAllowed}`, secrets());
        // A title that isn't a text breaks the page, and the fault names what is in it.
        await page.route("**/ask", async (route) => {
          if (route.request().postDataJSON().do !== "read") return route.fallback();
          const got = await (await route.fetch()).json();
          got.result.plan.title = { [SECRET]: SECRET };
          await route.fulfill({ json: got });
        });
        const faults: string[] = [];
        page.on("console", (one) => one.type() === "error" && faults.push(one.text()));
        page.on("pageerror", (e) => faults.push(e.message));
        await page.goto(at);
        await expect(page.getByRole("heading", { name: "This page broke" })).toBeVisible();
        expect(faults.join("\n"), "the fault itself names the secret").toContain(SECRET);
        await expect(page.locator("body")).not.toContainText(SECRET);
        await expect(page.getByRole("button", { name: "Load it again" })).toBeInViewport({ ratio: 1 });
        const text = await copied(page.locator("main"), isAllowed);
        expect(text).toMatch(/^Fault: \w*Error$/m);
        expect(text).toMatch(/^Place: assets\/[\w.-]+\.js, line \d+, column \d+$/m);
        isClean(text);
        await fits(page);
      });
    }

    /** What they do in a window, and which kind of ask goes out. */
    const WINDOWS: { what: string; to: string; does: string; press: (page: Page) => Promise<void> }[] = [
      { what: "Drop", to: "plan/drop", does: "drop", press: (page) => pop(page).getByRole("button", { name: "Drop it for good" }).click() },
      {
        what: "words in Change", to: "plan/ask", does: "say",
        press: async (page) => {
          await pop(page).getByRole("textbox").fill(`Words ${SECRET}`);
          await pop(page).getByRole("button", { name: "Send", exact: true }).click();
        },
      },
      {
        what: "a rewritten line", to: `plan/whole/${encodeURIComponent("contract/delete-user/ask")}`, does: "say",
        press: async (page) => {
          await pop(page).getByRole("button", { name: "Rewrite" }).click();
          await pop(page).getByRole("textbox", { name: "How it should be" }).fill(`Better ${SECRET}`);
          await pop(page).locator(".pen .main").click();
        },
      },
    ];
    for (const { what, to, does, press } of WINDOWS) {
      test(`a press that breaks inside a window gives its ask there: ${what}`, async ({ page }) => {
        const plan = `in-${what.toLowerCase().replaceAll(" ", "-")}`;
        await page.goto(`${await agent.sends(plan, example())}/${to}`);
        await refuses(page, () => does, "maybe_saved", { copy: true });
        const asked: string[] = [];
        page.on("request", (one) => one.method() === "POST" && one.postDataJSON()?.do === does && asked.push(`Id: ${one.postDataJSON().id}`));
        await press(page);
        const told = pop(page).locator("[role=alert] > p").filter({ visible: true });
        await expect(told).toHaveCount(1);
        await expect(told).toContainText("saved");
        await expect(told).not.toContainText("in the plan any more");
        await expect(pop(page).getByRole("button", { name: COPY, exact: true })).toBeInViewport({ ratio: 1 });
        const text = await copied(pop(page), true);
        expect(text).toContain("Code: maybe_saved");
        expect(asked).toContain(/^Id: .+$/m.exec(text)?.[0]);
        isClean(text);
        await fits(page);
      });
    }

    test("Escape closes the window with the text to copy by hand, and only then the one behind it", async ({ page }) => {
      await cantCopy(page);
      const at = await agent.sends("escape", example());
      await page.goto(`${at}/plan/drop`);
      await refuses(page, () => "drop", "maybe_saved", { copy: true });
      await pop(page).getByRole("button", { name: "Drop it for good" }).click();
      await copied(pop(page), false);
      const isIn = page.url();
      await page.keyboard.press("Escape");
      await expect(byHand(page)).toHaveCount(0);
      // Time for the page to go a step back.
      await page.waitForTimeout(500);
      await expect(pop(page)).toBeVisible();
      expect(page.url()).toBe(isIn);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await expect(page).not.toHaveURL(isIn);
    });

    test("a yes that breaks gives its ask in the bar, and in the window of Approve", async ({ page }) => {
      await page.goto(`${await agent.sends("yes", example())}/plan`);
      await refuses(page, () => "approve", "maybe_saved", { copy: true });
      let id: string | undefined;
      page.on("request", (one) => void (one.method() === "POST" && one.postDataJSON()?.do === "approve" && (id = one.postDataJSON().id)));
      await approves(page);
      await expect(page.locator(".bar").getByRole("alert")).toContainText("Not approved", { timeout: 15_000 });
      expect(await copied(bar(page), true)).toContain(`Id: ${id}`);
      await approve(page).click();
      const told = pop(page).getByRole("alert");
      await expect(told).toContainText("Not approved");
      await expect(told.getByRole("button", { name: COPY, exact: true })).toBeInViewport({ ratio: 1 });
      const text = await copied(pop(page), true);
      expect(text).toContain("Ask: approve");
      expect(text).toContain(`Id: ${id}`);
      isClean(text);
      await fits(page);
    });

    for (const order of [["words", "choose"], ["choose", "words"]] as const) {
      test(`of two presses that aren’t saved, ${order.join(" and then ")}, the bar copies the one that it tells of, and “Not saved” has a button for each that broke`, async ({ page }) => {
        const at = await agent.sends(`two-${order[0]}`, example());
        const ids: Record<string, string> = {};
        const CODES = { words: "maybe_saved", choose: "broke" };
        await page.route("**/ask", async (route) => {
          const one = route.request().postDataJSON();
          if (one.do !== "say") return route.fallback();
          const what = one.args.choose ? "choose" : "words";
          ids[what] = one.id;
          await route.fulfill({ json: { id: one.id, ok: false, why: { code: CODES[what], field: "blueprint", says: "It says", instead: "Do", copy: true } } });
        });
        const PRESSES = {
          words: async () => {
            await page.goto(`${at}/plan/ask`);
            await pop(page).getByRole("textbox").fill("Some words");
            await pop(page).getByRole("button", { name: "Send", exact: true }).click();
            await expect.poll(() => ids.words).toBeDefined();
            await expect(button(page)).toBeVisible();
            await page.keyboard.press("Escape");
            await expect(pop(page)).toHaveCount(0);
          },
          choose: async () => {
            await page.goto(`${at}/decide/orders`);
            await page.getByRole("button", { name: "They are deleted too" }).click();
            await expect.poll(() => ids.choose).toBeDefined();
          },
        };
        for (const one of order) await PRESSES[one]();
        await expect(page.locator(".bar .n")).toHaveText("2");
        // It tells of the way, also when words came after it.
        const text = await copied(bar(page), true);
        expect(text).toContain("Code: broke");
        expect(text).toContain(`Id: ${ids.choose}`);
        await page.locator(".bar").getByRole("button", { name: "Not saved" }).click();
        const rows = pop(page).locator(".not-saved li");
        await expect(rows).toHaveCount(2);
        for (const [n, what] of order.entries()) {
          const its = rows.nth(n).getByRole("button", { name: COPY, exact: true });
          await expect(its).toBeInViewport({ ratio: 1 });
          await expect(its).toBeEnabled();
          await its.click();
          await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`Id: ${ids[what]}`);
        }
        // One more try breaks again, and has a new ask. Only words keep theirs, so that they count once.
        const before = ids.choose;
        const row = rows.nth(order.indexOf("choose"));
        await row.getByRole("button", { name: "Try again" }).click();
        await expect.poll(() => ids.choose).not.toBe(before);
        const its = row.getByRole("button", { name: COPY, exact: true });
        await expect(its).toBeEnabled();
        await its.click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`Id: ${ids.choose}`);
        await fits(page);
      });
    }

    test("an error with a step of its own has no button", async ({ page }) => {
      const at = await agent.sends("step", example());
      // There is no such plan: Blueprint itself says so.
      await page.goto(at.replace(/step$/, "nowhere"));
      await expect(page.getByRole("heading", { name: "There is no such plan here" })).toBeVisible();
      await expect(button(page)).toHaveCount(0);
      await page.goto(`${at}/decide/orders`);
      await refuses(page, () => "say", "store_busy");
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await expect(page.locator(".bar").getByRole("alert")).toBeVisible({ timeout: 25_000 });
      await expect(button(page)).toHaveCount(0);
    });
  });
}

test.describe("for real", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const [is, log] of [["where it is by itself", undefined], ["where the setting puts it", "elsewhere.log"]] as const) {
    test(`a press that breaks inside Blueprint: what is copied leads to its lines in the log, ${is}`, async ({ page }) => {
      test.setTimeout(120_000);
      // Between Blueprint and its store, so that a commit gets lost. Were it only the answer, the next look would find it saved.
      let words: string | undefined;
      const [, there] = /^store = .+@.+:(\d+)\//m.exec(trial.file("config.toml")) ?? [];
      const between = createServer((from) => {
        const to = connect(Number(there), "127.0.0.1");
        let isLost = false;
        from.on("data", (sent) => {
          isLost ||= !!words && sent.includes(words);
          if (!isLost) to.write(sent);
        });
        to.on("data", (got) => void (isLost || from.write(got)));
        for (const [one, other] of [[from, to], [to, from]] as const) one.on("error", () => {}).on("close", () => other.destroy());
      });
      await new Promise<void>((done) => between.listen(0, "127.0.0.1", done));
      const other = Trial.first("7");
      const config = other.file("config.toml").replace(/^(store = .+@.+:)\d+/m, `$1${(between.address() as AddressInfo).port}`);
      const writes = (set: string) => writeFileSync(join(other.home, "config.toml"), set + config);
      const set = log ? `telemetry = ${JSON.stringify(join(other.home, log))}\n` : "";
      writes(set);
      try {
        await other.start();
        // The settings of the agent have a place for the log already.
        writes("");
        const agent = await other.project("real");
        writes(set);
        const at = await agent.sends("real", example());
        await other.known(page);
        await page.goto(`${at}/decide/orders`);
        await expect(card(page)).toBeVisible();
        // Only the commit has the id of its ask in these words.
        await page.route("**/ask", async (route) => {
          const ask = route.request().postDataJSON();
          if (ask.do === "say") words = `ask "${ask.id}"`;
          await route.continue();
        });
        await page.getByRole("button", { name: "They are deleted too" }).click();
        await expect(button(page)).toBeVisible({ timeout: 60_000 });
        const text = await copied(bar(page), true);
        expect(text).toContain("Code: maybe_saved");
        // Nothing but the text, and the settings that it names: where the log is, and the id.
        const [, id = "none"] = /^Id: (.+)$/m.exec(text) ?? [];
        const [, setting = "none"] = /When the setting `(\w+)` is set, that is the log instead/.exec(text) ?? [];
        const [, its] = new RegExp(`^${setting} = "(.+)"$`, "m").exec(other.file("config.toml")) ?? [];
        const [file = "none"] = /\w+\.jsonl/.exec(text) ?? [];
        const lines = readFileSync(its ?? join(other.home, file), "utf8").split("\n").filter((line) => line.includes(id));
        expect(lines.some((line) => line.includes('"message":"in"'))).toBe(true);
        expect(lines.some((line) => line.includes("maybe_saved"))).toBe(true);
      } finally {
        await other.stop();
        between.close();
      }
    });
  }
});
