// The bar on a phone: it has one size, everything in it has room, and nothing in it comes under a finger that was there before.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, card, next, plan, Trial } from "./trial.ts";

const trial = new Trial();
const sizes = { 390: { width: 390, height: 780 }, 360: { width: 360, height: 740 }, 320: { width: 320, height: 640 }, sideways: { width: 844, height: 390 } };

for (const [name, viewport] of Object.entries(sizes)) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: true });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`bar-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));
    const bar = (page: Page) => page.locator(".bar");
    const field = (page: Page) => page.getByRole("textbox");
    const wants = (page: Page) => page.getByRole("button", { name: /None of these/ }).tap();

    // The letters may be larger too. The words that have no room then can be scrolled, and the rest holds.
    for (const font of [100, 200]) {
      test(`with letters of ${font} % the bar keeps its size, whatever it says, and everything in it has room`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.route("**/*.css", async (route) => {
          const css = await (await route.fetch()).text();
          const larger = css.replace(/(font(?:-size)?:[^;}]*?)(\d+)px/g, (_, before, size) => `${before}${(size * font) / 100}px`);
          expect(font === 100 || larger !== css).toBe(true);
          await route.fulfill({ contentType: "text/css", body: larger });
        });
        const id = `room-${font}`;
        const at = await agent.sends(id, plan());
        let height: number | undefined;
        const fits = async (says: string, ...buttons: string[]) => {
          await expect(bar(page)).toContainText(says, { timeout: 15_000 });
          await expect(bar(page).locator("button:visible, a:visible")).toHaveText(buttons);
          const is = await bar(page).evaluate((bar) => {
            const isFull = (one: Element) => one.scrollHeight > one.clientHeight || one.scrollWidth > one.clientWidth;
            return {
              height: bar.getBoundingClientRect().height,
              wide: document.documentElement.scrollWidth - innerWidth,
              full: [...bar.querySelectorAll("button, a")].filter(isFull).map((one) => one.textContent),
              low: [...bar.querySelectorAll("button:not([hidden]), a")].filter((one) => one.getBoundingClientRect().height < 44).map((one) => one.textContent),
              under: [...bar.querySelectorAll("button:not([hidden]), a")].filter((one) => {
                const [a, b] = [one.getBoundingClientRect(), bar.querySelector(".says")!.getBoundingClientRect()];
                return Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
              }).map((one) => one.textContent),
              isSaid: !isFull(bar.querySelector(".says")!),
            };
          });
          height ??= is.height;
          expect(is, says).toEqual({ height, wide: 0, full: [], low: [], under: [], isSaid: font === 100 ? true : is.isSaid });
        };
        await page.goto(`${at}/decide/orders`);
        await fits("Next leaves it like this.", "Next");
        if (font === 100) expect(height).toBeLessThanOrEqual(name === "sideways" ? 64 : 111);
        await wants(page);
        await field(page).fill("Ask me first");
        await field(page).blur();
        await fits("Next sends what you wrote to the agent.", "Send, and next");
        await field(page).fill("");
        await page.getByRole("link", { name: "To the end" }).tap();
        await fits("Your yes covers all 5 lines of the contract.You didn’t look at 3 decisions. It is built as soon as you have set up what only you can.", "Decisions", "Approve");
        await approve(page).tap();
        await fits("Your yes goes out in five seconds.", "Undo", "Decisions", "Approve");
        await fits("You approved this. The building waits for you.", "Show the new one", "Stop", "Decisions", "Approved");
        await page.getByRole("button", { name: "Stop", exact: true }).tap();
        await fits("The agent goes on where it was.", "Decisions", "Approve");
        const { rev } = await agent.read(id);
        await agent.run({ do: "write", plan: id, args: { rev, set: { about: "Another one" } } });
        await agent.run({ do: "send", plan: id, args: { rev: rev + 1 } });
        await fits("There is a newer plan. What you see is from before.", "Show the new one", "Decisions", "Approve");
      });
    }

    for (const gap of [80, 300, 440, 587, 1000]) {
      test(`a second tap on Next after ${gap} ms meets nothing`, async ({ page }) => {
        const id = `late-${gap}`;
        await page.goto(`${await agent.sends(id, plan())}/decide/orders`);
        await page.evaluate(() => document.fonts.ready);
        await next(page).tap({ trial: true });
        const { x, y, width, height } = (await next(page).boundingBox())!;
        const browser = await page.context().newCDPSession(page);
        const begun = Date.now() / 1000;
        // With the time of the finger: on a slow computer a tap would be a long press, and does nothing.
        const tap = async (at: number) => {
          await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + width / 2, y: y + height / 2 }], timestamp: at });
          await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: at + 0.02 });
        };
        await tap(begun);
        await page.waitForTimeout(gap);
        await tap(begun + gap / 1000);
        await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
        const isEmpty = ([x, y]: number[]) => !document.elementFromPoint(x!, y!)?.closest("button, a");
        expect(await page.evaluate(isEmpty, [x + width / 2, y + height / 2])).toBe(true);
        await expect.poll(async () => Object.keys((await agent.read(id)).seen)).toEqual(["orders"]);
        // The last one leads to the whole plan, and nothing stands there either.
        const last = (await next(page).boundingBox())!;
        await next(page).tap();
        await expect(approve(page)).toBeVisible();
        expect(await page.evaluate(isEmpty, [last.x + last.width / 2, last.y + last.height / 2])).toBe(true);
        const got = await agent.read(id);
        expect([got.stage, got.lines]).toEqual(["with the owner", []]);
      });
    }

    test("while they type the bar isn't there, its room stays, and it comes back after the press", async ({ page }) => {
      const id = "types";
      await page.goto(`${await agent.sends(id, plan())}/decide/orders`);
      await wants(page);
      await field(page).fill("Ask me first");
      const height = () => page.evaluate(() => document.documentElement.scrollHeight);
      const before = await height();
      await expect(bar(page)).toBeHidden();
      await page.getByRole("button", { name: "Send it to the agent" }).tap();
      await expect(bar(page)).toBeVisible();
      expect(await height()).toBe(before);
      await expect.poll(async () => (await agent.read(id)).lines.map((line: { words: string }) => line.words)).toEqual(["Ask me first"]);
    });
  });
}
