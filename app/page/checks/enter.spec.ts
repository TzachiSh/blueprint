// How a browser gets in, and what the page says while something isn't there. It has a Blueprint of its own, which it stops.
import { expect } from "@playwright/test";
import { test } from "./still.ts";
import { example, Trial } from "./trial.ts";

const trial = Trial.another();
test.describe.configure({ mode: "serial" });
test.beforeAll(() => trial.start());
test.afterAll(() => trial.stop());

test("a browser gets in with the code, once, and the page says what to run", async ({ page, browser }) => {
  const code = /#code=(\w+)"/.exec(trial.file("open.html"))?.[1] ?? "";
  const asked: string[] = [];
  page.on("request", (one) => asked.push(one.url()));
  await page.goto(`${trial.page}/#code=${code}`);
  // Nobody ran `blueprint add` yet.
  await expect(page.getByText("blueprint add")).toBeVisible();
  expect(page.url()).toBe(`${trial.page}/`);
  expect(asked.filter((url) => url.includes(code))).toEqual([]);
  await page.goto(`${trial.page}/#/`);
  await page.goBack();
  expect(page.url()).not.toContain(code);

  for (const used of [code, "wrong"]) {
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto(`${trial.page}/#code=${used}`);
    await expect(stranger.getByText("was used already")).toBeVisible();
    await expect(stranger.getByText("blueprint up", { exact: true })).toBeVisible();
    await stranger.context().close();
  }

  // After it, the page shows the project without a reload of its own making.
  await trial.project("entered");
  await page.reload();
  await expect(page.getByRole("heading", { name: "entered" })).toBeVisible();
});

test("the address of a plan opens it, also in a browser that has no key yet", async ({ page, context }) => {
  const agent = await trial.project("address");
  await page.goto(await agent.sends("first", example()));
  await expect(page.getByText("This browser isn’t let in yet")).toBeVisible();
  await expect(page.getByText("blueprint up", { exact: true })).toBeVisible();
  // The owner does it, and Blueprint opens another tab.
  await trial.stop();
  await trial.start();
  const opened = await context.newPage();
  await opened.goto(`${trial.page}/${/#code=\w+/.exec(trial.file("open.html"))?.[0]}`);
  await expect(opened.getByRole("heading", { name: "address" })).toBeVisible();
  await expect(page.getByRole("article")).toContainText("They stay, without the name", { timeout: 15_000 });
});

test("still asking looks different from away", async ({ page }) => {
  await trial.known(page);
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route("**/health", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(trial.page);
  await expect(page.getByText("Store: still asking")).toBeVisible();
  await expect(page.getByText(/: away/)).toHaveCount(0);
  go();
  await expect(page.getByText("Store: up")).toBeVisible();
});

test("the page tells when Blueprint goes and comes back, and nothing typed is lost", async ({ page }) => {
  await trial.known(page);
  const agent = await trial.project("away");
  const at = await agent.sends("gone", example());
  await page.goto(trial.page);
  await expect(page.getByText("Server: up")).toBeVisible();
  await trial.stop();
  await expect(page.getByText("Server: away")).toBeVisible({ timeout: 15_000 });
  await trial.start();
  await expect(page.getByText("Server: up")).toBeVisible({ timeout: 15_000 });

  await page.goto(`${at}/decide/orders`);
  await page.getByRole("button", { name: /None of these/ }).click();
  const field = page.getByRole("textbox", { name: "What do you want otherwise?" });
  await field.fill("Ask me first");
  await trial.stop();
  const send = page.getByRole("button", { name: "Send it to the agent" });
  await send.click();
  await expect(page.getByRole("alert").filter({ hasText: "isn’t sent" })).toBeVisible();
  await expect(field).toHaveValue("Ask me first");
  await trial.start();
  await send.click();
  // The form stays where it is, and says that it was sent.
  await expect(send).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await expect(field).toHaveValue("Ask me first");
  expect((await agent.read("gone")).lines).toHaveLength(1);
});
