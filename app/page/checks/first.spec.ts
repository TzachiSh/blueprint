// The first minutes: from an empty home and an empty store to the first plan, with what the page says at each step.
import { expect } from "@playwright/test";
import { test } from "./still.ts";
import { card, example, Trial } from "./trial.ts";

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
      await expect(says("This page has no key yet")).toBeVisible();
      await expect(page.getByText("each browser needs that once")).toBeVisible();
      await expect(runs("blueprint up")).toBeVisible();
      await expect(runs("blueprint add")).toHaveCount(0);

      const door = `${trial.page}/${/#code=\w+/.exec(trial.file("open.html"))?.[0]}`;
      await page.goto(door);
      // The key alone shows nothing yet, so the page says what comes next, also when it is loaded again.
      for (const again of [false, true]) {
        if (again) await page.reload();
        await expect(says("No project yet")).toBeVisible();
        await expect(page.getByText("In the folder of your project, in a terminal of your own:")).toBeVisible();
        await expect(runs("blueprint add")).toBeInViewport({ ratio: 1 });
        await expect(page.getByText("no key yet")).toHaveCount(0);
      }

      // Another tab is in too, and so is one that opens the used code again: it doesn't replace the key that is there.
      for (const at of [trial.page, door]) {
        const other = await context.newPage();
        await other.goto(at);
        await expect(other.getByRole("heading", { name: "No project yet", exact: true })).toBeVisible();
        await other.reload();
        await expect(other.getByRole("heading", { name: "No project yet", exact: true })).toBeVisible();
        await other.close();
      }
      await page.reload();
      await expect(says("No project yet")).toBeVisible();

      // Blueprint stops and starts again. The page that stayed open needs no new code, and hears of the project after it.
      await trial.stop();
      await expect(page.getByText("Server: away")).toBeVisible({ timeout: 15_000 });
      await trial.start();
      await expect(page.getByText("Server: up")).toBeVisible({ timeout: 15_000 });
      await expect(says("No project yet")).toBeVisible();

      const agent = await trial.project("shop");
      await expect(says("shop")).toBeVisible({ timeout: 15_000 });
      await expect(says("No project yet")).toHaveCount(0);
      await page.reload();
      await expect(says("shop")).toBeVisible();
      await expect(page.getByText("No plan yet.")).toBeVisible();

      // The list stays as it is until they want the new one, and the page offers that for as long as the list is old.
      const shows = page.getByRole("button", { name: "Show the new one" });
      const plan = page.getByRole("link", { name: /^An admin can delete a user/ });
      const { rev } = await agent.run({ do: "write", plan: "first", args: { rev: 0, set: example() } });
      await shows.click();
      await expect(plan).toContainText("The agent writes");
      await agent.run({ do: "send", plan: "first", args: { rev } });
      const waits = plan.filter({ hasText: "Waits for your yes" });
      while (!(await waits.isVisible())) await shows.click();
      await waits.click();
      await expect(card(page)).toContainText("They stay, without the name");
    });
  });
}
