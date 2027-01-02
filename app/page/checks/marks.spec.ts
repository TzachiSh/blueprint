// What a row of the whole plan says about the owner's choice is true, also when they press in another tab, on an older or a
// newer plan. Each check asks for all that is visible in the row, so nothing beside it can say something else.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, card, comesLate, letters as setLetters, next, plan, showSent, Trial, TURNS, whole, inShort } from "./trial.ts";

const trial = new Trial();
const [ABOUT, OWN, DATE, SIZE] = ["How the list is sorted", "By name", "By date", "By size"];
const LONG = `By what somebody did last, ${"and by the day on which they did it, ".repeat(8)}and then by name`;
const ways = (...all: string[]) => all.map((says) => ({ says, means: `The list goes ${says.toLowerCase()}`, ...inShort(says) }));
type Ask = { id: string; do: string; args: Record<string, unknown> };

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`marks-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));

    const decision = (decided: string, others: string[] = [], more: object = {}) => ({
      "decisions/sort": { about: ABOUT, decided, ...inShort(decided), why: "It is short", weight: "large", settles: ["delete-user/ask"], ...(others.length > 0 && { instead: ways(...others) }), ...more },
    });
    /** The agent writes the decision anew. What the owner said on it stays open unless `closes`. */
    const writes = async (id: string, set: object, closes = false) => {
      const { rev, lines } = await agent.read(id);
      const { rev: now } = await agent.run({ do: "write", plan: id, args: { rev, set } });
      const open = lines.filter((line: { closed: boolean }) => !line.closed);
      if (open.length > 0 && !closes) return;
      await agent.run({ do: "send", plan: id, args: { rev: now, handled: open.map(({ n }: { n: number }) => ({ n, did: "not", how: "It is written otherwise" })) } });
    };
    const row = (page: Page) => page.locator('.pop .to-page[data-to="decisions/sort"]').filter({ visible: true });
    /** All that somebody sees in the row, and nothing else. */
    const says = (page: Page, ...all: string[]) => expect(row(page)).toHaveText((all[0] === "Replaced" ? ["Replaced", ABOUT, ...all.slice(1)] : [ABOUT, ...all]).join(" "), { useInnerText: true, timeout: 15_000 });
    /** It stays like that: whatever else comes changes nothing in it. */
    const keeps = async (page: Page, ...all: string[]) => {
      await says(page, ...all);
      await page.waitForTimeout(700);
      await says(page, ...all);
    };
    /** The whole plan opens over the screen where they approve. */
    const opens = async (page: Page, at: string) => {
      await page.goto(`${at}/plan`);
      // While the agent writes there is no Approve, and the whole plan opens all the same.
      await page.locator("#page:has(.bar) .plan-head").getByRole("button", { name: "Whole plan" }).click();
      await expect(row(page)).toBeVisible();
    };
    /** They close it, and ask for the new plan. */
    const opensNew = async (page: Page) => {
      await page.getByRole("button", { name: "Close" }).click();
      await showSent(page);
      await whole(page).click();
      await expect(row(page)).toBeVisible();
    };
    const [NOT_SAVED_ROW, GOES_ROW] = ["Not saved", "Sending"];
    /** Another tab of the same browser, on the decision as it is now. */
    const tab = async (page: Page, at: string) => {
      const other = await page.context().newPage();
      await trial.known(other);
      await other.goto(`${at}/decide/sort`);
      await expect(card(other)).toBeVisible();
      return other;
    };
    const way = (page: Page, says: string) => card(page).locator(".way").filter({ has: page.locator("b", { hasText: new RegExp(`^${says}$`) }) });
    const takes = async (page: Page, says: string) => {
      await way(page, says).click();
      await expect(way(page, says)).toHaveAttribute("aria-pressed", "true");
    };
    const isRefused = async (page: Page, says: string) => {
      await way(page, says).click();
      await expect(page.getByRole("alert")).toContainText(`Not saved: “${says}”`);
    };
    /** The row says only that a press isn't saved. The bar says which one. */
    const names = (page: Page, says: string) => expect(page.locator(".bar").getByRole("alert")).toContainText(`Not saved: “${says}” for “${ABOUT}”`);

    for (const weight of ["small", "large"]) {
      test(`they take a way that a ${weight} decision didn't have on this screen`, async ({ page }) => {
        const id = `new-${weight}`;
        const at = await agent.sends(id, { ...plan(), ...decision(OWN, [], { weight }) });
        await opens(page, at);
        await says(page, OWN);
        const { height } = (await row(page).boundingBox())!;
        await writes(id, decision(OWN, [DATE], { weight }));
        await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
        await says(page, OWN);
        const other = await tab(page, at);
        await takes(other, DATE);
        await keeps(page, "You took another way");
        // They press once more there, on a text that the agent wrote anew meanwhile.
        await writes(id, decision(OWN, [DATE, SIZE], { weight }));
        await isRefused(other, OWN);
        await keeps(page, "You took another way", NOT_SAVED_ROW);
        await names(page, OWN);
        expect((await row(page).boundingBox())!.height).toBe(height);
        // The agent wrote their way into the plan. Its old one doesn't come back.
        await writes(id, decision(DATE, [SIZE], { weight }), true);
        await keeps(page, "Changed here", NOT_SAVED_ROW);
        await opensNew(page);
        await expect(row(page)).toContainText(DATE, { useInnerText: true });
      });
    }

    test("the way that they took is gone, and they take a new one", async ({ page }) => {
      const at = await agent.sends("gone", { ...plan(), ...decision(OWN, [DATE]) });
      const old = await tab(page, at);
      await takes(old, DATE);
      await writes("gone", decision(OWN));
      await opens(page, at);
      await expect(row(page)).toContainText(`${DATE} `, { useInnerText: true });
      await expect(row(page).getByText("Your choice", { exact: true })).toBeVisible();
      await writes("gone", decision(OWN, [SIZE]));
      const other = await tab(page, at);
      await takes(other, SIZE);
      await expect(row(page)).toContainText("You took another way", { useInnerText: true, timeout: 15_000 });
      await expect(row(page)).not.toContainText(DATE, { useInnerText: true });
      await expect(row(page).getByText("Your choice", { exact: true })).toBeHidden();
      // In the tab with the old plan they press the agent's own way, and then the one that is gone.
      for (const says of [OWN, DATE]) {
        await isRefused(old, says);
        await expect(row(page)).toContainText("Not saved", { useInnerText: true, timeout: 15_000 });
        await expect(row(page)).toContainText("You took another way", { useInnerText: true });
        await expect(page.locator(".bar").getByRole("alert")).toContainText(`Not saved: “${says}” for “${ABOUT}”`);
      }
    });

    test("a press on the old plan is refused after they took a way of the new one", async ({ page }) => {
      const at = await agent.sends("both", { ...plan(), ...decision(OWN, [DATE, SIZE]) });
      await opens(page, at);
      const old = await tab(page, at);
      await writes("both", decision("By the day", ["By the week"]));
      const other = await tab(page, at);
      await takes(other, "By the week");
      await keeps(page, "You took another way");
      await isRefused(old, SIZE);
      await keeps(page, "You took another way", NOT_SAVED_ROW);
      await names(page, SIZE);
      // They go back to the agent's new way. That isn't the one that stands here.
      await takes(other, "By the day");
      await keeps(page, "Changed here");
    });

    test("a press on a way that the agent took out is told, and isn't called newer", async ({ page }) => {
      const at = await agent.sends("out", { ...plan(), ...decision(OWN, [DATE, SIZE]) });
      const old = await tab(page, at);
      await writes("out", decision(OWN, [SIZE]));
      await opens(page, at);
      await says(page, "Replaced", OWN);
      await isRefused(old, DATE);
      await keeps(page, "Replaced", OWN, NOT_SAVED_ROW);
      await names(page, DATE);
    });

    test("what they didn't look at stands as the agent's choice, until they looked at that text", async ({ page }) => {
      const at = await agent.sends("looked", { ...plan(), ...decision(OWN, [DATE]) });
      const chose = page.getByRole("heading", { name: "Agent decisions" });
      /** Whether the screen where they approve names it, each time that they come there. */
      const isNamed = async (is: boolean) => {
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        await expect(whole(page)).toBeAttached();
        await expect(chose).toHaveCount(1);
        await expect(page.locator('.approval .to-page[data-to="chose/sort"]').getByText("Not reviewed", { exact: true })).toBeVisible({ visible: is });
      };
      const other = await tab(page, at);
      const looks = async () => {
        const { marks } = await agent.read("looked");
        await next(other).click();
        await expect.poll(async () => (await agent.read("looked")).seen.sort?.saw).toBe(marks["decisions/sort"]);
      };
      await isNamed(true);
      await looks();
      await isNamed(false);
      await writes("looked", decision(OWN, [DATE, SIZE]));
      await isNamed(true);
      await other.goto("about:blank");
      await other.goto(`${at}/decide/sort`);
      await looks();
      await isNamed(false);
      // The same when they take a way there, and the agent writes it into the plan.
      await writes("looked", decision(OWN, [DATE, SIZE], { why: "Everybody knows it" }));
      await isNamed(true);
      await other.goto("about:blank");
      await other.goto(`${at}/decide/sort`);
      await takes(other, SIZE);
      await isNamed(false);
      await opens(page, at);
      await says(page, "Replaced", SIZE, "Your choice");
    });

    test("on a page that stays open, the mark of what they looked at doesn't come back, and their choice is the plan's once the agent wrote it", async ({ page }) => {
      const at = await agent.sends("open", { ...plan(), ...decision(OWN, [DATE]) });
      const mark = page.locator('.approval .to-page[data-to="chose/sort"]').getByText("Not reviewed", { exact: true });
      await page.goto(`${at}/plan`);
      await expect(mark).toBeVisible();
      const other = await tab(page, at);
      const { marks } = await agent.read("open");
      await next(other).click();
      await expect.poll(async () => (await agent.read("open")).seen.sort?.saw).toBe(marks["decisions/sort"]);
      await expect(mark).toBeHidden({ timeout: 15_000 });
      await writes("open", decision(OWN, [DATE, SIZE]));
      await expect(page.getByRole("button", { name: "Show the new one" }).filter({ visible: true })).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(700);
      await expect(mark).toBeHidden();
      await page.goto("about:blank");
      await opens(page, at);
      await other.goto("about:blank");
      await other.goto(`${at}/decide/sort`);
      await takes(other, SIZE);
      await expect(row(page).getByText("Your choice", { exact: true })).toBeVisible({ timeout: 15_000 });
      await writes("open", decision(SIZE, [DATE]), true);
      await expect(row(page).getByText("Your choice", { exact: true })).toBeHidden({ timeout: 15_000 });
      await expect(row(page)).toContainText(SIZE, { useInnerText: true });
      await expect(row(page)).not.toContainText(OWN, { useInnerText: true });
    });

    test("a look that is refused is no press that failed", async ({ page }) => {
      const at = await agent.sends("refused", { ...plan(), ...decision(OWN, [DATE]) });
      await opens(page, at);
      const other = await tab(page, at);
      await writes("refused", decision("By the day", [DATE]));
      await says(page, OWN);
      await next(other).click();
      await expect(card(other).getByRole("heading", { level: 2 })).not.toHaveText(OWN);
      await next(other).click();
      await keeps(page, OWN);
      await expect(page.locator(".pop").getByRole("alert")).toHaveCount(0);
    });

    for (const sends of TURNS) test(`a very long way has its room from the start, when ${sends} sends`, async ({ page, context }) => {
      const at = await agent.sends(`long-${TURNS.indexOf(sends)}`, { ...plan(), ...decision(OWN, [LONG]) });
      if (sends === "the pressed tab") await comesLate(page);
      await opens(page, at);
      const other = await tab(page, at);
      if (sends === "the other tab") {
        await comesLate(other);
        await other.reload();
      }
      const height = async () => {
        // Nothing of the row stands outside of it, and nothing in it is cut off.
        expect(await row(page).evaluate((go) => {
          const box = go.getBoundingClientRect();
          return [...go.querySelectorAll("*")].filter((one) => {
            const { left, right, top, bottom } = one.getBoundingClientRect();
            return left < box.left - 1 || right > box.right + 1 || top < box.top - 1 || bottom > box.bottom + 1 || one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflow !== "visible";
          }).length;
        })).toBe(0);
        return (await row(page).boundingBox())!.height;
      };
      const first = await height();
      let answer = Promise.withResolvers<boolean>();
      await context.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        if (ask.do !== "say") return route.continue();
        if (await answer.promise) return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      for (const isSaved of [false, true]) {
        await way(other, LONG).click();
        await says(page, OWN, GOES_ROW);
        expect(await height()).toBe(first);
        answer.resolve(isSaved);
        await keeps(page, ...(isSaved ? [LONG, "Your choice"] : [OWN, NOT_SAVED_ROW]));
        expect(await height()).toBe(first);
        answer = Promise.withResolvers();
      }
      await page.reload();
      await says(page, LONG, "Your choice");
      await height();
    });

    test("in one tab: a way, another one, and back to the agent's own", async ({ page }) => {
      test.setTimeout(180_000);
      for (const ends of ["saved", "late", "lost", "refused"]) {
        const id = `one-${ends}`;
        const at = await agent.sends(id, { ...plan(), ...decision(OWN, [DATE, SIZE]) });
        let stands = [OWN];
        for (const takes of [DATE, SIZE, OWN]) {
          const answer = Promise.withResolvers<void>();
          if (ends !== "saved") await page.route("**/ask", async (route) => {
            const ask: Ask = route.request().postDataJSON();
            if (ask.do !== "say" || !ask.args.choose) return route.continue();
            await answer.promise;
            if (ends === "late") return route.continue();
            if (ends === "refused") return route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
            await route.fetch();
            await route.abort();
          });
          await page.goto(`${at}/decide/sort`);
          // Once it is refused the agent's own way stands there still. Their press on it is one all the same.
          await way(page, takes).click();
          if (ends === "saved") await expect(way(page, takes)).toHaveAttribute("aria-pressed", "true");
          await page.getByRole("link", { name: "To the end" }).click();
          await whole(page).click();
          if (ends !== "saved") await says(page, ...stands, GOES_ROW);
          answer.resolve();
          if (ends !== "refused") stands = takes === OWN ? [OWN] : [takes, "Your choice"];
          await keeps(page, ...stands, ...(ends === "refused" ? [NOT_SAVED_ROW] : []));
          await page.unrouteAll({ behavior: "wait" });
          await page.reload();
          await keeps(page, ...stands, ...(ends === "refused" ? [NOT_SAVED_ROW] : []));
        }
      }
    });

    test("the agent writes their way into the plan while they look at it", async ({ page }) => {
      for (const [id, writesIt, shows] of [["same", DATE, DATE], ["other", "By the day", "Changed here"], ["not", OWN, OWN]] as const) {
        const at = await agent.sends(`in-${id}`, { ...plan(), ...decision(OWN, [DATE]) });
        await page.goto(`${at}/decide/sort`);
        await takes(page, DATE);
        await opens(page, at);
        await keeps(page, DATE, "Your choice");
        await writes(`in-${id}`, decision(writesIt, [SIZE]), true);
        await keeps(page, shows);
      }
    });

    // The same on the screen of the decision itself. still.ts looks at each frame that nothing moves.
    const STAYS = "It stays as the agent decided.";
    const THIS = "You take this one. The agent writes the plan for it.";
    const ANOTHER = "You took another way. The agent writes the plan for it.";
    const CHANGED = "The agent changed this.";
    const NOT_SAVED = "Your last press here isn’t saved.";
    const button = (page: Page, says: string) => card(page).locator(".way").filter({ has: page.getByText(says, { exact: true }) });
    /** All that is said under the ways, and the one that is marked there. */
    const status = async (page: Page, marked: string | undefined, ...says: string[]) => {
      await expect(card(page).getByRole("status")).toHaveText(says.join(" "), { useInnerText: true, timeout: 15_000 });
      await expect(card(page).locator('.way[aria-pressed="true"] b')).toHaveText(marked === undefined ? [] : [marked]);
    };
    type Ends = "saved" | "late" | "lost" | "away" | "refused";
    /** One press while `was` stands, and what becomes of it. */
    const press = async (page: Page, says: string, ends: Ends, was: [string | undefined, string], then = says === OWN ? STAYS : THIS) => {
      const answer = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        const ask: Ask = route.request().postDataJSON();
        if (ask.do !== "say") return route.continue();
        if (ends !== "saved") await answer.promise;
        if (ends === "saved" || ends === "late") return route.continue();
        if (ends === "refused") return route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
        if (ends === "lost") await route.fetch();
        await route.abort();
      });
      await button(page, says).click();
      if (ends !== "saved") await status(page, ...was, "What you press is on its way.");
      answer.resolve();
      if (ends === "away" || ends === "refused") await status(page, ...was, NOT_SAVED);
      else await status(page, says, then);
      await page.waitForTimeout(300);
      await page.unrouteAll({ behavior: "wait" });
    };

    for (const letters of [60, 300]) {
      const long = (start: string) => `${start} ${"and what else somebody did there ".repeat(10)}`.slice(0, letters - 1) + ".";
      const [first, second, third] = [long("By the day"), long("By the week"), long("By the month")];

      // The text of the page may be larger too: what fits on two lines then is another matter.
      for (const font of [100, 150, 200]) {
        test(`on the decision with ways of ${letters} letters and a font of ${font} %: whatever becomes of a press, nothing moves`, async ({ page }) => {
          test.setTimeout(90_000);
          const id = `card-${letters}-${font}`;
          const at = await agent.sends(id, { ...plan(), ...decision(OWN, [first, second]) });
          await page.goto(`${at}/decide/sort`);
          await status(page, OWN, STAYS);
          // The letters follow what is set in the browser: those that are read, and those in the bar.
          const sizes = () => Promise.all([button(page, OWN), next(page)].map((one) => one.evaluate((it) => parseFloat(getComputedStyle(it).fontSize))));
          const [read, bar] = await sizes();
          if (font !== 100) {
            await setLetters(page, font);
            await page.goto(`${at}/decide/sort`);
            await status(page, OWN, STAYS);
            // Not the whole of it: in the same window larger letters have less room, so the page takes the scale of a narrower one.
            const [readNow, barNow] = await sizes();
            expect(readNow).toBeGreaterThan(read * (1 + (font - 100) / 200));
            expect(barNow).toBeGreaterThan(bar);
          }
          for (const ends of ["saved", "late", "lost"] as const) {
            await press(page, first, ends, [OWN, STAYS]);
            await press(page, second, ends, [first, THIS]);
            await press(page, OWN, ends, [second, THIS]);
          }
          for (const ends of ["away", "refused"] as const) {
            await press(page, first, ends, [OWN, STAYS]);
            await press(page, second, "saved", [OWN, STAYS]);
            // Another one, and back to the agent's own, while a way of theirs stands.
            for (const says of [first, OWN]) await press(page, says, ends, [second, THIS]);
            await press(page, OWN, "saved", [second, THIS]);
          }
        });
      }

      test(`on the decision with ways of ${letters} letters: one that the agent took out`, async ({ page }) => {
        const id = `card-out-${letters}`;
        const at = await agent.sends(id, { ...plan(), ...decision(OWN, [first, second]) });
        await page.goto(`${at}/decide/sort`);
        await press(page, first, "saved", [OWN, STAYS]);
        await writes(id, decision(OWN, [second]));
        await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
        const out = `You take “${first}”. The agent writes the plan for it.`;
        await status(page, undefined, out);
        for (const ends of ["refused", "away"] as const) await press(page, second, ends, [undefined, out]);
        await press(page, second, "saved", [undefined, out]);
        // The agent wrote since they took one, so going back gives it something to do too.
        await press(page, OWN, "lost", [second, THIS], THIS);
      });

      test(`on the decision with ways of ${letters} letters: a newer one from another tab`, async ({ page }) => {
        const id = `card-new-${letters}`;
        const at = await agent.sends(id, { ...plan(), ...decision(OWN, [first]) });
        await page.goto(`${at}/decide/sort`);
        await status(page, OWN, STAYS);
        await writes(id, decision(OWN, [second, third]));
        const other = await tab(page, at);
        await button(other, third).click();
        await status(page, undefined, ANOTHER);
        await button(page, first).click();
        await status(page, undefined, ANOTHER, NOT_SAVED);
        await button(other, second).click();
        await status(other, second, THIS);
        await status(page, undefined, ANOTHER);
        // The agent writes it in, and its old way doesn't come back.
        await writes(id, decision(second, [first]), true);
        await status(page, undefined, CHANGED);
        await page.waitForTimeout(300);
      });
    }

    test("on the decision: they take the agent's old way back after it wrote theirs in", async ({ page }) => {
      const at = await agent.sends("back", { ...plan(), ...decision(OWN, [DATE, SIZE]) });
      await page.goto(`${at}/decide/sort`);
      await takes(page, DATE);
      const row = await page.context().newPage();
      await trial.known(row);
      await opens(row, at);
      await writes("back", decision(DATE, [OWN]), true);
      const other = await tab(page, at);
      await takes(other, OWN);
      await status(page, OWN, THIS);
      await says(row, OWN, "Your choice");
      await isRefused(page, SIZE);
      await status(page, OWN, THIS, NOT_SAVED);
      await says(row, OWN, "Your choice", NOT_SAVED_ROW);
    });

    for (const [id, when, isTaken, isOut] of [
      ["theirs", "they took a way and the agent wrote another one", true, false],
      ["agents", "the agent wrote it otherwise", false, false],
      ["none", "the agent took it out", false, true],
    ] as const) {
      test(`on the decision: a refused press after ${when}`, async ({ page }) => {
        const at = await agent.sends(`old-${id}`, { ...plan(), ...decision(OWN, [DATE, SIZE]) });
        await page.goto(`${at}/decide/sort`);
        await status(page, OWN, STAYS);
        if (isTaken) await takes(page, DATE);
        if (isOut) {
          const { rev } = await agent.run({ do: "write", plan: `old-${id}`, args: { rev: 1, set: {}, remove: ["decisions/sort"] } });
          await agent.run({ do: "send", plan: `old-${id}`, args: { rev, handled: [] } });
        } else await writes(`old-${id}`, decision("By the day", [OWN]), true);
        await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
        await button(page, SIZE).click();
        await status(page, undefined, CHANGED, NOT_SAVED);
      });
    }
  });
}

// They see what they choose between without moving the page.
test("on a phone the first way of a short question is wholly in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const agent = await trial.project("marks-first-way");
  await trial.known(page);
  await page.goto(`${await agent.sends("short", plan())}/decide/orders`);
  await expect(card(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const first = (await page.locator(".way").first().boundingBox())!;
  const bar = (await page.locator(".bar").boundingBox())!;
  expect(first.y + first.height).toBeLessThanOrEqual(bar.y);
  // The head has the way back and the whole plan, each large enough for a finger.
  const head = page.locator(".plan-head").locator("a, button").filter({ visible: true });
  await expect(head.first()).toHaveAccessibleName(/Plans/);
  await expect(head.last()).toHaveAccessibleName(/Whole plan/);
  for (const one of await head.all()) expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});
