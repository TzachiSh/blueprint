// The card on top of the projects: what waits for the owner, why, and one press that goes there.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, example, plan, Trial } from "./trial.ts";

const trial = new Trial();
const now = (page: Page) => page.locator("#now");
const show = (page: Page) => page.getByRole("button", { name: "Show the new one" });
/** The page got an answer to such an ask, with that in it. */
const hears = (page: Page, agent: Agent, does: string, has: (got: any) => boolean) =>
  page.waitForResponse(async (one) => {
    const ask = one.url().endsWith("/ask") ? one.request().postDataJSON() : undefined;
    return ask?.do === does && ask.project === agent.project && has(await one.json());
  });
/** The page has drawn what it knows by now. */
const draws = (page: Page) => page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
const before = (page: Page) => page.getByText("What you see is from before.");

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    // The page looks for as long as anybody writes, so an answer may still be on its way through a route.
    test.afterEach(({ page }) => page.unrouteAll({ behavior: "wait" }));

    /** Only the projects of this check are in the list. The others write plans at the same time. */
    const only = (page: Page, agents: Agent[]) =>
      page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "list" || ask.project) return route.continue();
        const response = await route.fetch();
        const got = await response.json();
        const mine = agents.map((one) => one.project);
        got.projects = Object.fromEntries(Object.entries(got.projects).filter(([project]) => mine.includes(project)));
        await route.fulfill({ response, json: got });
      });
    const owner = (agent: Agent, id: string, args: object) => trial.ask("page", { do: "say", project: agent.project, plan: id, args });
    const approves = async (agent: Agent, id: string) =>
      trial.ask("page", { do: "approve", project: agent.project, plan: id, args: { saw: (await agent.read(id)).view } });

    test("it says what waits, why, and leads there, and changes only with a press", async ({ page }, { testId }) => {
      const [a, b] = [await trial.project(`now-a-${testId}`), await trial.project(`now-b-${testId}`)];
      await trial.known(page);
      await only(page, [a, b]);
      const home = `${trial.page}/#/`;
      await page.goto(home);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      await expect(now(page).getByRole("button")).toHaveCount(0);

      // Nothing on the screen changes before the owner wants it, and the bar says that it is old.
      const knows = Promise.all([
        hears(page, a, "todo", (got) => got.result.some((one: { what: object[] }) => one.what.length > 0)),
        hears(page, a, "list", (got) => got.result.some((one: { stage: string }) => one.stage === "with the owner")),
      ]);
      await a.sends("first", { ...plan(), title: "The first" });
      await knows;
      await draws(page);
      await expect(before(page)).toBeVisible();
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      await expect(async () => {
        await show(page).click({ timeout: 3000 });
        await expect(now(page).getByRole("heading")).toHaveText("One plan waits for you", { timeout: 500 });
      }).toPass({ timeout: 20_000 });
      await expect(now(page)).toContainText("The first");
      await expect(now(page)).toContainText("Nobody builds it before your yes.");
      await now(page).getByRole("button", { name: "Go through it" }).click();
      await expect(page).toHaveURL(new RegExp(`#/${a.project}/first/decide/`));

      // What the agent asks comes before a yes, also from another project.
      const { rev } = await b.run({ do: "write", plan: "second", args: { rev: 0, set: { ...plan(), title: "The second" } } });
      await b.run({ do: "send", plan: "second", args: { rev } });
      await owner(b, "second", { on: "plan", words: "Make it blue" });
      await page.goto(home);
      await expect(now(page).getByRole("heading")).toHaveText("One plan waits for you");
      const line = (await b.read("second")).lines.find((one: { by: string }) => one.by === "owner").n;
      const long = "There is no colour in it. ".repeat(40);
      await b.run({ do: "send", plan: "second", args: { rev, handled: [{ n: line, did: "not", how: long }] } });
      await page.reload();
      await expect(now(page).getByRole("heading")).toHaveText("2 plans wait for you");
      await expect(now(page)).toContainText("The second");
      await expect(now(page)).toContainText("There is no colour in it.");
      const height = await now(page).evaluate((one) => one.getBoundingClientRect().height);
      expect(height, "long words of an agent don't fill the screen").toBeLessThan(viewport.height / 2);
      await now(page).getByRole("button", { name: "Answer the agent" }).click();
      await expect(page).toHaveURL(new RegExp(`#/${b.project}/second/plan$`));
      await expect(page.locator("#waits")).toBeVisible();

      // Something to set up comes before a yes too, and doesn't look like one.
      const open = (await b.read("second")).lines.find((one: { by: string; closed: boolean }) => one.by === "agent" && !one.closed).n;
      await owner(b, "second", { on: `line/${open}`, taken: true });
      await approves(b, "second");
      await page.goto(home);
      await expect(now(page)).toContainText("The building waits for 1 thing that only you can set up.");
      await expect(page.locator(`a[href="#/${b.project}/second"]`)).toContainText("Waits for your setup");
      await expect(page.locator(`a[href="#/${a.project}/first"]`)).toContainText("Waits for your yes");
      await now(page).getByRole("button", { name: "Set it up" }).click();
      await expect(page).toHaveURL(new RegExp(`#/${b.project}/second/plan$`));
      await expect(page.locator("#setup").getByRole("heading").first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#setup").getByRole("checkbox").first()).toBeInViewport({ ratio: 1 });
      // It leads there once. Whoever scrolled since is left where they are, over news, a reload and Back.
      const top = () => page.evaluate(() => scrollY);
      await page.evaluate(() => scrollTo(0, 40));
      const news = hears(page, b, "read", (got) => got.result.lines.some((one: { words: string }) => one.words === "One more thing"));
      await owner(b, "second", { on: "plan", words: "One more thing" });
      await news;
      await draws(page);
      expect(await top()).toBe(40);
      await page.reload();
      await expect(page.locator("#setup")).toBeAttached();
      await draws(page);
      expect(await top()).toBeLessThanOrEqual(40);
      await page.goto(home);
      await expect(now(page)).toBeVisible();
      await page.goBack();
      await expect(page.locator("#setup")).toBeAttached();
      await draws(page);
      expect(await top()).toBeLessThanOrEqual(40);
      const opened = await b.read("second");
      const asked = opened.lines.find((one: { by: string; closed: boolean }) => one.by === "owner" && !one.closed).n;
      await b.run({ do: "send", plan: "second", args: { rev: opened.rev, handled: [{ n: asked, did: "done", how: "It is there" }] } });
      await approves(b, "second");

      // They stopped it themselves, so the card doesn't say that the agent sent something.
      await owner(b, "second", { on: "plan", stop: true });
      await owner(a, "first", { on: "plan", words: "Shorter" });
      await page.goto(home);
      await expect(now(page)).toContainText("The second");
      await expect(now(page).locator(".why")).toHaveText("Nobody builds it before your yes.");
      await approves(b, "second");

      // Then it is the agent's turn on both.
      const { marks } = await b.read("second");
      for (const on of Object.keys(example()).filter((one) => one.startsWith("setup/"))) await owner(b, "second", { on, ready: true, saw: marks[on] });
      // The page is here already, and keeps what it shows.
      await page.reload();
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      await expect(now(page)).toContainText("It is the agent’s turn on 2 plans.");
    });

    /** What the page is told about this project, otherwise than Blueprint says it. */
    const told = (page: Page, agent: Agent, change: (ask: { do: string }, got: any) => object | "lost") =>
      page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.project !== agent.project) return route.fallback();
        const response = await route.fetch();
        const json = change(ask, await response.json());
        return json === "lost" ? route.abort() : route.fulfill({ response, json });
      });

    for (const [what, less] of Object.entries({ "a key that may only read": { can: ["read"] }, "a plan that can't be read": { unreadable: ["broken"] } })) {
      test(`it doesn't say that nothing waits when it can't know: ${what}`, async ({ page }, { testId }) => {
        const agent = await trial.project(`now-less-${testId}`);
        await trial.known(page);
        await only(page, [agent]);
        await agent.sends("one", plan());
        let isTold = false;
        await told(page, agent, (ask, got) => (ask.do === "list" ? { ...got, ...less } : { ...got, result: isTold ? got.result : [] }));
        await page.goto(`${trial.page}/#/`);
        await expect(now(page).getByRole("heading")).toHaveText("This page can’t tell whether something waits for you");
        await expect(now(page)).not.toContainText("agent’s turn");
        isTold = true;
        await page.reload();
        await expect(now(page).getByRole("heading")).toHaveText("One plan waits for you");
        await expect(now(page)).toContainText("More may wait that this page can’t tell.");
      });
    }

    test("a store that is away when a project was added is told as that, and not as a press", async ({ page }, { testId }) => {
      const first = await trial.project(`now-store-${testId}`);
      const second = await trial.project(`now-added-${testId}`);
      await trial.known(page);
      const seen = [first];
      let isAway = false;
      await only(page, seen);
      await page.route("**/ask", async (route) => {
        const { id, project } = route.request().postDataJSON();
        if (!isAway || !project) return route.fallback();
        await route.fulfill({ json: { id, ok: false, why: { field: "store", says: "it is away, or busy", instead: "ask again" } } });
      });
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      isAway = true;
      seen.push(second);
      await second.sends("one", plan());
      await expect(page.getByText("Blueprint doesn’t answer everything right now.")).toBeVisible({ timeout: 15_000 });
      await expect(before(page)).toBeVisible();
      await expect(page.locator(".bar")).not.toContainText("Press again");
      await expect(page.locator(".bar")).not.toContainText("refused");
      // It asks again by itself.
      isAway = false;
      await expect(show(page)).toBeVisible({ timeout: 15_000 });
      await show(page).click();
      await expect(now(page).getByRole("heading")).toHaveText("One plan waits for you");
    });

    for (const [what, says] of Object.entries({ refused: "Blueprint doesn’t know this page any more.", lost: "Blueprint doesn’t answer everything right now." })) {
      test(`it is told as old when a later look is ${what}`, async ({ page }, { testId }) => {
        const agent = await trial.project(`now-old-${testId}`);
        await trial.known(page);
        await only(page, [agent]);
        let isWrong = false;
        await told(page, agent, (ask, got) => {
          if (!isWrong || ask.do !== "todo") return got;
          return what === "lost" ? "lost" : { v: got.v, id: got.id, ok: false, why: { field: "connection", says: "nobody knows this key", instead: "-" } };
        });
        await page.goto(`${trial.page}/#/`);
        await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
        await expect(before(page)).toHaveCount(0);
        isWrong = true;
        await agent.sends("one", plan());
        await expect(page.getByText(says)).toBeVisible({ timeout: 15_000 });
        await expect(before(page)).toBeVisible();
        // And it is over by itself when an answer comes again.
        isWrong = false;
        await agent.sends("two", plan());
        await expect(page.getByText(says)).toHaveCount(0, { timeout: 15_000 });
        await expect(show(page)).toBeVisible();
      });
    }
  });
}
