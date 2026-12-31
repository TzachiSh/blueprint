// They press, and leave the plan or close the page before all of it is saved. A browser sends only six asks at a time, and what still
// waits in it is gone with the page. So whatever they pressed is saved, or told as not saved, and no yes goes ahead of the rest.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approves, comes, example, Trial } from "./trial.ts";

const trial = new Trial();
const LINES = [1, 2, 3, 4, 5];
const step = Object.keys(example()).find((key) => key.startsWith("steps/"))!.slice(6);
const line = (says: string) => ({ says, step, check: { does: "Open the list", gives: "It is there" } });
const things = { "things/orders": { name: "Orders", label: "entity", about: "What a user bought", state: "there", uses: [] } };
/** No longer than the whole check has. How long the store takes to save something says nothing about the page. */
const SAVED = { timeout: 0 };

let agent: Agent;
test.beforeEach(async ({ context }, { testId }) => {
  test.setTimeout(120_000);
  agent = await trial.project(`leaves-${testId}`);
  context.setDefaultTimeout(20_000);
});
const at = (plan: string) => `${trial.page}/#/${agent.project}/${plan}/plan`;
async function opens(page: Page, plan: string): Promise<void> {
  await trial.known(page);
  await page.goto(at(plan));
  await expect(page.locator(".approval")).toBeVisible();
  await comes(page);
}
/** Five lines were approved and are gone now, so each has its Restore. */
async function changed(plan: string): Promise<void> {
  const old = LINES.map((n) => [`contract/orders/l${n}`, line(`Old ${n}`)]);
  await agent.sends(plan, { ...example(), ...things, ...Object.fromEntries(old), "contract/orders/stays": line("Stays") });
  await trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } });
  const was = LINES.map((n) => ({ line: `orders/l${n}`, name: `Name ${n}`, why: `Reason ${n}` }));
  const { rev } = await agent.read(plan);
  const wrote = await agent.run({ do: "write", plan, args: { rev, remove: LINES.map((n) => `contract/orders/l${n}`), set: { short: { gets: "A better list", lost: [], was } } } });
  await agent.run({ do: "send", plan, args: { rev: wrote.rev } });
}
const card = (page: Page, n: number) => page.locator(".change .one").filter({ hasText: new RegExp(`Old ${n}(?!\\d)`) });
const restore = (page: Page, n: number) => card(page, n).getByRole("button", { name: "Restore", exact: true }).click();
/** The places where the owner said something, in the order in which Blueprint got it. */
const said = async (plan: string): Promise<string[]> => (await agent.read(plan)).lines.filter(({ by }: { by: string }) => by === "owner").map(({ on }: { on: string }) => on);
const back = LINES.map((n) => `contract/orders/l${n}`);
const plans = (page: Page) => page.evaluate(() => void (location.hash = "#/"));
const closes = (page: Page) => page.close({ runBeforeUnload: true });
const lost = (page: Page) => page.locator(".act .to-lost").filter({ visible: true });
const box = (page: Page) => page.getByRole("checkbox", { name: /the switch at the mail service/ });
const isSetUp = async (plan: string) => Object.keys((await agent.read(plan)).ready).length === 1;
/** Six asks that wait for news take all places of the browser. What the page asks after them waits in the browser. */
const takesAll = (page: Page) =>
  page.evaluate(async (project) => {
    const headers = { "content-type": "application/json", authorization: `Bearer ${JSON.parse(localStorage.getItem("blueprint/key")!)}` };
    const asks = (args: object) => fetch("/ask", { method: "POST", headers, body: JSON.stringify({ do: "todo", project, args, id: crypto.randomUUID(), v: "0.9" }) });
    const { mark } = await (await asks({})).json();
    for (let n = 0; n < 6; n++) void asks({ wait: 60, mark });
  }, agent.project);
/** They write to the agent in the window of Change. */
async function writes(page: Page, words: string): Promise<void> {
  await page.locator(".act").getByRole("button", { name: "Change", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Question or change" }).fill(words);
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
}

test("whoever leaves for the list of many projects and closes it right then has said all of it", async ({ context }) => {
  test.setTimeout(240_000);
  for (let n = 0; n < 80; n += 8) await Promise.all(Array.from({ length: 8 }, (_, one) => trial.project(`${agent.project}-${n + one}`)));
  for (const wait of [60, 250, 60, 250, 60, 250]) {
    const plan = `p${Math.random().toString(36).slice(2, 8)}`;
    await changed(plan);
    const tab = await context.newPage();
    await opens(tab, plan);
    for (const n of LINES) await restore(tab, n);
    const asks: string[] = [];
    // Of the plan, a look may still be under way. Only the list asks for all projects, and for what waits.
    tab.on("request", (one) => {
      const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
      if (ask?.do === "say" || ask?.do === "todo" || (ask?.do === "list" && !ask.project)) asks.push(ask.do);
    });
    await plans(tab);
    await tab.waitForTimeout(wait);
    expect(asks.slice(0, 5)).toEqual(LINES.map(() => "say"));
    await closes(tab);
    const next = await context.newPage();
    await opens(next, plan);
    await expect(next.getByRole("button", { name: "Restore requested" })).toHaveCount(5);
    await expect(lost(next)).toHaveCount(0);
    expect((await said(plan)).toSorted(), `closed after ${wait} ms`).toEqual(back);
    await next.close();
  }
});

test("a press that still waits in the browser is saved when they close the plan", async ({ context }) => {
  for (const plan of ["ticks", "writes"]) {
    await agent.sends(plan, example());
    const tab = await context.newPage();
    await opens(tab, plan);
    await takesAll(tab);
    if (plan === "ticks") await box(tab).click();
    else await writes(tab, "What about the bills?");
    await tab.waitForTimeout(300);
    expect([await isSetUp(plan), await said(plan)]).toEqual([false, []]);
    await closes(tab);
    if (plan === "ticks") await expect.poll(() => isSetUp(plan), SAVED).toBe(true);
    else await expect.poll(() => said(plan), SAVED).toHaveLength(1);
    const next = await context.newPage();
    await opens(next, plan);
    await expect(lost(next)).toHaveCount(0);
    await next.close();
  }
});

test("a press that goes out twice at the same moment counts once, and only its first answer is told", async ({ page }) => {
  // The page is hidden right as the press goes out, and stays: so the same press is under way twice.
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (to, more) => {
      if (typeof more?.body === "string" && JSON.parse(more.body).do === "say" && !more.keepalive) {
        setTimeout(() => {
          Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
          Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
        });
      }
      return real(to, more);
    };
  });
  for (const second of ["saved", "refused", "away"]) for (const round of [1, 2, 3]) {
    const plan = `${second}-${round}`;
    await agent.sends(plan, example());
    const ids: string[] = [];
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route("**/ask", async (route) => {
      const ask = route.request().postDataJSON();
      if (ask.do !== "say") return route.continue();
      ids.push(ask.id);
      if (ids.length === 1 || second === "saved") return route.continue();
      if (second === "away") return route.abort();
      await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
    });
    await opens(page, plan);
    await writes(page, "What about the bills?");
    await expect.poll(() => said(plan), SAVED).toHaveLength(1);
    expect(ids, plan).toHaveLength(2);
    expect(new Set(ids).size, plan).toBe(1);
    await expect(page.locator(".bar")).toContainText("Waiting for agent");
    await expect(lost(page)).toHaveCount(0);
    expect(await said(plan), plan).toHaveLength(1);
  }
});

test("no yes goes ahead of a press that is slow or fails, whether they leave the plan or close it", async ({ context }) => {
  for (const how of ["leaves, slow", "leaves, fails", "closes, slow", "closes, fails"]) {
    const plan = how.replace(", ", "-");
    await agent.sends(plan, example());
    const tab = await context.newPage();
    const order: string[] = [];
    await context.unrouteAll({ behavior: "ignoreErrors" });
    await context.route("**/ask", async (route) => {
      const ask = route.request().postDataJSON();
      if (!["say", "approve"].includes(ask.do) || (ask.do === "say" && ask.args.seen)) return route.continue();
      order.push(ask.do);
      if (ask.do === "say") {
        if (how.endsWith("fails")) return route.abort();
        await new Promise((done) => setTimeout(done, 2500));
      }
      await route.continue().catch(() => {});
      order.push(`${ask.do} went on`);
    });
    await opens(tab, plan);
    await approves(tab);
    await box(tab).click();
    await expect.poll(() => order).toContain("say");
    await (how.startsWith("leaves") ? plans(tab) : closes(tab));
    if (how === "leaves, slow") {
      await expect.poll(async () => (await agent.read(plan)).stage, SAVED).toBe("approved");
      expect(order.indexOf("approve"), how).toBeGreaterThan(order.indexOf("say went on"));
      expect(await isSetUp(plan), how).toBe(true);
    } else {
      // The yes stays behind. It isn't given, and they are told.
      await new Promise((done) => setTimeout(done, 6000));
      expect(order, how).not.toContain("approve");
      expect((await agent.read(plan)).stage, how).toBe("with the owner");
      await context.unrouteAll({ behavior: "ignoreErrors" });
      const next = how.startsWith("leaves") ? tab : await context.newPage();
      await opens(next, plan);
      await expect(next.locator(".bar"), how).toContainText(/not approved|nothing is approved/i);
      await next.close();
    }
    if (!tab.isClosed()) await tab.close();
  }
});

test("of two presses on one place the second waits for the first when they leave, and counts", async ({ page }) => {
  const ways = ["First", "Second", "Third"].map((name) => ({ says: `${name} way`, name: `${name} way`, means: "Longer", good: "Freer", bad: "Slower" }));
  const decision = { about: "How it is sorted", decided: "By name", name: "By name", why: "The shortest", instead: ways, weight: "small", settles: ["orders/list"] };
  await agent.sends("ways", { ...example(), ...things, "contract/orders/list": line("A list"), "decisions/d1": decision });
  const order: string[] = [];
  await page.route("**/ask", async (route) => {
    const ask = route.request().postDataJSON();
    if (ask.do !== "say" || !ask.args.choose) return route.continue();
    order.push(ask.args.choose);
    // The first is the slow one.
    if (order.length === 1) await new Promise((done) => setTimeout(done, 2000));
    const response = await route.fetch();
    order.push("saved");
    await route.fulfill({ response });
  });
  await opens(page, "ways");
  await page.goto(`${at("ways")}/${encodeURIComponent("chose/d1")}`);
  const use = page.getByRole("dialog").getByRole("button", { name: "Use this instead" }).filter({ visible: true });
  await use.first().click();
  await use.last().click();
  await plans(page);
  await expect.poll(() => order, { timeout: 15_000 }).toEqual(["First way", "saved", "Third way", "saved"]);
  const chosen = (await agent.read("ways")).lines.filter(({ chosen, closed }: { chosen?: boolean; closed: boolean }) => chosen && !closed);
  expect(chosen.map(({ words }: { words: string }) => words)).toEqual(["Third way"]);
});

test("a box under Setup shows a press at once, and the next one takes it back while the first is still being saved", async ({ page }) => {
  for (const end of ["saved", "refused"]) {
    await agent.sends(end, example());
    const asks: boolean[] = [];
    const goes = Promise.withResolvers<void>();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route("**/ask", async (route) => {
      const ask = route.request().postDataJSON();
      if (ask.do !== "say" || ask.args.ready === undefined) return route.continue();
      asks.push(ask.args.ready);
      await goes.promise;
      if (end === "saved") return route.continue();
      await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
    });
    await opens(page, end);
    await box(page).click();
    await expect(box(page)).toBeChecked({ timeout: 1000 });
    if (end === "saved") {
      await box(page).click();
      await expect(box(page)).not.toBeChecked({ timeout: 1000 });
    }
    goes.resolve();
    await expect(page.locator("input[aria-busy=true]")).toHaveCount(0, { timeout: 15_000 });
    await expect(box(page)).not.toBeChecked();
    await expect(lost(page)).toHaveCount(end === "saved" ? 0 : 1);
    expect(asks).toEqual(end === "saved" ? [true, false] : [true]);
    expect(await isSetUp(end)).toBe(false);
  }
});

test("what they took back before they left never goes out", async ({ context }) => {
  for (const how of ["leaves", "leaves and closes", "closes"]) {
    const plan = how.replaceAll(" ", "-");
    await changed(plan);
    const tab = await context.newPage();
    await opens(tab, plan);
    for (const n of [1, 2, 3]) await restore(tab, n);
    await card(tab, 2).getByRole("button", { name: /^Undo/ }).click();
    if (how !== "closes") await plans(tab);
    if (how === "leaves and closes") await tab.waitForTimeout(60);
    if (how !== "leaves") await closes(tab);
    await expect.poll(async () => (await said(plan)).toSorted(), { message: how, ...SAVED }).toEqual(["contract/orders/l1", "contract/orders/l3"]);
    // Longer than the five seconds of the Undo.
    await new Promise((done) => setTimeout(done, 6000));
    expect((await said(plan)).toSorted(), how).toEqual(["contract/orders/l1", "contract/orders/l3"]);
    if (!tab.isClosed()) await tab.close();
  }
});

test("a text too long for a page that closes isn’t lost: it goes out when they come back, or is told as not saved", async ({ context }) => {
  // What still goes out as a page closes has room for 64 KB together.
  const text = `${"All the bills of last year, one by one. ".repeat(2000)}The end.`;
  await agent.sends("long", example());
  const tab = await context.newPage();
  await opens(tab, "long");
  await takesAll(tab);
  await box(tab).click();
  await writes(tab, text);
  await tab.waitForTimeout(300);
  await closes(tab);
  await expect.poll(() => isSetUp("long"), SAVED).toBe(true);
  const got = async () => (await agent.read("long")).lines.map(({ words }: { words: string }) => words);
  expect(await got()).toEqual([]);
  const next = await context.newPage();
  await opens(next, "long");
  // Whether the page still heard that it didn't go out is up to the browser.
  await expect.poll(async () => (await got()).length + (await lost(next).count()), SAVED).toBeGreaterThan(0);
  if ((await got()).length === 0) {
    await lost(next).getByRole("button").click();
    // The buttons stand below the whole text, so they scroll there.
    const more = next.getByRole("dialog").getByRole("button", { name: "Try again" });
    await next.getByRole("dialog").getByRole("listitem").hover({ position: { x: 20, y: 20 } });
    await next.mouse.wheel(0, 1_000_000);
    await expect(more).toBeInViewport();
    await more.click();
  }
  await expect.poll(async () => (await got()).map((one: string) => one === text), SAVED).toEqual([true]);
});
