// Whatever the owner said arrives, or they see that it didn't: when the tab closes, when Blueprint is slow, and when an answer gets lost.
import { type BrowserContext, chromium, expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, card, comesLate, example, next, plan, showSent, Trial, TURNS, whole } from "./trial.ts";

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

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`said-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));
    const lines = async (id: string) => (await agent.read(id)).lines.map((line: { words: string }) => line.words);
    const mail = (page: Page) => page.getByRole("checkbox", { name: /The mail service/ });
    const undo = (page: Page) => page.getByRole("button", { name: "Undo" });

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
        await expect(back.getByText("Your way", { exact: true }).filter({ visible: true })).toHaveCount(2, { timeout: 15_000 });
        expect(await lines(id)).toEqual(["They are deleted too", "Whoever works here"]);
      });

      test(`a yes that didn't go out is told when the tab ${goes}, and what was pressed after it arrives`, async ({ page }) => {
        const id = `yes-${goes}`;
        const at = await agent.sends(id, plan());
        await stuck(page, "ready");
        await page.goto(`${at}/plan`);
        await approve(page).click();
        await mail(page).click();
        await expect(undo(page)).toBeVisible();
        const back = await comesBack(page, at);
        await expect(back.getByRole("alert").filter({ hasText: "it isn’t approved" })).toBeVisible({ timeout: 15_000 });
        await expect(mail(back)).toBeChecked({ timeout: 15_000 });
        expect((await agent.read(id)).stage).toBe("with the owner");
        // Pressed again, it counts, and nothing is left to tell.
        await approve(back).click();
        await expect(back.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
        await expect(back.getByRole("alert")).toHaveCount(0);
      });
    }

    test("Undo works for as long as it is there, and is there only for as long as it works", async ({ page }) => {
      const at = await agent.sends("undo", plan());
      const { lets } = await holds(page, (ask) => "ready" in ask.args);
      await page.goto(`${at}/plan`);
      await approve(page).click();
      await mail(page).click();
      // Longer than the five seconds: the yes still waits for the box.
      await page.waitForTimeout(5700);
      await undo(page).click();
      lets();
      await expect(mail(page)).toBeChecked({ timeout: 15_000 });
      await page.waitForTimeout(1500);
      expect((await agent.read("undo")).stage).toBe("with the owner");
      await page.unrouteAll({ behavior: "wait" });

      const { came, lets: letsYes } = await holds(page, (ask) => ask.do === "approve");
      await approve(page).click();
      await expect(undo(page)).toBeVisible();
      await expect.poll(() => came.length, { timeout: 9000 }).toBe(1);
      await expect(undo(page)).toHaveCount(0);
      await expect(page.getByText("Your yes is on its way.")).toBeVisible();
      letsYes();
      await expect(page.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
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
      await page.getByRole("button", { name: "Write to the agent about the whole plan" }).click();
      await page.getByRole("textbox").fill("Not on a Friday");
      const send = page.getByRole("button", { name: "Send it to the agent" }).last();
      await send.click();
      await mail(page).click();
      // The box waits behind the words, and arrives. The words are in the plan, so nothing is told.
      await expect.poll(async () => Object.keys((await agent.read("silent")).ready), { timeout: 15_000 }).toEqual(["mail"]);
      await expect(send).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(await lines("silent")).toEqual(["Not on a Friday"]);

      // These aren't in the plan, and the owner sees that.
      saves = false;
      await page.getByRole("textbox").fill("Nor on a Monday");
      await send.click();
      await expect(page.getByRole("alert")).toContainText("Nor on a Monday", { timeout: 15_000 });
      expect(await lines("silent")).toEqual(["Not on a Friday"]);
      // Each went out once.
      expect(came.length).toBe(2);
      expect(new Set(came).size).toBe(2);
    });

    test("words whose answer got lost leave their field, and count once", async ({ page }) => {
      const at = await agent.sends("words", plan());
      await loses(page);
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Write to the agent about the whole plan" }).click();
      await page.getByRole("textbox").fill("Not on a Friday");
      const send = page.getByRole("button", { name: "Send it to the agent" }).last();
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
      await page.getByRole("button", { name: "Write to the agent about the whole plan" }).click();
      await page.getByRole("textbox").fill(words);
      await page.getByRole("button", { name: "Send it to the agent" }).last().click();
    };
    /** The plan has the words, and nothing says otherwise, also after a reload. */
    const isSaved = async (page: Page) => {
      for (const again of [false, true]) {
        if (again) await page.reload();
        await expect(page.getByText("The agent still works on 1 thing you said.")).toBeVisible({ timeout: 15_000 });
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
      const alert = page.getByRole("alert").filter({ hasText: "Maybe this isn’t sent: “Not on a Friday”" });
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await page.getByRole("button", { name: "Send it to the agent" }).last().click();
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
      const alert = page.getByRole("alert").filter({ hasText: "Not saved: “Not on a Friday”" });
      await expect(alert).toBeVisible({ timeout: 15_000 });
      // The first look after a reload is newer than all that was said, and the words still aren't there twice.
      await page.reload();
      await expect(alert).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole("textbox")).toHaveValue("Not on a Friday");
      expect(await lines("same")).toEqual(["Not on a Friday"]);
      await page.unrouteAll({ behavior: "wait" });
      await page.getByRole("button", { name: "Send it to the agent" }).last().click();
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
        await page.getByText("It asks once before it deletes", { exact: true }).click();
        const line = page.locator('[id="contract/delete-user/ask"]');
        await line.getByRole("button", { name: "Write this line anew" }).click();
        await line.getByRole("textbox").fill("It asks twice");
        await line.getByRole("button", { name: "This is how it should be" }).click();
        await has.promise;
        await expect.poll(() => isOver || late === "answer").toBe(true);
        await page.getByRole("button", { name: "Show the new one" }).click();
        await expect(line.locator("summary > .text").first()).toHaveText("It asks twice");
        await expect(line.getByRole("textbox")).toHaveCount(0);
        lets.resolve();
        await page.unrouteAll({ behavior: "wait" });
        await expect(page.getByText("The agent still works on 1 thing you said.")).toBeVisible({ timeout: 15_000 });
        await expect(line.getByRole("textbox")).toHaveCount(0);
        await expect(page.locator(".changes")).toHaveCount(0);
        expect(await lines(id)).toEqual(["It asks twice"]);
      });
    }

    const ASK = "contract/delete-user/ask";
    const TWICE = "It asks twice";
    /** The owner writes that line anew, on the plan that is on the screen. */
    const rewrites = async (page: Page, says: string) => {
      const line = page.locator(`[id="${ASK}"]`);
      const pen = line.getByRole("button", { name: "Write this line anew" });
      await expect(line).toBeVisible();
      if (!(await pen.isVisible())) await line.locator("summary").first().click();
      if (await pen.isEnabled()) await pen.click();
      const field = line.getByRole("textbox", { name: "How it should be" });
      // What was sent may still stand there, and only typing makes it new.
      await field.fill(`${says}, again`);
      await field.fill(says);
      await line.getByRole("button", { name: "This is how it should be" }).click();
    };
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
    const notSaved = (page: Page) => page.getByRole("alert").filter({ hasText: `Not saved: “${TWICE}”` });

    test("a sentence that didn't arrive is told, also when another tab still shows the same one from before", async ({ page, context }) => {
      const at = await agent.sends("old-look", plan());
      await elsewhere("old-look", TWICE);
      const other = await context.newPage();
      await trial.known(other);
      await neverSends(other);
      await other.goto(`${at}/plan`);
      await expect(other.locator(`[id="${ASK}"] summary > .text`).first()).toHaveText(TWICE);
      const lets = await looksLater(other);
      await changes("old-look");
      const before = await lines("old-look");

      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.continue()));
      await page.goto(`${at}/plan`);
      await rewrites(page, TWICE);
      await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(`[id="${ASK}"]`).getByRole("textbox", { name: "How it should be" })).toHaveValue(TWICE);
      expect(await lines("old-look")).toEqual(before);
      lets();
      await page.reload();
      await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
      await page.unrouteAll({ behavior: "wait" });
      await page.locator(`[id="${ASK}"]`).getByRole("button", { name: "This is how it should be" }).click();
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
      await expect(page.locator(`[id="${ASK}"]`).getByRole("textbox", { name: "How it should be" })).toHaveValue(TWICE);
      expect(await lines("browsers")).toEqual(before);
    });

    const ORDERS = "decisions/orders";
    const MAIL = "setup/mail";
    /** Something that the owner says in another browser. */
    const says = async (id: string, on: string, args: object) =>
      trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on, ...args, saw: (await agent.read(id)).marks[on] } });
    const approves = async (id: string) =>
      trial.ask("page", { do: "approve", project: agent.project, plan: id, args: { saw: (await agent.read(id)).view } });
    type State = { stage: string; ready: Record<string, unknown>; lines: { on: string; closed: boolean }[] };
    const AGAIN: { name: string; at: string; before?: (id: string) => Promise<unknown>; press: (page: Page) => Promise<unknown>; between: (id: string) => Promise<unknown>; stands: (is: State) => boolean }[] = [
      {
        name: "Stop", at: "plan", before: approves, between: approves,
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
        const alert = page.getByRole("alert");
        await expect(alert).toContainText("Maybe this isn’t sent", { timeout: 15_000 });
        expect(stands(await agent.read(id))).toBe(true);
        await between(id);
        expect(stands(await agent.read(id))).toBe(false);
        const looked = page.waitForResponse((got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "read");
        lets();
        await looked;
        await page.unrouteAll({ behavior: "wait" });
        await expect(alert).toContainText("Not saved");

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
      await expect(page.getByRole("alert").filter({ hasText: "Maybe this isn’t sent" })).toBeVisible({ timeout: 15_000 });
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
      ["nothing came in between", undefined, [[OTHER, "taken back"], [OTHER, "open"]], [OTHER]],
      ["another browser took it back", (id: string) => says(id, ORDERS, { choose: OWN }), [[OTHER, "taken back"], [OTHER, "open"]], [OTHER]],
      ["the agent wrote it", async (id: string) => {
        const { rev, lines } = await agent.read(id);
        const { instead: _, ...orders } = example()[ORDERS];
        const line = "contract/delete-user/orders";
        const set = {
          [ORDERS]: { ...orders, decided: OTHER, instead: [{ says: OWN, means: "Nothing gets lost" }] },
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

        const again = page.locator(`[id="${ASK}"]`).getByRole("button", { name: "This is how it should be" });
        expect(await answered(page, () => again.click())).toMatchObject({ ok: false, why: { field: "saw" } });
        const looked = page.waitForResponse((got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "read");
        lets();
        await looked;
        if (isChanged) {
          await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
          await page.reload();
          await expect(notSaved(page)).toBeVisible({ timeout: 15_000 });
          await expect(page.locator(`[id="${ASK}"]`).getByRole("textbox", { name: "How it should be" })).toHaveValue(TWICE);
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
      await expect(whole(other)).toBeVisible();
      await stuck(page, "choose");
      if (!isPressed) await comesLate(page);
      await page.goto(`${at}/decide/orders`);
      await closes(page, "choose", async () => {
        await page.getByRole("button", { name: "They are deleted too" }).click();
        await expect(other.getByText("What you said is on its way.")).toBeVisible();
      });
      await expect(other.getByText("Your way", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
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
        await approve(third).click();
        await mail(third).click();
        await expect(undo(third)).toBeVisible();
      });
      await expect(other.getByRole("alert").filter({ hasText: "it isn’t approved" })).toBeVisible({ timeout: 15_000 });
      await expect(mail(other)).toBeChecked();
      expect((await agent.read(`${id}-yes`)).stage).toBe("with the owner");

      // Stop, on its way in one and told in the other.
      await approve(other).click();
      await expect(other.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
      const fourth = await context.newPage();
      await trial.known(fourth);
      await stuck(fourth, "stop");
      if (!isPressed) await comesLate(fourth);
      await fourth.goto(`${yes}/plan`);
      await closes(fourth, "stop", async () => {
        await fourth.getByRole("button", { name: "Stop", exact: true }).click();
        await expect(other.getByText("What you said is on its way.")).toBeVisible();
      });
      await expect(other.getByText("You stopped the building")).toBeVisible({ timeout: 15_000 });
    });

    // A yes goes out while its tab closes. Here Blueprint gets it only when the check says so, as over a slow network.
    test.describe("a yes that went out while its tab closed", () => {
      const NOT = /isn’t approved|nothing is approved/;
      const isSlow = (page: Page) =>
        page.addInitScript(() => {
          if (sessionStorage.slow) return;
          sessionStorage.slow = "yes";
          const real = window.fetch;
          window.fetch = (to, init) => {
            if (!`${init?.body}`.includes('"do":"approve"')) return real(to, init);
            localStorage.setItem("trial/yes", `${init?.body}`);
            return new Promise(() => {});
          };
        });
      /** It comes to Blueprint now, whatever the page did meanwhile. */
      const arrives = async (page: Page) => trial.ask("page", JSON.parse(await page.evaluate(() => localStorage.getItem("trial/yes") ?? "")));
      const opens = async (page: Page, at: string) => {
        await trial.known(page);
        await page.goto(`${at}/plan`);
        await expect(whole(page).or(page.getByRole("heading", { name: "What you agreed on" }))).toBeVisible();
        return page;
      };
      const says = async (page: Page, at: string) => {
        await opens(page, at);
        await approve(page).click();
        await expect(undo(page)).toBeVisible();
      };

      for (const goes of ["closes", "closes beside another one", "reloads"]) {
        test(`counts once and is never told as not approved: the tab ${goes}`, async ({ page, context }) => {
          const id = `out-${goes.replaceAll(" ", "-")}`;
          const at = await agent.sends(id, plan());
          const wrong: string[] = [];
          await context.exposeFunction("wrong", (says: string) => wrong.push(says));
          await context.addInitScript((not) => {
            const look = () => {
              const says = new RegExp(not).exec(document.body?.innerText ?? "")?.[0];
              if (says) (window as unknown as { wrong: (says: string) => void }).wrong(says);
              requestAnimationFrame(look);
            };
            look();
          }, NOT.source);
          const beside = goes === "closes beside another one" ? await opens(await context.newPage(), at) : undefined;
          await isSlow(page);
          await says(page, at);
          let back = beside ?? page;
          if (goes === "reloads") await page.reload();
          else await page.close();
          if (goes === "closes") back = await opens(await context.newPage(), at);
          await expect(back.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
          const { rev } = await agent.read(id);
          await arrives(back);
          expect(await agent.read(id)).toMatchObject({ rev, stage: "approved" });
          await back.waitForTimeout(500);
          expect(wrong).toEqual([]);
        });
      }

      test("doesn't count for what the agent wrote since", async ({ page, context }) => {
        const at = await agent.sends("out-changed", plan());
        await isSlow(page);
        await says(page, at);
        await page.close();
        const { rev } = await agent.run({ do: "write", plan: "out-changed", args: { rev: 1, set: { title: "Another title" } } });
        await agent.run({ do: "send", plan: "out-changed", args: { rev, handled: [] } });
        const back = await opens(await context.newPage(), at);
        await expect(back.getByRole("alert")).toContainText("so nothing is approved", { timeout: 15_000 });
        await expect(arrives(back)).rejects.toThrow('"saw"');
        expect((await agent.read("out-changed")).stage).toBe("with the owner");
      });

      test("is over when they approved anew in another browser since", async ({ page, context }) => {
        const at = await agent.sends("out-anew", plan());
        await isSlow(page);
        await says(page, at);
        await page.close();
        await trial.ask("page", { do: "approve", project: agent.project, plan: "out-anew", args: { saw: (await agent.read("out-anew")).view } });
        const { rev, approved } = await agent.read("out-anew");
        const back = await opens(await context.newPage(), at);
        await expect.poll(() => isKept(back, "out-anew"), { timeout: 15_000 }).toEqual([]);
        await expect(back.getByText("You approved this")).toBeVisible();
        await expect(back.getByRole("alert")).toHaveCount(0);
        await expect(arrives(back)).rejects.toThrow('"saw"');
        expect(await agent.read("out-anew")).toMatchObject({ rev, approved: { at: approved.at }, stage: "approved" });
      });

      test("doesn't approve again what they stopped since", async ({ page, context }) => {
        const at = await agent.sends("out-stopped", plan());
        await isSlow(page);
        await says(page, at);
        await page.close();
        const back = await context.newPage();
        // Something of Blueprint that isn't the page: it only reaches what the browser keeps.
        await back.goto(`${trial.page}/health`);
        await arrives(back);
        await trial.ask("page", { do: "say", project: agent.project, plan: "out-stopped", args: { on: "plan", stop: true } });
        await opens(back, at);
        await expect.poll(() => isKept(back, "out-stopped"), { timeout: 15_000 }).toEqual([]);
        await expect(back.getByRole("alert")).toHaveCount(0);
        expect((await agent.read("out-stopped")).stage).toBe("with the owner");
      });
    });

    test("a yes that was taken back, or whose tab crashed before it went out, never counts", async ({ page, context }) => {
      const at = await agent.sends("never", plan());
      await page.goto(`${at}/plan`);
      await approve(page).click();
      await undo(page).click();
      await page.reload();
      await expect(whole(page)).toBeVisible();
      await approve(page).click();
      await expect(undo(page)).toBeVisible();
      await page.goto("chrome://crash").catch(() => {});
      const back = await context.newPage();
      await trial.known(back);
      await back.goto(`${at}/plan`);
      await expect(back.getByRole("alert")).toContainText("Your yes didn’t arrive: it isn’t approved. Press again.", { timeout: 15_000 });
      // Longer than the five seconds.
      await back.waitForTimeout(6000);
      expect((await agent.read("never")).stage).toBe("with the owner");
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
        await first.page.getByRole("button", { name: "Write to the agent about the whole plan" }).click();
        await first.page.getByRole("textbox").fill("Not on a Friday");
        await first.page.getByRole("button", { name: "Send it to the agent" }).last().click();
        await first.page.goto(`${yes}/plan`);
        await approve(first.page).click();
        await expect(undo(first.page)).toBeVisible();
        expect(await lines("browser")).toEqual([]);
      } finally {
        await first.context.close();
      }
      const { context, page } = await opens();
      try {
        await page.goto(`${yes}/plan`);
        await expect(page.getByRole("alert").filter({ hasText: "Your yes didn’t arrive: it isn’t approved. Press again." })).toBeVisible({ timeout: 15_000 });
        expect((await agent.read("browser-yes")).stage).toBe("with the owner");
        await page.goto(`${at}/plan`);
        await expect(page.getByText("Your way", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
        await expect(page.getByText("Not on a Friday").filter({ visible: true })).toHaveCount(1);
        await expect.poll(() => lines("browser"), { timeout: 15_000 }).toEqual(["They are deleted too", "Not on a Friday"]);
        // Pressed again, the yes counts, and nothing is left to tell.
        await page.goto(`${yes}/plan`);
        await approve(page).click();
        await expect(page.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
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
      await expect(whole(other)).toBeVisible();
      const { lets } = await holds(context, (ask) => "choose" in ask.args);
      // still.ts looks at each frame of both.
      await page.goto(`${at}/decide/orders`);
      const going = other.getByText(/^On its way: /).filter({ visible: true });
      await page.getByRole("button", { name: "A user who has orders can't be deleted" }).click();
      await expect(going).toHaveCount(1);
      await other.waitForTimeout(300);
      lets();
      await expect(other.getByText("Your way", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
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
      await expect(page.getByText("What you said is on its way.")).toBeVisible();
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
        await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "store", says: "it is away", instead: "again" } } });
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
      await page.getByRole("button", { name: "Show it" }).click();
      await expect(page.getByText("This decision isn’t in the plan any more")).toBeVisible();
      await next(page).click();
      await page.getByRole("link", { name: "To the end" }).click();
      await expect(whole(page)).toBeVisible();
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
          await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "store", says: "it is away", instead: "again" } } });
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
      await page.getByText("It asks once before it deletes", { exact: true }).click();
      const line = page.locator('[id="contract/delete-user/ask"]');
      const field = line.getByRole("textbox", { name: "How it should be" });
      const send = line.getByRole("button", { name: "This is how it should be" });
      await line.getByRole("button", { name: "Write this line anew" }).click();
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
