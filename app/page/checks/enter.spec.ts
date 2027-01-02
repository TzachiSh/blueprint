// How a browser gets in, and what the page says while something isn't there. It has a Blueprint of its own, which it stops.
import { expect } from "@playwright/test";
import { test } from "./still.ts";
import { example, givesUp, Trial } from "./trial.ts";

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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["This browser isn’t let in yet"]);
  // The owner does it, and Blueprint opens another tab. The steps stay while it is away.
  await trial.stop();
  await givesUp(page);
  await expect(page.getByText("This browser isn’t let in yet")).toBeVisible();
  await expect(page.getByText("Go on in the page that opens")).toBeVisible();
  await trial.start();
  const opened = await context.newPage();
  await opened.goto(`${trial.page}/${/#code=\w+/.exec(trial.file("open.html"))?.[0]}`);
  await expect(opened.getByRole("heading", { name: "address" })).toBeVisible();
  await expect(page.getByRole("article")).toContainText("They stay, without the name", { timeout: 15_000 });
});

test("at the address of a plan an old key is told, and that stays until the owner wants the plan", async ({ page, context }) => {
  const agent = await trial.project("old-key");
  const at = await agent.sends("first", example());
  await page.goto(trial.page);
  await page.evaluate(() => localStorage.setItem("blueprint/key", JSON.stringify("an-old-key")));
  await page.goto(at);
  await page.reload();
  const told = page.getByRole("heading", { level: 1 });
  const leads = page.getByRole("main").getByRole("link", { name: "All projects" });
  await expect(told).toHaveText(["This plan didn’t open"]);
  await expect(leads).toBeVisible();
  await trial.stop();
  await givesUp(page);
  await expect(told).toHaveText(["This plan didn’t open"]);
  await expect(leads).toBeVisible();
  await trial.start();
  // Another tab gets the new key. The link stays under the finger until they go on.
  const opened = await context.newPage();
  await opened.goto(`${trial.page}/${/#code=\w+/.exec(trial.file("open.html"))?.[0]}`);
  const shows = page.getByRole("button", { name: "Show the new one" });
  await expect(shows).toBeVisible({ timeout: 15_000 });
  await expect(leads).toBeVisible();
  await shows.click();
  await expect(page.getByRole("article")).toContainText("They stay, without the name");
  await expect(told).toHaveCount(1);
  await expect(told).not.toHaveText("This plan didn’t open");
});

test("the first project comes together with its plan, and the steps stay until the owner goes on", async ({ page }) => {
  const agent = await trial.project("together");
  await agent.sends("first", example());
  await trial.known(page);
  let has: string[] = [];
  await page.route("**/ask", async (route) => {
    const ask = route.request().postDataJSON();
    if (ask.do !== "list" || ask.project) return route.continue();
    const response = await route.fetch();
    const got = await response.json();
    if (got.projects) got.projects = Object.fromEntries(Object.entries(got.projects).filter(([project]) => has.includes(project)));
    got.result = got.result?.filter(({ project }: { project: string }) => has.includes(project));
    await route.fulfill({ response, json: got });
  });
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route("**/health", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(trial.page);
  const says = (title: string) => page.getByRole("heading", { name: title, exact: true });
  // Nobody knows yet whether it runs, so nothing is said about it.
  await expect(says("Start Blueprint")).toBeVisible();
  go();
  await expect(says("Start Blueprint ✓ Done")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Projects"]);
  await page.getByRole("button", { name: "Copy: blueprint up", exact: true }).click();
  const pressed = page.getByRole("button", { name: /^(Copied|Marked): blueprint up$/ });
  await expect(pressed).toBeVisible();
  // Nothing is there yet, so nothing has changed.
  const shows = page.getByRole("button", { name: "Show the new one" });
  await expect(shows).toBeHidden();
  has = [agent.project];
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(shows).toBeVisible({ timeout: 15_000 });
  await expect(pressed).toBeVisible();
  await shows.click();
  await expect(page.getByRole("link", { name: /^An admin can delete a user/ })).toBeVisible();
  await expect(says("Get started")).toHaveCount(0);
});

test("a plan that isn’t there is told under a heading of its own", async ({ page }) => {
  await trial.known(page);
  await trial.project("empty");
  await page.goto(`${trial.page}/#/empty/none`);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(["There is no such plan here"]);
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
