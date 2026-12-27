// Fast fingers: a press that comes right after another, and what stays in its place after a press.
import { expect, type Page, test } from "@playwright/test";
import { type Agent, approve, card, example, next, plan, Trial } from "./trial.ts";

const trial = new Trial();

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`twice-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));

    /** Two lines of the agent wait for the owner, because it didn't do what they said. */
    const asks = async (id: string) => {
      for (const on of ["contract/delete-user/ask", "contract/delete-user/undo"]) {
        await trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on, words: "Otherwise" } });
      }
      const { rev, lines } = await agent.read(id);
      await agent.run({ do: "write", plan: id, args: { rev, set: { build: "Another way" } } });
      const handled = lines.map((line: { n: number }) => ({ n: line.n, did: "not", how: "It can't be so" }));
      await agent.run({ do: "send", plan: id, args: { rev: rev + 1, handled } });
    };
    /** What this browser keeps of what somebody typed and didn't send. */
    const typed = (page: Page, id: string) =>
      page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)).length, `blueprint/draft/${agent.project}/${id}/`);

    test("a double press counts once, on every button that saves, sends or throws away", async ({ browser }) => {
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
      const button = (page: Page, name: string) => page.locator(".bar").getByRole("button", { name, exact: true });
      const says = (page: Page) => page.locator(".bar .says");
      const yes = async (page: Page) => {
        await approve(page).click();
        await expect(page.getByText("You approved this")).toBeVisible({ timeout: 20_000 });
      };
      type State = { stage: string; seen: object; ready: object; wrote: object; lines: { by: string; closed: boolean; words: string }[] };
      type Case = {
        name: string;
        at: string;
        of?: (page: Page) => ReturnType<Page["locator"]>;
        make?: (id: string) => Promise<void>;
        /** What stands typed at these places. */
        drafts?: string[];
        first?: (page: Page, id: string) => Promise<unknown>;
        /** Not for these. A link isn't pressed with Space, and a box not with Enter. */
        not?: string[];
        after: (page: Page, got: State, id: string) => Promise<void>;
      };
      const seen = (got: State) => Object.keys(got.seen).sort();
      const open = (got: State, by: string) => got.lines.filter((line) => line.by === by && !line.closed).map((line) => line.words);
      const cases: Case[] = [
        { name: "Next", at: "/decide/orders", after: async (page, got) => {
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
        { name: "Send, and next", at: "/decide/orders", first: async (page) => {
          await page.getByRole("button", { name: /None of these/ }).click();
          await page.getByRole("textbox").fill("Ask me first");
        }, after: async (_, got) => {
          expect(got.lines).toHaveLength(1);
          expect(seen(got)).toEqual(["orders"]);
        } },
        { name: "To the end", at: "/decide/orders", not: ["Space"], of: (page) => page.getByRole("link", { name: "To the end" }), after: async (page, got) => {
          expect([got.stage, seen(got)]).toEqual(["with the owner", []]);
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Decisions", at: "/plan", not: ["Space"], of: (page) => page.getByRole("link", { name: "Decisions" }), after: async (page, got) => {
          expect(seen(got)).toEqual([]);
          await expect(card(page)).toBeVisible();
        } },
        { name: "Approve", at: "/plan", after: async (page) => {
          await expect(page.getByText("You approved this")).toBeVisible({ timeout: 20_000 });
        } },
        { name: "Undo", at: "/plan", first: (page) => approve(page).click(), after: async (page, got) => {
          expect(got.stage).toBe("with the owner");
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Stop", at: "/plan", first: yes, after: async (page, got) => {
          expect(got.stage).toBe("with the owner");
          await expect(approve(page)).toBeEnabled();
        } },
      ];
      // These stand in the plan, each with another one of its kind beside it.
      const setup = (page: Page) => page.locator("#setup");
      const inPlan: Case[] = [
        { name: "All right", at: "/plan", make: asks, of: (page) => page.locator("#waits").getByRole("button", { name: "All right" }).first(), after: async (page, got) => {
          expect(open(got, "agent")).toHaveLength(1);
          await expect(page.locator("#waits").getByText("You said: all right.")).toHaveCount(1);
          await expect(approve(page)).toBeDisabled();
        } },
        ...["#unsent", "#setup"].map((where): Case => ({
          name: "Throw it away", at: "/plan", drafts: ["setup/mail", "setup/more"], of: (page) => page.locator(where).getByRole("button", { name: "Throw it away" }).first(),
          after: async (page, got, id) => {
            expect([got.lines.length, await typed(page, id)]).toEqual([0, 1]);
            await expect(page.locator(where).getByRole("button", { name: "Put it back" })).toHaveCount(1);
          },
        })),
        { name: "Put it back", at: "/plan", drafts: ["setup/mail", "setup/more"], of: (page) => page.locator("#unsent").getByRole("button", { name: "Put it back" }), first: (page) => page.locator("#unsent").getByRole("button", { name: "Throw it away" }).first().click(), after: async (page, _, id) => {
          expect(await typed(page, id)).toBe(2);
        } },
        ...Object.entries({ "#unsent": "Send it as words", "#setup": "Send it to the agent" }).map(([where, name]): Case => ({
          name, at: "/plan", drafts: ["setup/mail", "setup/more"], of: (page) => page.locator(where).getByRole("button", { name }).first(),
          after: async (page, got, id) => expect([open(got, "owner"), await typed(page, id)]).toEqual([["Typed at setup/mail"], 1]),
        })),
        { name: "Say something", at: "/plan", of: (page) => setup(page).getByRole("button", { name: "Say something" }).first(), after: async (page, _, id) => {
          await expect(setup(page).getByRole("textbox")).toHaveCount(1);
          expect(await typed(page, id)).toBe(0);
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Close", at: "/plan", first: (page) => setup(page).getByRole("button", { name: "Say something" }).first().click(), of: (page) => setup(page).getByRole("button", { name: "Close" }), after: async (page, got) => {
          await expect(setup(page).getByRole("textbox")).toHaveCount(0);
          expect(got.ready).toEqual({});
        } },
        { name: "This is how it should be", at: "/plan", drafts: ["says contract/delete-user/ask", "says contract/delete-user/undo"], of: (page) => page.locator('[id="contract/delete-user/ask"]').getByRole("button", { name: "This is how it should be" }), after: async (page, got, id) => {
          expect([Object.keys(got.wrote), await typed(page, id)]).toEqual([["delete-user/ask"], 1]);
        } },
        { name: "Another way", at: "/decide/orders", of: (page) => page.getByRole("button", { name: /They are deleted too/ }), after: async (_, got) => {
          expect(open(got, "owner")).toEqual(["They are deleted too"]);
        } },
        { name: "Leave it like this after all", at: "/decide/orders", first: (page) => page.getByRole("button", { name: /They are deleted too/ }).click(), of: (page) => page.getByRole("button", { name: "Leave it like this after all" }), after: async (_, got) => {
          expect(open(got, "owner")).toEqual([]);
        } },
        { name: "The box", at: "/plan", not: ["Enter", "held"], of: (page) => setup(page).getByRole("checkbox").first(), after: async (page, got) => {
          expect(Object.keys(got.ready)).toEqual(["mail"]);
          await expect(setup(page).getByRole("checkbox").first()).toBeChecked();
        } },
        { name: "The text of the box", at: "/plan", not: ["Enter", "Space", "held"], of: (page) => setup(page).locator(".need .text").first(), after: async (_, got) => {
          expect(Object.keys(got.ready)).toEqual(["mail"]);
        } },
        { name: "Drop this plan", at: "/plan", of: (page) => page.getByRole("button", { name: "Drop this plan" }), after: async (page, got) => {
          expect(got.stage).toBe("with the owner");
          await expect(page.getByRole("button", { name: "Drop it for good" })).toBeVisible();
        } },
        { name: "Keep it", at: "/plan", first: (page) => page.getByRole("button", { name: "Drop this plan" }).click(), of: (page) => page.getByRole("button", { name: "Keep it" }), after: async (page, got) => {
          expect(got.stage).toBe("with the owner");
          await expect(page.getByRole("button", { name: "Drop this plan" })).toBeVisible();
        } },
        { name: "Drop it for good", at: "/plan", first: (page) => page.getByRole("button", { name: "Drop this plan" }).click(), of: (page) => page.getByRole("button", { name: "Drop it for good" }), after: async (page, got) => {
          expect(got.stage).toBe("dropped");
          await expect(page.locator(".trouble:visible")).toHaveCount(0);
        } },
      ];
      const context = await browser.newContext({ viewport, hasTouch: true });
      const gaps = (how: string, inPlan: boolean) => (how === "held" ? [150] : inPlan ? [100, 350] : how === "Space" ? [150] : [80, 150, 250]);
      const all = [...cases, ...inPlan].flatMap((one, n) =>
        Object.entries(hows)
          .filter(([how]) => !one.not?.includes(how))
          .flatMap(([how, press]) => gaps(how, inPlan.includes(one)).map((gap) => ({ ...one, n, how, press, gap, isLong: !inPlan.includes(one) }))),
      );
      const one = async ({ name, at, of, make, drafts, first, after, n, how, press, gap, isLong }: (typeof all)[number]) => {
        const id = `twice-${n}-${how.toLowerCase()}-${gap}`;
        const page = await context.newPage();
        await trial.known(page);
        const more = { ...example()["setup/mail"], what: "Another account" };
        const orders = { ...example()["decisions/orders"] };
        orders.instead = [...orders.instead, { says: "They go to an archive", means: "One more place to look" }];
        const url = await agent.sends(id, { ...plan(), "setup/more": more, "decisions/orders": orders });
        await make?.(id);
        await page.addInitScript(([start, all]) => {
          for (const one of all) localStorage.setItem(`${start}${one}`, JSON.stringify(`Typed at ${one}`));
        }, [`blueprint/draft/${agent.project}/${id}/`, drafts ?? []] as const);
        await page.goto(`${url}${at}`);
        await first?.(page, id);
        const what = of?.(page) ?? button(page, name);
        // It is there, enabled, and moves no more: a letter in another font would push it away from under the press.
        await page.evaluate(() => document.fonts.ready);
        await what.click({ trial: true });
        if (how !== "click" && how !== "tap") await what.focus();
        const { x, y, width, height } = (await what.boundingBox())!;
        const begun = Date.now() / 1000;
        await press(page, x + width / 2, y + height / 2, 1, begun);
        // The slower one comes when the page shows what the first press did, also on a slow computer. For the browser it is
        // a double press all the same: it goes by the time of the finger, and by the count of the mouse.
        await page.waitForTimeout(gap === 350 ? 1000 : gap);
        await press(page, x + width / 2, y + height / 2, 2, begun + gap / 1000);
        // After a press in the bar, longer than the five seconds of an approval.
        await page.waitForTimeout(isLong ? 6500 : 1000);
        await test.step(`${name} ${id}`, async () => after(page, await agent.read(id), id));
        // The keyboard is somewhere, and not on a button that decides something. In the plan it stays where it pressed.
        if (!isLong && how !== "click" && how !== "tap" && name !== "Drop it for good") await expect(page.locator("main :focus"), `${name} ${id}`).toHaveCount(1);
        if (name !== "Another way") expect(await page.evaluate(() => [document.activeElement?.tagName, document.activeElement?.textContent]), `${name} ${id}`).not.toEqual(["BUTTON", expect.anything()]);
        if (["Approve", "Undo", "Stop"].includes(name)) await expect(says(page), id).toBeFocused();
        await page.close();
      };
      // A few at a time, so that a slow computer doesn't make the gaps longer.
      const left = [...all];
      await Promise.all(Array.from({ length: 12 }, async () => {
        for (let next = left.shift(); next; next = left.shift()) await one(next);
      }));
      await context.close();
    });

    test("a press where Approve was, once the yes is out, stops nothing", async ({ page }) => {
      await page.goto(`${await agent.sends("after", plan())}/plan`);
      const { x, y, width, height } = (await approve(page).boundingBox())!;
      await approve(page).click();
      await expect(page.getByText("You approved this")).toBeVisible({ timeout: 9000 });
      await page.mouse.click(x + width / 2, y + height / 2);
      await page.waitForTimeout(500);
      expect((await agent.read("after")).stage).toBe("approved");
    });

    test("what was answered or thrown away stays in its place until the owner leaves the page", async ({ page }) => {
      const at = await agent.sends("stays", plan());
      await asks("stays");
      await page.goto(`${at}/plan`);
      const lines = page.locator("#waits .talk");
      const right = lines.getByRole("button", { name: "All right" });
      await expect(right).toHaveCount(2);
      const place = async (n: number) => (await lines.nth(n).boundingBox())?.y;
      const before = await place(1);
      await right.first().click();
      await expect(lines.first()).toContainText("You said: all right.");
      await expect(lines.first().getByRole("button")).toHaveCount(0);
      await expect(right).toHaveCount(1);
      expect(await place(1)).toBe(before);
      expect((await agent.read("stays")).lines.filter((line: { closed: boolean }) => !line.closed)).toHaveLength(1);

      // Two drafts. They stand in one order, whichever was typed last.
      for (const [on, words] of Object.entries({ "contract/delete-user/undo": "Second", "contract/delete-user/ask": "First" })) {
        const line = page.locator(`[id="${on}"]`);
        await line.getByRole("button", { name: "Say something" }).click();
        await line.getByRole("textbox").fill(words);
      }
      const unsent = page.locator("#unsent .talk");
      await expect(unsent.locator(".text")).toHaveText(["First", "Second"]);
      await unsent.first().getByRole("button", { name: "Throw it away" }).click();
      await expect(unsent).toHaveCount(2);
      await expect(unsent.first()).toContainText("You threw this away.");
      expect(await typed(page, "stays")).toBe(1);
      await unsent.first().getByRole("button", { name: "Put it back" }).click();
      expect(await typed(page, "stays")).toBe(2);
      await expect(page.locator('[id="contract/delete-user/ask"]').getByRole("textbox")).toHaveValue("First");
      for (const n of [0, 1]) await unsent.nth(n).getByRole("button", { name: "Throw it away" }).click();
      expect(await typed(page, "stays")).toBe(0);
      // Neither keeps the owner from anything: only the line that is still open does.
      await expect(approve(page)).toBeDisabled();
      await expect(page.locator(".bar")).toContainText("The agent says something that waits for you");

      // The agent says something new meanwhile. What the server has counts: the answered one stays answered.
      const { rev } = await agent.read("stays");
      await trial.ask("page", { do: "say", project: agent.project, plan: "stays", args: { on: "plan", words: "One more" } });
      const n = (await agent.read("stays")).lines.at(-1).n;
      await agent.run({ do: "write", plan: "stays", args: { rev, set: { build: "Once more" } } });
      await agent.run({ do: "send", plan: "stays", args: { rev: rev + 1, handled: [{ n, did: "not", how: "Neither can this" }] } });
      await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
      await expect(lines).toHaveCount(3);
      await expect(right).toHaveCount(2);
      await expect(lines.first()).toContainText("You said: all right.");

      // Leaving the page takes them away, and so does a reload.
      await page.goto(`${at}/decide/orders`);
      await expect(card(page)).toBeVisible();
      await page.goto(`${at}/plan`);
      await expect(lines).toHaveCount(2);
      await expect(unsent).toHaveCount(0);
      // The first second after the plan changed by itself no press counts.
      await page.waitForTimeout(1100);
      await right.first().click();
      await expect(right).toHaveCount(1);
      await page.reload();
      await expect(lines).toHaveCount(1);
    });
  });
}
