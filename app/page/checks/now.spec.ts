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
type Ask = { id: string; do: string; project?: string; args?: { done?: true; page_token?: string } };
/** One ask is for all projects, so what a project gets is its part of that answer. */
type Line = { project: string; plan: string; stage?: string; waits?: { for: string } };
type List = { projects: Record<string, string[] | { why: object }>; result: Line[] };
const isList = (ask: Ask) => ask.do === "list" && !ask.project;
/** The page got a list in which this project has that. */
const lists = (page: Page, agent: Agent, has: (mine: Line[]) => boolean) =>
  page.waitForResponse(async (one) => {
    if (!one.url().endsWith("/ask") || !isList(one.request().postDataJSON())) return false;
    const got: List = await one.json();
    return has(got.result.filter(({ project }) => project === agent.project));
  });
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
        if (!isList(ask)) return route.continue();
        // Those of now: an answer from before a project came isn't told as one from after.
        const mine = agents.map((one) => one.project);
        const response = await route.fetch();
        const got = await response.json();
        if (got.projects) got.projects = Object.fromEntries(Object.entries(got.projects).filter(([project]) => mine.includes(project)));
        got.result = got.result?.filter(({ project }: Line) => mine.includes(project));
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
      const knows = lists(page, a, (mine) => mine.some((one) => one.stage === "with the owner" && one.waits));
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
    const told = (page: Page, agents: Agent[], change: (got: List, ask: Ask) => object | "lost") =>
      page.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        if (!isList(ask)) return route.fallback();
        // The token of a later page is made up here, and Blueprint refuses one that it didn't give.
        const { page_token, ...args } = ask.args ?? {};
        const response = await route.fetch(page_token ? { postData: { ...ask, args } } : {});
        const got: List = await response.json();
        const mine = agents.map((one) => one.project);
        got.projects = Object.fromEntries(Object.entries(got.projects ?? {}).filter(([project]) => mine.includes(project)));
        got.result = got.result?.filter(({ project }) => mine.includes(project));
        const json = change(got, ask);
        return json === "lost" ? route.abort() : route.fulfill({ response, json });
      });

    for (const [what, less] of Object.entries({ "a key that may only read": { can: ["read"] }, "a plan that can't be read": { more: "broken" } })) {
      test(`it doesn't say that nothing waits when it can't know: ${what}`, async ({ page }, { testId }) => {
        const agent = await trial.project(`now-less-${testId}`);
        await trial.known(page);
        await agent.sends("one", plan());
        let isTold = false;
        await told(page, [agent], (got, ask) => {
          const mine = got.result.map(({ waits, ...one }) => (isTold && waits ? { ...one, waits } : one));
          const more = "more" in less && !ask.args?.done ? [{ project: agent.project, plan: less.more, unreadable: true }] : [];
          return { ...got, ...("can" in less && got.projects && { projects: { [agent.project]: less.can } }), result: [...mine, ...more] };
        });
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
        const ask: Ask = route.request().postDataJSON();
        if (!isAway || !isList(ask)) return route.fallback();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away, or busy", instead: "ask again" } } });
      });
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      isAway = true;
      // The project comes together with its plan, so there is one change and not two.
      await second.sends("one", plan());
      seen.push(second);
      await page.evaluate(() => dispatchEvent(new Event("online")));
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
        let isWrong = false;
        await told(page, [agent], (got) => {
          if (!isWrong) return got;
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

    /** What becomes of the asks for the list from now on, and after how long. `begins`: one of them came. */
    type Fate = { fails?: "busy" | "refused" | "lost" | "never" | undefined; only?: (ask: Ask) => boolean; after?: number; until?: Promise<void>; begins?: () => void };
    const WHY = { busy: { code: "store_busy", field: "store", says: "it is away, or busy", instead: "ask again" }, refused: { code: "key_unknown", field: "connection", says: "nobody knows this key", instead: "-" } };
    const fated = async (page: Page, fate: Fate) => {
      await page.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        const { fails, only, after = 0, until } = fate;
        if (!isList(ask) || !(only?.(ask) ?? true)) return route.fallback();
        fate.begins?.();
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
          const isIt = (ask: Ask) => isList(ask) && (which?.(ask) ?? true);
          if (fails === "lost") await page.waitForEvent("requestfailed", { predicate: (one) => one.url().endsWith("/ask") && isIt(one.postDataJSON()), timeout: 30_000 });
          else {
            await a.sends(`more-${sets.indexOf(set)}-${Date.now()}`, plan());
            await asks(page, isIt);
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

    test("when a later page says so, the list begins again, and a plan that began to wait is there", async ({ page }, { testId }) => {
      const agent = await trial.project(`now-again-${testId}`);
      await agent.sends("waits", { ...plan(), title: "Began to wait" });
      await agent.run({ do: "write", plan: "written", args: { rev: 0, set: { title: "Still written" } } });
      const asks: string[] = [];
      page.on("request", (one) => {
        const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
        if (ask && !ask.args?.done) asks.push([ask.do, ask.args?.page_token].filter(Boolean).join(" "));
      });
      await trial.known(page);
      // Only what the list says of this project. The first page was given before the plan was sent, and the second one after it.
      let isFirst = true;
      await told(page, [agent], (got, ask) => {
        if (ask.args?.done) return got;
        if (ask.args?.page_token) return { v: got.v, id: got.id, ok: true, parts: {}, result: [], waiting: 1, start_again: true };
        if (!isFirst) return got;
        isFirst = false;
        return { ...got, waiting: 0, result: got.result.filter((one: Line) => one.plan !== "waits"), next_page_token: "next" };
      });
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("One plan waits for you");
      await expect(now(page)).toContainText("Began to wait");
      await expect(page.getByText("Still written")).toHaveCount(1);
      expect(asks.slice(0, 3)).toEqual(["list", "list next", "list"]);
      expect(asks.filter((one) => one.startsWith("read")), "no plan is taken for gone").toEqual([]);
    });

    test("one ask that fails is told at once, also while others never answer", async ({ page }, { testId }) => {
      const [a, b] = [await trial.project(`now-one-${testId}`), await trial.project(`now-other-${testId}`)];
      await trial.known(page);
      // The page asks for the open plans and for those that are done by themselves. Here it can ask for more of the done ones.
      await told(page, [a, b], (got, ask) => (ask.args?.done ? { ...got, next_page_token: "more" } : got));
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      await fated(page, { fails: "never", only: (ask) => !!ask.args?.done });
      await fated(page, { fails: "busy", only: (ask) => !ask.args?.done });
      const hangs = page.waitForRequest((one) => one.url().endsWith("/ask") && !!one.postDataJSON().args?.done);
      await page.getByRole("button", { name: "Show more that are done or dropped" }).click();
      await hangs;
      const began = Date.now();
      await a.sends("one", plan());
      // The page gives up on the one that hangs after 12 seconds. This is told before.
      await expect(before(page)).toBeVisible({ timeout: 10_000 - (Date.now() - began) });
      await expect(page.getByText("Blueprint doesn’t answer everything right now.")).toBeVisible();
      expect(Date.now() - began).toBeLessThan(12_000);
      // Nobody waits for what never answers.
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("when only what is done or dropped can't be read, that is told, and the open plans show", async ({ page }, { testId }) => {
      const agent = await trial.project(`now-rest-${testId}`);
      await agent.sends("one", { ...plan(), title: "An open one" });
      await agent.sends("two", { ...plan(), title: "A dropped one" });
      await trial.ask("page", { do: "drop", project: agent.project, plan: "two" });
      await trial.known(page);
      await only(page, [agent]);
      const fate: Fate = { fails: "busy", only: (ask) => !!ask.args?.done };
      await fated(page, fate);
      await page.goto(`${trial.page}/#/`);
      await expect(now(page)).toContainText("An open one");
      await expect(page.getByText("Blueprint doesn’t answer everything right now.")).toBeVisible();
      await expect(page.getByText("A dropped one")).toHaveCount(0);
      // It asks again by itself, and nothing moves without a press.
      fate.fails = undefined;
      await expect(show(page)).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".trouble")).toHaveCount(0);
      await show(page).click();
      await expect(page.getByText("A dropped one")).toBeVisible();
    });

    test("a project that can't be given is marked alone, and news of the others shows", async ({ page }, { testId }) => {
      const [a, b] = [await trial.project(`now-one-${testId}`), await trial.project(`now-other-${testId}`)];
      await trial.known(page);
      await b.sends("before", { ...plan(), title: "From before" });
      let isWrong = false;
      const says = "This project can't be given";
      await told(page, [a, b], (got) => {
        if (!isWrong) return got;
        const projects = got.projects && { ...got.projects, [b.project]: { why: { code: "broke", field: "store", says, instead: "-" } } };
        return { ...got, projects, result: got.result.filter((one) => one.project !== b.project) };
      });
      await page.goto(`${trial.page}/#/`);
      await expect(now(page)).toContainText("From before");
      isWrong = true;
      await a.sends("news", { ...plan(), title: "The news" });
      await expect(show(page)).toBeVisible({ timeout: 15_000 });
      await show(page).click();
      const card = (one: Agent) => page.locator(".project").filter({ has: page.getByRole("heading", { name: one.project, exact: true }) });
      await expect(card(a)).toContainText("The news");
      await expect(card(a)).not.toContainText(says);
      await expect(card(b)).toContainText(says);
      // Nothing of it from before stands there as if it were new, and it isn't taken for one without plans.
      await expect(card(b)).not.toContainText("From before");
      await expect(card(b)).not.toContainText("No plan yet");
      await expect(now(page)).toContainText("The news");
      await expect(now(page)).toContainText("More may wait that this page can’t tell.");
      await expect(page.locator(".trouble")).toHaveCount(0);
    });

    /** So many lines of a list, that nobody wrote. */
    const made = (project: string, start: string, count: number, stage: string): Line[] =>
      Array.from({ length: count }, (_, n) => ({ project, plan: `${start}${String(n).padStart(3, "0")}`, title: `Line ${n}`, stage, has: "w", agent: false, steps: 1, accepted: 0, bugs: 0 }));
    const inList = (page: Page, one: Agent) => page.locator(".project").filter({ has: page.getByRole("heading", { name: one.project, exact: true }) });

    for (const what of ["there are more", "they can't be read"]) {
      test(`no project is said to have no plan as long as the done ones aren't all known: ${what}`, async ({ page }, { testId }) => {
        const [a, b] = [await trial.project(`now-none-a-${testId}`), await trial.project(`now-none-b-${testId}`)];
        await trial.known(page);
        let isKnown = false;
        await told(page, [a, b], (got, ask) => {
          if (isKnown || !ask.args?.done) return { ...got, result: [] };
          return { ...got, result: made(a.project, "a", 100, "done"), next_page_token: "more" };
        });
        const fate: Fate = { fails: what === "there are more" ? undefined : "busy", only: (ask) => !!ask.args?.done };
        await fated(page, fate);
        await page.goto(`${trial.page}/#/`);
        await expect(inList(page, b)).toContainText("No open plan.");
        await expect(page.getByText("No plan yet")).toHaveCount(0);
        await expect(page.getByText("Get started")).toHaveCount(0);
        // And once it is known that there is none, it is said.
        isKnown = true;
        fate.fails = undefined;
        await page.reload();
        await expect(inList(page, b)).toContainText("No plan yet.");
        await expect(page.getByText("Get started")).toBeVisible();
      });
    }

    test("a plan that is done before the open ones could be read stands with the done ones", async ({ page }, { testId }) => {
      const agent = await trial.project(`now-between-${testId}`);
      await trial.known(page);
      // One done plan is there from the start. The other is open until the first look at the open ones has failed.
      let isDone = false;
      await told(page, [agent], (got, ask) => ({ ...got, result: ask.args?.done ? [...made(agent.project, "a", 1, "done"), ...(isDone ? made(agent.project, "between", 1, "done") : [])] : [] }));
      const fate: Fate = { fails: "busy", only: (ask) => !ask.args?.done };
      await fated(page, fate);
      const refused = page.waitForResponse((one) => one.url().endsWith("/ask") && isList(one.request().postDataJSON()) && !one.request().postDataJSON().args.done);
      await page.goto(`${trial.page}/#/`);
      await refused;
      await draws(page);
      isDone = true;
      fate.fails = undefined;
      await expect(page.locator(`a[href="#/${agent.project}/between000"]`)).toContainText("Done", { timeout: 15_000 });
    });

    test("a plan that isn't open any more holds up nothing, and isn't read", async ({ page }, { testId }) => {
      const [a, b] = [await trial.project(`now-left-a-${testId}`), await trial.project(`now-left-b-${testId}`)];
      await a.sends("ends", { ...plan(), title: "It ends" });
      await trial.known(page);
      await only(page, [a, b]);
      const reads: string[] = [];
      await page.route("**/ask", (route) => {
        const ask: Ask = route.request().postDataJSON();
        // Never answered.
        if (ask.do !== "read") return route.fallback();
        reads.push(ask.do);
      });
      await page.goto(`${trial.page}/#/`);
      await expect(now(page)).toContainText("It ends");
      await trial.ask("page", { do: "drop", project: a.project, plan: "ends" });
      await b.sends("news", { ...plan(), title: "The news" });
      const ends = page.locator(`a[href="#/${a.project}/ends"]`);
      await expect(async () => {
        await show(page).click({ timeout: 1000 });
        await expect(now(page)).toContainText("The news", { timeout: 500 });
        await expect(ends).toContainText("ropped", { timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await expect(page.locator(".trouble")).toHaveCount(0);
      expect(reads).toEqual([]);
    });

    test("more that are done or dropped come alone, and what is open changes only with its own press", async ({ page }, { testId }) => {
      const [a, b] = [await trial.project(`now-more-a-${testId}`), await trial.project(`now-more-b-${testId}`)];
      await a.sends("first", { ...plan(), title: "The first" });
      await trial.known(page);
      let hasNews = false;
      await told(page, [a, b], (got, ask) => {
        if (ask.args?.done) {
          const at = Number(ask.args.page_token ?? 0);
          return { ...got, result: made(b.project, "z", 150, "done").slice(at, at + 100), next_page_token: at ? undefined : "100" };
        }
        const [asks] = made(b.project, "asks", 1, "with the owner");
        return { ...got, result: [...got.result, ...(hasNews && asks ? [{ ...asks, title: "It asks", waits: { for: "answer", count: 1, words: "Why?" } }] : [])] };
      });
      await page.goto(`${trial.page}/#/`);
      await expect(now(page)).toContainText("The first");
      hasNews = true;
      await a.sends("more", { ...plan(), title: "One more" });
      await expect(show(page)).toBeVisible({ timeout: 15_000 });
      const done = page.locator(".project a[href*='/z']");
      await expect(done).toHaveCount(100);
      await page.getByRole("button", { name: "Show more that are done or dropped" }).click();
      await expect(done).toHaveCount(150);
      await draws(page);
      // Where the button was, nothing can be pressed.
      await expect(page.getByText("More that are done or dropped", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Show more that are done or dropped" })).toHaveCount(0);
      await expect(now(page).getByRole("heading")).toHaveText("One plan waits for you");
      await expect(now(page).getByRole("button")).toHaveText("Go through it");
      await expect(page.getByText("It asks")).toHaveCount(0);
      await expect(show(page)).toBeVisible();
      await show(page).click();
      await expect(now(page).getByRole("button")).toHaveText("Answer the agent");
      await expect(done).toHaveCount(150);
    });

    test("the place in the list, the row in focus and more that was loaded stay when news comes, also above", async ({ page }, { testId }) => {
      test.setTimeout(120_000);
      const [a, b] = [await trial.project(`now-place-a-${testId}`), await trial.project(`now-place-b-${testId}`)];
      await a.sends("first", plan());
      await b.sends("mine", { ...plan(), title: "Where I am" });
      // One right above it, and one right below.
      for (const id of ["ends", "over"]) await b.sends(id, { ...plan(), title: "It ends" });
      await trial.known(page);
      const asks: Ask[] = [];
      page.on("request", (one) => void (one.url().endsWith("/ask") && asks.push(one.postDataJSON())));
      // Enough lines that the list is longer than the screen: 60 in the first project, and 240 more that are done, in three pages.
      await told(page, [a, b], (got, ask) => {
        const at = Number(ask.args?.page_token ?? 0);
        const all = Array.from({ length: ask.args?.done ? 240 : 60 }, (_, n) => ({ project: ask.args?.done ? b.project : a.project, plan: `${ask.args?.done ? "z" : "b"}${String(n).padStart(3, "0")}`, title: `Line ${n}`, stage: ask.args?.done ? "done" : "writing" }));
        if (!ask.args?.done) return { ...got, result: [...got.result, ...all] };
        return { ...got, result: all.slice(at, at + 100), next_page_token: at + 100 < all.length ? `${at + 100}` : undefined };
      });
      await page.goto(`${trial.page}/#/`);
      const more = page.getByRole("button", { name: "Show more that are done or dropped" });
      const done = page.locator(".project a[href*='/z']");
      await expect(done).toHaveCount(100);
      await more.click();
      await expect(done).toHaveCount(200);

      const mine = page.locator(`a[href="#/${b.project}/mine"]`);
      const top = () => mine.evaluate((one) => one.getBoundingClientRect().top);
      await mine.evaluate((one) => scrollBy(0, one.getBoundingClientRect().top - 200));
      await mine.focus();
      const was = await top();
      const askedForDone = () => asks.filter((one) => isList(one) && one.args?.done).length;
      const before = askedForDone();

      // Plans come above it, and the one right above it and the one right below it end. Until the press nothing moves.
      for (const id of ["a1", "a2", "a3"]) await a.sends(id, plan());
      for (const id of ["ends", "over"]) await trial.ask("page", { do: "drop", project: b.project, plan: id });
      await expect(show(page)).toBeVisible({ timeout: 15_000 });
      expect(await top()).toBe(was);
      await expect(mine).toBeFocused();
      const card = (one: Agent, id: string) => page.locator(`a[href="#/${one.project}/${id}"]`);
      await expect(async () => {
        // Without Playwright's scrolling before a press.
        if (await show(page).isVisible()) await show(page).evaluate((one: HTMLElement) => one.click());
        await expect(card(a, "a3")).toBeAttached({ timeout: 500 });
        for (const id of ["ends", "over"]) await expect(card(b, id)).toContainText("Done or dropped", { timeout: 500 });
      }).toPass({ timeout: 20_000 });
      expect(Math.abs((await top()) - was), "what they looked at is where it was").toBeLessThan(2);
      await expect(done).toHaveCount(200);
      expect(askedForDone(), "news doesn't load the done ones again").toBe(before);
      await more.evaluate((one: HTMLElement) => one.click());
      await expect(done).toHaveCount(240);
      await expect(more).toHaveCount(0);
      expect(Math.abs((await top()) - was)).toBeLessThan(2);
    });

    test("a list that never comes is told as slow, and within 15 seconds as old", async ({ page }, { testId }) => {
      const agent = await trial.project(`now-hangs-${testId}`);
      await trial.known(page);
      await only(page, [agent]);
      await page.goto(`${trial.page}/#/`);
      await expect(now(page).getByRole("heading")).toHaveText("Nothing waits for you");
      await draws(page);
      const fate: Fate = { fails: "never" };
      await fated(page, fate);
      const begins = page.waitForRequest((one) => one.url().endsWith("/ask") && isList(one.postDataJSON()));
      await agent.sends("one", plan());
      await begins;
      const began = Date.now();
      await expect(page.getByText("Still asking Blueprint. What you see is from")).toBeVisible({ timeout: 8000 });
      await expect(page.locator(".trouble")).toHaveCount(0);
      await expect(page.getByText("Blueprint doesn’t answer everything right now.")).toBeVisible({ timeout: 15_000 - (Date.now() - began) });
      await expect(before(page)).toBeVisible();
      // It asks again by itself, and nobody has to do anything.
      fate.fails = undefined;
      await expect(show(page)).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".trouble")).toHaveCount(0);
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
      // The project comes together with its plan, so there is one change and not two. And only with the first look that is slow.
      await b.sends("one", plan());
      const begins = new Promise<void>((done) => (fate.begins = done));
      fate.after = 5000;
      await draws(page);
      seen.push(b);
      await page.evaluate(() => dispatchEvent(new Event("online")));
      await begins;
      await expect(before(page)).toHaveCount(0);
      await expect(show(page)).toBeVisible({ timeout: 30_000 });
      expect(await told()).toEqual([]);
      await expect(page.locator(".trouble")).toHaveCount(0);
    });
  });
}
