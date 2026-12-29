// The first minutes: from an empty home and an empty store to the first plan, with what the page says at each step.
import { expect } from "@playwright/test";
import { test } from "./still.ts";
import { card, example, givesUp, Trial } from "./trial.ts";

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let trial: Trial;
    test.beforeAll(async () => {
      trial = Trial.first();
      await trial.start();
    });
    test.afterAll(() => trial?.stop());

    test("a browser gets in, and the first project and its first plan come to it by themselves", async ({ page, context }) => {
      test.setTimeout(90_000);
      const says = (title: string) => page.getByRole("heading", { name: title, exact: true });
      const runs = (command: string) => page.getByText(command, { exact: true });
      await page.goto(trial.page);
      // Not let in, and no project yet: nobody can take one for the other.
      const isOut = says("This browser isn’t let in yet");
      const isIn = page.getByText("This browser has a key. Now add your first project", { exact: true });
      await expect(page.getByRole("main")).toContainText("This browser isn’t let in yet");
      await expect(isOut).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Projects"]);
      await expect(isIn).toHaveCount(0);
      await expect(page.getByText("A phone or another computer can’t get in by itself yet.")).toBeVisible();
      await expect(runs("blueprint up")).toBeVisible();
      await expect(runs("blueprint add")).toHaveCount(0);

      const door = `${trial.page}/${/#code=\w+/.exec(trial.file("open.html"))?.[0]}`;
      await page.goto(door);
      // The key alone shows nothing yet, so the page says what comes next, also when it is loaded again.
      for (const again of [false, true]) {
        if (again) await page.reload();
        await expect(says("Get started")).toBeVisible();
        await expect(page.getByText("In the folder of your project, in a terminal of your own:")).toBeVisible();
        await expect(runs("blueprint add")).toBeInViewport({ ratio: 1 });
        await expect(isIn).toBeVisible();
        await expect(isOut).toHaveCount(0);
      }

      // Another tab is in too, and so is one that opens the used code again: it doesn't replace the key that is there.
      for (const at of [trial.page, door]) {
        const other = await context.newPage();
        await other.goto(at);
        await expect(other.getByRole("heading", { name: "Get started", exact: true })).toBeVisible();
        await other.reload();
        await expect(other.getByRole("heading", { name: "Get started", exact: true })).toBeVisible();
        await other.close();
      }
      await page.reload();
      await expect(says("Get started")).toBeVisible();

      // Each step says whether it is done, or that the page can't know, and each command has a button that copies it.
      await expect(says("Start Blueprint ✓ Done")).toBeVisible();
      await expect(says("Connect Claude Code This page can’t see it")).toBeVisible();
      await expect(says("Add your project Not yet")).toBeVisible();
      await expect(says("Ask for your first plan Not yet")).toBeVisible();
      await page.getByText("Three commands, only once").click();
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      const commands = [
        "blueprint up",
        "cargo install --path app --locked",
        'claude plugin marketplace add "$PWD"',
        "claude plugin install blueprint@blueprint",
        "blueprint add",
        "claude",
        "Run blueprint guide. Then ask me what I want, and write a plan for it.",
      ];
      await expect(page.locator("pre")).toHaveText(commands);
      for (const command of commands) {
        await page.getByRole("button", { name: `Copy: ${command}`, exact: true }).click();
        await expect(page.getByRole("button", { name: `Copied: ${command}`, exact: true })).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);
      }

      // Blueprint stops and starts again. The page that stayed open needs no new code, and hears of the project after it.
      await trial.stop();
      await expect(page.getByText("Server: away")).toBeVisible({ timeout: 15_000 });
      await givesUp(page);
      await expect(says("Start Blueprint Not yet")).toBeVisible();
      await trial.start();
      await expect(page.getByText("Server: up")).toBeVisible({ timeout: 15_000 });
      await expect(says("Start Blueprint ✓ Done")).toBeVisible();
      await expect(says("Get started")).toBeVisible();

      // A bookmark of a plan that is gone. That tab can't see how far they are, so it leads to the list, which can.
      const bookmark = await context.newPage();
      await bookmark.goto(`${trial.page}/#/shop/gone`);
      const told = bookmark.getByRole("heading", { level: 1 });
      await expect(told).toHaveText(["This plan didn’t open"]);
      await expect(bookmark.getByText("Get started")).toHaveCount(0);

      const agent = await trial.project("shop");
      await expect(says("shop")).toBeVisible({ timeout: 15_000 });
      await expect(says("Add your project ✓ Done")).toBeVisible();
      await expect(isIn).toBeHidden();
      // What they opened and copied stays as it was.
      await expect(page.getByRole("button", { name: "Copied: claude", exact: true })).toBeVisible();
      await expect(runs("claude plugin install blueprint@blueprint")).toBeVisible();
      await page.reload();
      await expect(says("shop")).toBeVisible();
      await expect(page.getByText("No plan yet.")).toBeVisible();
      await expect(says("Ask for your first plan Not yet")).toBeVisible();

      // The list stays as it is until they want the new one, and the page offers that for as long as the list is old.
      const shows = page.getByRole("button", { name: "Show the new one" });
      const plan = page.getByRole("link", { name: /^An admin can delete a user/ });
      const { rev } = await agent.run({ do: "write", plan: "first", args: { rev: 0, set: example() } });
      await shows.click();
      await expect(plan).toContainText("The agent writes");
      await expect(says("Get started")).toHaveCount(0);
      await agent.run({ do: "send", plan: "first", args: { rev } });
      await expect(told).toHaveText(["This plan didn’t open"]);
      await bookmark.getByRole("main").getByRole("link", { name: "All projects" }).click();
      await expect(bookmark.getByRole("link", { name: /^An admin can delete a user/ })).toBeVisible();
      await bookmark.close();
      const waits = plan.filter({ hasText: "Waits for your yes" });
      while (!(await waits.isVisible())) await shows.click();
      await waits.click();
      await expect(card(page)).toContainText("They stay, without the name");
    });
  });
}
