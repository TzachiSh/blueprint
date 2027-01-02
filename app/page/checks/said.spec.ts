// Whatever the owner said arrives, or they see that it didn't: when the tab closes, when Blueprint is slow, and when an answer gets lost.
import { type AddressInfo, connect, createServer } from "node:net";
import { type BrowserContext, chromium, expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, approves, approved, card, comes, comesLate, example, marked, next, plan, progress, savedBox, showSent, Trial, TURNS, whole, inShort } from "./trial.ts";

const trial = new Trial();
type Ask = { id: string; do: string; args: Record<string, unknown> };

/** Holds back what `fits` until the check lets it go. `came` has what the page sent, in that order. */
async function holds(page: Page | BrowserContext, fits: (ask: Ask) => boolean) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const came: Ask[] = [];
  await page.route("**/ask", async (route) => {
    const ask: Ask = route.request().postDataJSON();
    if (["read", "list", "todo"].includes(ask.do)) return route.continue();
    came.push(ask);
    if (fits(ask)) await promise;
    await route.continue();
  });
  return { came, lets: resolve };
}
/** Asks with this field never leave the first page that this tab shows. A route can't do that: it lets them go when the tab closes. */
const stuck = (page: Page, field: string) =>
  page.addInitScript((field) => {
    if (sessionStorage.stuck) return;
    sessionStorage.stuck = "yes";
    const real = window.fetch;
    window.fetch = (to, init) => (`${init?.body}`.includes(`"${field}":`) ? new Promise(() => {}) : real(to, init));
  }, field);

/** The page of the popup that is open. */
const pop = (page: Page) => page.locator(".pop > .page").filter({ visible: true });
/** The whole plan opens over the screen where they approve. */
const opensWhole = async (page: Page) => {
  await whole(page).click();
  await expect(pop(page).locator(".to-page").first()).toBeVisible();
};
const closesPop = (page: Page) => page.getByRole("button", { name: "Close" }).click();
/** Where they say something about the whole plan. */
const asksAgent = async (page: Page) => {
  await comes(page);
  await page.getByRole("button", { name: "Change", exact: true }).click();
};
const sendsIt = (page: Page) => pop(page).getByRole("button", { name: "Send", exact: true });
/** The bar tells it, and with a popup open that does too. */
const alertIn = (page: Page) => page.locator(".bar").getByRole("alert");

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`said-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));
    const lines = async (id: string) => (await agent.read(id)).lines.map((line: { words: string }) => line.words);
    const mail = (page: Page) => page.getByRole("checkbox", { name: /the switch at the mail service/ });
    const undo = (page: Page) => page.getByRole("button", { name: /^Undo/ });

    for (const goes of ["closes", "reloads"]) {
      /** The owner goes before anything is answered, and comes back. */
      const comesBack = async (page: Page, at: string) => {
        if (goes === "reloads") {
          await page.reload();
          return page;
        }
        const other = await page.context().newPage();
        await page.close();
        await trial.known(other);
        await other.goto(`${at}/plan`);
        return other;
      };

      test(`two choices arrive in their order when the tab ${goes} before the first is answered`, async ({ page }) => {
        const id = `two-${goes}`;
        const at = await agent.sends(id, plan());
        await stuck(page, "choose");
        await page.goto(`${at}/decide/orders`);
        await page.getByRole("button", { name: "They are deleted too" }).click();
        await next(page).click();
        await page.getByRole("button", { name: "Whoever works here" }).click();
        await page.getByRole("link", { name: "To the end" }).click();
        await expect(whole(page)).toBeVisible();
        const back = await comesBack(page, at);
        await opensWhole(back);
        await expect(pop(back).getByText("Your choice", { exact: true }).filter({ visible: true })).toHaveCount(2, { timeout: 15_000 });
        expect(await lines(id)).toEqual(["They are deleted too", "Whoever works here"]);
      });

      test(`a yes that didn't go out is told when the tab ${goes}, and what was pressed after it arrives`, async ({ page }) => {
        const id = `yes-${goes}`;
        const at = await agent.sends(id, plan());
        await stuck(page, "ready");
        await page.goto(`${at}/plan`);
        await approves(page);
        await mail(page).click();
        await expect(undo(page)).toBeVisible();
        const back = await comesBack(page, at);
        await expect(back.getByRole("alert").filter({ hasText: "Your yes didn’t go out" })).toBeVisible({ timeout: 15_000 });
        await expect(savedBox(mail(back))).toBeChecked({ timeout: 15_000 });
        expect((await agent.read(id)).stage).toBe("with the owner");
        // Pressed again, it counts, and nothing is left to tell.
        await approves(back);
        await expect(approved(back)).toBeVisible({ timeout: 15_000 });
        await expect(back.getByRole("alert")).toHaveCount(0);
      });
    }

    test("Undo works for as long as it is there, and is there only for as long as it works", async ({ page }) => {
      const at = await agent.sends("undo", plan());
      const { lets } = await holds(page, (ask) => "ready" in ask.args);
      await page.goto(`${at}/plan`);
      await approves(page);
      await mail(page).click();
      // Longer than the five seconds: the yes still waits for the box.
      await page.waitForTimeout(5700);
      await undo(page).click();
      lets();
      await expect(savedBox(mail(page))).toBeChecked({ timeout: 15_000 });
      await page.waitForTimeout(1500);
      expect((await agent.read("undo")).stage).toBe("with the owner");
      await page.unrouteAll({ behavior: "wait" });

      const { came, lets: letsYes } = await holds(page, (ask) => ask.do === "approve");
      await approves(page);
      await expect(undo(page)).toBeVisible();
      await expect.poll(() => came.length, { timeout: 9000 }).toBe(1);
      await expect(undo(page)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Approving" })).toBeVisible();
      await expect(page.locator(".bar").getByText("Sending", { exact: true })).toBeVisible();
      letsYes();
      await expect(approved(page)).toBeVisible({ timeout: 15_000 });
    });

    /** Whatever they say is saved, and no answer comes back. */
    const loses = (page: Page) =>
      page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do !== "say") return route.continue();
        await route.fetch();
        await route.abort();
      });

    test("an ask that is never answered ends like one whose answer got lost, and holds up nothing after it", async ({ page }) => {
      const at = await agent.sends("silent", plan());
      // The half minute of the page is three seconds here.
      await page.addInitScript(() => {
        const real = AbortSignal.timeout.bind(AbortSignal);
        AbortSignal.timeout = (ms) => real(ms === 30_000 ? 3000 : ms);
      });
      let saves = true;
      const came: string[] = [];
      await page.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        if (ask.do !== "say" || !("words" in ask.args)) return route.continue();
        came.push(ask.id);
        // Nobody ever answers it, whether it is saved or not.
        if (saves) await route.fetch();
      });
      await page.goto(`${at}/plan`);
      await asksAgent(page);
      await page.getByRole("textbox").fill("Not on a Friday");
      const send = sendsIt(page);
      await send.click();
      await closesPop(page);
      await mail(page).click();
      // The box waits behind the words, and arrives. The words are in the plan, so nothing is told.
      await expect.poll(async () => Object.keys((await agent.read("silent")).ready), { timeout: 15_000 }).toEqual(["mail"]);
      await asksAgent(page);
      await expect(send).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(await lines("silent")).toEqual(["Not on a Friday"]);

      // These aren't in the plan, and the owner sees that.
      saves = false;
      await page.getByRole("textbox").fill("Nor on a Monday");
      await send.click();
      await expect(alertIn(page)).toContainText("Nor on a Monday", { timeout: 15_000 });
      await expect(pop(page).getByRole("alert")).toContainText("Not saved.");
      await expect(pop(page).getByRole("textbox")).toHaveValue("Nor on a Monday");
      expect(await lines("silent")).toEqual(["Not on a Friday"]);
      // Each went out once.
      expect(came.length).toBe(2);
      expect(new Set(came).size).toBe(2);
    });

    test("words whose answer got lost leave their field, and count once", async ({ page }) => {
      const at = await agent.sends("words", plan());
      await loses(page);
      await page.goto(`${at}/plan`);
      await asksAgent(page);
      await page.getByRole("textbox").fill("Not on a Friday");
      const send = sendsIt(page);
      await send.click();
      await expect(send).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
      await expect(send).toBeDisabled();
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(await lines("words")).toEqual(["Not on a Friday"]);
      await page.reload();
      await expect(whole(page)).toBeVisible();
      await expect(page.locator(".unsent")).toHaveCount(0);

      // On a decision, with Next. The whole plan has no field for it, and lists only what wasn't sent.
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /None of these/ }).click();
      await page.getByRole("textbox").fill("Ask me first");
      await page.getByRole("button", { name: "Send, and next" }).click();
      await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 15_000 });
      await expect.poll(() => lines("words")).toEqual(["Not on a Friday", "Ask me first"]);
      await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((one) => /^blueprint\/(said|draft)\/.*\/words\//.test(one))), { timeout: 15_000 }).toEqual([]);
      await page.goto(`${at}/plan`);
      await expect(page.getByText("You wrote this and didn’t send it")).toHaveCount(0);
    });

    const writes = async (page: Page, at: string, words: string) => {
      await page.goto(`${at}/plan`);
      await asksAgent(page);
      await page.getByRole("textbox").fill(words);
      await sendsIt(page).click();
    };
    /** The plan has the words, and nothing says otherwise, also after a reload. */
    const isSaved = async (page: Page) => {
      for (const again of [false, true]) {
        if (again) await page.reload();
        await expect(page.locator(".bar").getByText("Sent · Waiting for agent", { exact: true })).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole("alert")).toHaveCount(0);
        await expect(page.locator(".unsent")).toHaveCount(0);
      }
    };

    test("words that are saved and sent once more while Blueprint is away count once, and are told as saved", async ({ page }) => {
      const at = await agent.sends("retry", plan());
      let isAway = false;
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do === "say" && !isAway) {
          isAway = true;
          await route.fetch();
        }
        await (isAway ? route.abort() : route.continue());
      });
      await writes(page, at, "Not on a Friday");
      const alert = alertIn(page).filter({ hasText: "Not saved: “Not on a Friday”" });
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await sendsIt(page).click();
      await expect(alert).toHaveCount(0);
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await page.unrouteAll({ behavior: "wait" });
      await isSaved(page);
      expect(await lines("retry")).toEqual(["Not on a Friday"]);
    });

    test("words whose answer got lost are told as saved, also when the clock of the browser is ahead", async ({ page }) => {
      const at = await agent.sends("clock", plan());
      await page.addInitScript(() => {
        const real = Date.now;
        Date.now = () => real() + 3000;
      });
      await loses(page);
      await writes(page, at, "Not on a Friday");
      await isSaved(page);
      expect(await lines("clock")).toEqual(["Not on a Friday"]);
    });

    test("the same words said again aren't told as saved because the first ones are there", async ({ page }) => {
      const at = await agent.sends("same", plan());
      await writes(page, at, "Not on a Friday");
      await isSaved(page);
      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.continue()));
      await writes(page, at, "Not on a Friday");
      const alert = alertIn(page).filter({ hasText: "Not saved: “Not on a Friday”" });
      await expect(alert).toBeVisible({ timeout: 15_000 });
      // The first look after a reload is newer than all that was said, and the words still aren't there twice.
      await page.reload();
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole("textbox")).toHaveValue("Not on a Friday");
      expect(await lines("same")).toEqual(["Not on a Friday"]);
      await page.unrouteAll({ behavior: "wait" });
      await sendsIt(page).click();
      await expect.poll(() => lines("same")).toEqual(["Not on a Friday", "Not on a Friday"]);
      await expect(alert).toHaveCount(0);
    });

    for (const late of ["answer", "next look"]) {
      test(`a sentence that the new plan has doesn't stand in its field too, when the ${late} is late`, async ({ page }) => {
        const id = `late-${late === "answer" ? "answer" : "look"}`;
        const at = await agent.sends(id, plan());
        const [has, lets] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
        let isOver = false;
        await page.route("**/ask", async (route) => {
          const ask: Ask = route.request().postDataJSON();
          if (ask.do === "read" && isOver) await lets.promise;
          const response = await route.fetch();
          if ("says" in (ask.args ?? {})) {
            // The look that the bell brings has the sentence before its answer is there.
            await (late === "answer" ? lets : has).promise;
            isOver = late !== "answer";
          }
          await route.fulfill({ response });
          if (ask.do === "read" && (await response.text()).includes("It asks twice")) has.resolve();
        });
        await page.goto(`${at}/plan`);
        const line = page.locator('.pop .to-page[data-to="contract/delete-user/ask"]').filter({ visible: true });
        await opensWhole(page);
        await line.click();
        await pop(page).getByRole("button", { name: "Rewrite" }).click();
        await pop(page).getByRole("textbox").fill("It asks twice");
        await pop(page).getByRole("button", { name: "This is how it should be" }).click();
        await has.promise;
        await expect.poll(() => isOver || late === "answer").toBe(true);
        await closesPop(page);
        await page.getByRole("button", { name: "Show the new one" }).click();
        await opensWhole(page);
        await expect(line.locator(".text").first()).toHaveText("It asks twice");
        /** The page says it when something that isn't sent stands in the field. */
        const hasNoField = async () => {
          await line.click();
          await expect(pop(page).getByRole("button", { name: "Rewrite" })).toBeVisible();
          await expect(pop(page).getByRole("heading", { name: "Not sent" }).filter({ visible: true })).toHaveCount(0);
          await pop(page).getByRole("button", { name: "Back" }).click();
        };
        await hasNoField();
        lets.resolve();
        await page.unrouteAll({ behavior: "wait" });
        await expect(page.locator(".bar").getByText("Sent · Waiting for agent", { exact: true })).toBeVisible({ timeout: 15_000 });
        await hasNoField();
        await expect(marked(page)).toHaveCount(0);
        expect(await lines(id)).toEqual(["It asks twice"]);
      });
    }

    const ASK = "contract/delete-user/ask";
    const TWICE = "It asks twice";
    /** The owner writes that line anew, on the plan that is on the screen. */
    const rewrites = async (page: Page, says: string) => {
      const field = pop(page).getByRole("textbox", { name: "How it should be" });
      if (!(await pop(page).count())) await opensLine(page);
      const pen = pop(page).getByRole("button", { name: "Rewrite" });
      if ((await pen.count()) && (await pen.isEnabled())) await pen.click();
      // What was sent may still stand there, and only typing makes it new.
      await field.fill(`${says}, again`);
      await field.fill(says);
      await isIt(page).click();
    };
    const opensLine = async (page: Page) => {
      await opensWhole(page);
      await pop(page).locator(`.to-page[data-to="${ASK}"]`).click();
      await expect(pop(page).getByRole("button", { name: "Rewrite" })).toBeVisible();
    };
    const isIt = (page: Page) => pop(page).getByRole("button", { name: "This is how it should be" });
    /** The same sentence, from another browser. */
    const elsewhere = async (id: string, says: string) =>
      trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on: ASK, says, saw: (await agent.read(id)).marks[ASK] } });
    /** The agent writes something else there, and says why. */
    const changes = async (id: string) => {
      const { rev, lines } = await agent.read(id);
      const open = lines.filter((line: { by: string; closed: boolean }) => line.by === "owner" && !line.closed);
      await agent.run({ do: "write", plan: id, args: { rev, set: { [ASK]: { ...example()[ASK], says: "It asks by mail" } } } });
      await agent.run({ do: "send", plan: id, args: { rev: rev + 1, handled: open.map(({ n }: { n: number }) => ({ n, did: "not", how: "Once by mail is enough" })) } });
    };
    /** From now on this page sees nothing new, until the check lets it look. */
    const looksLater = async (page: Page) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        if (["read", "list"].includes(route.request().postDataJSON().do)) await promise;
        await route.fallback();
      });
      return resolve;
    };
    /** Either tab may take the turn to send for both. This one leaves it to the other. */
    const neverSends = (page: Page) =>
      page.addInitScript(() => {
        const real = navigator.locks.request.bind(navigator.locks) as (...all: unknown[]) => Promise<unknown>;
        navigator.locks.request = ((name: string, ...more: unknown[]) => (name.startsWith("said/") ? new Promise(() => {}) : real(name, ...more))) as typeof navigator.locks.request;
      });
    /** What the browser still keeps of this plan: typed, or said and not in the plan yet. */
    const isKept = (page: Page, id: string) =>
      page.evaluate((id) => Object.keys(localStorage).filter((one) => /^blueprint\/(said|draft)\//.test(one) && one.includes(`/${id}/`)), id);
    const notSaved = (page: Page) => alertIn(page).filter({ hasText: `Not saved: “${TWICE}”` });

    test("a sentence that didn't arrive is told, also when another tab still shows the same one from before", async ({ page, context }) => {
      const at = await agent.sends("old-look", plan());
      await elsewhere("old-look", TWICE);
      const other = await context.newPage();
      await trial.known(other);
      await neverSends(other);
      await other.goto(`${at}/plan`);
      await opensWhole(other);
      await expect(pop(other).locator(`.to-page[data-to="${ASK}"] .text`).first()).toHaveText(TWICE);
      const lets = await looksLater(other);
      await changes("old-look");
      const before = await lines("old-look");

      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.continue()));
      await page.goto(`${at}/plan`);
      await rewrites(page, TWICE);
      await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
      await expect(pop(page).getByRole("textbox", { name: "How it should be" })).toHaveValue(TWICE);
      expect(await lines("old-look")).toEqual(before);
      lets();
      await page.reload();
      await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
      await page.unrouteAll({ behavior: "wait" });
      await pop(page).getByRole("button", { name: "Rewrite" }).click();
      await isIt(page).click();
      await expect.poll(() => lines("old-look")).toEqual([...before, TWICE]);
      await expect(notSaved(page)).toHaveCount(0);
    });

    for (const where of ["on the same screen", "from a tab with the old text"]) {
      test(`the same sentence sent twice, ${where}, is told as saved`, async ({ page, context }) => {
        const id = where === "on the same screen" ? "again" : "again-tab";
        const at = await agent.sends(id, plan());
        const other = id === "again" ? page : await context.newPage();
        if (other !== page) {
          await trial.known(other);
          await neverSends(other);
        }
        await other.goto(`${at}/plan`);
        await expect(whole(other)).toBeVisible();
        if (other !== page) await page.goto(`${at}/plan`);
        await rewrites(page, TWICE);
        await expect.poll(() => isKept(page, id), { timeout: 15_000 }).toEqual([]);
        expect(await lines(id)).toEqual([TWICE]);

        // It looked since, and shows the old text until the owner asks for the new one.
        if (other !== page) await expect(other.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
        const refused = context.waitForEvent("response", (got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "say");
        await rewrites(other, TWICE);
        expect((await (await refused).json()).ok).toBe(false);
        await expect.poll(() => isKept(other, id), { timeout: 15_000 }).toEqual([]);
        await expect(other.getByRole("alert")).toHaveCount(0);
        expect(await lines(id)).toEqual([TWICE]);
      });
    }

    test("a sentence whose answer got lost is told as saved, also when the agent changed the line meanwhile", async ({ page }) => {
      const at = await agent.sends("changed", plan());
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
      const lets = await looksLater(page);
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do !== "say") return route.fallback();
        await route.fetch();
        await changes("changed");
        await route.abort();
        lets();
      });
      await rewrites(page, TWICE);
      await expect.poll(() => isKept(page, "changed"), { timeout: 15_000 }).toEqual([]);
      await expect(notSaved(page)).toHaveCount(0);
      expect((await lines("changed"))[0]).toBe(TWICE);
      expect((await agent.read("changed")).lines.filter((line: { by: string }) => line.by === "owner")).toHaveLength(1);
    });

    test("a refused sentence isn't told as saved because another browser wrote the same and the agent changed it", async ({ page }) => {
      const at = await agent.sends("browsers", plan());
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
      const lets = await looksLater(page);
      await elsewhere("browsers", TWICE);
      await changes("browsers");
      const before = await lines("browsers");
      await rewrites(page, TWICE);
      await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
      lets();
      await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
      await expect(notSaved(page)).toBeVisible();
      await page.reload();
      await expect(whole(page)).toBeVisible();
      await expect(notSaved(page)).toBeVisible();
      await pop(page).getByRole("button", { name: "Rewrite" }).click();
      await expect(pop(page).getByRole("textbox", { name: "How it should be" })).toHaveValue(TWICE);
      expect(await lines("browsers")).toEqual(before);
    });

    const ORDERS = "decisions/orders";
    const MAIL = "setup/mail";
    /** Something that the owner says in another browser. */
    const says = async (id: string, on: string, args: object) =>
      trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on, ...args, saw: (await agent.read(id)).marks[on] } });
    const approvesElsewhere = async (id: string) =>
      trial.ask("page", { do: "approve", project: agent.project, plan: id, args: { saw: (await agent.read(id)).view } });
    type State = { stage: string; ready: Record<string, unknown>; lines: { on: string; closed: boolean }[] };
    const AGAIN: { name: string; at: string; before?: (id: string) => Promise<unknown>; press: (page: Page) => Promise<unknown>; between: (id: string) => Promise<unknown>; stands: (is: State) => boolean }[] = [
      {
        name: "Stop", at: "plan", before: approvesElsewhere, between: approvesElsewhere,
        press: (page) => page.getByRole("button", { name: "Stop", exact: true }).click(),
        stands: ({ stage }) => stage === "with the owner",
      },
      {
        name: "the agent's own way", at: "decide/orders",
        before: (id) => says(id, ORDERS, { choose: "They are deleted too" }), between: (id) => says(id, ORDERS, { choose: "They are deleted too" }),
        press: (page) => page.getByRole("button", { name: "They stay, without the name" }).click(),
        stands: ({ lines }) => !lines.some((line) => line.on === ORDERS && !line.closed),
      },
      {
        name: "a mark on what is set up", at: "plan", between: (id) => says(id, MAIL, { ready: false }),
        press: (page) => mail(page).click(),
        stands: ({ ready }) => "mail" in ready,
      },
    ];
    for (const [n, { name, at: screen, before, press, between, stands }] of AGAIN.entries()) {
      test(`${name}, pressed again after another browser took it back, counts again`, async ({ page }) => {
        const id = `again-${n}`;
        const at = await agent.sends(id, plan());
        await before?.(id);
        await page.goto(`${at}/${screen}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const lets = await looksLater(page);
        // It is saved, and its answer gets lost.
        await page.route("**/ask", async (route) => {
          if (route.request().postDataJSON().do !== "say") return route.fallback();
          await route.fetch();
          await route.abort();
        });
        await press(page);
        const alert = page.getByRole("alert").filter({ hasText: "Not saved" });
        await expect(alert).toBeVisible({ timeout: 15_000 });
        expect(stands(await agent.read(id))).toBe(true);
        await between(id);
        expect(stands(await agent.read(id))).toBe(false);
        const looked = page.waitForResponse((got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "read");
        lets();
        await looked;
        await page.unrouteAll({ behavior: "wait" });
        await expect(alert).toBeVisible();

        await press(page);
        await expect(alert).toHaveCount(0, { timeout: 15_000 });
        await expect.poll(async () => stands(await agent.read(id)), { timeout: 5000 }).toBe(true);
      });
    }

    /** What they press is saved and only its answer gets lost. From before the press the page sees nothing new, until `lets`. */
    const losesAnswer = async (page: Page, press: () => Promise<unknown>) => {
      const lets = await looksLater(page);
      let isAway = true;
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do !== "say" || !isAway) return route.fallback();
        await route.fetch();
        await route.abort();
      });
      await press();
      await expect(alertIn(page).filter({ hasText: "Not saved" })).toBeVisible({ timeout: 15_000 });
      isAway = false;
      return lets;
    };
    /** The answer to what they press now. */
    const answered = async (page: Page, press: () => Promise<unknown>) => {
      const answer = page.waitForResponse((got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "say");
      await press();
      return (await answer).json();
    };
    const OWN = "They stay, without the name";
    const OTHER = "They are deleted too";
    type Way = { on: string; words: string; closed: boolean; did?: string };
    /** The ways that they took, and what the agent is told to do with them. */
    const waysOf = async (id: string) => {
      const { lines } = await agent.read(id);
      const todo = await agent.todo(id);
      return {
        lines: lines.filter((line: Way) => line.on === ORDERS).map((line: Way) => [line.words, line.closed ? line.did : "open"]),
        todo: todo.filter((one) => one.on === ORDERS).map((one) => one.words),
      };
    };
    for (const [name, between, lines, todo] of [
      ["nothing came in between", undefined, [[OTHER, "open"]], [OTHER]],
      ["another browser took it back", (id: string) => says(id, ORDERS, { choose: OWN }), [[OTHER, "taken back"], [OTHER, "open"]], [OTHER]],
      ["the agent wrote it", async (id: string) => {
        const { rev, lines } = await agent.read(id);
        const { instead: _, ...orders } = example()[ORDERS];
        const line = "contract/delete-user/orders";
        const set = {
          [ORDERS]: { ...orders, decided: OTHER, instead: [{ says: OWN, means: "Nothing gets lost", ...inShort(OWN) }] },
          [line]: { ...example()[line], says: "The orders of a deleted user are deleted too" },
        };
        await agent.run({ do: "write", plan: id, args: { rev, set } });
        await agent.run({ do: "send", plan: id, args: { rev: rev + 1, handled: lines.map(({ n }: { n: number }) => ({ n, did: "done", how: "They go too" })) } });
      }, [[OTHER, "done"]], []],
    ] as const) {
      test(`another way, pressed again before the page looked, stands when ${name}`, async ({ page }) => {
        const id = `way-${name.replaceAll(" ", "-")}`;
        await page.goto(`${await agent.sends(id, plan())}/decide/orders`);
        const way = page.getByRole("button", { name: OTHER });
        await expect(way).toBeVisible();
        const lets = await losesAnswer(page, () => way.click());
        expect(await waysOf(id)).toEqual({ lines: [[OTHER, "open"]], todo: [OTHER] });
        await between?.(id);

        await answered(page, () => way.click());
        expect(await waysOf(id)).toEqual({ lines, todo });
        lets();
        await expect.poll(() => isKept(page, id), { timeout: 15_000 }).toEqual([]);
        await expect(page.getByRole("alert")).toHaveCount(0);
        expect(await waysOf(id)).toEqual({ lines, todo });
      });
    }

    for (const isChanged of [false, true]) {
      test(`a sentence, pressed again before the page looked, is told as ${isChanged ? "not saved when another browser wrote another one" : "saved when it still stands"}`, async ({ page }) => {
        const id = `sentence-${isChanged ? "changed" : "stands"}`;
        await page.goto(`${await agent.sends(id, plan())}/plan`);
        await expect(whole(page)).toBeVisible();
        const lets = await losesAnswer(page, () => rewrites(page, TWICE));
        expect(await lines(id)).toEqual([TWICE]);
        if (isChanged) await elsewhere(id, "It asks three times");
        const before = await lines(id);

        const again = isIt(page);
        expect(await answered(page, () => again.click())).toMatchObject({ ok: false, why: { field: "saw" } });
        const looked = page.waitForResponse((got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "read");
        lets();
        await looked;
        if (isChanged) {
          await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
          await page.reload();
          await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
          await pop(page).getByRole("button", { name: "Rewrite" }).click();
          await expect(pop(page).getByRole("textbox", { name: "How it should be" })).toHaveValue(TWICE);
        } else {
          await expect.poll(() => isKept(page, id), { timeout: 15_000 }).toEqual([]);
          await expect(page.getByRole("alert")).toHaveCount(0);
        }
        expect(await lines(id)).toEqual(before);
      });
    }

    for (const sends of TURNS) test(`another open tab goes on when the pressed one closes, and ${sends} had the turn to send`, async ({ page, context }) => {
      const id = `line-${TURNS.indexOf(sends)}`;
      const isPressed = sends === "the pressed tab";
      const at = await agent.sends(id, plan());
      const other = await context.newPage();
      await trial.known(other);
      if (isPressed) await comesLate(other);
      /** Nothing with this field gets out before the pressed tab is closed, whichever tab sends it. */
      const closes = async (pressed: Page, field: string, press: () => Promise<void>) => {
        const { came, lets } = await holds(other, (ask) => field in ask.args);
        await press();
        if (isPressed) await other.waitForTimeout(1500);
        else await expect.poll(() => came.length).toBe(1);
        expect(came.length).toBe(isPressed ? 0 : 1);
        await pressed.close();
        lets();
      };
      await other.goto(`${at}/plan`);
      await opensWhole(other);
      await stuck(page, "choose");
      if (!isPressed) await comesLate(page);
      await page.goto(`${at}/decide/orders`);
      await closes(page, "choose", async () => {
        await page.getByRole("button", { name: "They are deleted too" }).click();
        await expect(pop(other).getByText("Sending", { exact: true }).filter({ visible: true })).toHaveCount(1);
      });
      await expect(pop(other).getByText("Your choice", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
      expect(await lines(id)).toEqual(["They are deleted too"]);

      // A yes stays with the tab that has the Undo. When that one is gone, the other one tells.
      const yes = await agent.sends(`${id}-yes`, plan());
      const third = await context.newPage();
      await trial.known(third);
      await stuck(third, "ready");
      if (!isPressed) await comesLate(third);
      await other.goto(`${yes}/plan`);
      await third.goto(`${yes}/plan`);
      await expect(whole(other)).toBeVisible();
      await closes(third, "ready", async () => {
        await approves(third);
        await mail(third).click();
        await expect(undo(third)).toBeVisible();
      });
      await expect(other.getByRole("alert").filter({ hasText: "Your yes didn’t go out" })).toBeVisible({ timeout: 15_000 });
      await expect(savedBox(mail(other))).toBeChecked();
      expect((await agent.read(`${id}-yes`)).stage).toBe("with the owner");

      // Stop, on its way in one and told in the other.
      await approves(other);
      await expect(approved(other)).toBeVisible({ timeout: 15_000 });
      const fourth = await context.newPage();
      await trial.known(fourth);
      await stuck(fourth, "stop");
      if (!isPressed) await comesLate(fourth);
      await fourth.goto(`${yes}/plan`);
      await closes(fourth, "stop", async () => {
        await fourth.getByRole("button", { name: "Stop", exact: true }).click();
        await expect(other.locator(".bar").getByText("Sending", { exact: true })).toBeVisible();
      });
      await expect(progress(other).getByText("Nobody builds until you approve again.")).toBeVisible({ timeout: 15_000 });
    });

    test("when the whole browser closes, a choice and words arrive on return, and a yes is told", async () => {
      const at = await agent.sends("browser", plan());
      const yes = await agent.sends("browser-yes", plan());
      const opens = async () => {
        const context = await chromium.launchPersistentContext(test.info().outputPath("profile"), { viewport });
        const page = context.pages()[0] ?? (await context.newPage());
        await trial.known(page);
        return { context, page };
      };
      const first = await opens();
      try {
        // Neither the choice nor the yes gets out, and the words wait behind the choice.
        await stuck(first.page, "saw");
        await first.page.goto(`${at}/decide/orders`);
        await first.page.getByRole("button", { name: "They are deleted too" }).click();
        await first.page.getByRole("link", { name: "To the end" }).click();
        await asksAgent(first.page);
        await first.page.getByRole("textbox").fill("Not on a Friday");
        await sendsIt(first.page).click();
        await first.page.goto(`${yes}/plan`);
        await approves(first.page);
        await expect(undo(first.page)).toBeVisible();
        expect(await lines("browser")).toEqual([]);
      } finally {
        await first.context.close();
      }
      const { context, page } = await opens();
      try {
        await page.goto(`${yes}/plan`);
        await expect(page.getByRole("alert").filter({ hasText: "Your yes didn’t go out. Press again." })).toBeVisible({ timeout: 15_000 });
        expect((await agent.read("browser-yes")).stage).toBe("with the owner");
        await page.goto(`${at}/plan`);
        await opensWhole(page);
        await expect(pop(page).getByText("Your choice", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
        await closesPop(page);
        await asksAgent(page);
        // Among the messages when they arrived before the page was read, and else in their field, as sent.
        const isThere = pop(page).getByRole("definition").filter({ hasText: /^Not on a Friday$/ }).or(pop(page).locator('.pen:has(textarea):has([aria-pressed="true"])').filter({ has: page.getByRole("button", { name: "Send", exact: true, pressed: true }) }));
        await expect(isThere).toHaveCount(1);
        if (await isThere.locator("textarea").count()) await expect(isThere.getByRole("textbox")).toHaveValue("Not on a Friday");
        expect(await lines("browser")).toEqual(["They are deleted too", "Not on a Friday"]);
        // Pressed again, the yes counts, and nothing is left to tell.
        await page.goto(`${yes}/plan`);
        await approves(page);
        await expect(approved(page)).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole("alert")).toHaveCount(0);
      } finally {
        await context.close();
      }
    });

    for (const sends of TURNS) test(`nothing moves in a tab when another one says something, and ${sends} sends it`, async ({ page, context }) => {
      const at = await agent.sends(`moves-${TURNS.indexOf(sends)}`, plan());
      const other = await context.newPage();
      await trial.known(other);
      await comesLate(sends === "the pressed tab" ? other : page);
      await other.goto(`${at}/plan`);
      await opensWhole(other);
      const { lets } = await holds(context, (ask) => "choose" in ask.args);
      // still.ts looks at each frame of both.
      await page.goto(`${at}/decide/orders`);
      const going = pop(other).getByText("Sending", { exact: true }).filter({ visible: true });
      await page.getByRole("button", { name: "A user who has orders can't be deleted" }).click();
      await expect(going).toHaveCount(1);
      await other.waitForTimeout(300);
      lets();
      await expect(pop(other).getByText("Your choice", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
      await expect(going).toHaveCount(0);
      await other.waitForTimeout(300);
    });

    test("what waited since before a newer approval is told, and doesn't go out by itself", async ({ page }) => {
      const at = await agent.sends("older", plan());
      const elsewhere = async (ask: object) => trial.ask("page", { project: agent.project, plan: "older", ...ask });
      const approves = async () => elsewhere({ do: "approve", args: { saw: (await agent.read("older")).view } });
      await stuck(page, "choose");
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await expect(card(page).getByText("What you press is on its way.")).toBeVisible();
      await page.goto("about:blank");
      await approves();
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("alert")).toContainText("Not saved: “They are deleted too” for “The orders of a deleted user”. You approved the plan after that", { timeout: 15_000 });
      expect((await agent.read("older")).stage).toBe("approved");
      expect(await lines("older")).toEqual([]);
      // Pressed again, it counts.
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      await expect.poll(() => lines("older")).toEqual(["They are deleted too"]);
      await expect(page.getByRole("alert")).toHaveCount(0);
    });

    test("a choice that isn't saved on a decision that the agent took out can be left", async ({ page }) => {
      const at = await agent.sends("out", plan());
      await page.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        if (ask.do !== "say") return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      await page.goto(`${at}/decide/who`);
      await page.getByRole("button", { name: "Whoever works here" }).click();
      await expect(card(page).getByText("isn’t saved")).toBeVisible();
      await page.getByRole("link", { name: "To the end" }).click();
      await expect(whole(page)).toBeVisible();
      await agent.run({ do: "write", plan: "out", args: { rev: 1, set: {}, remove: ["decisions/who"] } });
      await agent.run({ do: "send", plan: "out", args: { rev: 2, handled: [] } });
      await showSent(page);
      // It is still told, with its decision and the choice.
      await expect(page.getByRole("alert")).toContainText("Not saved: “Whoever works here” for “Who may delete”.");
      await expect(approve(page)).toBeDisabled();
      await page.locator(".act .to-lost button").click();
      await expect(pop(page).getByText("Not in the plan any more")).toBeVisible();
      await expect(approve(page)).toBeDisabled();
      await pop(page).getByRole("button", { name: "Discard" }).click();
      await closesPop(page);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(approve(page)).toBeEnabled();
    });

    for (const [lost, saved] of [["choose", "words"], ["words", "choose"]] as const) {
      test(`${lost === "choose" ? "a choice isn't told as saved because the same words are there" : "words aren't told as saved because the same way was taken"}`, async ({ page }) => {
        const way = "They are deleted too";
        const id = `not-${lost}`;
        const at = await agent.sends(id, plan());
        await page.route("**/ask", async (route) => {
          const ask: Ask = route.request().postDataJSON();
          if (!(lost in (ask.args ?? {}))) return route.continue();
          await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
        });
        const says = {
          choose: () => page.getByRole("button", { name: way }).click(),
          words: async () => {
            await page.getByRole("button", { name: /None of these/ }).click();
            await page.getByRole("textbox").fill(way);
            await page.getByRole("button", { name: "Send it to the agent" }).click();
          },
        };
        await page.goto(`${at}/decide/orders`);
        await says[lost]();
        const alert = page.getByRole("alert").filter({ hasText: `Not saved: “${way}”` });
        await expect(alert).toBeVisible({ timeout: 15_000 });
        await says[saved]();
        await expect.poll(() => lines(id)).toEqual([way]);
        const isTold = async () => {
          await page.reload();
          await expect(card(page)).toBeVisible();
          await expect(alert).toBeVisible();
          if (lost === "words") await expect(page.getByRole("textbox")).toHaveValue(way);
        };
        await isTold();
        // Nor when the agent handled the other one.
        const { rev } = await agent.read(id);
        await agent.run({ do: "write", plan: id, args: { rev, set: { build: "Another way" } } });
        await agent.run({ do: "send", plan: id, args: { rev: rev + 1, handled: [{ n: 1, did: "not", how: "It can't be so" }] } });
        await isTold();
      });
    }

    test("going back to the agent's own way counts when only its answer got lost", async ({ page }) => {
      const at = await agent.sends("own", plan());
      const [own, other] = ["They stay, without the name", "They are deleted too"].map((name) => page.getByRole("button", { name }));
      await page.goto(`${at}/decide/orders`);
      await other!.click();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      await loses(page);
      await own!.click();
      await expect(card(page).getByText("It stays as the agent decided.")).toBeVisible({ timeout: 15_000 });
      await page.getByRole("link", { name: "To the end" }).click();
      await expect(approve(page)).toBeEnabled({ timeout: 15_000 });
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(page.getByText(/^Not saved/).filter({ visible: true })).toHaveCount(0);
    });

    test("a field that changed since it was sent keeps all that stands in it", async ({ page }) => {
      const at = await agent.sends("field", plan());
      await page.goto(`${at}/plan`);
      await opensLine(page);
      const field = pop(page).getByRole("textbox", { name: "How it should be" });
      const send = isIt(page);
      await pop(page).getByRole("button", { name: "Rewrite" }).click();
      const says = async () => (await agent.read("field")).wrote["delete-user/ask"]?.says;
      let before = await holds(page, (ask) => "says" in ask.args);
      await field.fill("It asks twice");
      await send.click();
      await field.pressSequentially(" before it deletes");
      before.lets();
      await expect(send).toBeEnabled({ timeout: 15_000 });
      expect(await says()).toBe("It asks twice");
      await expect(field).toHaveValue("It asks twice before it deletes");
      await send.click();
      await expect.poll(says).toBe("It asks twice before it deletes");

      // Also when it isn't only longer.
      await page.unrouteAll({ behavior: "wait" });
      before = await holds(page, (ask) => "says" in ask.args);
      await expect(send).toHaveAttribute("aria-pressed", "true");
      await field.fill("Ask");
      await send.click();
      await field.fill("Asking twice");
      before.lets();
      await expect(send).toBeEnabled({ timeout: 15_000 });
      await expect(field).toHaveValue("Asking twice");
    });

    test("Next sends what they typed since, also while the words before it are on their way", async ({ page }) => {
      const at = await agent.sends("more", plan());
      const { lets } = await holds(page, (ask) => "words" in ask.args);
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /None of these/ }).click();
      await page.getByRole("textbox").fill("Ask me");
      await page.getByRole("button", { name: "Send it to the agent" }).click();
      await page.getByRole("textbox").pressSequentially(" first");
      await page.getByRole("button", { name: "Send, and next" }).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      lets();
      await expect.poll(() => lines("more"), { timeout: 15_000 }).toEqual(["Ask me", "Ask me first"]);
      await page.getByRole("link", { name: "To the end" }).click();
      await expect(page.getByText("You wrote this and didn’t send it")).toHaveCount(0);
    });
  });
}

test("words that a slow line doesn't bring in time go out once, and the page says why they aren't saved", async () => {
  test.setTimeout(90_000);
  const agent = await trial.project("said-slow");
  const at = await agent.sends("slow", plan());
  const { host, port } = new URL(trial.page);
  let isSlow = false;
  /** All that the browser sent while the line was slow. */
  let sent = "";
  const line = createServer((from) => {
    const to = connect(Number(port), "127.0.0.1");
    let waits = Buffer.alloc(0);
    from.on("data", (data) => {
      if (!isSlow) return to.write(data);
      sent += data;
      waits = Buffer.concat([waits, data]);
    });
    // 1 KB a second.
    const brings = setInterval(() => {
      if (waits.length === 0) return;
      to.write(waits.subarray(0, 100));
      waits = waits.subarray(100);
    }, 100);
    to.on("data", (data) => from.write(data)).on("close", () => from.end()).on("error", () => {});
    from.on("close", () => (clearInterval(brings), to.destroy())).on("error", () => {});
  });
  await new Promise<void>((done) => line.listen(0, "127.0.0.1", done));
  // The page has the same address as always. A route of Playwright sends an ask by itself, so the browser wouldn't send it again.
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${host} 127.0.0.1:${(line.address() as AddressInfo).port}`] });
  try {
    const page = await browser.newPage();
    await trial.known(page);
    await page.goto(`${at}/plan`);
    await asksAgent(page);
    await pop(page).getByRole("textbox").fill("Shorter, please. ".repeat(3000));
    isSlow = true;
    await sendsIt(page).click();
    await expect(page.getByText("This didn't arrive whole within 20 seconds").filter({ visible: true }).first()).toBeVisible({ timeout: 45_000 });
    expect(sent.match(/"do":"say"/g)).toHaveLength(1);
    expect((await agent.read("slow")).lines).toEqual([]);
  } finally {
    await browser.close();
    line.close();
  }
});

for (const [what, press, isSaved] of [
  ["words", async (page: Page) => {
    await asksAgent(page);
    await pop(page).getByRole("textbox").fill("Shorter, please");
    await sendsIt(page).click();
  }, async (agent: Agent) => (await agent.read("words")).lines.length === 1],
  ["yes", approves, async (agent: Agent) => (await agent.read("yes")).stage === "approved"],
] as const) {
  test(`what an earlier try saved isn't told as refused when the next one comes too slowly: ${what}`, async ({ page }) => {
    const agent = await trial.project(`said-earlier-${what}`);
    await trial.known(page);
    const at = await agent.sends(what, plan());
    const ids: string[] = [];
    const looks = Promise.withResolvers<void>();
    await page.route("**/ask", async (route) => {
      const ask: Ask = route.request().postDataJSON();
      if (!["say", "approve"].includes(ask.do) || "seen" in ask.args) {
        // No look tells what became of it before the check lets it.
        if (ids.length > 0) await looks.promise;
        return route.continue();
      }
      ids.push(ask.id);
      if (ids.length === 1) {
        await route.fetch();
        return route.abort();
      }
      const why = { code: "ask_too_slow", field: "ask", says: "This didn't arrive whole within 20 seconds", instead: "Nothing was saved just now. Send the same again", details: { most: 20 } };
      await route.fulfill({ status: 400, json: { id: ask.id, ok: false, why } });
    });
    await page.goto(`${at}/plan`);
    await press(page);
    await expect.poll(() => ids.length, { timeout: 20_000 }).toBe(2);
    expect(ids[1]).toBe(ids[0]);
    expect(await isSaved(agent)).toBe(true);
    const refused = page.getByText(/This was refused|Not approved/).filter({ visible: true });
    if (what === "words") await expect(page.getByText("This may be saved. Blueprint looks whether it is.").filter({ visible: true }).first()).toBeVisible();
    // Long enough for the page to show what it makes of the answer.
    await page.waitForTimeout(1000);
    await expect(refused).toHaveCount(0);
    looks.resolve();
    if (what === "yes") await expect(approved(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 15_000 });
    await expect(refused).toHaveCount(0);
  });
}
