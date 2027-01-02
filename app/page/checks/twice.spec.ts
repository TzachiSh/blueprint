// Fast fingers: a press that comes right after another, and what is left of a press.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, approved, card, comes, letters, next, plan, sure, Trial, undone, inShort } from "./trial.ts";

const trial = new Trial();

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`twice-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));

    test("a double press on Next, and on what leads to another screen, counts once", async ({ browser }) => {
      test.setTimeout(240_000);
      type How = (page: Page, x: number, y: number, nth: number, at: number) => Promise<void>;
      const hows: Record<string, How> = {
        // Playwright counts each click as a first one unless it is told.
        click: async (page, x, y, clickCount) => {
          await page.mouse.move(x, y);
          await page.mouse.down({ clickCount });
          await page.mouse.up({ clickCount });
        },
        // With the time of the finger, so that a slow computer doesn't make two single taps of it.
        tap: async (page, x, y, _nth, at) => {
          const browser = await page.context().newCDPSession(page);
          await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }], timestamp: at });
          await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: at + 0.02 });
        },
        Enter: (page) => page.keyboard.press("Enter"),
        Space: (page) => page.keyboard.press("Space"),
        // A key that is held down: the first time, and then again and again.
        held: async (page, _x, _y, nth) => {
          for (let n = 0; n < (nth === 1 ? 1 : 20); n++) {
            await page.keyboard.down("Enter");
            await page.waitForTimeout(35);
          }
          if (nth === 2) await page.keyboard.up("Enter");
        },
      };
      type State = { stage: string; seen: object; lines: object[] };
      type Case = {
        name: string;
        at: string;
        first?: (page: Page) => Promise<unknown>;
        /** A link isn't pressed with Space. */
        isLink?: true;
        isInWindow?: true;
        /** A second press that comes too late for a double one is one of its own here. */
        isNext?: true;
        after: (page: Page, got: State) => Promise<void>;
      };
      const seen = (got: State) => Object.keys(got.seen).sort();
      const cases: Case[] = [
        { name: "Next", at: "/decide/orders", isNext: true, after: async (page, got) => {
          expect(seen(got)).toEqual(["orders"]);
          await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
        } },
        { name: "Next", at: "/decide/who", first: async (page) => {
          await next(page).click();
          await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("They stay, without the name");
        }, after: async (page, got) => {
          expect(seen(got)).toEqual(["orders", "who"]);
          expect(got.stage).toBe("with the owner");
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Send, and next", at: "/decide/orders", isNext: true, first: async (page) => {
          await page.getByRole("button", { name: /None of these/ }).click();
          await page.getByRole("textbox").fill("Ask me first");
        }, after: async (_, got) => {
          expect(got.lines).toHaveLength(1);
          expect(seen(got)).toEqual(["orders"]);
        } },
        { name: "To the end", at: "/decide/orders", isLink: true, after: async (page, got) => {
          expect([got.stage, seen(got)]).toEqual(["with the owner", []]);
          await expect(approve(page)).toBeEnabled();
        } },
        // The second press meets what is beside the popup, which closes it when it is one of its own.
        { name: "Change", at: "/plan", isNext: true, after: async (page, got) => {
          expect([got.stage, got.lines]).toEqual(["with the owner", []]);
          await expect(page.getByRole("dialog").getByRole("textbox")).toBeVisible();
        } },
        // Two presses on Approve are never the yes, however late the second one is: it is in the window, at another place.
        { name: "Approve", at: "/plan", after: async (page, got) => {
          expect([got.stage, got.lines]).toEqual(["with the owner", []]);
          await expect(approve(page)).toBeEnabled();
        } },
        // The window closes, and a later press is one on what lies there.
        { name: "Approve", at: "/plan", isInWindow: true, isNext: true, first: async (page) => {
          await approve(page).click();
          await expect(sure(page)).toBeVisible();
        }, after: async (page, got) => {
          expect(got.lines).toEqual([]);
          await expect(approved(page)).toBeVisible({ timeout: 20_000 });
        } },
      ];
      const context = await browser.newContext({ viewport, hasTouch: true });
      const gaps = (how: string, isNext?: true) => (how === "Space" || how === "held" ? [150] : how === "Enter" || isNext ? [80, 150, 250] : [80, 250, 450, 700]);
      const all = cases.flatMap((one, n) =>
        Object.entries(hows)
          .filter(([how]) => !one.isLink || how !== "Space")
          .flatMap(([how, press]) => gaps(how, one.isNext).map((gap) => ({ ...one, n, how, press, gap }))),
      );
      const one = async ({ name, at, isLink, isInWindow, first, after, n, how, press, gap }: (typeof all)[number]) => {
        const id = `twice-${n}-${how.toLowerCase()}-${gap}`;
        const page = await context.newPage();
        // The presses that the page keeps as not over yet. Those of an answer that got lost are among them.
        const waits = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start) && JSON.parse(localStorage.getItem(one)!).ended === undefined), `blueprint/press/${agent.project}/${id}/`);
        await trial.known(page);
        await page.goto(`${await agent.sends(id, plan())}${at}`);
        await first?.(page);
        const what = page.locator(isInWindow ? "dialog" : ".bar").getByRole(isLink ? "link" : "button", { name, exact: true });
        // It is there, enabled, and moves no more: a letter in another font would push it away from under the press.
        await page.evaluate(() => document.fonts.ready);
        await what.click({ trial: true });
        if (how !== "click" && how !== "tap") await what.focus();
        const { x, y, width, height } = (await what.boundingBox())!;
        const begun = Date.now() / 1000;
        await press(page, x + width / 2, y + height / 2, 1, begun);
        await page.waitForTimeout(gap);
        await press(page, x + width / 2, y + height / 2, gap > 400 ? 1 : 2, begun + gap / 1000);
        // Longer than the five seconds of an approval.
        await page.waitForTimeout(6500);
        // A slow Blueprint may still be saving the first press.
        await expect.poll(waits, { message: `${name} ${id}`, timeout: 20_000 }).toEqual([]);
        await test.step(`${name} ${id}`, async () => after(page, await agent.read(id)));
        await page.close();
      };
      // A few at a time, so that a slow computer doesn't make the gaps longer.
      const left = [...all];
      await Promise.all(Array.from({ length: 12 }, async () => {
        for (let next = left.shift(); next; next = left.shift()) await one(next);
      }));
      await context.close();
    });

    test("what was sent, answered or thrown away stays in its place until the owner goes on", async ({ page }) => {
      const at = await agent.sends("stays", plan());
      // Two lines of the agent wait for the owner, because it didn't do what they said.
      for (const on of ["contract/delete-user/ask", "contract/delete-user/undo"]) {
        await trial.ask("page", { do: "say", project: agent.project, plan: "stays", args: { on, words: "Otherwise" } });
      }
      const { rev, lines: said } = await agent.read("stays");
      await agent.run({ do: "write", plan: "stays", args: { rev, set: { build: "Another way" } } });
      await agent.run({ do: "send", plan: "stays", args: { rev: rev + 1, handled: said.map(({ n }: { n: number }) => ({ n, did: "not", how: "It can't be so" })) } });
      await page.goto(`${at}/plan`);
      const lines = page.locator("#waits .change");
      await lines.first().getByRole("button", { name: "All right" }).click();
      await undone(page);
      await expect(lines.first().getByRole("button", { name: "All right" })).toHaveAttribute("aria-pressed", "true");
      await lines.last().getByRole("button", { name: "Answer", exact: true }).click();
      await lines.last().getByRole("textbox").fill("Then leave it");
      await lines.last().getByRole("button", { name: "Send", exact: true }).click();
      await expect(lines.last().getByRole("button", { name: "Send", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(lines.last().getByRole("textbox")).toHaveValue("Then leave it");
      expect((await agent.read("stays")).lines.filter((line: { by: string; closed: boolean }) => line.by === "agent" && !line.closed)).toEqual([]);

      // A draft that they threw away can come back, and isn't there any more once they went on.
      const line = page.locator(".pop > .page").filter({ visible: true });
      const field = line.getByRole("textbox", { name: "Question or change" });
      const place = `${at}/plan/whole/${encodeURIComponent("contract/delete-user/ask")}`;
      await page.goto(place);
      await line.getByRole("button", { name: /^Change/ }).click();
      await field.fill("First");
      const typed = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)).length, `blueprint/typed/${agent.project}/stays/`);
      await line.getByRole("button", { name: "Discard" }).click();
      expect(await typed()).toBe(0);
      await line.getByRole("button", { name: "Undo discard" }).click();
      expect(await typed()).toBe(1);
      // Whoever types an address has let go of what they pressed.
      await page.keyboard.press("Shift");
      await page.goto(`${at}/decide/orders`);
      await expect(card(page)).toBeVisible();
      await page.goto(place);
      await line.getByRole("button", { name: /^Change/ }).click();
      await expect(field).toHaveValue("First");
      await expect(page.locator("#waits")).toHaveCount(0);
      await line.getByRole("button", { name: "Discard" }).click();
      await page.reload();
      await expect(line).toBeVisible();
      await expect(field).toHaveCount(0);
      // What they typed on a decision keeps them from approving, and the bar leads to it once the agent has nothing to do.
      const { rev: last, lines: all } = await agent.read("stays");
      const open = all.filter((line: { by: string; closed: boolean }) => line.by === "owner" && !line.closed);
      await agent.run({ do: "send", plan: "stays", args: { rev: last, handled: open.map(({ n }: { n: number }) => ({ n, did: "done", how: "It stays" })) } });
      await page.goto(`${at}/decide/orders`);
      await page.reload();
      await page.getByRole("button", { name: /None of these/ }).click();
      await page.getByRole("textbox").fill("On the decision");
      await page.goto(`${at}/plan`);
      await expect(approve(page)).toBeDisabled();
      await comes(page);
      await page.locator(".act .jump button").click();
      // The field opens with its button at the bottom, never by itself: it would stand where a row was.
      await expect(line.getByRole("textbox")).toHaveCount(0);
      await expect(line.getByRole("heading", { name: "Not sent" })).toBeVisible();
      await line.getByRole("button", { name: /^Change/ }).click();
      await expect(line.getByRole("textbox")).toHaveValue("On the decision");
    });

    test("a choice stays, whenever Next is pressed after it, and the agent's own way takes it back", async ({ page }) => {
      const at = await agent.sends("choice", plan());
      const open = async () => (await agent.read("choice")).lines.filter((line: { closed: boolean }) => !line.closed).map((line: { words: string }) => line.words);
      // The choice comes to Blueprint long after Next.
      const chosen = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do === "say" && ask.args.choose) await chosen.promise;
        await route.continue();
      });
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /They are deleted too/ }).click();
      await next(page).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      expect(await open()).toEqual([]);
      chosen.resolve();
      await expect.poll(open).toEqual(["They are deleted too"]);

      // And the other way round: Next comes to Blueprint after the choice is saved, and leaves it.
      await page.goBack();
      const [own, other] = [/They stay, without the name/, /They are deleted too/].map((name) => page.getByRole("button", { name }));
      await expect(other!).toHaveAttribute("aria-pressed", "true");
      await next(page).click();
      expect(await open()).toEqual(["They are deleted too"]);
      await page.goto(`${at}/decide/orders`);
      await expect(page.getByText("You take this one")).toBeVisible();
      await own!.click();
      await expect(own!).toHaveAttribute("aria-pressed", "true");
      await expect.poll(open).toEqual([]);
    });
  });
}

// Where the bar would cover much of what is seen it keeps its place too. A press that comes well after the first one counts for itself,
// so nothing else may stand there: neither a way of the next question nor what sends.
for (const [width, height, percent] of [[844, 390, 100], [1280, 460, 100], [1440, 900, 200]] as const) {
  test.describe(`${width}x${height} with letters of ${percent} %`, () => {
    test.use({ viewport: { width, height } });

    test("Next again and again at the same place goes on, and chooses nothing", async ({ page }) => {
      const agent = await trial.project(`twice-low-${width}`);
      const names = ["one", "two", "three", "four"];
      const ways = (name: string) => ["first", "second", "third"].map((way) => ({ says: `The ${way} way of ${name}`, ...inShort(`The ${way} way of ${name}`), means: "It is told in a sentence that needs more than one line on a narrow screen, as most of them do" }));
      const questions = names.map((name) => [`decisions/${name}`, { about: `Question ${name}`, decided: `The own way of ${name}`, ...inShort(`The own way of ${name}`), why: "It is short", weight: "large", settles: ["delete-user/ask"], instead: ways(name) }]);
      const { "decisions/orders": _, "decisions/who": __, ...others } = plan() as Record<string, object>;
      const at = await agent.sends("low", { ...others, ...Object.fromEntries(questions) });
      await trial.known(page);
      if (percent !== 100) await letters(page, percent);
      await page.goto(`${at}/decide/one`);
      const question = card(page).getByRole("heading", { level: 2 }).first();
      await expect(page.locator(".one > .about")).toContainText("Question one");
      await page.evaluate(() => document.fonts.ready);
      await next(page).click({ trial: true });
      const { x, y, width: wide, height: high } = (await next(page).boundingBox())!;
      for (const name of names.slice(1)) {
        await page.mouse.click(x + wide / 2, y + high / 2);
        await page.waitForTimeout(700);
        await expect(page.locator(".one > .about")).toContainText(`Question ${name}`);
      }
      await expect(question).toHaveText("The own way of four");
      // What a slow computer still saves counts too, also a line that nobody wanted.
      const waits = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start) && JSON.parse(localStorage.getItem(one)!).ended === undefined), `blueprint/press/${agent.project}/low/`);
      await expect.poll(waits, { timeout: 20_000 }).toEqual([]);
      const { seen, lines } = await agent.read("low");
      expect(lines).toEqual([]);
      expect(Object.keys(seen).sort()).toEqual(["one", "three", "two"]);
    });
  });
}
