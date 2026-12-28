// What the page says is so: about the owner's own presses, about what is over, and about what it doesn't know.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, card, plan, Trial, whole } from "./trial.ts";

const trial = new Trial();
const bar = (page: Page) => page.locator(".bar");
const alert = (page: Page) => bar(page).getByRole("alert");
const newer = (page: Page) => bar(page).getByText("There is a newer plan");
const shows = (page: Page) => page.getByRole("button", { name: "Show the new one" });

/** Nothing reaches Blueprint until `back`. */
async function goesAway(page: Page): Promise<() => Promise<void>> {
  const parts = /\/(ask|health)$/;
  await page.route(parts, (route) => route.abort());
  return () => page.unroute(parts);
}

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`says-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));

    test("what the owner wrote themselves isn't told as a newer plan, and what the agent wrote is", async ({ page, context }) => {
      const at = `${await agent.sends("own", plan())}/plan`;
      const other = await context.newPage();
      await trial.known(other);
      for (const tab of [page, other]) {
        await tab.goto(at);
        await expect(whole(tab)).toBeVisible();
      }
      await page.getByText("It asks once before it deletes", { exact: true }).click();
      const line = page.locator('[id="contract/delete-user/ask"]');
      await line.getByRole("button", { name: "Write this line anew" }).click();
      await line.getByRole("textbox", { name: "How it should be" }).fill("It asks twice before it deletes");
      await line.getByRole("button", { name: "This is how it should be" }).click();
      for (const tab of [page, other]) {
        await expect(shows(tab)).toBeVisible({ timeout: 15_000 });
        await expect(bar(tab).getByText("The line you wrote is saved. What you see is from before.")).toBeVisible();
        await expect(newer(tab)).toHaveCount(0);
      }
      const { rev } = await agent.read("own");
      await agent.run({ do: "write", plan: "own", args: { rev, set: { build: "Another way" } } });
      for (const tab of [page, other]) await expect(newer(tab)).toBeVisible({ timeout: 15_000 });
    });

    test("a plan that was approved elsewhere with its decisions in another order is a newer one", async ({ page }) => {
      const at = `${await agent.sends("order", plan())}/plan`;
      await page.goto(at);
      await expect(whole(page)).toBeVisible();
      const order = async () => (await agent.read("order")).plan.decisions.map((one: { key: string }) => one.key);
      const before = await order();
      // The page looks only when all of that is over.
      const written = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        await written.promise;
        await route.continue();
      });
      const { "decisions/orders": orders } = plan() as Record<string, object>;
      await agent.run({ do: "write", plan: "order", args: { rev: 1, set: {}, remove: ["decisions/orders"] } });
      await agent.run({ do: "write", plan: "order", args: { rev: 2, set: { "decisions/orders": orders } } });
      await agent.run({ do: "send", plan: "order", args: { rev: 3 } });
      await trial.ask("page", { do: "approve", project: agent.project, plan: "order", args: { saw: (await agent.read("order")).view } });
      written.resolve();
      const now = await order();
      expect(now).not.toEqual(before);
      expect(now.toSorted()).toEqual(before.toSorted());
      await expect(newer(page)).toBeVisible({ timeout: 15_000 });
    });

    test("the owner's own yes isn't told as a newer plan, also when something was taken out", async ({ page }) => {
      const at = `${await agent.sends("yes", { ...plan(), "contract/delete-user/more": { says: "One more", step: "list", no_check: "Only a trial" } })}/plan`;
      const { rev } = await agent.read("yes");
      // What was agreed before is what a line can be taken out of.
      await trial.ask("page", { do: "say", project: agent.project, plan: "yes", args: { on: "contract/delete-user/more", words: "Leave it out" } });
      await agent.run({ do: "write", plan: "yes", args: { rev, set: {}, remove: ["contract/delete-user/more"] } });
      const { lines } = await agent.read("yes");
      await agent.run({ do: "send", plan: "yes", args: { rev: rev + 1, handled: lines.map(({ n }: { n: number }) => ({ n, did: "done", how: "It is out" })) } });
      await page.goto(at);
      await expect(page.locator(".gone")).toHaveCount(1);
      await approve(page).click();
      await expect(bar(page).getByText("You approved this")).toBeVisible({ timeout: 15_000 });
      await expect(newer(page)).toHaveCount(0);
    });

    test("a press that got no answer is told as that, and Blueprint as away only while it is", async ({ page }) => {
      const at = await agent.sends("away", plan());
      const away = bar(page).getByText("Blueprint is away");
      await page.goto(`${at}/decide/orders`);
      await expect(card(page)).toBeVisible();
      const back = await goesAway(page);
      await page.getByRole("button", { name: "They are deleted too" }).click();
      // Nobody knows yet whether it arrived.
      await expect(alert(page)).toContainText("Maybe this isn’t sent: “They are deleted too” for “The orders of a deleted user”.", { timeout: 15_000 });
      await expect(alert(page)).not.toContainText("Not saved");
      await expect(away).toHaveCount(1, { timeout: 15_000 });
      await back();
      await expect(away).toHaveCount(0, { timeout: 15_000 });
      await expect(alert(page)).toHaveText("Not saved: “They are deleted too” for “The orders of a deleted user”. It didn’t arrive. Press again.", { timeout: 15_000 });
      expect((await agent.read("away")).lines).toEqual([]);
    });

    test("a store that couldn't save is told as over", async ({ page }) => {
      const at = await agent.sends("store", plan());
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "say") return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "store", says: "it is away", instead: "again" } } });
      });
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await expect(alert(page)).toContainText("Blueprint couldn’t save it. Press again.");
      await expect(bar(page)).not.toContainText("right now");
    });

    test("a refused yes sends nobody to a plan that they see already", async ({ page }) => {
      const at = `${await agent.sends("refused", plan())}/plan`;
      await page.goto(at);
      await approve(page).click();
      await agent.run({ do: "write", plan: "refused", args: { rev: 1, set: { build: "Another way" } } });
      await agent.run({ do: "send", plan: "refused", args: { rev: 2 } });
      await expect(alert(page)).toHaveText("The plan changed before your yes came, so nothing is approved.", { timeout: 15_000 });
      await expect(newer(page)).toBeVisible();
      await shows(page).click();
      await expect(newer(page)).toHaveCount(0);
      await expect(bar(page)).not.toContainText(/look at the new one|since you looked/i);
      await expect(approve(page)).toBeEnabled();
    });

    test("what a yes does is told in a sentence that stands alone", async ({ page }) => {
      const { "setup/mail": _, ...all } = plan() as Record<string, object>;
      const at = await agent.sends("alone", all);
      const { marks, plan: is } = await agent.read("alone");
      for (const { key } of is.decisions) {
        await trial.ask("page", { do: "say", project: agent.project, plan: "alone", args: { on: `decisions/${key}`, seen: true, saw: marks[`decisions/${key}`] } });
      }
      await page.goto(`${at}/plan`);
      await expect(bar(page).locator("small")).toHaveText("After your yes the agent builds it, without asking again.");
    });

    test("a Stop that didn't arrive says that the agent may go on", async ({ page }) => {
      const at = `${await agent.sends("stop", plan())}/plan`;
      await page.goto(at);
      await approve(page).click();
      const stop = page.getByRole("button", { name: "Stop", exact: true });
      await expect(stop).toBeVisible({ timeout: 15_000 });
      const back = await goesAway(page);
      await stop.click();
      await expect(alert(page)).toContainText("Maybe this isn’t sent: your Stop.", { timeout: 15_000 });
      await expect(alert(page)).toContainText("Until it arrives, the agent may go on building.");
      await expect(alert(page)).not.toContainText("nothing is lost");
      await back();
      await expect(alert(page)).toHaveText("Not saved: your Stop. It didn’t arrive. Press again. Until it arrives, the agent may go on building.", { timeout: 25_000 });
      await stop.click();
      await expect(alert(page)).toHaveCount(0, { timeout: 15_000 });
      await expect(page.getByText("You stopped the building")).toBeVisible({ timeout: 15_000 });
    });

    test("words that weren't sent are told on a plan that was dropped since", async ({ page }) => {
      const at = await agent.sends("dropped", plan());
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Write to the agent about the whole plan" }).click();
      await page.getByRole("textbox", { name: "About the whole plan" }).fill("Keep them for a year");
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /None of these/ }).click();
      await card(page).getByRole("textbox").fill("Ask me first");
      await expect(bar(page).getByText("Next sends what you wrote to the agent.")).toBeVisible();
      // They drop it in another window.
      await trial.ask("page", { do: "drop", project: agent.project, plan: "dropped" });
      await expect(bar(page).getByText("You dropped this plan. What you wrote here isn’t sent.")).toBeVisible({ timeout: 15_000 });
      await expect(bar(page).getByText("Next sends")).toHaveCount(0);
      await page.goto(`${at}/plan`);
      const unsent = page.locator("section", { has: page.getByRole("heading", { name: "You wrote this and didn’t send it" }) });
      await expect(unsent.getByText("Keep them for a year")).toBeVisible();
      await expect(unsent.getByText("Ask me first")).toBeVisible();
      await expect(bar(page).getByText("What you wrote and didn’t send stays here.")).toBeVisible();
    });

    test("the first page says what a plan waits for", async ({ page }) => {
      const first = await trial.project(`first-${name}`);
      await first.sends("yes", { ...plan(), title: "Waits for a yes" });
      await first.sends("setup", { ...plan(), title: "Waits for a setup" });
      const { view } = await first.read("setup");
      await trial.ask("page", { do: "approve", project: first.project, plan: "setup", args: { saw: view } });
      await first.sends("line", { ...plan(), title: "Waits for an answer" });
      await trial.ask("page", { do: "say", project: first.project, plan: "line", args: { on: "plan", words: "Otherwise" } });
      const { rev, lines } = await first.read("line");
      await first.run({ do: "send", plan: "line", args: { rev, handled: [{ n: lines[0].n, did: "not", how: "It can't be so" }] } });
      await page.goto(`${trial.page}/#/`);
      const project = page.locator("section.project", { has: page.getByRole("heading", { name: first.project, exact: true }) });
      for (const [title, tag] of [["Waits for a yes", "Waits for your yes"], ["Waits for a setup", "Waits for your setup"], ["Waits for an answer", "Waits for your answer"]] as const) {
        await expect(project.getByRole("link", { name: title }).locator(".tag")).toHaveText(tag);
      }
    });

    test("a page whose script didn't come says so, and loads again with its code", async ({ page }) => {
      const scripts = "**/assets/*.js";
      await page.route(scripts, (route) => route.abort("failed"));
      // A code that is wrong shows as well as a right one that it wasn't lost.
      await page.goto(`${trial.page}/#code=wrong`);
      await expect(page.getByRole("heading", { name: "This page didn’t load" })).toBeInViewport({ ratio: 1 });
      expect(page.url()).not.toContain("code");
      await page.unroute(scripts);
      const entered = page.waitForRequest("**/enter");
      await page.getByRole("button", { name: "Load it again" }).click();
      expect((await entered).postDataJSON()).toEqual({ code: "wrong" });
      await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
      await expect(page.getByText("This page didn’t load")).toHaveCount(0);
      expect(page.url()).not.toContain("code");
    });
  });
}
