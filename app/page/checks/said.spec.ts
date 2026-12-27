// Whatever the owner said arrives, or they see that it didn't: when the tab closes, when Blueprint is slow, and when an answer gets lost.
import { chromium, expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, card, next, plan, showSent, Trial, whole } from "./trial.ts";

const trial = new Trial();
type Ask = { id: string; do: string; args: Record<string, unknown> };

/** Holds back what `fits` until the check lets it go. `came` has what the page sent, in that order. */
async function holds(page: Page, fits: (ask: Ask) => boolean) {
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
      const alert = page.getByRole("alert").filter({ hasText: "Not saved: “Not on a Friday”" });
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

    test("another open tab goes on when the one that sends closes", async ({ page, context }) => {
      const at = await agent.sends("line", plan());
      const other = await context.newPage();
      await trial.known(other);
      await other.goto(`${at}/plan`);
      await expect(whole(other)).toBeVisible();
      await stuck(page, "choose");
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await expect(other.getByText("What you said is on its way.")).toBeVisible();
      await page.close();
      await expect(other.getByText("Your way", { exact: true }).filter({ visible: true })).toHaveCount(1, { timeout: 15_000 });
      expect(await lines("line")).toEqual(["They are deleted too"]);

      // A yes stays with the tab that has the Undo. When that one is gone, the other one tells.
      const yes = await agent.sends("line-yes", plan());
      const third = await context.newPage();
      await trial.known(third);
      await stuck(third, "ready");
      await other.goto(`${yes}/plan`);
      await third.goto(`${yes}/plan`);
      await expect(whole(other)).toBeVisible();
      await approve(third).click();
      await mail(third).click();
      await expect(undo(third)).toBeVisible();
      await third.close();
      await expect(other.getByRole("alert").filter({ hasText: "it isn’t approved" })).toBeVisible({ timeout: 15_000 });
      await expect(mail(other)).toBeChecked();
      expect((await agent.read("line-yes")).stage).toBe("with the owner");

      // Stop, on its way in one and told in the other.
      await approve(other).click();
      await expect(other.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
      const fourth = await context.newPage();
      await trial.known(fourth);
      await stuck(fourth, "stop");
      await fourth.goto(`${yes}/plan`);
      await fourth.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(other.getByText("What you said is on its way.")).toBeVisible();
      await fourth.close();
      await expect(other.getByText("You stopped the building")).toBeVisible({ timeout: 15_000 });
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
        expect(await lines("browser")).toEqual(["They are deleted too", "Not on a Friday"]);
        // Pressed again, the yes counts, and nothing is left to tell.
        await page.goto(`${yes}/plan`);
        await approve(page).click();
        await expect(page.getByText("You approved this")).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole("alert")).toHaveCount(0);
      } finally {
        await context.close();
      }
    });

    test("nothing moves in a tab when another one says something", async ({ page, context }) => {
      const at = await agent.sends("moves", plan());
      const other = await context.newPage();
      await trial.known(other);
      await other.goto(`${at}/plan`);
      await expect(whole(other)).toBeVisible();
      const { lets } = await holds(page, (ask) => "choose" in ask.args);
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
