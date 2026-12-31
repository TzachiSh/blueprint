// The card on top of the projects: what waits for the owner, why, and one press that goes there.
import { expect, type Page, type Request } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, example, plan, progress, Trial } from "./trial.ts";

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
type Ask = { id: string; do: string; project?: string };
/** Looks at each frame from now on. Gives what the bar said in those where this wasn't so. */
const watches = async (page: Page, has: boolean, words: string): Promise<() => Promise<string[]>> => {
  const wrong = await page.evaluateHandle(([has, words]) => {
    const wrong = new Set<string>();
    const look = () => {
      const says = document.querySelector(".bar .says")?.textContent ?? "";
      if (says.includes(words) !== has) wrong.add(says);
      requestAnimationFrame(look);
    };
    look();
    return wrong;
  }, [has, words] as const);
  return () => wrong.evaluate((all) => [...all]);
};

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
      await expect(progress(page).getByRole("heading", { name: "Your turn" })).toBeInViewport({ ratio: 1 });
      await expect(progress(page).getByRole("checkbox").first()).toBeInViewport({ ratio: 1 });
      // It leads there once. Whoever scrolled since is left where they are, over a reload, Back and news.
      const top = () => page.evaluate(() => scrollY);
      await page.evaluate(() => scrollTo(0, 40));
      await page.reload();
      await expect(progress(page).getByRole("checkbox").first()).toBeAttached();
      await draws(page);
      expect(await top()).toBeLessThanOrEqual(40);
      await page.goto(home);
      await expect(now(page)).toBeVisible();
      await page.goBack();
      await expect(progress(page).getByRole("checkbox").first()).toBeAttached();
      await draws(page);
      expect(await top()).toBeLessThanOrEqual(40);
      await page.evaluate(() => scrollTo(0, 40));
      // approval.spec.ts looks at news that end the progress.
      const isReady = async (ready: boolean) => owner(b, "second", { on: "setup/mail", ready, saw: (await b.read("second")).marks["setup/mail"] });
      const news = hears(page, b, "read", (got) => got.result.not_ready.length === 0);
      await isReady(true);
      await news;
      await draws(page);
      expect(await top()).toBe(40);
      await isReady(false);
      await owner(b, "second", { on: "plan", words: "One more thing" });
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
        await route.fulfill({ json: { id, ok: false, why: { code: "store_busy", field: "store", says: "it is away, or busy", instead: "ask again" } } });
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
          return what === "lost" ? "lost" : { v: got.v, id: got.id, ok: false, why: { code: "key_unknown", field: "connection", says: "nobody knows this key", instead: "-" } };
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

    /** What becomes of the asks about a project from now on, and after how long. */
    type Fate = { fails?: "busy" | "refused" | "lost" | "never" | undefined; only?: (ask: Ask) => boolean; after?: number; until?: Promise<void> };
    const WHY = { busy: { code: "store_busy", field: "store", says: "it is away, or busy", instead: "ask again" }, refused: { code: "key_unknown", field: "connection", says: "nobody knows this key", instead: "-" } };
    const fated = async (page: Page, fate: Fate) => {
      await page.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        const { fails, only, after = 0, until } = fate;
        if (!(only?.(ask) ?? ask.project)) return route.fallback();
        await until;
        await new Promise((resolve) => setTimeout(resolve, after));
        if (fails === "never") return;
        if (fails === "lost") return route.abort();
        if (!fails) return route.fallback();
        await route.fulfill({ json: { id: ask.id, ok: false, why: WHY[fails] } });
      });
    };
    /**
     * The page asks this once more, and it is over: an answer came, or the page broke it off, because another ask of the same look was
     * refused some milliseconds earlier. All answers are bad then, so in both cases the page has none that is good.
     */
    const asks = (page: Page, fits: (ask: Ask) => boolean) => {
      const isIt = { predicate: (one: Request) => one.url().endsWith("/ask") && fits(one.postDataJSON()), timeout: 30_000 };
      const both = [page.waitForEvent("requestfinished", isIt), page.waitForEvent("requestfailed", isIt)];
      // Nobody waits for the other one.
      for (const one of both) one.catch(() => {});
      return Promise.race(both);
    };

    const FAILS: Record<string, { fails: "busy" | "refused" | "lost"; only?: (ask: Ask) => boolean; sets: ("both" | "first" | "second")[] }> = {
      "the store is busy, and a project is added": { fails: "busy", sets: ["first", "both"] },
      "the store is busy, and a project is taken away": { fails: "busy", sets: ["both", "first"] },
      "only what waits is refused, and a project is added": { fails: "refused", only: (ask) => ask.do === "todo", sets: ["first", "both"] },
      "answers get lost, and a project takes the place of another": { fails: "lost", sets: ["first", "second"] },
      "the store is busy, and a project goes and comes back": { fails: "busy", sets: ["both", "first", "both"] },
    };
    for (const [what, { fails, only: which, sets }] of Object.entries(FAILS)) {
      test(`what failed is told until a good answer has come, also a slow one: ${what}`, async ({ page }, { testId }) => {
        test.setTimeout(120_000);
        const [a, b] = [await trial.project(`now-fate-a-${testId}`), await trial.project(`now-fate-b-${testId}`)];
        const all = { both: [a, b], first: [a], second: [b] };
        const seen: Agent[] = [];
        const sees = (set: keyof typeof all) => seen.splice(0, 2, ...all[set]);
        sees(sets[0]!);
        await trial.known(page);
        await only(page, seen);
        const fate: Fate = {};
        await fated(page, fate);
        await page.goto(`${trial.page}/#/`);
        await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");

        Object.assign(fate, { fails, ...(which && { only: which }) });
        await a.sends("one", plan());
        await b.sends("one", plan());
        await expect(before(page)).toBeVisible({ timeout: 15_000 });
        const silent = await watches(page, true, "What you see is from before");
        for (const set of sets.slice(1)) {
          // It fails once more for these projects, and slowly. Only then the answers are good, and still slow.
          Object.assign(fate, { fails, after: 5000 });
          sees(set);
          const last = all[set].at(-1)!;
          if (fails === "lost") await page.waitForEvent("requestfailed", { predicate: (one) => one.postDataJSON()?.project === last.project, timeout: 30_000 });
          else {
            await a.sends(`more-${sets.indexOf(set)}-${Date.now()}`, plan());
            await asks(page, (ask) => ask.project === last.project && (which?.(ask) ?? true));
          }
        }
        fate.fails = undefined;
        await a.sends("last", plan());
        await expect(show(page)).toBeVisible({ timeout: 60_000 });
        expect(await silent(), "it says all the time that what they see is from before").toEqual([]);
        await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
        await expect(page.locator(".trouble")).toHaveCount(0);
      });
    }

    test("one ask that fails is told at once, also while others never answer", async ({ page }, { testId }) => {
      const [a, b] = [await trial.project(`now-one-${testId}`), await trial.project(`now-other-${testId}`)];
      await trial.known(page);
      await only(page, [a, b]);
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      await fated(page, { fails: "never", only: (ask) => ask.project === a.project });
      await fated(page, { fails: "busy", only: (ask) => ask.project === b.project });
      await a.sends("one", plan());
      await expect(before(page)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("Blueprint doesn’t answer everything right now.")).toBeVisible();
      // Nobody waits for what never answers.
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("after Blueprint was away, what they see is told as old until a slow answer has come", async ({ page }, { testId }) => {
      test.setTimeout(90_000);
      const agent = await trial.project(`now-away-${testId}`);
      await trial.known(page);
      await only(page, [agent]);
      const fate: Fate = {};
      await fated(page, fate);
      let isAway = false;
      await page.route("**/health", (route) => (isAway ? route.abort() : route.continue()));
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      let answer = () => {};
      fate.until = new Promise((resolve) => (answer = resolve));
      isAway = true;
      await expect(page.getByText("Blueprint is away. What you see is from before")).toBeVisible({ timeout: 25_000 });
      const silent = await watches(page, true, "What you see is from before");
      isAway = false;
      await expect(page.getByText("Blueprint is away.")).toHaveCount(0, { timeout: 15_000 });
      await page.waitForTimeout(3000);
      expect(await silent()).toEqual([]);
      await expect(page.getByText("Blueprint doesn’t answer everything right now.")).toBeVisible();
      // Nothing else changed, so it is over with the answers.
      answer();
      await expect(before(page)).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator(".trouble")).toHaveCount(0);
    });

    test("a look that is only slow isn't told as a failure, also when a project was added", async ({ page }, { testId }) => {
      test.setTimeout(60_000);
      const [a, b] = [await trial.project(`now-slow-a-${testId}`), await trial.project(`now-slow-b-${testId}`)];
      const seen = [a];
      await trial.known(page);
      await only(page, seen);
      const fate: Fate = {};
      await fated(page, fate);
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      const told = await watches(page, false, "answer everything");
      fate.after = 5000;
      seen.push(b);
      const begins = page.waitForRequest((one) => one.url().endsWith("/ask") && one.postDataJSON().project === b.project);
      await b.sends("one", plan());
      await begins;
      await expect(before(page)).toHaveCount(0);
      await expect(show(page)).toBeVisible({ timeout: 30_000 });
      expect(await told()).toEqual([]);
      await expect(page.locator(".trouble")).toHaveCount(0);
    });
  });
}
