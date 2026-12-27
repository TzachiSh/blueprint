// The owner at the page, in a real browser and at the width of a phone, with plans that an agent wrote in a terminal.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { type Agent, example, Trial } from "./trial.ts";

const trial = new Trial();
const card = (page: Page) => page.getByRole("article");
const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true });
const approve = (page: Page) => page.getByRole("button", { name: "Approve", exact: true });
const whole = (page: Page) => page.getByRole("heading", { name: "This is what you approve" });
/** Whatever opens with a press. */
const openAll = (page: Page) =>
  page.evaluate(() => {
    for (const one of document.querySelectorAll("details")) one.open = true;
  });
/** One more large decision, so that there is something that stays as it is. */
const plan = () => ({
  ...example(),
  "decisions/who": {
    about: "Who may delete",
    decided: "Only an admin",
    why: "A mistake here can't be taken back",
    instead: [{ says: "Whoever works here", means: "Nobody waits for an admin" }],
    weight: "large",
    settles: ["delete-user/admin"],
  },
});

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`page-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));

    test("the owner goes through a plan, takes another way, sees that only that changed, and approves", async ({ page }) => {
      await page.goto(await agent.sends("story", plan()));

      // One decision on a screen, and Next leaves it.
      await expect(card(page)).toHaveCount(1);
      await expect(page.getByText("1 of 2")).toBeVisible();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("They stay, without the name");
      await expect(card(page).getByText("Can’t be undone")).toBeVisible();
      await expect(next(page)).toBeInViewport({ ratio: 1 });
      // The bell of the owner's own press may bring its change before the answer. That is nothing new of the agent.
      const looked = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      let isSaved = false;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        const after = isSaved;
        const response = await route.fetch();
        if (ask.do === "say") {
          isSaved = true;
          await release.promise;
        }
        await route.fulfill({ response });
        if (ask.do === "read" && after) looked.resolve();
      });
      await page.getByRole("button", { name: /They are deleted too/ }).click();
      await looked.promise;
      await page.waitForTimeout(300);
      await expect(page.getByRole("button", { name: "Show the new one" })).toHaveCount(0);
      release.resolve();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      await page.unrouteAll({ behavior: "wait" });
      await next(page).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      await next(page).click();

      // Then the whole. While the agent has something to do there is no yes.
      await expect(whole(page)).toBeVisible();
      await expect(page.getByText("1 small decision")).toBeVisible();
      await expect(approve(page)).toBeDisabled();
      let screen = await agent.read("story");
      expect(Object.keys(screen.seen)).toEqual(["orders", "who"]);
      expect(screen.lines).toHaveLength(1);
      const [said] = screen.lines;
      expect(said.words).toBe("They are deleted too");

      // The agent writes that one place anew, in the terminal. The bell brings it, and the page says what changed.
      const orders = { ...example()["decisions/orders"], decided: "They are deleted too", why: "You want it so", instead: [] };
      const line = { ...example()["contract/delete-user/orders"], says: "The orders of a deleted user are deleted with them" };
      const { rev } = await agent.run({
        do: "write",
        plan: "story",
        args: { rev: screen.rev, set: { "decisions/orders": orders, "contract/delete-user/orders": line } },
      });
      await agent.run({ do: "send", plan: "story", args: { rev, handled: [{ n: said.n, did: "done", how: "The orders go too" }] } });
      await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
      await page.goto(`${trial.page}/#/${agent.project}/story/plan`);
      const changes = page.locator(".changes").getByRole("listitem");
      await expect(changes).toHaveText(["They are deleted too", "The orders of a deleted user are deleted with them"]);

      // What isn't noticed by a person opens with a press.
      const detail = page.getByText("DELETE /users/{id} gives 204");
      await expect(detail).toBeHidden();
      await page.getByText("A deleted user can't sign in", { exact: true }).click();
      await expect(detail).toBeVisible();
      await expect(page.getByText("DELETE_UNDO_DAYS")).toBeVisible();

      // The first second after the plan changed by itself no press counts: it may be meant for what stood there.
      await expect(approve(page)).toBeEnabled();
      await page.waitForTimeout(1100);

      // Five seconds to take it back, and then it counts.
      await approve(page).click();
      await page.getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(5500);
      screen = await agent.read("story");
      expect(screen.stage).toBe("with the owner");
      await approve(page).click();
      await expect(page.getByText("You approved this")).toBeVisible({ timeout: 9000 });
      screen = await agent.read("story");
      expect(screen.stage).toBe("approved");

      // What only they can set up, and Stop.
      const mail = page.getByRole("checkbox", { name: /The mail service/ });
      await expect(page.getByText("The building waits for what only you can set up")).toBeVisible();
      await mail.click();
      await expect(mail).toBeChecked();
      expect(Object.keys((await agent.read("story")).ready)).toEqual(["mail"]);
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(page.getByText("You stopped the building")).toBeVisible();
      expect((await agent.read("story")).stage).toBe("with the owner");
    });

    test("what the owner typed stays, over the bell, a reload and a refused press", async ({ page }) => {
      const at = await agent.sends("typed", plan());
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /None of these/ }).click();
      const field = page.getByRole("textbox", { name: "What do you want otherwise?" });
      await field.fill("Keep them for a year");
      await page.reload();
      await expect(field).toHaveValue("Keep them for a year");

      // The agent writes the same place anew. Nothing moves until the owner wants to see it.
      const anew = { ...example()["decisions/orders"], why: "The tax office asks for them" };
      const { rev } = await agent.run({ do: "write", plan: "typed", args: { rev: 1, set: { "decisions/orders": anew } } });
      await agent.run({ do: "send", plan: "typed", args: { rev } });
      await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
      await expect(field).toHaveValue("Keep them for a year");
      await expect(card(page).getByText("The tax office")).toHaveCount(0);

      // A press with the old text is refused. The new one is shown, and the words are still there.
      await page.getByRole("button", { name: /They are deleted too/ }).click();
      await expect(page.getByRole("alert").filter({ hasText: "wrote this anew" })).toBeVisible();
      await expect(card(page).getByText("The tax office")).toBeVisible();
      await expect(field).toHaveValue("Keep them for a year");
      expect((await agent.read("typed")).lines).toEqual([]);
      await page.getByRole("button", { name: "Send, and next" }).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      expect((await agent.read("typed")).lines.map((line: { words: string }) => line.words)).toEqual(["Keep them for a year"]);
    });

    test("a line of the contract is written anew", async ({ page }) => {
      await page.goto(`${await agent.sends("line", plan())}/plan`);
      await page.getByText("It asks once before it deletes", { exact: true }).click();
      const line = page.locator('[id="contract/delete-user/ask"]');
      await line.getByRole("button", { name: "Write this line anew" }).click();
      await line.getByRole("textbox", { name: "How it should be" }).fill("It asks twice before it deletes");
      await line.getByRole("button", { name: "This is how it should be" }).click();
      await expect(line.getByText("Your words")).toBeVisible();
      const { plan: now } = await agent.read("line");
      expect(now.contract.find((one: { key: string }) => one.key === "delete-user/ask").says).toBe("It asks twice before it deletes");
    });

    test("a text of a plan is only text, and nothing is loaded from elsewhere", async ({ page }) => {
      const asked: string[] = [];
      page.on("request", (one) => asked.push(new URL(one.url()).origin));
      const evil = `<img src="http://evil.example/x" onerror="window.evil=1"><b>bold</b> [a](javascript:evil)`;
      const set = structuredClone(plan()) as Record<string, Record<string, unknown> | string>;
      for (const [key, value] of Object.entries(set)) {
        if (typeof value === "string") set[key] = evil;
        else for (const field of ["about", "decided", "why", "today", "says", "detail", "what", "how", "name", "title"]) if (field in value) value[field] = `${field} ${evil}`;
      }
      const at = await agent.sends("evil", set);
      await page.goto(at);
      await expect(card(page).getByRole("heading", { level: 2 })).toContainText("<b>bold</b>");
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
      await openAll(page);
      await page.goto(`${trial.page}/#/`);
      await expect(page.locator(`a[href="#/${agent.project}/evil"]`)).toContainText("<b>bold</b>");
      expect(await page.evaluate(() => "evil" in window)).toBe(false);
      expect(await page.locator("img").count()).toBe(0);
      expect(new Set(asked)).toEqual(new Set([trial.page]));
      const fonts = () => page.evaluate(() => [...document.fonts].filter((one) => one.status === "loaded").map((one) => one.family));
      await expect.poll(async () => (await fonts()).join()).toContain("Rubik Variable");
    });

    test("it works with the keyboard and a screen reader, in light and dark", async ({ page }) => {
      const at = await agent.sends("keys", plan());
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        for (const screen of [`${at}/decide/orders`, `${at}/plan`, `${trial.page}/#/`]) {
          await page.goto(screen);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(page.getByText("Asking Blueprint…")).toHaveCount(0);
          await openAll(page);
          const { violations, incomplete } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
          expect(violations.map((one) => `${colorScheme} ${screen} ${one.id}: ${one.nodes.map((node) => node.target)}`)).toEqual([]);
          expect(incomplete.filter((one) => one.id !== "color-contrast")).toEqual([]);
          const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(wider, `${screen} goes over the edge`).toBeLessThanOrEqual(0);
        }
      }
      // From the first decision to the end without a mouse.
      await page.goto(`${at}/decide/orders`);
      await next(page).focus();
      await page.keyboard.press("Enter");
      await expect(card(page).getByRole("heading", { level: 2 })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: /Whoever works here/ })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("button", { name: /Whoever works here/ })).toHaveAttribute("aria-pressed", "true");
    });
  });
}
