// The screen where the owner approves: what stands on it, what opens, and what becomes of a yes.
import { chromium, expect, type Locator, type Page, type Response } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, approved, approves, changesAtOnce, comes, example, letters, marked, plan, progress, sure, Trial, undone, inShort, SHORT } from "./trial.ts";

const trial = new Trial();
test.describe.configure({ mode: "parallel" });

const line = (says: string) => ({ says, step: "list", no_check: "Only a trial" });
const small = (n: number) => ({ about: `Small thing ${n}`, decided: `Way ${n}`, ...inShort(`Way ${n}`), why: "The shortest", instead: [{ says: `Other ${n}`, name: `Other ${n}`, means: "Longer", good: "Freer", bad: "Slower" }], weight: "small", settles: ["orders/list"] });
/** A plan with only what one needs, and `short` and the rest on top of it. */
const plain = (more: object) => ({
  title: "Orders in a list", about: "One list of all orders", why: "The owner asked on Dec 28", today: "Orders stand in five places", build: "Small. One agent",
  "steps/list": { title: "The list" }, "things/orders": { name: "Orders", label: "feature", about: "What people bought", state: "changes", uses: [] }, "contract/orders/list": line("All orders stand in one list"), short: SHORT, ...more,
});
const EIGHT = Array.from({ length: 8 }, (_, n) => n + 1);
const reasons = (all: number[]) => all.map((n) => ({ line: `orders/l${n}`, name: `Name ${n}`, why: `Reason ${n}` }));
const pop = (page: Page) => page.getByRole("dialog");
const changes = (page: Page) => page.getByRole("region", { name: "Changes" }).getByRole("article");
/** Those that Approve waits for. */
const asks = (page: Page) => page.locator(".changed .asks");
/** A button of a window, also with the dot for what they typed and didn’t send. */
const act = (page: Page, name: string) => pop(page).getByRole("button", { name: new RegExp(`^${name}( •)?$`) }).filter({ visible: true });
const PUT_BACK = /^(Restore|Revert)$/;
const undo = (page: Page) => progress(page).getByRole("button", { name: /^Undo/ });
const stop = (page: Page) => progress(page).getByRole("button", { name: "Stop", exact: true });
/** The link in the bar that leads to what keeps them from approving. */
const jump = (page: Page) => page.locator(".act .jump button");
const BUTTONS = "a, button, input, label";
/** What lies there now and changes something when it is pressed. A row that only opens something changes nothing. */
const changesAt = (page: Page, { x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
  page.evaluate(([x, y, width, height, BUTTONS]) => {
    const met = new Set<string>();
    for (let part = 0; part <= 40; part++) {
      const one = document.elementFromPoint(x + (width * (part % 9)) / 8, y + (height * Math.floor(part / 9)) / 4)?.closest<HTMLElement>(BUTTONS);
      if (one && !one.matches(".to-page, .unfold, .cover, [aria-disabled=true]")) met.add(one.textContent || one.tagName);
    }
    return [...met];
  }, [x, y, width, height, BUTTONS] as const);
/** The ids of what they pressed and that the plan doesn't have yet. The page keeps each until then, and it goes out with that id. */
const waitingOf = (page: Page, project: string, plan: string) =>
  page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)).map((one) => one.slice(start.length)), `blueprint/said/${project}/${plan}/`);
/** No longer than the whole check has. How long the store takes to save something says nothing about the page. */
const SAVED = { timeout: 0 };
/** Whatever takes a press there, also a row that only opens something. */
const pressableAt = (page: Page, { x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
  page.evaluate(([x, y, width, height, BUTTONS]) => {
    const met = new Set<string>();
    for (let part = 0; part <= 44; part++) {
      const one = document.elementFromPoint(x + (width * (part % 9)) / 8, y + (height * Math.floor(part / 9)) / 4)?.closest<HTMLElement>(BUTTONS);
      if (one && !one.matches("[aria-disabled=true]")) met.add(one.textContent || one.tagName);
    }
    return [...met];
  }, [x, y, width, height, BUTTONS] as const);
const ASKED = /^(Restore|Revert) requested$/;
/** A plan in the list of all projects. */
const row = (page: Page, project: string, plan: string) => page.locator(`a[href="#/${project}/${plan}"]`);
const offer = (page: Page) => page.getByRole("button", { name: "Show the new one" });
/** Playwright scrolls a long list before it presses there, though the bar is in view, and the rows pass where Plans stood. */
const showsNew = async (page: Page) => {
  await expect(offer(page)).toBeInViewport({ ratio: 1, timeout: 12_000 });
  const { x, y, width, height } = (await offer(page).boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
};
/** Presses each time the page offers something new, until this is seen. What comes first may be news of another check. */
const showsUntil = (page: Page, seen: () => Promise<void>, timeout: number) =>
  expect(async () => {
    if (await offer(page).isVisible()) await showsNew(page);
    await seen();
  }).toPass({ timeout });

for (const [name, viewport] of Object.entries({ wide: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeEach(async ({ page }, { testId }) => {
      agent = await trial.project(`approval-${name}-${testId}`);
      await trial.known(page);
    });
    const yes = async (plan: string) => trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } });
    const again = async (plan: string, set: object, more: { remove?: string[]; handled?: object[] } = {}) => {
      const { rev } = await agent.read(plan);
      const wrote = await agent.run({ do: "write", plan, args: { rev, set, ...(more.remove && { remove: more.remove }) } });
      await agent.run({ do: "send", plan, args: { rev: wrote.rev, ...(more.handled && { handled: more.handled }) } });
    };
    /** Eight lines were approved. Six of them are gone and two are different, with a reason for each but `without`. */
    const changed = async (plan: string, without: number[] = []) => {
      await agent.sends(plan, plain({ ...Object.fromEntries(EIGHT.map((n) => [`contract/orders/l${n}`, line(`Old ${n}`)])), short: { gets: "The first list", lost: [] } }));
      await yes(plan);
      const set = { "contract/orders/l7": line("New 7"), "contract/orders/l8": line("New 8"), short: { gets: "A better list", lost: [], was: reasons(EIGHT.filter((n) => !without.includes(n))) } };
      await again(plan, set, { remove: EIGHT.slice(0, 6).map((n) => `contract/orders/l${n}`) });
      return `${trial.page}/#/${agent.project}/${plan}/plan`;
    };
    const inSight = async (where: Page | Locator, text: string) => {
      const box = (await where.getByText(text).filter({ visible: true }).first().boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      return box;
    };
    const stage = async (plan: string) => (await agent.read(plan)).stage;

    test("what they get and accept stands first, and the small decisions are counted", async ({ page }) => {
      // The contract calls it "then".
      // oxlint-disable-next-line unicorn/no-thenable
      const shows = [{ now: "Five places", then: "One list" }, { of: "On the phone", now: "Nothing", then: "The same list" }];
      const at = await agent.sends("first", plain({
        ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`decisions/d${n}`, small(n)])),
        "setup/key": { what: "Make a key for the mail service", how: "In its settings", name: "your mail key" },
        short: { gets: "All orders in one list", shows, limit: "The list is empty until Sunday", lost: [] },
      }));
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("heading", { level: 1, name: "All orders in one list" })).toBeVisible();
      for (const text of ["Summary", "Five places", "One list", "Your setup", "Nothing is built until this is done", "your mail key"]) await inSight(page, text);
      await expect(page.getByRole("heading", { name: "Agent decisions" }).locator("..")).toContainText("6");
      for (const n of [1, 2, 3, 4, 5, 6]) await expect(page.getByRole("button", { name: `Way ${n}` })).toContainText("Not reviewed");
      await expect(page.getByText("The list is empty until Sunday").filter({ visible: true })).toBeVisible();
      await page.getByRole("button", { name: "2 examples" }).click();
      await expect(pop(page).getByText("The same list", { exact: true }).filter({ visible: true })).toBeVisible();
    });

    /** As a plan that was approved before `send` needed the short texts: nobody can send one any more, so they are taken out of the answer. */
    const without = (page: Page, takes: (plan: any) => void) =>
      page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do !== "read") return route.continue();
        const got = await (await route.fetch()).json();
        if (got.ok) takes(got.result.plan);
        await route.fulfill({ json: got });
      });
    test("a plan without the short texts has its title, and what Blueprint counts", async ({ page }) => {
      await without(page, (plan) => {
        delete plan.short;
        for (const one of plan.decisions) delete one.name;
      });
      const at = await agent.sends("older", plain({ "decisions/d1": small(1) }));
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("heading", { level: 1, name: "Orders in a list" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Summary" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Small thing 1.*Way 1/ })).toBeVisible();
      for (const one of await page.getByRole("heading").filter({ visible: true }).all()) expect((await one.textContent())?.trim()).not.toBe("");
      await approve(page).click();
      await expect(pop(page)).toContainText("Danger: not stated by the agent");
    });

    test("each of eight changes stands in the open, with the reason and the way back", async ({ page }) => {
      await page.goto(await changed("eight"));
      await expect(changes(page)).toHaveCount(8);
      for (const [nth, n] of EIGHT.entries()) {
        const one = changes(page).nth(nth);
        await expect(one.locator("s")).toHaveText(`Old ${n}`);
        for (const text of [`Old ${n}`, n > 6 ? `New ${n}` : "Removed by agent", `Reason ${n}`]) await expect(one.getByText(text)).toBeVisible();
        await expect(one.getByRole("button", { name: PUT_BACK })).toBeVisible();
      }
      await changes(page).nth(2).getByRole("button", { name: PUT_BACK }).click();
      await undone(page);
      await expect.poll(async () => (await agent.todo("eight")).map((one: { on?: string; words?: string }) => [one.on, one.words])).toContainEqual(["contract/orders/l3", "Restore it"]);
      await expect(changes(page).nth(2).getByRole("button", { name: "Restore requested" })).toHaveAttribute("aria-pressed", "true");
      await expect(approve(page)).toBeDisabled();
      await expect(page.locator(".bar")).toContainText("Waiting for agent");
    });

    for (const [press, does] of [["Accept", "approves"], ["Restore", "waits"]] as const) {
      test(`a change without a reason stands on top, until “${press}”`, async ({ page }) => {
        await page.goto(await changed("silent", [4]));
        const waits = asks(page);
        await inSight(page, "No reason given");
        await expect(changes(page).first()).toContainText("Old 4");
        await expect(waits).toHaveCount(1);
        await expect(changes(page)).toHaveCount(8);
        await expect(approve(page)).toBeDisabled();
        await waits.getByRole("button", { name: press }).click();
        await undone(page);
        if (does === "approves") await expect(approve(page)).toBeEnabled();
        else {
          await expect(page.locator(".bar")).toContainText("Waiting for agent");
          await expect(approve(page)).toBeDisabled();
        }
      });
    }

    for (const first of ["", "Accept"]) {
      test(`the agent says done to “Restore”${first && " after “Accept”"} and changes nothing: they see that it isn’t back`, async ({ page }) => {
        const at = await changed("done", [4]);
        await page.goto(at);
        const waits = asks(page);
        if (first) {
          await waits.getByRole("button", { name: first }).click();
          await undone(page);
          await expect(approve(page)).toBeEnabled();
          await page.reload();
          await expect(changes(page)).toHaveCount(8);
          await expect(waits).toHaveCount(0);
        }
        const card = page.getByRole("article").filter({ hasText: "Old 4" });
        await card.getByRole("button", { name: PUT_BACK }).click();
        await undone(page);
        await expect(card.getByRole("button", { name: ASKED })).toHaveAttribute("aria-pressed", "true");
        await expect.poll(async () => (await agent.read("done")).lines.filter(({ by }: { by: string }) => by === "owner").length).toBe(1);
        const { n } = (await agent.read("done")).lines.find(({ by }: { by: string }) => by === "owner");
        await again("done", { build: "Middle. One agent" }, { handled: [{ n, did: "done", how: "It is back" }] });
        await page.reload();
        await expect(waits.getByText("Old 4")).toBeVisible();
        await expect(waits).toContainText("Not restored");
        await waits.locator(".cover").click();
        for (const text of ["Not restored", "Restore requested", "It is back", "The agent said it was done. Blueprint still doesn’t find it."]) await expect(pop(page)).toContainText(text);
        await page.keyboard.press("Escape");
        await expect(approve(page)).toBeDisabled();
        // Nothing but the owner's word lets it go.
        await waits.getByRole("button", { name: "Accept" }).click();
        await undone(page);
        await expect(approve(page)).toBeEnabled();
      });
    }

    test("“Accept” takes one that is only different too, and nobody waits after that", async ({ page }) => {
      await page.goto(await changed("keep", [7]));
      const waits = asks(page);
      await expect(waits.getByText("New 7")).toBeVisible();
      await waits.getByRole("button", { name: "Accept" }).click();
      await undone(page);
      await expect(approve(page)).toBeEnabled();
    });

    /** They wrote line 7 themselves, and the agent did that or not. */
    const theirs = async (plan: string, did: "done" | "not", set: object = {}) => {
      await agent.sends(plan, plain({ "contract/orders/l7": line("Old 7"), short: { gets: "The first list", lost: [] } }));
      await yes(plan);
      const on = "contract/orders/l7";
      await trial.ask("page", { do: "say", project: agent.project, plan, args: { on, says: "My own 7", saw: (await agent.read(plan)).marks[on] } });
      const { n } = (await agent.read(plan)).lines.at(-1);
      await again(plan, { build: "Middle. One agent", ...set }, { handled: [{ n, did, how: "Because of the law" }] });
      return `${trial.page}/#/${agent.project}/${plan}/plan`;
    };
    const seven = (says: string, detail?: string) => ({ "contract/orders/l7": { ...line(says), ...(detail && { detail }) } });

    test("their own sentence that reads differently has its own words, the reason, and an answer", async ({ page }) => {
      const at = await theirs("wrote", "done");
      await again("wrote", { ...seven("New 7", "Another detail"), short: { gets: "A list", lost: [], was: reasons([7]) } });
      await page.goto(at);
      const waits = page.locator("#waits");
      await inSight(page, "You wrote \"My own 7\"");
      await expect(waits.getByRole("article")).toHaveCount(1);
      await expect(waits.getByText("Reason 7")).toBeVisible();
      for (const name of ["Accept", "Restore", "Revert"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
      await expect(waits.getByRole("button", { name: "Answer", exact: true })).toBeVisible();
      await expect(changes(page)).toHaveCount(0);
      await expect(approve(page)).toBeDisabled();
      await waits.getByRole("button", { name: "Take it" }).click();
      await undone(page);
      await expect(approve(page)).toBeEnabled();
    });

    test("a text that they approved in place of their own sentence is what counts from then on", async ({ page }) => {
      const at = await theirs("instead", "not", seven("Theirs 7"));
      await page.goto(at);
      await page.locator("#waits").getByRole("button", { name: "All right" }).click();
      await undone(page);
      await expect(approve(page)).toBeEnabled();
      await yes("instead");
      await again("instead", seven("New 7"));
      await page.reload();
      const waits = asks(page);
      await expect(waits.getByText("Theirs 7")).toBeVisible();
      await expect(waits.getByText("New 7")).toBeVisible();
      await waits.getByRole("button", { name: "Accept" }).click();
      await undone(page);
      await expect(approve(page)).toBeEnabled();
    });

    test("a sentence that wasn’t done, and a change beside it, each have their own answer", async ({ page }) => {
      await page.goto(await theirs("both", "not", seven("Theirs 7", "Another detail")));
      await expect(asks(page)).toHaveCount(1);
      await expect(page.locator("#waits").getByRole("article")).toHaveCount(1);
      await asks(page).getByRole("button", { name: "Accept" }).click();
      await undone(page);
      await expect(asks(page).getByRole("button", { name: "Accepted" })).toHaveAttribute("aria-pressed", "true");
      await expect(approve(page)).toBeDisabled();
      await page.locator("#waits").getByRole("button", { name: "All right" }).click();
      await undone(page);
      await expect(approve(page)).toBeEnabled();
    });

    const LEFT = /^Accepted$/;
    test("what they asked back and the agent didn’t do is never told as left by them, and each answer names its requirement", async ({ page }) => {
      const at = await changed("asked", [1, 2, 3]);
      await page.goto(at);
      const waits = page.locator("#waits").getByRole("article");
      for (const n of [1, 2, 3]) {
        const one = asks(page).filter({ hasText: `Old ${n}` });
        await one.getByRole("button", { name: PUT_BACK }).click();
      }
      await undone(page);
      for (const n of [1, 2, 3]) await expect(asks(page).filter({ hasText: `Old ${n}` }).getByRole("button", { name: ASKED })).toBeVisible();
      const mine = async () => (await agent.read("asked")).lines.filter((one: { by: string; closed: boolean }) => one.by === "owner" && !one.closed) as { n: number }[];
      await expect.poll(async () => (await mine()).length).toBe(3);
      await again("asked", { build: "Middle. One agent" }, { handled: (await mine()).map(({ n }) => ({ n, did: "not", how: "The law forbids it" })) });
      await page.reload();
      await expect(waits).toHaveCount(3);
      for (const n of [1, 2, 3]) await expect(waits.nth(n - 1)).toContainText(`Old ${n}`);
      const isTold = async () => {
        for (const n of [1, 2, 3]) {
          const one = changes(page).filter({ hasText: `Old ${n}` });
          await expect(one).toContainText("Restore requested");
          await expect(one).toContainText("The law forbids it");
        }
        await expect(page.getByText(LEFT).filter({ visible: true })).toHaveCount(0);
      };
      await isTold();
      for (const n of [0, 1, 2]) {
        await waits.nth(n).getByRole("button", { name: "All right" }).click();
      }
      await undone(page);
      for (const n of [0, 1, 2]) await expect(waits.nth(n).getByRole("button", { name: "All right" })).toHaveAttribute("aria-pressed", "true");
      await expect(approve(page)).toBeEnabled();
      await page.reload();
      await expect(waits).toHaveCount(0);
      await isTold();
    });

    test("what the agent did names its requirement too", async ({ page }) => {
      await changed("did");
      const on = ["contract/orders/l7", "contract/orders/list"];
      for (const one of on) await trial.ask("page", { do: "say", project: agent.project, plan: "did", args: { on: one, words: "Shorter, please" } });
      const all = (await agent.read("did")).lines.filter(({ by }: { by: string }) => by === "owner");
      await again("did", { build: "Middle. One agent" }, { handled: all.map(({ n }: { n: number }) => ({ n, did: "done", how: "It is shorter" })) });
      await page.goto(`${trial.page}/#/${agent.project}/did/plan`);
      const answered = page.locator(".answered").getByRole("article");
      await expect(answered.nth(0)).toContainText("New 7");
      await expect(answered.nth(1)).toContainText("All orders stand in one list");
    });

    test("a decision where they took no way changes and goes without a line, and then it has no reason, and no answer of theirs", async ({ page }) => {
      const at = `${await agent.sends("untold", plain({ "decisions/d1": small(1), "decisions/d2": small(2) }))}/plan`;
      await yes("untold");
      const isUntold = async (text: string) => {
        expect((await agent.read("untold")).lines).toEqual([]);
        await page.goto(at);
        await page.reload();
        const one = changes(page).filter({ hasText: text });
        await expect(one).toHaveCount(1);
        await expect(one).toContainText("No reason given");
        await expect(one.getByRole("button", { name: PUT_BACK })).toBeVisible();
        await expect(page.getByText(LEFT).filter({ visible: true })).toHaveCount(0);
      };
      await again("untold", { "decisions/d1": { ...small(1), decided: "Way 7", name: "Way 7" } });
      await isUntold("Way 7");
      await again("untold", {}, { remove: ["decisions/d2"] });
      await isUntold("Way 2");
    });

    test("the link in the bar leads to a sentence that they wrote anew and didn’t send, when its line is gone", async ({ page }) => {
      const at = `${await agent.sends("anew", plain({ "contract/orders/export": line("The list can be exported"), "setup/key": { what: "Make a key", how: "In its settings", name: "Make a key" } }))}/plan`;
      // Another one stands there too, so that not just any words do.
      for (const [on, opens, words] of [["setup/key", "Change", "About the key"], ["contract/orders/export", "Rewrite", "The list can be exported as a table"]] as const) {
        await page.goto("about:blank");
        await page.goto(`${at}/whole/${encodeURIComponent(on)}`);
        await pop(page).getByRole("button", { name: opens }).filter({ visible: true }).click();
        await pop(page).getByRole("textbox").filter({ visible: true }).fill(words);
      }
      await again("anew", { build: "Middle. One agent" }, { remove: ["contract/orders/export", "setup/key"] });
      await page.goto("about:blank");
      await page.goto(at);
      const first = page.locator(".approval .unsent").first();
      await expect(first).toBeVisible();
      const words = await first.locator("p").first().innerText();
      await jump(page).click();
      await page.waitForTimeout(500);
      await expect(page.getByText(words, { exact: true }).filter({ visible: true }).first()).toBeInViewport({ ratio: 1 });
      await expect(pop(page)).toHaveCount(0);
    });

    test("a slow second press on what the agent chose is no look at a decision, and to go on from one is", async ({ page }) => {
      const at = await agent.sends("slow", plain({ "decisions/d1": small(1), "decisions/d2": small(2), "decisions/d3": small(3) }));
      const seen = async () => Object.keys((await agent.read("slow")).seen);
      for (const part of [0.1, 0.5, 0.9]) {
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        const { x, y, width, height } = (await page.getByRole("button", { name: "Way 2" }).boundingBox())!;
        await page.mouse.click(x + width / 2, y + height * part);
        await expect(pop(page)).toBeVisible();
        await page.waitForTimeout(800);
        await page.mouse.click(x + width / 2, y + height * part);
        await page.waitForTimeout(1000);
        expect(await seen(), `${part} of its height`).toEqual([]);
      }
      const leaves = { d1: () => pop(page).getByRole("button", { name: "Close" }).click(), d2: () => page.keyboard.press("Escape"), d3: () => page.mouse.click(2, 2) };
      const all: string[] = [];
      for (const [key, leave] of Object.entries(leaves)) {
        await page.goto("about:blank");
        await page.goto(`${at}/plan/${encodeURIComponent(`chose/${key}`)}`);
        await expect(pop(page).getByRole("heading", { level: 2, name: `Small thing ${key.slice(1)}` })).toBeVisible();
        await leave();
        all.push(key);
        await expect.poll(async () => (await seen()).sort()).toEqual(all);
      }
    });

    test("a press that isn’t saved is told by the name of its button", async ({ page, context }) => {
      await page.goto(await changed("named", [4, 7]));
      const waits = asks(page);
      await expect(waits).toHaveCount(2);
      for (const [text, name] of [["Old 4", "Accept"], ["Old 7", "Accept"]] as const) {
        await context.setOffline(true);
        await waits.filter({ hasText: text }).getByRole("button", { name }).click();
        await expect(page.getByRole("alert").filter({ visible: true })).toContainText(`“${name}”`, { timeout: 20_000 });
        await expect(page.getByRole("alert").filter({ visible: true })).not.toContainText("All right");
        await context.setOffline(false);
      }
    });

    test("a reason that they approved before was for an earlier change", async ({ page }) => {
      const at = await changed("twice");
      await yes("twice");
      await again("twice", { "contract/orders/l7": line("Newer 7"), short: { gets: "A better list", lost: [], was: reasons(EIGHT) } });
      await page.goto(at);
      await expect(asks(page).getByText("Newer 7")).toBeVisible();
      await expect(page.getByText("Reason 7").filter({ visible: true })).toHaveCount(0);
    });

    test("the window of Approve has first what is lost and when, then one line each for what changed and for the setup", async ({ page }) => {
      const lost = [{ what: "Orders before 2020", when: "On Sunday" }, { what: "The names of buyers", when: "On Sunday" }];
      const at = await changed("lost");
      await again("lost", { "contract/orders/more": line("One more"), "setup/key": { what: "Make a key", how: "In its settings", name: "your mail key" }, short: { gets: "A fast list", lost: [...lost, { what: "The address of the shop", later: true }], was: reasons(EIGHT) } });
      await page.goto(at);
      // A loss that belongs to no decision stands under Summary. No strip stands above the bar.
      for (const { what } of lost) await expect(page.locator(".approval li").filter({ hasText: what })).toContainText("Danger");
      await approve(page).click();
      const box = pop(page);
      for (const { what } of lost) await inSight(box, what);
      await expect(box.locator(".before-yes .head-of")).toHaveText("Danger3");
      // The rest opens in place.
      await expect(box.getByText("Old 1", { exact: true }).filter({ visible: true })).toHaveCount(0);
      for (const row of [/^Changes 9$/, /^Your setup 1/]) await box.getByRole("button", { name: row }).click();
      const text = await box.locator(".before-yes").innerText();
      const order = ["Danger", "On Sunday", "Lost for good", lost[0]!.what, lost[1]!.what, "Can’t change later", "The address of the shop", "Changes", "Removed", "Old 1", "Reason 1", "Replaced", "Old 7", "New 7", "Reason 7", "New", "One more", "Your setup", "Nothing is built until this is done", "your mail key"];
      let from = 0;
      for (const one of order) {
        const is = text.indexOf(one, from);
        expect(is, `${one} in its turn`).toBeGreaterThanOrEqual(0);
        from = is + one.length;
      }
      expect(await stage("lost")).toBe("with the owner");
      await sure(page).click();
      await expect.poll(() => stage("lost"), { timeout: 10_000 }).toBe("approved");
    });

    test("what opens stands in the middle, closes in four ways, and keeps what was typed", async ({ page }) => {
      const at = await agent.sends("opens", example());
      await page.goto(`${at}/plan`);
      const opens = page.getByRole("button", { name: "Whole plan" });
      const ways = {
        cross: () => pop(page).getByRole("button", { name: "Close" }).click(),
        beside: () => page.mouse.click(4, viewport.height / 2),
        Escape: () => page.keyboard.press("Escape"),
        Back: () => page.goBack(),
      };
      for (const [way, closes] of Object.entries(ways)) {
        await opens.click();
        await expect(pop(page), way).toBeVisible();
        const { x, y, width, height } = (await pop(page).boundingBox())!;
        expect(Math.abs(x + width / 2 - viewport.width / 2)).toBeLessThan(2);
        expect(Math.abs(y + height / 2 - viewport.height / 2)).toBeLessThan(2);
        // Nothing behind it is under the finger.
        expect(await approve(page).evaluate((one) => {
          const { x, y, width, height } = one.getBoundingClientRect();
          return one.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        })).toBe(false);
        await closes();
        await expect(pop(page), way).toHaveCount(0);
        await expect(page).toHaveURL(`${at}/plan`);
      }
      // One subject at a time: a row turns to its page, and Back turns back.
      await opens.click();
      await pop(page).getByRole("button", { name: /A deleted user can't sign in/ }).click();
      await expect(pop(page).getByRole("heading", { level: 2 }).filter({ visible: true })).toHaveText("A deleted user can't sign in");
      await expect(pop(page).getByText("It says that there is no such user")).toBeVisible();
      await pop(page).getByRole("button", { name: "Back" }).click();
      await expect(pop(page).getByRole("heading", { level: 2, name: example().short.gets })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await pop(page).getByRole("textbox").fill("Why not today?");
      await page.keyboard.press("Escape");
      await expect(approve(page)).toBeDisabled();
      await expect(page.locator(".bar")).toContainText("Not sent: Change");
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await expect(pop(page).getByRole("textbox")).toHaveValue("Why not today?");
      await pop(page).getByRole("button", { name: "Send", exact: true }).click();
      await expect.poll(async () => (await agent.todo("opens")).map((one: { words?: string }) => one.words)).toContain("Why not today?");
    });

    test("a double press on the cross presses nothing that lies behind it", async ({ browser }) => {
      const context = await browser.newContext({ viewport, hasTouch: name === "phone", isMobile: name === "phone" });
      const page = await context.newPage();
      await trial.known(page);
      const at = await changed("cross");
      const cross = pop(page).getByRole("button", { name: "Close" });
      const back = changes(page).nth(6).getByRole("button", { name: PUT_BACK });
      const press = async (x: number, y: number) => {
        if (name === "phone") return page.touchscreen.tap(x, y);
        await page.mouse.move(x, y);
        for (const clickCount of [1, 2]) {
          await page.mouse.down({ clickCount });
          await page.mouse.up({ clickCount });
          await page.waitForTimeout(120);
        }
      };
      await page.goto(`${at}/ask`);
      const { x, y, width, height } = (await cross.boundingBox())!;
      const [X, Y] = [x + width / 2, y + height / 2];
      await cross.click();
      // The page is scrolled so that a button lies right there. Its place in a line is put right too: any text may be that long.
      await expect(pop(page)).toHaveCount(0);
      await back.evaluate((one, [x, y]) => {
        const to = () => one.getBoundingClientRect();
        scrollBy(0, to().y + to().height / 2 - y!);
        one.style.translate = `${x! - to().x - to().width + 24}px ${y! - to().y - to().height / 2}px`;
      }, [X, Y]);
      const isThere = () => back.evaluate((one, [x, y]) => one.contains(document.elementFromPoint(x!, y!)), [X, Y]);
      expect(await isThere()).toBe(true);
      await page.evaluate(() => void (location.hash += "/ask"));
      await expect(cross).toBeVisible();
      await press(X, Y);
      if (name === "phone") {
        await page.waitForTimeout(120);
        await press(X, Y);
      }
      await expect(pop(page)).toHaveCount(0);
      expect(await isThere()).toBe(true);
      await page.waitForTimeout(1000);
      expect((await agent.read("cross")).lines).toEqual([]);
      // By itself that button does work.
      await back.click();
      await undone(page);
      await expect.poll(async () => (await agent.read("cross")).lines.length).toBe(1);
      await context.close();
    });

    for (const [closer, lies] of [["cross", "Revert"], ["Cancel", "Revert"], ["beside", "Revert"], ["cross", "a box under Setup"], ["beside", "Next"]] as const) {
      test(`a second press where they closed a window does nothing at first, and counts later: ${closer}, over ${lies}`, async ({ browser }) => {
        test.setTimeout(60_000);
        const context = await browser.newContext({ viewport, hasTouch: name === "phone", isMobile: name === "phone" });
        const page = await context.newPage();
        await trial.known(page);
        const sent: string[] = [];
        page.on("request", (one) => {
          const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
          if (ask && !["read", "list", "todo"].includes(ask.do)) sent.push(JSON.stringify(ask.args));
        });
        const input = await context.newCDPSession(page);
        /** With the time of the finger, so that a slow computer makes no late press of a quick one. */
        const press = async (x: number, y: number, timestamp: number, clickCount: number) => {
          if (name === "phone") {
            await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }], timestamp });
            await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp });
          } else for (const type of ["mousePressed", "mouseReleased"] as const) await input.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount, timestamp });
        };
        let what = page.locator(".to-next");
        if (lies === "Next") await page.goto(`${await agent.sends("closes", plan())}/decide/orders`);
        else {
          const at = await changed("closes");
          await again("closes", { "setup/key": { what: "Make a key", how: "In its settings", name: "your key" } });
          await page.goto(at);
          what = lies === "Revert" ? changes(page).nth(6).getByRole("button", { name: PUT_BACK }) : page.locator(".approval .part-of label");
        }
        await expect(what).toBeVisible();
        const opens = async () => {
          await page.evaluate((to) => void (location.hash += to), closer === "Cancel" ? "/approve" : lies === "Next" ? "/whole" : "/ask");
          // Its size goes by its letters. It moves no more then.
          await page.evaluate(() => document.fonts.ready);
          await pop(page).getByRole("button", { name: "Close", exact: true }).click({ trial: true });
        };
        await opens();
        const from = closer === "beside" ? (lies === "Next" ? what : undefined) : pop(page).getByRole("button", { name: closer === "cross" ? "Close" : "Cancel", exact: true });
        const box = from ? (await from.boundingBox())! : { x: name === "phone" ? viewport.width / 2 : 200, y: name === "phone" ? 120 : viewport.height / 2, width: 0, height: 0 };
        const [X, Y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.keyboard.press("Escape");
        await expect(pop(page)).toHaveCount(0);
        // The page is scrolled so that it lies right there. Its place in a line is put right too.
        if (lies !== "Next") {
          await what.evaluate((one, [x, y]) => {
            const to = () => one.getBoundingClientRect();
            scrollBy(0, to().y + to().height / 2 - y!);
            // Over whatever else of the page is there.
            Object.assign((one as HTMLElement).style, { position: "relative", zIndex: "1" });
            // Never over the edge, or the phone makes the whole page smaller.
            const left = Math.max(0, Math.min(x! - to().width / 2, document.documentElement.clientWidth - to().width));
            (one as HTMLElement).style.translate = `${left - to().x}px ${y! - to().y - to().height / 2}px`;
          }, [X, Y]);
        }
        const isThere = () => what.evaluate((one, [x, y]) => one.contains(document.elementFromPoint(x!, y!)), [X, Y]);
        const waits = () => waitingOf(page, agent.project, "closes");
        /** Closes the window, and presses there again so long after that. */
        const twice = async (gap: number) => {
          expect(await isThere()).toBe(true);
          // These two are a pair of their own, and not the third press of the last one.
          await page.waitForTimeout(1000);
          await opens();
          const begun = Date.now() / 1000;
          await press(X, Y, begun, 1);
          await expect(pop(page)).toHaveCount(0);
          expect(await isThere()).toBe(true);
          await page.waitForTimeout(Math.max(0, gap - (Date.now() - begun * 1000)));
          await press(X, Y, begun + gap / 1000, gap < 500 ? 2 : 1);
          await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
        };
        const address = page.url();
        for (const gap of [1, 150, 300, 450, 650]) {
          await twice(gap);
          expect([await waits(), sent, page.url()], `${gap} ms`).toEqual([[], [], address]);
        }
        // Anywhere else a press counts at once.
        await opens();
        const other = page.locator(lies === "Next" ? ".bar .to-end" : ".bar .ask");
        const its = (await other.boundingBox())!;
        const begun = Date.now() / 1000;
        await press(X, Y, begun, 1);
        await expect(pop(page)).toHaveCount(0);
        await press(its.x + 9, its.y + its.height / 2, begun + 0.1, 1);
        if (lies === "Next") {
          await expect(page).toHaveURL(/\/plan$/);
          await page.goBack();
          await expect(what).toBeVisible();
          // The bar takes nothing at first after another screen.
          await comes(page);
        } else {
          await expect(pop(page).getByRole("textbox")).toBeVisible();
          await page.keyboard.press("Escape");
          await expect(pop(page)).toHaveCount(0);
        }
        expect(sent).toEqual([]);
        await twice(900);
        if (lies === "Next") await expect.poll(async () => Object.keys((await agent.read("closes")).seen), { timeout: 15_000 }).toEqual(["orders"]);
        else if (lies === "Revert") await expect.poll(async () => (await agent.read("closes")).lines.filter(({ by }: { by: string }) => by === "owner").length, { timeout: 15_000 }).toBe(1);
        else await expect.poll(async () => Object.keys((await agent.read("closes")).ready), { timeout: 15_000 }).toEqual(["key"]);
        expect(sent).toHaveLength(1);
        await context.close();
      });
    }

    test("nothing shows below the bar, at any height and zoom", async ({ browser }) => {
      test.setTimeout(90_000);
      const at = await changed("edge", [4]);
      for (const deviceScaleFactor of [1, 1.1, 1.25]) {
        const context = await browser.newContext({ viewport, deviceScaleFactor });
        const page = await context.newPage();
        await trial.known(page);
        await page.goto(at);
        await expect(changes(page)).toHaveCount(8);
        for (const height of [500, 617, 733, 900, 901, 1200]) {
          await page.setViewportSize({ width: viewport.width, height });
          for (const part of [0, 0.37, 1]) {
            const bottom = await page.evaluate((part) => {
              scrollTo(0, part * document.documentElement.scrollHeight);
              return document.querySelector(".bar .box")!.getBoundingClientRect().bottom;
            }, part);
            const picture = (await page.screenshot()).toString("base64");
            // Every line of the picture below the bar has one color.
            const lines = await page.evaluate(async ([picture, from]) => {
              const image = new Image();
              image.src = `data:image/png;base64,${picture}`;
              await image.decode();
              const canvas = new OffscreenCanvas(image.width, image.height);
              const context = canvas.getContext("2d")!;
              context.drawImage(image, 0, 0);
              const wrong: number[] = [];
              for (let y = from as number; y < image.height; y++) {
                const { data } = context.getImageData(0, y, image.width, 1);
                // One step of 255 is only how the browser rounds.
                if (data.some((value, n) => Math.abs(value - data[n % 4]!) > 1)) wrong.push(y - image.height);
              }
              return wrong;
            }, [picture, Math.ceil((bottom + 2) * deviceScaleFactor)] as const);
            expect(lines, `${height} high, zoom ${deviceScaleFactor}, at ${part}`).toEqual([]);
          }
        }
        await context.close();
      }
    });

    test("another way for a small decision reaches the agent at once", async ({ page }) => {
      const at = await agent.sends("way", plain({ "decisions/d1": small(1), "decisions/d2": small(2), short: { gets: "A list", lost: [] } }));
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Way 2" }).click();
      // They looked at it once they go on from it.
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect.poll(async () => Object.keys((await agent.read("way")).seen)).toEqual(["d2"]);
      await page.getByRole("button", { name: "Way 2" }).click();
      const way = pop(page).locator(".way-of").filter({ hasText: "Other 2" });
      await expect(way.getByRole("heading", { name: "Another way" })).toBeVisible();
      await way.getByRole("button", { name: "Use this instead" }).click();
      await undone(page);
      await expect(way.getByRole("button", { name: "Requested" })).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => (await agent.todo("way")).map((one: { words?: string }) => one.words)).toContain("Other 2");
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("button", { name: "Other 2" })).toContainText("Your choice");
      await expect(approve(page)).toBeDisabled();
    });

    test("the ways of a decision keep their order until its window is closed", async ({ page, context }) => {
      // The address is new at once, and the page hears of that later. Here only when the check lets it.
      await page.addInitScript(() => {
        const mine = window as unknown as { isHeld?: boolean };
        addEventListener("hashchange", (e) => mine.isHeld && e.stopImmediatePropagation(), true);
      });
      const at = await agent.sends("order", plain({ "decisions/d1": small(1), short: { gets: "A list", lost: [] } }));
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Way 1" }).click();
      const way = pop(page).locator(".way-of").filter({ hasText: "Other 1" });
      await way.getByRole("button", { name: "Use this instead" }).click();
      await undone(page);
      await expect(way.getByRole("button", { name: "Requested" })).toHaveAttribute("aria-pressed", "true");
      const ways = pop(page).locator(".way-of").filter({ visible: true }).locator("b");
      await expect(ways).toHaveText(["Way 1", "Other 1"]);

      const other = await context.newPage();
      await trial.known(other);
      await other.goto(trial.page);
      await page.evaluate(() => Object.assign(window, { isHeld: true, drew: new Promise<void>((drew) => addEventListener("storage", () => requestAnimationFrame(() => requestAnimationFrame(() => drew())), { once: true })) }));
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect.poll(() => page.evaluate(() => location.hash.endsWith("/plan"))).toBe(true);
      // Whatever another tab keeps draws the page anew.
      await other.evaluate(() => localStorage.setItem("blueprint/other", "1"));
      await page.evaluate(() => (window as unknown as { drew: Promise<void> }).drew);
      await expect(ways).toHaveText(["Way 1", "Other 1"]);
      await page.evaluate(() => {
        (window as unknown as { isHeld: boolean }).isHeld = false;
        dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await expect(pop(page)).toHaveCount(0);
      // When it opens again, their own way is the first.
      await page.getByRole("button", { name: "Other 1" }).click();
      await expect(ways).toHaveText(["Other 1", "Way 1"]);
    });

    test("one press on Approve, and two quick ones, approve nothing", async ({ page }) => {
      const at = await agent.sends("one", example());
      for (const clickCount of [1, 2, 3]) {
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        await approve(page).click({ clickCount, delay: 30 });
        await expect(sure(page)).toBeVisible();
        await page.waitForTimeout(6000);
        expect(await stage("one")).toBe("with the owner");
        await expect(pop(page)).toBeVisible();
      }
      // A press beside it doesn't close it: the button that opened it lies there. These do.
      const box = (await approve(page).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(pop(page)).toBeVisible();
      await pop(page).getByRole("button", { name: "Cancel" }).click();
      await expect(pop(page)).toHaveCount(0);
      expect((await agent.read("one")).stage).toBe("with the owner");
    });

    test("Undo takes a yes back, also after two quick presses on Approve", async ({ page }) => {
      const at = await agent.sends("undo", example());
      await page.goto(`${at}/plan`);
      await approve(page).dblclick();
      await sure(page).dblclick();
      await expect(undo(page)).toBeVisible();
      await undo(page).click();
      await expect(approve(page)).toBeEnabled();
      await page.waitForTimeout(5500);
      expect(await stage("undo")).toBe("with the owner");
    });

    test("after the yes the window closes, and the progress stands on top, with Undo and then Stop", async ({ page }) => {
      const at = await agent.sends("stays", example());
      await page.goto(`${at}/plan`);
      await approve(page).click();
      const its = (await sure(page).boundingBox())!;
      await sure(page).click();
      await expect(pop(page)).toHaveCount(0);
      const title = progress(page).getByRole("heading", { level: 2 });
      await expect(title).toHaveText("Approving");
      await expect(undo(page)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => scrollY)).toBe(0);
      expect(await changesAt(page, its)).toEqual([]);
      const place = (await undo(page).boundingBox())!;
      await undo(page).click();
      await expect(progress(page)).toHaveCount(0);
      await page.waitForTimeout(5500);
      expect(await stage("stays")).toBe("with the owner");
      await approves(page);
      expect(await stage("stays")).toBe("with the owner");
      await expect(title).toHaveText("Your turn", { timeout: 10_000 });
      await expect(approved(page)).toBeVisible();
      expect(await stage("stays")).toBe("approved");
      // Stop took the place of Undo. Right then a press there counts for nothing, and a later one stops the building.
      const now = (await stop(page).boundingBox())!;
      expect([now.x + now.width, now.y, now.height].map(Math.round)).toEqual([place.x + place.width, place.y, place.height].map(Math.round));
      await page.waitForTimeout(1000);
      await stop(page).click();
      await expect(title).toHaveText("Stopped");
      await expect(progress(page)).toContainText("Nobody builds until you approve again.");
      await expect(stop(page)).toHaveCount(0);
      expect(await stage("stays")).toBe("with the owner");
      // Another page stands under the finger, so for a moment no press counts.
      await page.waitForTimeout(800);
      await approves(page);
      await expect(approved(page)).toBeVisible({ timeout: 10_000 });
    });

    test("the progress has the setup, the tasks in their order, and a word only for what Blueprint knows", async ({ page }) => {
      const task = (title: string, more = {}) => ({ title, checks: [{ does: "Look", gives: "It is there" }], ...more });
      const at = await agent.sends("steps", plain({ "steps/mail": task("The mail", { depends_on: ["list"] }), "steps/log": task("The log", { depends_on: ["mail"] }), "setup/key": { what: "Make a key", how: "In its settings", name: "your mail key" } }));
      await page.goto(`${at}/plan`);
      await approves(page);
      await expect(approved(page)).toBeVisible({ timeout: 10_000 });
      const build = progress(page).getByRole("button", { name: /^Build/ });
      await expect(build).toHaveText("Build After setup", { useInnerText: true });
      await expect(progress(page).getByText("Nothing is built until this is done")).toBeVisible();
      await expect(progress(page).getByText("Test After build")).toBeVisible();
      await build.click();
      await expect(progress(page).locator(".tasks li")).toHaveText([/The list$/, /The mail$/, /The log$/]);
      await progress(page).getByRole("checkbox", { name: /your mail key/ }).click();
      await expect(progress(page).getByRole("heading", { level: 2 })).toHaveText("Agent’s turn");
      // Nobody reported anything, so nothing is said of it.
      await expect(build).toHaveText(/^Build\s*$/, { useInnerText: true });
      // The setup folded, so the tasks moved up. What moved takes no press for a moment.
      await page.waitForTimeout(800);
      await progress(page).getByRole("button", { name: "The mail" }).click();
      await expect(pop(page).getByRole("heading", { level: 2, name: "The mail" })).toBeVisible();
      // Opened anew it stands there too, and what is done is one line.
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      await expect(approved(page)).toBeVisible();
      await expect(progress(page).getByRole("button", { name: /^Setup/ })).toHaveText("Setup Done");
      await stop(page).click();
      await expect.poll(() => stage("steps")).toBe("with the owner");
    });

    for (const [id, says] of [["store", "Not approved. Blueprint can’t save right now."], ["away", "Not approved. Your yes didn’t go out."]] as const) {
      test(`a yes that isn’t saved, ${id}, takes the progress away, is told in the bar, and can be pressed again`, async ({ page }) => {
        const at = await agent.sends(id, example());
        await page.goto(`${at}/plan`);
        await page.route("**/ask", async (route) => {
          const ask = route.request().postDataJSON();
          if (ask.do !== "approve") return route.continue();
          if (id === "away") return route.abort();
          await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
        });
        await approves(page);
        const told = page.locator(".bar").getByRole("alert");
        await expect(told).toContainText(says, { timeout: 25_000 });
        await expect(told).toBeInViewport({ ratio: 1 });
        await expect(progress(page)).toHaveCount(0);
        expect(await stage(id)).toBe("with the owner");
        await page.unroute("**/ask");
        // Another page stands under the finger, so for a moment no press counts.
        await page.waitForTimeout(800);
        await approves(page);
        await expect.poll(() => stage(id), { timeout: 15_000 }).toBe("approved");
      });
    }

    /** Their yes is under way, and fails when they say so. */
    const holdsYes = async (page: Page, id: string, more: object = {}) => {
      const at = await agent.sends(id, { ...example(), ...more });
      const fails = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "approve") return route.continue();
        await fails.promise;
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      await page.goto(`${at}/plan`);
      await approves(page);
      await expect(progress(page)).toBeVisible();
      // The last one is the store's: the Undo is over.
      await expect(undo(page)).toBeHidden({ timeout: 9000 });
      return fails.resolve;
    };
    const NOT_APPROVED = "Not approved. Blueprint can’t save right now.";

    test("a yes that fails takes the progress away only after a press, and after the keyboard left it", async ({ page }) => {
      for (const how of ["mouse", "keyboard"]) {
        const fails = await holdsYes(page, `held-${how}`);
        const box = progress(page).getByRole("checkbox");
        if (how === "keyboard") {
          await box.focus();
          await page.keyboard.press("Tab");
        } else {
          const { x, y } = (await progress(page).getByRole("heading").boundingBox())!;
          await page.mouse.move(x + 5, y + 5);
          await page.mouse.down();
        }
        fails();
        await expect(page.locator(".bar").getByRole("alert")).toContainText(NOT_APPROVED, { timeout: 15_000 });
        await page.waitForTimeout(500);
        await expect(progress(page).getByRole("heading")).toHaveText("Not approved");
        if (how === "keyboard") {
          await expect(progress(page).locator(":focus")).toHaveCount(1);
          await page.locator(".plan-title").focus();
        } else await page.mouse.up();
        await expect(progress(page)).toHaveCount(0);
        await page.unrouteAll({ behavior: "wait" });
        await page.goto("about:blank");
      }
    });

    test("whoever reads further down stays there when a yes fails, and the bar tells them", async ({ page }) => {
      const lost = Array.from({ length: 30 }, (_, n) => ({ what: `Record ${n + 1}` }));
      const fails = await holdsYes(page, "reads", { short: { gets: "A list", lost } });
      const last = page.locator(".approval > *").last();
      await page.mouse.wheel(0, 20_000);
      await expect.poll(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 1)).toBe(true);
      expect(await progress(page).evaluate((one) => one.getBoundingClientRect().bottom)).toBeLessThan(0);
      const { y } = (await last.boundingBox())!;
      fails();
      await expect(page.locator(".bar").getByRole("alert")).toContainText(NOT_APPROVED, { timeout: 15_000 });
      await expect(progress(page)).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
      expect(Math.abs((await last.boundingBox())!.y - y)).toBeLessThanOrEqual(1);
    });

    test("the window closes with a yes from another tab, and a newer plan takes a yes back", async ({ page, context }) => {
      const at = await agent.sends("tabs", example());
      await page.goto(`${at}/plan`);
      await approve(page).click();
      await yes("tabs");
      await expect(approved(page)).toBeVisible({ timeout: 15_000 });
      await expect(pop(page)).toHaveCount(0);
      const other = await context.newPage();
      await trial.known(other);
      const newer = await agent.sends("newer", example());
      await other.goto(`${newer}/plan`);
      await approves(other);
      await again("newer", { about: "Another one" });
      await expect(other.locator(".bar")).toContainText("nothing is approved", { timeout: 15_000 });
      await expect(progress(other)).toHaveCount(0);
      await expect(approve(other)).toBeDisabled();
      expect(await stage("newer")).toBe("with the owner");
    });

    test("the window keeps its height, and Approve its place, whatever opens in it", async ({ page }) => {
      const lost = Array.from({ length: 9 }, (_, n) => ({ what: `The bills of ${n + 1}`, when: "When a user is deleted", ...(n > 0 && { more: `Backups of ${n + 1} have them for thirty days` }) }));
      const at = await agent.sends("height", plain({ "decisions/d1": { ...small(1), lost: lost[1]!.what }, "decisions/d2": small(2), "setup/key": { what: "Make a key", how: "In its settings", name: "your mail key" }, short: { gets: "A list", lost } }));
      await page.goto(`${at}/plan`);
      await approve(page).click();
      const box = pop(page);
      const places = async () => [await box.boundingBox(), await sure(page).boundingBox()];
      const before = await places();
      await expect(box.locator(".losses > li")).toHaveCount(3);
      // Nothing more is said of the first one, so it has no arrow.
      await expect(box.locator(".losses > li").first().getByRole("button")).toHaveCount(0);
      await box.getByRole("button", { name: lost[1]!.what }).click();
      await expect(box.getByText("Backups of 2 have them for thirty days", { exact: true })).toBeVisible();
      await expect(box.getByText("Decided by agent: Way 1")).toBeVisible();
      expect(await places()).toEqual(before);
      await box.getByRole("button", { name: "Show all 9" }).click();
      await expect(box.locator(".losses > li")).toHaveCount(9);
      expect(await places()).toEqual(before);
      for (const [row, inside] of [["Not reviewed", "Way 2"], ["Your setup", "your mail key"]] as const) {
        await box.getByRole("button", { name: new RegExp(`^${row}`) }).click();
        await expect(box.locator(".read").getByText(inside, { exact: true })).toBeVisible();
        expect(await places()).toEqual(before);
      }
      await box.getByRole("button", { name: "Show less" }).click();
      await expect(box.locator(".losses > li")).toHaveCount(3);
      expect(await places()).toEqual(before);
    });

    test("the link to the other changes and the whole plan count the same, each place once", async ({ page }) => {
      const first = { ...example(), odd: "One", "steps/more": { title: "One more step", checks: [{ does: "Look", gives: "It is there" }] } };
      const at = await agent.sends("count", first);
      await page.goto(`${at}/plan`);
      await approves(page);
      await expect.poll(() => stage("count"), { timeout: 15_000 }).toBe("approved");
      const ask = "contract/delete-user/ask";
      const { rev } = await agent.run({ do: "write", plan: "count", args: { rev: (await agent.read("count")).rev, set: { title: "Another title", odd: "Two", short: { ...first.short, limit: "Only in the list", was: [{ line: "delete-user/ask", name: "Asked twice", why: "One press is quickly done" }] }, [ask]: { ...first[ask], says: "It asks twice" } }, remove: ["steps/more"] } });
      await agent.run({ do: "send", plan: "count", args: { rev } });
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      // The requirement, and the step that is gone.
      await expect(changes(page)).toHaveCount(2);
      await page.getByRole("button", { name: "3 other changes" }).click();
      const top = pop(page).locator(".head-of").first();
      await expect(top).toHaveText("Changes5");
      const on = await marked(page).evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.on).sort());
      expect(on).toEqual([ask, "odd", "short", "steps/more", "title"]);
      // Three stand on top, by their names, and the link leads to the first one below.
      for (const name of ["Title", "Odd", "Step"]) await expect(pop(page).getByText(name, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      const below = page.locator(`.pop .to-page[data-to="${ask}"]`).filter({ visible: true });
      await pop(page).getByRole("button", { name: "2 more below" }).click();
      await expect(below).toBeInViewport({ ratio: 1 });
      await expect(below).toBeFocused();
      await page.getByRole("button", { name: "Close" }).click();

      // The window of Approve has the same numbers, and what they stand for opens in place.
      await approve(page).click();
      await expect(sure(page)).toBeVisible();
      const sureAt = await sure(page).boundingBox();
      await expect(pop(page).getByRole("button", { name: /^Changes 2$/ })).toBeVisible();
      const others = pop(page).getByRole("button", { name: "3 other changes" });
      await others.click();
      const list = pop(page).locator(".before-yes .read li");
      expect((await list.allInnerTexts()).map((one) => one.split("\n").filter(Boolean)).sort()).toEqual([
        ["Replaced", "Odd", "One", "Two"], ["Replaced", "Short texts"], ["Replaced", "Title", first.title, "Another title"],
      ]);
      expect(await sure(page).boundingBox()).toEqual(sureAt);
    });

    test("the link to what is marked below is right when all stand on top and when none does", async ({ page }) => {
      await page.goto("about:blank");
      for (const [id, set, says] of [["top", { title: "Another title" }, undefined], ["none", { about: "Another one", why: "Another reason" }, "2 below"]] as const) {
        const at = await agent.sends(`below-${id}`, plain({}));
        await yes(`below-${id}`);
        await again(`below-${id}`, set);
        await page.goto(`${at}/plan/whole`);
        await expect(pop(page).locator(".head-of").first()).toHaveText(`Changes${Object.keys(set).length}`);
        const link = pop(page).getByRole("button", { name: /below$/ });
        await (says ? expect(link).toHaveText(says) : expect(link).toHaveCount(0));
        if (!says) continue;
        await link.click();
        await expect(marked(page).first()).toBeFocused();
      }
    });

    test("the plan has one title on the screen and in the whole plan, and its own one stands there too", async ({ page }) => {
      const at = await agent.sends("titles", plain({ short: { gets: "You find an order in one place", lost: [] } }));
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("You find an order in one place");
      await page.getByRole("button", { name: "Whole plan" }).click();
      await expect(pop(page).getByRole("heading", { level: 2 }).filter({ visible: true }).first()).toHaveText("You find an order in one place");
      await expect(pop(page).getByText("Orders in a list", { exact: true }).filter({ visible: true })).toBeVisible();
    });

    test("the reason of a change that counts already isn't a change of its own", async ({ page }) => {
      const at = await agent.sends("reason", plain({ short: { gets: "A list", lost: [] } }));
      await yes("reason");
      const was = [{ line: "orders/list", name: "The list", why: "It was too long" }];
      await again("reason", { "contract/orders/list": line("Open orders stand in one list"), short: { gets: "A list", lost: [], was } });
      await page.goto(`${at}/plan`);
      await expect(changes(page)).toHaveCount(1);
      await expect(changes(page)).toContainText("It was too long");
      await expect(page.getByRole("button", { name: /other changes?$/ })).toHaveCount(0);
      await page.getByRole("button", { name: "Whole plan" }).click();
      await expect(pop(page).locator(".head-of").first()).toHaveText("Changes1");
      await expect(marked(page)).toHaveCount(1);
      // A reason for what isn't different is new by itself, and so is any other text there.
      for (const short of [{ gets: "A list", lost: [], was: [...was, { line: "orders/other", name: "Another", why: "It stands nowhere" }] }, { gets: "A long list", lost: [], was }]) {
        await again("reason", { short });
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        await expect(page.getByRole("button", { name: "1 other change", exact: true })).toBeVisible();
      }
    });

    test("what changed is in sight in the window of Approve, also below nine losses", async ({ page }) => {
      const lost = Array.from({ length: 9 }, (_, n) => ({ what: `The name, the address and the phone number of buyer ${n + 1}`, when: "When a user is deleted" }));
      const at = await agent.sends("sight", plain({ short: { gets: "A list", lost } }));
      await yes("sight");
      await again("sight", { title: "Another title", why: "Another reason", "contract/orders/list": line("Open orders stand in one list"), short: { gets: "A list", lost, was: [{ line: "orders/list", name: "The list", why: "It was too long" }] } });
      const rows = [/^Changes 1$/, "2 other changes"].map((name) => pop(page).getByRole("button", { name }));
      const opens = async (width: number, height: number) => {
        await page.goto("about:blank");
        await page.setViewportSize({ width, height });
        await page.goto(`${at}/plan`);
        await approve(page).click();
        await expect(sure(page)).toBeInViewport({ ratio: 1 });
      };
      await opens(viewport.width, viewport.height);
      for (const row of rows) {
        // Nothing lies over it, at its upper and its lower edge.
        expect(await row.evaluate((one) => {
          const { left, top, bottom } = one.getBoundingClientRect();
          return [top + 2, bottom - 2].every((y) => one.contains(document.elementFromPoint(left + 8, y)));
        })).toBe(true);
      }
      const before = await sure(page).boundingBox();
      for (const row of rows) await row.click();
      expect(await sure(page).boundingBox()).toEqual(before);
      // Where they are further down they stand in one line beside More, until they are in sight.
      for (const percent of [100, 200]) {
        await letters(page, percent);
        for (const [width, height] of name === "phone" ? [[320, 640], [390, 844], [844, 390], [640, 360]] : [[1280, 460], [1280, 720], [1440, 900]]) {
          const where = `${width} by ${height}, ${percent} %`;
          await opens(width!, height!);
          const both = pop(page).getByText("Changes 1 · 2 other changes", { exact: true });
          const isThere = async (one: Locator) => one.evaluate((one) => {
            const range = document.createRange();
            range.selectNodeContents(one);
            const window_ = one.closest("dialog")!.getBoundingClientRect();
            return one.checkVisibility({ visibilityProperty: true }) && [...range.getClientRects()].every(({ left, right, top, bottom }) => left >= window_.left && right <= window_.right && top >= window_.top && bottom <= window_.bottom);
          });
          const isFree = async (row: Locator) => row.evaluate((one) => {
            const { left, top, bottom } = one.getBoundingClientRect();
            return [top + 2, bottom - 2].every((y) => one.contains(document.elementFromPoint(left + 8, y)));
          });
          const more = pop(page).getByRole("button", { name: "More" });
          const areRows = async () => (await Promise.all(rows.map(isFree))).every(Boolean);
          expect((await isThere(both)) || (await areRows()), where).toBe(true);
          for (let turn = 0; turn < 40 && (await isThere(both)); turn++) {
            await more.click();
            await page.waitForTimeout(60);
          }
          expect(await isThere(both), where).toBe(false);
        }
      }
    });

    test("a late second press on the row of a decision can be taken back in sight, however late it comes", async ({ page }) => {
      const at = await agent.sends("late", plain({ "decisions/d1": small(1), short: { gets: "A list", lost: [] } }));
      const way = (name: string) => pop(page).locator(".way-of").filter({ has: page.getByText(name, { exact: true }) }).locator(".use").filter({ visible: true });
      const said = async () => (await agent.read("late")).lines.map((one: { words: string }) => one.words);
      for (const isLate of [false, true]) {
        await page.goto("about:blank");
        await page.goto(`${at}/plan/whole`);
        await pop(page).locator('.to-page[data-to="decisions/d1"]').filter({ visible: true }).click();
        await expect(way("Other 1")).toBeVisible();
        if (isLate) await page.waitForTimeout(900);
        const { x, y, width, height } = (await way("Other 1").boundingBox())!;
        await page.mouse.click(x + width / 2, y + height / 2);
        await expect(way("Other 1")).toHaveAccessibleName(/Sending/);
        await expect(way("Other 1")).toBeInViewport({ ratio: 1 });
        const back = pop(page).getByRole("button", { name: "Undo" });
        await expect(back).toBeInViewport({ ratio: 1 });
        if (isLate) continue;
        await back.click();
        await page.waitForTimeout(5500);
        expect(await said()).toEqual([]);
        await expect(way("Other 1")).toHaveText(/Use this instead/);
      }
      await undone(page);
      await expect(way("Other 1")).toHaveAccessibleName("Requested");
      await expect.poll(said).toEqual(["Other 1"]);
      // Nobody scrolled.
      await expect(way("Way 1")).toBeInViewport({ ratio: 1 });
      await way("Way 1").click();
      await undone(page);
      await expect(way("Way 1")).toHaveAccessibleName("In the plan");
      await expect(way("Other 1")).toHaveAccessibleName("Use this instead");
    });

    test("a plan that is sent while they read its draft is approved in the window too, with what is lost in it", async ({ page }) => {
      const lost = Array.from({ length: 9 }, (_, n) => ({ what: `The bills of ${n + 1}` }));
      const { rev } = await agent.run({ do: "write", plan: "draft", args: { rev: 0, set: plain({ "decisions/d1": small(1), short: { gets: "A list", lost } }) } });
      await page.goto(`${trial.page}/#/${agent.project}/draft/plan`);
      await expect(page.locator(".bar")).toContainText(/writing/);
      await agent.run({ do: "send", plan: "draft", args: { rev } });
      // Whatever leads on from there.
      const on = page.locator(".bar").getByRole("button", { name: /^(Approve|Show the new one)$/ }).and(page.locator(":not([aria-disabled=true])"));
      await expect(on).toHaveCount(1, { timeout: 15_000 });
      if ((await on.textContent()) !== "Approve") await on.click();
      await comes(page);
      await approve(page).click();
      await expect(sure(page)).toBeVisible();
      await expect(pop(page).locator(".before-yes .head-of")).toHaveText("Danger9");
      expect(await stage("draft")).toBe("with the owner");
      await sure(page).click();
      await expect.poll(() => stage("draft"), { timeout: 15_000 }).toBe("approved");
    });

    test("a way that they took and approved, and that the agent turned, stands under Changes everywhere, also after they looked at it", async ({ page }) => {
      const [one, two] = [small(1), small(2)];
      const at = await agent.sends("turned", plain({ "decisions/d1": one, "decisions/d2": two, short: { gets: "A list", lost: [] } }));
      const { marks } = await agent.read("turned");
      await trial.ask("page", { do: "say", project: agent.project, plan: "turned", args: { on: "decisions/d1", choose: "Other 1", saw: marks["decisions/d1"] } });
      const other = { ...one, decided: "Other 1", name: "Other 1", instead: [{ says: "Way 1", means: "Shorter", ...inShort("Way 1") }] };
      const [{ n }] = (await agent.read("turned")).lines;
      await again("turned", { "decisions/d1": other, "contract/orders/list": { ...line("All orders stand in one list"), detail: "In the other way" } }, { handled: [{ n, did: "done", how: "It is so now" }] });
      await yes("turned");
      await again("turned", { "decisions/d1": one }, { remove: ["decisions/d2"] });
      const looks = async (others: number) => {
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        const heading = page.locator(".changed > .head-of");
        await expect(heading).toContainText(/^Changes2since approval/);
        const card = changes(page).filter({ hasText: "Small thing 1" });
        await expect(card.locator("s")).toHaveText("Other 1");
        await expect(card).toContainText("Way 1");
        await expect(changes(page).filter({ hasText: "Small thing 2" })).toContainText("Removed");
        await expect(heading.getByRole("button")).toHaveCount(others > 0 ? 1 : 0);
        // The whole plan marks as many, and so does the window of the last press.
        await page.getByRole("button", { name: "Whole plan" }).click();
        await expect(pop(page).locator(".head-of").first()).toHaveText(`Changes${2 + others}`);
        await expect(marked(page)).toHaveCount(2 + others);
        await page.getByRole("button", { name: "Close" }).click();
        await page.goto(`${at}/plan/approve`);
        await pop(page).getByRole("button", { name: /^Changes 2$/ }).click();
        await expect(pop(page).locator(".before-yes .both s").filter({ hasText: "Other 1" })).toHaveCount(1);
        await expect(pop(page).getByRole("button", { name: /other changes?$/ })).toHaveCount(others > 0 ? 1 : 0);
      };
      await looks(0);
      await looks(0);
      await again("turned", { why: "Another reason" });
      await looks(1);
      await again("turned", { today: "Another one" });
      await looks(2);
    });

    test("a way that the agent turned from has its reason on the card, and without one it waits for them", async ({ page }) => {
      const one = small(1);
      const other = { ...one, decided: "Other 1", name: "Other 1", instead: [{ says: "Way 1", means: "Shorter", ...inShort("Way 1") }] };
      const list = { ...line("All orders stand in one list"), detail: "In the other way" };
      for (const why of ["It was too slow", undefined]) {
        const id = why ? "why" : "no-why";
        const at = await agent.sends(id, plain({ "decisions/d1": one, short: { gets: "A list", lost: [] } }));
        await trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on: "decisions/d1", choose: "Other 1", saw: (await agent.read(id)).marks["decisions/d1"] } });
        await again(id, { "decisions/d1": other, "contract/orders/list": list }, { handled: [{ n: (await agent.read(id)).lines[0].n, did: "done", how: "It is so now" }] });
        await yes(id);
        await again(id, { "decisions/d1": one, ...(why && { short: { gets: "A list", lost: [], was: [{ decision: "d1", name: "The other way", why }] } }) });
        await page.goto(`${at}/plan`);
        const card = changes(page);
        await expect(card).toHaveCount(1);
        await expect(card).toContainText(why ?? "No reason given");
        await expect(page.locator("#waits")).toHaveCount(0);
        await expect(card.getByRole("button", { name: "Accept" })).toHaveCount(why ? 0 : 1);
        await expect(page.getByRole("button", { name: /other changes?$/ })).toHaveCount(0);
        if (!why) {
          await expect(approve(page)).toBeDisabled();
          await expect(jump(page)).toHaveText("1 change needs your answer");
          await card.getByRole("button", { name: "Accept" }).click();
        }
        await expect(approve(page)).toBeEnabled({ timeout: 15_000 });
        await approve(page).click();
        await pop(page).getByRole("button", { name: /^Changes 1$/ }).click();
        await expect(pop(page).locator(".both .read > li")).toContainText(why ?? "No reason given");
        await pop(page).getByRole("button", { name: "Cancel" }).click();
        if (!why) continue;
        // They want their way back.
        await card.getByRole("button", { name: "Revert" }).click();
        await expect.poll(async () => (await agent.read(id)).lines.some((one: { on: string; back?: boolean }) => one.on === "decisions/d1" && one.back), { timeout: 15_000 }).toBe(true);
      }
    });

    test("their own way answers what the agent said there, so “Accept” after it isn’t told as lost, and nobody says that they accepted", async ({ page }) => {
      const one = small(1);
      const other = { ...one, decided: "Other 1", name: "Other 1", instead: [{ says: "Way 1", means: "Shorter", ...inShort("Way 1") }] };
      const at = await agent.sends("way-then-accept", plain({ "decisions/d1": one, short: { gets: "A list", lost: [] } }));
      const read = () => agent.read("way-then-accept");
      await trial.ask("page", { do: "say", project: agent.project, plan: "way-then-accept", args: { on: "decisions/d1", choose: "Other 1", saw: (await read()).marks["decisions/d1"] } });
      const list = { ...line("All orders stand in one list"), detail: "In the other way" };
      await again("way-then-accept", { "decisions/d1": other, "contract/orders/list": list }, { handled: [{ n: (await read()).lines[0].n, did: "done", how: "It is so now" }] });
      await yes("way-then-accept");
      await again("way-then-accept", { "decisions/d1": one });
      // Slow looks, so that whatever stands there only until the next one is seen.
      let isSlow = false;
      await page.route("**/ask", async (route) => {
        if (isSlow && route.request().postDataJSON().do === "read") await new Promise((resolve) => setTimeout(resolve, 1000));
        await route.continue();
      });
      await page.goto(`${at}/plan`);
      const card = changes(page);
      await card.locator(".cover").click();
      await pop(page).getByRole("button", { name: "Use this instead" }).filter({ visible: true }).first().click();
      await pop(page).getByRole("button", { name: "Close" }).click();
      const told = await page.evaluateHandle(() => {
        const all = new Set<string>();
        const look = () => {
          for (const one of document.querySelectorAll<HTMLElement>(".bar, .change")) for (const text of ["Not saved", "Accepted"]) if (one.innerText.includes(text)) all.add(text);
          requestAnimationFrame(look);
        };
        look();
        return all;
      });
      isSlow = true;
      await card.getByRole("button", { name: "Accept" }).click();
      await expect(page.locator(".bar")).toContainText("Change requested", { timeout: 15_000 });
      await page.waitForTimeout(2500);
      expect(await told.evaluate((all) => [...all])).toEqual([]);
      expect((await read()).lines.filter((line: { closed: boolean }) => !line.closed).map((line: { by: string; chosen?: boolean }) => [line.by, line.chosen])).toEqual([["owner", true]]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("“Accept” for a line that was never there stays told as not saved", async ({ page }) => {
      const at = await changed("never-there", [1]);
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "say" || !ask.args.taken) return route.continue();
        await route.continue({ postData: JSON.stringify({ ...ask, args: { ...ask.args, on: "line/99" } }) });
      });
      await page.goto(at);
      await asks(page).getByRole("button", { name: "Accept" }).click();
      await undone(page);
      await expect(page.locator(".bar")).toContainText("Not saved: your “Accept”.", { timeout: 15_000 });
      await page.waitForTimeout(3000);
      await expect(page.locator(".bar")).toContainText(/1\s*Not saved/);
    });

    test("their own yes for a plan with something taken out is no newer plan", async ({ page }) => {
      await page.goto(await changed("own-yes"));
      await approves(page);
      await expect(approved(page)).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(1500);
      await expect(page.getByRole("button", { name: "Show the new one" }).filter({ visible: true })).toHaveCount(0);
    });

    test("a sentence of their own that the agent changed stands under Changes, also after they took it", async ({ page }) => {
      const at = await agent.sends("own", plain({ short: { gets: "A list", lost: [] } }));
      await yes("own");
      const on = "contract/orders/list";
      await trial.ask("page", { do: "say", project: agent.project, plan: "own", args: { on, says: "Only open orders stand there", saw: (await agent.read("own")).marks[on] } });
      const mine = (await agent.read("own")).lines.find((one: { by: string }) => one.by === "owner");
      await again("own", { [on]: line("Orders of this year stand there") }, { handled: [{ n: mine.n, did: "not", how: "The old ones are elsewhere" }] });
      await page.goto(`${at}/plan`);
      const takes = page.locator("#waits").getByRole("button", { name: /^(Take it|All right)$/ }).and(page.locator(":not([aria-disabled=true])"));
      await expect(takes.first()).toBeVisible();
      while ((await takes.count()) > 0) {
        const n = await takes.count();
        await takes.first().click();
        await expect(takes).toHaveCount(n - 1, { timeout: 15_000 });
      }
      await expect(approve(page)).toBeEnabled({ timeout: 15_000 });
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      await expect(changes(page)).toHaveCount(1);
      for (const text of ["Your words", "Orders of this year stand there", "“Only open orders stand there”", "Accepted"]) await expect(changes(page)).toContainText(text);
      await expect(changes(page).locator("s")).toHaveText("All orders stand in one list");
      await approve(page).click();
      await expect(pop(page).getByRole("button", { name: /^Changes 1$/ })).toBeVisible();
    });

    test("words that aren't saved stay known when they had typed others there meanwhile", async ({ page }) => {
      const at = await agent.sends("words", plain({ short: { gets: "A list", lost: [] } }));
      const fails = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "say" || ask.args.words !== "The first one") return route.continue();
        await fails.promise;
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      await page.goto(`${at}/plan/ask`);
      const field = pop(page).getByRole("textbox").filter({ visible: true });
      await field.fill("The first one");
      await act(page, "Send").click();
      await field.fill("The second one");
      fails.resolve();
      await expect(page.locator(".act .to-lost")).toContainText("1", { timeout: 15_000 });
      await act(page, "Send").click();
      await expect.poll(async () => (await agent.read("words")).lines.map((one: { words: string }) => one.words), { timeout: 15_000 }).toEqual(["The second one"]);
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      await expect(page.locator(".act .to-lost")).toContainText("1");
      await comes(page);
      await page.locator(".act .to-lost button").click();
      await expect(pop(page)).toContainText("“The first one”");
    });

    test("what the agent didn't state is said, also beside the loss of a decision", async ({ page }) => {
      await without(page, (plan) => delete plan.short.lost);
      const lost = "The old orders are gone";
      for (const [id, more] of [["lost", { ...small(1), lost }], ["lasting", { ...small(1), lasting: true }]] as const) {
        await page.goto(`${await agent.sends(id, plain({ "decisions/d1": more }))}/plan/approve`);
        await expect(pop(page).getByText("Danger: not stated by the agent"), id).toBeVisible();
        await expect(pop(page).locator(".losses > li"), id).toHaveCount(1);
      }
    });

    test("a step that is gone, new or tried otherwise stands under Changes, with its requirement, and asks for nothing", async ({ page }) => {
      const check = (gives: string) => [{ does: "Look", gives }];
      const steps = {
        "steps/gone": { title: "The old way out", checks: check("It is there") }, "steps/mail": { title: "The mail" }, "steps/tried": { title: "The button", checks: check("It is blue") },
        "steps/moves": { title: "The same step", checks: check("It works") }, "steps/files": { title: "Its files", checks: check("They are there"), files: ["one.ts"] }, "steps/bare": { title: "No reason for this", checks: check("It runs") },
      };
      const mail = { ...line("A mail goes out"), step: "mail" };
      const at = await agent.sends("steps", plain({ ...steps, "contract/orders/mail": mail, "contract/orders/more": { ...mail, says: "The mail has a link" }, "contract/orders/moves": { ...line("It stays"), step: "moves" }, short: { gets: "A list", lost: [] } }));
      await yes("steps");
      const was = [{ step: "gone", why: "Nobody used it" }, { line: "orders/mail", name: "The mail", why: "Mail is off" }];
      await again("steps", {
        "steps/tried": { ...steps["steps/tried"], checks: check("It is green") }, "steps/moved": steps["steps/moves"], "contract/orders/moves": { ...line("It stays"), step: "moved" },
        "steps/files": { ...steps["steps/files"], files: ["two.ts"] }, "steps/new": { title: "A new step", checks: check("It is new") }, short: { gets: "A list", lost: [], was },
      }, { remove: ["steps/gone", "steps/mail", "steps/bare", "steps/moves", "contract/orders/mail", "contract/orders/more"] });
      await page.goto(`${at}/plan`);
      const card = (text: string) => changes(page).filter({ hasText: text });
      await expect(changes(page)).toHaveCount(5);
      await expect(page.locator(".changed > .head-of")).toContainText(/^Changes5since approval1 other change$/);
      // Both requirements went with their step: one card, each with its own reason and answer, and the step comes last.
      const together = card("A mail goes out");
      await expect(together.locator(".one")).toHaveCount(3);
      await expect(together.locator(".one").first()).toContainText("Mail is off");
      await expect(together.locator(".one").nth(1)).toContainText("No reason given");
      await expect(together.locator(".one").last()).toContainText("The mail");
      await expect(together.locator(".one").last().getByRole("button")).toHaveCount(1);
      await expect(together.getByRole("button", { name: "Accept" })).toHaveCount(1);
      await expect(card("The old way out")).toContainText("Nobody used it");
      await expect(card("No reason for this")).toContainText("Removed by agent");
      for (const text of ["The old way out", "No reason for this", "The button", "A new step"]) {
        await expect(card(text)).not.toContainText("No reason given");
        await expect(card(text).getByRole("button", { name: /Accept|Restore|Revert/ })).toHaveCount(0);
      }
      for (const text of ["It is blue", "It is green"]) await expect(card("The button")).toContainText(text);
      // Only the requirement without a reason keeps them from approving.
      await expect(jump(page)).toHaveText("1 change needs your answer");
      await together.getByRole("button", { name: "Accept" }).click();
      await expect(approve(page)).toBeEnabled({ timeout: 15_000 });
      await card("The old way out").locator(".cover").click();
      await expect(pop(page).getByText("It is there", { exact: true })).toBeVisible();
      await expect(act(page, "Change")).toBeVisible();
      await expect(act(page, "Restore")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Whole plan" }).click();
      await expect(pop(page).locator(".head-of").first()).toHaveText("Changes6");
      await expect(marked(page)).toHaveCount(6);
      await page.keyboard.press("Escape");
      await comes(page);
      await approve(page).click();
      await pop(page).getByRole("button", { name: /^Changes 5$/ }).click();
      await expect(pop(page).locator(".both .read > li")).toHaveCount(5);
      await expect(pop(page).getByRole("button", { name: "1 other change" })).toBeVisible();
      await page.getByRole("button", { name: "Close" }).click();
      // They may say something on a step that is gone.
      await card("The old way out").locator(".cover").click();
      await act(page, "Change").click();
      await pop(page).getByRole("textbox").filter({ visible: true }).fill("Keep it");
      await act(page, "Send").click();
      await expect.poll(async () => (await agent.read("steps")).lines.some((one: { on: string; words: string }) => one.on === "steps/gone" && one.words === "Keep it"), { timeout: 15_000 }).toBe(true);
    });

    test("a Restore that isn't saved stays known when a question goes out on the same place", async ({ page }) => {
      const at = await changed("both");
      let isAway = true;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (!isAway || ask.do !== "say") return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      await page.goto(at);
      const card = changes(page).filter({ hasText: "Old 1" });
      await card.getByRole("button", { name: "Restore" }).click();
      const notSaved = page.locator(".act .to-lost");
      await expect(notSaved).toContainText("1", { timeout: 15_000 });
      isAway = false;
      await card.locator(".cover").click();
      await act(page, "Change").click();
      await pop(page).getByRole("textbox").filter({ visible: true }).fill("Why is it gone?");
      await act(page, "Send").click();
      await expect.poll(async () => (await agent.read("both")).lines.map((one: { words: string }) => one.words), { timeout: 15_000 }).toEqual(["Why is it gone?"]);
      await page.goto("about:blank");
      await page.goto(at);
      await expect(notSaved).toContainText("1");
      await expect(approve(page)).toBeDisabled();
      await comes(page);
      await notSaved.getByRole("button").click();
      await expect(pop(page)).toContainText("Restore");
      await pop(page).getByRole("button", { name: "Try again" }).click();
      await expect.poll(async () => (await agent.read("both")).lines.filter((one: { back?: boolean }) => one.back).length, { timeout: 15_000 }).toBe(1);
    });

    test("a changed example stands under Changes, old beside new, and Approve doesn’t wait", async ({ page }) => {
      const tried = (does: string) => ({ says: "The list can be exported", step: "list", check: { does, gives: "A file" } });
      await agent.sends("example", plain({ "contract/orders/export": tried("Press Export"), short: { gets: "A list", lost: [] } }));
      await yes("example");
      await again("example", { "contract/orders/export": tried("Press Export in the menu") });
      await page.goto(`${trial.page}/#/${agent.project}/example/plan`);
      await expect(changes(page)).toHaveCount(1);
      for (const text of ["The list can be exported", "Press Export", "Press Export in the menu"]) await expect(changes(page).getByText(text, { exact: true })).toBeVisible();
      await expect(asks(page)).toHaveCount(0);
      await expect(changes(page)).not.toContainText("No reason given");
      await expect(approve(page)).toBeEnabled();
      // The whole plan names what isn't as it was, because the sentence is.
      await page.getByRole("button", { name: "Whole plan" }).click();
      const row = page.locator('.pop .to-page[data-to="contract/orders/export"]').filter({ visible: true });
      await expect(row).toContainText("Test");
      await row.click();
      for (const text of ["Press Export", "Press Export in the menu"]) await expect(pop(page).getByText(text, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    });

    test("a window that they open after the yes doesn’t hold it back", async ({ page }) => {
      const at = await agent.sends("open-after", example());
      await page.goto(`${at}/plan`);
      await approves(page);
      await page.getByRole("button", { name: "Whole plan" }).click();
      await expect.poll(() => stage("open-after"), { timeout: 9000 }).toBe("approved");
    });

    test("with twelve things to set up a slow second press on Approve changes nothing, and the plan is approved", async ({ page }) => {
      const setup = Object.fromEntries(Array.from({ length: 12 }, (_, n) => [`setup/k${n + 1}`, { what: `Make key ${n + 1}`, how: "In its settings", name: `Key ${n + 1}` }]));
      const at = await agent.sends("many-keys", plain({ ...setup, short: { gets: "A list", lost: [] } }));
      await page.goto(`${at}/plan`);
      await approve(page).click();
      const box = (await sure(page).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      // A row where Approve was, and a point of it there that isn't the gap between two.
      const row = () => page.evaluate(([x, y, width, height]) => {
        for (let part = 1; part < 20; part++) {
          const at: [number, number] = [x + width / 2, y + (height * part) / 20];
          if (document.elementFromPoint(...at)?.closest(".progress .to-page:not([aria-disabled=true])")) return at;
        }
        return null;
      }, [box.x, box.y, box.width, box.height] as const);
      await expect.poll(row).not.toBeNull();
      await page.mouse.click(...(await row())!);
      await expect(pop(page).getByRole("heading", { name: /^Make key/ })).toBeVisible();
      await expect.poll(() => stage("many-keys"), { timeout: 9000 }).toBe("approved");
      await expect(pop(page)).toBeVisible();
      expect((await agent.read("many-keys")).ready).toEqual({});
    });

    /** What the project has today: the core knows nothing of that yet, so it is put into its answer. */
    const isSoToday = (page: Page, today: object) =>
      page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do !== "read") return route.continue();
        const got = await (await route.fetch()).json();
        if (got.ok) got.result.today = today;
        await route.fulfill({ json: got });
      });

    test("the whole plan says how a requirement reads today", async ({ page }) => {
      const at = await agent.sends("reads-today", plain({ short: { gets: "A list", lost: [] } }));
      await isSoToday(page, { "orders/list": { says: "Orders stand in two lists" } });
      await page.goto(`${at}/plan/whole`);
      await expect(pop(page).locator('.to-page[data-to="contract/orders/list"]')).toContainText("Today: Orders stand in two lists");
    });

    test("another way is sent for the text that they read, also when a newer one is there already", async ({ page }) => {
      const at = await agent.sends("read-old", plain({ "decisions/d1": small(1), short: { gets: "A list", lost: [] } }));
      const { marks } = await agent.read("read-old");
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Way 1" }).click();
      await expect(pop(page)).toBeVisible();
      await again("read-old", { "decisions/d1": { ...small(1), why: "Quite another reason" } });
      await expect(page.locator(".act .to-new > button")).toBeAttached();
      const asked = page.waitForRequest((one) => one.url().endsWith("/ask") && one.postDataJSON().args?.choose === "Other 1", { timeout: 9000 });
      await pop(page).getByRole("button", { name: "Use this instead" }).filter({ visible: true }).click();
      expect((await asked).postDataJSON().args.saw).toBe(marks["decisions/d1"]);
    });

    test("words of theirs about a change that the agent didn’t do anything about yet aren’t told as the reason", async ({ page }) => {
      const at = await changed("only-said", [1]);
      const { n } = (await agent.read("only-said")).lines.find((one: { by: string; change?: string }) => one.by === "agent" && one.change);
      await trial.ask("page", { do: "say", project: agent.project, plan: "only-said", args: { on: `line/${n}`, words: "What about the day?" } });
      await page.goto(at);
      const card = changes(page).filter({ hasText: "Old 1" });
      await expect(card).toContainText("What about the day?");
      await expect(card).not.toContainText("Removed by you");
    });

    for (const [name, isFirst] of [["a plan that they see for the first time", true], ["a plan that they approved before", false]] as const) {
      test(`a rule that ends in ${name} has the card of one that is removed, and Approve waits for a reason`, async ({ page }) => {
        test.setTimeout(60_000);
        const only = line("Only an admin sees the addresses");
        const [says, on, id] = [only.says, "contract/orders/admin", isFirst ? "first-ends" : "then-ends"];
        const reason = { line: "orders/admin", name: "Who sees them", why: "The addresses go to another list" };
        const short = (was: object[] = []) => ({ gets: "A list", lost: [], was });
        await isSoToday(page, { "orders/admin": only });
        const more = { [on]: { ...only, ends: true }, "contract/orders/never": { ...line("Nobody ever approved this"), ends: true }, "decisions/d1": { ...small(1), settles: ["orders/admin"] } };
        const at = await agent.sends(id, plain({ ...(isFirst ? more : { "decisions/d1": small(1) }), short: short() }));
        if (!isFirst) {
          await yes(id);
          await again(id, more);
        }
        await page.goto(`${at}/plan`);
        /** Each place in sight with this sentence: crossed out, with "Removed" and what holds today beside it. */
        const isTold = async (where: Locator) => {
          const all = where.getByText(says, { exact: true }).filter({ visible: true });
          await expect(all.first()).toBeVisible();
          for (const one of await all.all()) {
            if (await one.evaluate((it) => !!it.closest("h1, h2"))) continue;
            await expect(one.locator("xpath=ancestor-or-self::s")).toHaveCount(1);
            const beside = one.locator("xpath=ancestor::*[.//*[normalize-space()='Removed']][1]");
            await expect(beside.getByText("Removed", { exact: true })).toHaveCount(1);
            // Only the sentence is crossed out, and not what is said about it.
            const isCrossed = (it: Element) => {
              for (let one: Element | null = it; one; one = one.parentElement) if (getComputedStyle(one).textDecorationLine.includes("line-through")) return true;
              return false;
            };
            for (const text of ["Removed", "Holds today"]) expect(await beside.getByText(text, { exact: true }).evaluate(isCrossed), text).toBe(false);
          }
        };
        const card = (text: string) => changes(page).filter({ hasText: text });
        await expect(changes(page)).toHaveCount(2);
        const heading = page.getByRole("region", { name: "Changes" }).locator(".head-of").first();
        if (isFirst) await expect(heading).not.toContainText("since");
        else await expect(heading).toContainText("since approval");
        await isTold(card(says));
        // It stands above all else that the plan says, also the first time.
        const [top, below] = [await card(says).boundingBox(), await page.getByRole("heading", { name: "Agent decisions" }).boundingBox()];
        expect(top!.y).toBeLessThan(below!.y);
        for (const text of ["Removed by agent", "No reason given"]) await expect(card(says).getByText(text, { exact: true })).toBeVisible();
        await expect(card(says)).not.toContainText(/New|Ends/);
        // Of the other one the core doesn't say so.
        await expect(card("Nobody ever approved this")).toContainText("Removed");
        await expect(card("Nobody ever approved this")).not.toContainText("Holds today");
        await expect(approve(page)).toBeDisabled();
        for (const text of [says, "Nobody ever approved this"]) {
          await expect(card(text).getByRole("button", { name: "Restore", exact: true })).toBeEnabled();
          await card(text).getByRole("button", { name: "Accept", exact: true }).click();
        }
        await undone(page);
        await expect(approve(page)).toBeEnabled();
        const window = async (why: string) => {
          await approve(page).click();
          await pop(page).getByRole("button", { name: /^Changes 2$/ }).click();
          await isTold(pop(page).locator(".both"));
          await expect(pop(page).locator(".both .read > li").filter({ hasText: says })).toContainText(why);
          if (isFirst) await expect(pop(page).getByRole("button", { name: /^Requirements 1$/ })).toBeVisible();
        };
        await window("No reason given");
        for (const place of ["whole", `whole/${encodeURIComponent("decisions/d1")}`, `whole/${encodeURIComponent(on)}`]) {
          await page.goto("about:blank");
          await page.goto(`${at}/plan/${place}`);
          await isTold(pop(page));
        }
        // With a reason nothing waits, and Restore sends the plan back.
        await again(id, { short: short([reason, { ...reason, line: "orders/never" }]) });
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        await expect(card(says).getByText(reason.why, { exact: true })).toBeVisible();
        await expect(card(says).getByRole("button", { name: "Accept" })).toHaveCount(0);
        await expect(approve(page)).toBeEnabled();
        await window(reason.why);
        await pop(page).getByRole("button", { name: "Cancel" }).click();
        await card(says).getByRole("button", { name: "Restore", exact: true }).click();
        await undone(page);
        await expect(card(says).getByRole("button", { name: "Restore requested" })).toBeVisible();
        await expect(approve(page)).toBeDisabled();
        const { lines, rev } = await agent.read(id);
        const asked = lines.find((one: { by: string; back?: boolean }) => one.by === "owner" && one.back);
        const wrote = await agent.run({ do: "write", plan: id, args: { rev, set: { [on]: only } } });
        await agent.run({ do: "send", plan: id, args: { rev: wrote.rev, handled: [{ n: asked.n, did: "done", how: "It stays" }] } });
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        // It is back. They saw it as removed, or never approved it at all.
        for (const text of isFirst ? ["Before", "Removed", "After", "Stays"] : ["New"]) await expect(card(says).getByText(text, { exact: true })).toBeVisible();
        await expect(card(says).locator("s").filter({ hasText: says })).toHaveCount(0);
        await expect(card(says).getByRole("button", { name: "Accept" })).toHaveCount(0);
      });
    }

    test("a sentence that they wrote themselves and that ends is named in the window too, right after they took it", async ({ page }) => {
      const mine = "Only an admin and I see the addresses";
      const set = (more: object = {}) => ({ says: mine, step: "list", no_check: "Only a trial", ...more });
      const at = await agent.sends("mine-ends", plain({ "contract/orders/admin": line("Only an admin sees the addresses"), short: { gets: "A list", lost: [] } }));
      const { marks } = await agent.read("mine-ends");
      await trial.ask("page", { do: "say", project: agent.project, plan: "mine-ends", args: { on: "contract/orders/admin", says: mine, saw: marks["contract/orders/admin"] } });
      const { lines } = await agent.read("mine-ends");
      await again("mine-ends", { "contract/orders/admin": set() }, { handled: lines.filter((one: { by: string; closed: boolean }) => one.by === "owner" && !one.closed).map(({ n }: { n: number }) => ({ n, did: "done", how: "As you wrote it" })) });
      // A reason isn't enough here: it is their own sentence.
      await again("mine-ends", { "contract/orders/admin": set({ ends: true }), short: { gets: "A list", lost: [], was: [{ line: "orders/admin", name: "Who sees them", why: "Nobody needs it" }] } });
      await page.goto(`${at}/plan`);
      await expect(approve(page)).toBeDisabled();
      const waits = page.locator("#waits").getByRole("article").filter({ hasText: mine });
      await expect(waits).toContainText("Nobody needs it");
      await waits.getByRole("button", { name: "Take it" }).click();
      await undone(page);
      await approve(page).click();
      // It has no card on the screen, so it stands among the others.
      await pop(page).getByRole("button", { name: /^Requirements 2$/ }).click();
      const told = pop(page).locator(".before-yes li").filter({ hasText: mine });
      await expect(told).toHaveCount(1);
      await expect(told).toContainText("Removed");
      await expect(told.locator("s")).toHaveText(mine);
    });

    test("a rule that they approved to end, and that stays after all, says both", async ({ page }) => {
      const only = line("Only an admin sees the addresses");
      const at = await agent.sends("stays-on", plain({ "contract/orders/admin": { ...only, ends: true }, short: { gets: "A list", lost: [], was: [{ line: "orders/admin", name: "Who", why: "Nobody needs it" }] } }));
      await yes("stays-on");
      await again("stays-on", { "contract/orders/admin": only, short: { gets: "A list", lost: [], was: [{ line: "orders/admin", name: "Who sees them", why: "The law asks for it" }] } });
      await page.goto(`${at}/plan`);
      const card = changes(page).filter({ hasText: only.says });
      for (const text of ["Before", "Removed", "After", "Stays", "The law asks for it"]) await expect(card.getByText(text, { exact: true })).toBeVisible();
      await approve(page).click();
      await pop(page).getByRole("button", { name: /^Changes 1$/ }).click();
      for (const text of ["Removed", "Stays"]) await expect(pop(page).locator(".both").getByText(text, { exact: true })).toBeVisible();
    });

    test("a step with another key that is built otherwise inside is one of the other changes", async ({ page }) => {
      const step = (inside: string) => ({ title: "Send the mail", inside, checks: [{ does: "Buy something", gives: "A mail comes" }] });
      const at = await agent.sends("moved", plain({ "steps/mail": step("With our own server"), short: { gets: "A list", lost: [] } }));
      await yes("moved");
      await again("moved", { "steps/post": step("All addresses go to another company, which sends them") }, { remove: ["steps/mail"] });
      await page.goto(`${at}/plan`);
      await expect(changes(page)).toHaveCount(0);
      await page.getByRole("button", { name: "1 other change" }).click();
      await expect(marked(page)).toHaveCount(1);
      await expect(pop(page).locator('.to-page[data-to="steps/post"]').filter({ visible: true })).toContainText("Replaced");
    });

    test("after five seconds it says what the building waits for, and offers Stop", async ({ page }) => {
      const at = await agent.sends("after", example());
      await page.goto(`${at}/plan`);
      await approves(page);
      await expect(progress(page)).toContainText("Your turn", { timeout: 10_000 });
      await expect(progress(page).locator("[aria-current=step]")).toContainText("the switch at the mail service");
      await page.getByRole("checkbox", { name: /the switch at the mail service/ }).click();
      await expect(progress(page)).toContainText("Agent’s turn");
      await expect(page.locator(".bar .yes")).toBeDisabled();
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect.poll(() => stage("after")).toBe("with the owner");
    });

    test("whoever leaves within the five seconds has approved", async ({ page, context }) => {
      for (const [id, leaves] of Object.entries({
        back: async (tab: Page) => {
          // Whoever uses the Back of the browser has let go of what they pressed.
          await tab.keyboard.press("Shift");
          await tab.goBack();
        },
        plans: (tab: Page) => tab.getByRole("link", { name: "Plans" }).click(),
        closes: (tab: Page) => tab.close({ runBeforeUnload: true }),
        reloads: async (tab: Page) => void (await tab.reload()),
        // As with another app on a phone, or its screen turned off.
        hides: (tab: Page) => tab.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { value: "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
        }),
      })) {
        const at = await agent.sends(id, example());
        const tab = await context.newPage();
        await trial.known(tab);
        await tab.goto(`${trial.page}/#/`);
        await tab.goto(`${at}/plan`);
        await approves(tab);
        await tab.waitForTimeout(1000);
        expect(await stage(id), id).toBe("with the owner");
        const pressed = await waitingOf(tab, agent.project, id);
        expect(pressed, id).toHaveLength(1);
        await leaves(tab);
        // It comes to Blueprint at once, and not only when the five seconds are over.
        await expect.poll(() => trial.hasCome(pressed), { message: id, timeout: 3000 }).toBe(true);
        await expect.poll(() => stage(id), { message: id, ...SAVED }).toBe("approved");
        await tab.close();
      }
      await page.close();
    });

    test("what they wrote on a line that is taken out stays, and the link in the bar leads there", async ({ page }) => {
      const at = `${await agent.sends("typed", plain({ "contract/orders/export": line("The list can be exported") }))}/plan`;
      await page.goto(`${at}/whole/${encodeURIComponent("contract/orders/export")}`);
      await pop(page).getByRole("button", { name: "Change", exact: true }).click();
      await pop(page).getByRole("textbox", { name: "Question or change" }).fill("As a table, please");
      await again("typed", {}, { remove: ["contract/orders/export"] });
      await page.goto(at);
      await page.reload();
      await expect(approve(page)).toBeDisabled();
      await jump(page).click();
      const field = pop(page).getByRole("textbox", { name: "Question or change" });
      await act(page, "Change").click();
      await expect(field).toHaveValue("As a table, please");
      await expect(pop(page).getByText("The list can be exported").filter({ visible: true }).first()).toBeVisible();
      await pop(page).getByRole("button", { name: "Send", exact: true }).filter({ visible: true }).click();
      await expect.poll(async () => (await agent.read("typed")).lines.map(({ on, words }: { on: string; words: string }) => [on, words])).toEqual([["contract/orders/export", "As a table, please"]]);
    });

    /** Nothing that they say is saved, until they call what this gives. */
    const refuses = async (page: Page) => {
      let isAway = true;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (!isAway || ask.do !== "say" || ask.args.seen) return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      return () => void (isAway = false);
    };
    /** The link in the bar, and beside it how many. */
    const unsaved = (page: Page) => page.locator(".act .to-lost").filter({ visible: true });
    const NOT_SAVED = /^1\s*Not saved$/;
    const follows = async (page: Page) => {
      await unsaved(page).getByRole("button").click();
      await expect(pop(page)).toBeVisible();
    };
    const closes = (page: Page) => page.getByRole("button", { name: "Close" }).click();
    /** A plan on which each kind of press can be made. */
    const kinds = async (plan: string, without = [7]) => {
      const at = await changed(plan, without);
      await again(plan, { "setup/mail": { what: "Switch it on", how: "In its settings", name: "the switch" }, "decisions/sort": { ...small(1), weight: "large" } });
      return at;
    };
    type Got = { lines: { on: string; words: string; closed: boolean; by: string }[]; ready: object; wrote: Record<string, { says: string }>; stage: string };
    const said = ({ lines }: Got, words: string) => lines.some((line) => line.by === "owner" && line.words === words);
    const KINDS: { name: string; at: string; says: string; about: string; press: (page: Page) => Promise<unknown>; has: (got: Got) => boolean }[] = [
      { name: "another way", at: "decide/sort", says: "“Other 1”", about: "Small thing 1", press: (page) => page.getByRole("button", { name: "Other 1" }).click(), has: (got) => said(got, "Other 1") },
      { name: "a sentence", at: `plan/whole/${encodeURIComponent("contract/orders/list")}`, says: "“All of them”", about: "All orders stand in one list", has: (got) => got.wrote["orders/list"]?.says === "All of them", press: async (page) => {
        await act(page, "Rewrite").click();
        await pop(page).getByRole("textbox").fill("All of them");
        await act(page, "This is how it should be").click();
      } },
      { name: "a box under Setup", at: "plan", says: "Setup: done", about: "Switch it on", press: (page) => page.getByRole("checkbox").click(), has: (got) => "mail" in got.ready },
      { name: "Accept", at: "plan", says: "Accept", about: "New 7", press: (page) => asks(page).getByRole("button", { name: "Accept" }).click(), has: (got) => got.lines.every((line) => line.by !== "agent" || line.closed) },
      { name: "Restore", at: "plan", says: "Restore", about: "Old 2", press: (page) => changes(page).filter({ hasText: "Old 2" }).getByRole("button", { name: "Restore" }).click(), has: (got) => said(got, "Restore it") },
      { name: "Revert", at: "plan", says: "Revert", about: "New 8", press: (page) => changes(page).filter({ hasText: "New 8" }).getByRole("button", { name: "Revert", exact: true }).click(), has: (got) => said(got, "Revert it") },
    ];
    for (const { name, at: screen, says, about, press, has } of KINDS) {
      test(`${name} that isn’t saved stays known until they send it again`, async ({ page }) => {
        const at = await kinds("kept");
        const back = await refuses(page);
        await page.goto(at.replace(/plan$/, screen));
        await press(page);
        await expect(page.getByRole("alert").filter({ visible: true }).first()).toContainText("Not saved", { timeout: 15_000 });
        if (screen.startsWith("decide")) await page.getByRole("button", { name: "Next", exact: true }).click();
        if (screen.startsWith("plan/")) await closes(page);
        else await page.goto(at);
        await page.reload();
        // Whoever follows the link and goes away again has decided nothing.
        for (const _ of [1, 2]) {
          await follows(page);
          await closes(page);
          await expect(approve(page)).toBeDisabled();
          await expect(unsaved(page)).toHaveText(NOT_SAVED);
        }
        expect(has(await agent.read("kept"))).toBe(false);
        await follows(page);
        const row = pop(page).locator(".not-saved li");
        await expect(row).toHaveCount(1);
        await expect(row.locator("b")).toHaveText(says);
        await expect(row.locator("p").first()).toHaveText(about);
        back();
        // Nothing goes out by itself.
        await page.waitForTimeout(500);
        expect(has(await agent.read("kept"))).toBe(false);
        await row.getByRole("button", { name: "Try again" }).click();
        await expect.poll(async () => has(await agent.read("kept"))).toBe(true);
        await expect(row.getByText("Saved", { exact: true })).toBeVisible();
        await expect(pop(page).getByText("Nothing is left here")).toBeVisible();
        await closes(page);
        await expect(unsaved(page)).toHaveCount(0);
      });
    }

    test("each answer that isn’t saved is discarded by itself, and nothing in the window moves", async ({ page }) => {
      const at = await kinds("discard");
      const back = await refuses(page);
      await page.goto(at);
      for (const { at: screen, press } of KINDS) if (screen === "plan") await press(page);
      await undone(page);
      await expect(unsaved(page)).toHaveText(/^4/);
      await follows(page);
      const rows = pop(page).locator(".not-saved li");
      await expect(rows).toHaveCount(4);
      const before = (await agent.read("discard")).lines;
      for (const n of [1, 0, 2]) await rows.nth(n).getByRole("button", { name: "Discard" }).click();
      await expect(rows.getByText("Discarded", { exact: true }).filter({ visible: true })).toHaveCount(3);
      await expect(pop(page).getByText("Nothing is left here")).toBeHidden();
      back();
      await rows.nth(3).getByRole("button", { name: "Try again" }).click();
      await expect(pop(page).getByText("Nothing is left here")).toBeVisible();
      await expect.poll(async () => (await agent.read("discard")).lines.length).toBe(before.length + 1);
    });

    test("a double press on the link throws nothing away", async ({ page }) => {
      const at = await agent.sends("double", example());
      await page.goto(`${at}/plan`);
      await refuses(page);
      await page.getByRole("checkbox").first().click();
      const link = page.locator(".act .to-lost button");
      await expect(link).toBeEnabled();
      await link.click();
      // Whatever lies under the finger then, Discard included, is off for a moment.
      await page.getByRole("dialog").getByRole("button", { name: "Discard" }).evaluate((one: HTMLElement) => one.click());
      await expect(page.getByRole("dialog").getByRole("button", { name: "Discard" })).toBeEnabled();
      await expect(page.getByRole("dialog")).toContainText("Couldn’t be saved");
    });
    test("a late press where “Not saved” stood meets the button for a newer plan, and changes nothing", async ({ page }) => {
      const at = await kinds("late");
      const saves = await refuses(page);
      await page.goto(at);
      // Something that they typed and didn't send.
      await page.locator(".act .ask").click();
      await pop(page).getByRole("textbox").fill("Not on a Friday");
      await closes(page);
      await page.getByRole("checkbox").click();
      await expect(unsaved(page)).toHaveText(NOT_SAVED);
      const { x, y, width, height } = (await unsaved(page).getByRole("button").boundingBox())!;
      const place = { x: x + width / 2, y: y + height / 2 };
      await follows(page);
      saves();
      await act(page, "Try again").click();
      await expect(pop(page).getByText("Nothing is left here")).toBeVisible();
      await closes(page);
      await expect(unsaved(page)).toHaveCount(0);
      const button = page.getByRole("button", { name: "Show the new one" });
      const early = page.evaluate(({ x, y }) => new Promise<boolean>((done) => {
        const look = () => {
          const one = [...document.querySelectorAll<HTMLElement>(".act button")].find(({ textContent }) => textContent === "Show the new one");
          if (!one?.checkVisibility()) return requestAnimationFrame(look);
          const isOff = one.matches("[aria-disabled=true]");
          (document.elementFromPoint(x, y) as HTMLElement).click();
          done(isOff);
        };
        look();
      }), place);
      await again("late", { about: "Another one" });
      const is = async () => {
        const { stage, ready } = await agent.read("late");
        expect(stage).toBe("with the owner");
        expect(Object.keys(ready)).toEqual(["mail"]);
        await expect(unsaved(page)).toHaveCount(0);
      };
      expect(await early, "it was off then").toBe(true);
      await expect(button).toBeEnabled();
      await is();
      await page.mouse.click(place.x, place.y);
      await page.waitForTimeout(500);
      await is();
      // On a phone it had that very place, so now the new plan is there.
      if (name === "phone") await expect(button).toHaveCount(0);
      if (await pop(page).count()) await closes(page);
      await page.locator(".act .ask").click();
      await expect(pop(page).getByText("Not on a Friday").or(pop(page).getByRole("textbox")).first()).toBeVisible();
      expect(await pop(page).locator(".page:not([hidden])").evaluate((one) => one.textContent + [...one.querySelectorAll("textarea")].map(({ value }) => value).join(""))).toContain("Not on a Friday");
    });
    test("nothing can be sent again while Blueprint is away", async ({ page, context }) => {
      const at = await kinds("away");
      await page.goto(at);
      await expect(approve(page)).toBeVisible();
      await context.setOffline(true);
      await page.getByRole("checkbox").click();
      await expect(unsaved(page)).toHaveText(NOT_SAVED, { timeout: 25_000 });
      await follows(page);
      await expect(pop(page).getByRole("alert")).toContainText("Blueprint doesn’t answer", { timeout: 25_000 });
      await expect(act(page, "Try again")).toBeDisabled();
      await context.setOffline(false);
      await expect(act(page, "Try again")).toBeEnabled({ timeout: 25_000 });
    });

    for (const [how, state, set] of [
      ["wrote the question anew", "The agent changed this", { why: "Another reason" }],
      ["took the way out", "Not in the plan any more", { instead: [{ says: "A third", ...inShort("A third"), means: "Longer" }] }],
      ["took the question out", "Not in the plan any more", undefined],
    ] as const) {
      test(`an answer that isn’t saved, after the agent ${how}, can only be discarded`, async ({ page }) => {
        const at = await kinds("since");
        const back = await refuses(page);
        await page.goto(at.replace(/plan$/, "decide/sort"));
        await page.getByRole("button", { name: "Other 1" }).click();
        await expect(page.getByRole("alert")).toContainText("Not saved", { timeout: 15_000 });
        await again("since", set ? { "decisions/sort": { ...small(1), weight: "large", ...set } } : {}, set ? {} : { remove: ["decisions/sort"] });
        back();
        await page.goto(at);
        await page.reload();
        await follows(page);
        const has = (name: string) => act(page, name);
        if (state === "The agent changed this") await has("Try again").click();
        await expect(pop(page).getByText(state, { exact: true })).toBeVisible();
        await expect(has("Try again")).toHaveCount(0);
        await expect(has("Discard")).toBeVisible();
        await expect(has("Go to it")).toHaveCount(set ? 1 : 0);
        expect(said(await agent.read("since"), "Other 1")).toBe(false);
        if (set) {
          // It leads to the decision in the whole plan. A late press that meets another way there has its Undo.
          await has("Go to it").click();
          await expect(pop(page)).toContainText("why" in set ? "Another reason" : "A third");
          await expect(page).toHaveURL(/\/plan\/whole\/decisions/);
          await pop(page).getByRole("button", { name: "Use this instead" }).filter({ visible: true }).first().click();
          await pop(page).getByRole("button", { name: "Undo" }).click();
          await page.waitForTimeout(5300);
          expect((await agent.read("since")).lines.filter(({ by }: { by: string }) => by === "owner")).toEqual([]);
        } else {
          await has("Discard").click();
          await closes(page);
          await expect(unsaved(page)).toHaveCount(0);
        }
      });
    }

    test("a Stop that isn’t saved is told beside Stop, and another press doesn’t hide it", async ({ page }) => {
      const at = await kinds("runs", []);
      await yes("runs");
      const back = await refuses(page);
      await page.goto(at);
      await stop(page).click();
      const told = progress(page).getByRole("alert");
      await expect(told).toHaveText("Not stopped. Press again");
      await page.getByRole("checkbox").click();
      await expect(unsaved(page)).toHaveText(/^2/);
      await expect(told).toBeVisible();
      expect(await stage("runs")).toBe("approved");
      back();
      await stop(page).click();
      await expect.poll(() => stage("runs")).toBe("with the owner");
      await expect(told).toHaveCount(0);
    });

    test("only what was shown counts as seen, and what is taken out has its place", async ({ page }) => {
      const wrote = { "contract/orders/strong": line("Every order is there"), "contract/orders/export": line("The list can be exported"), "decisions/sort": { ...small(1), decided: "The newest first", name: "The newest first", settles: ["orders/list"] } };
      const at = `${await agent.sends("seen", plain(wrote))}/plan`;
      const whole = async () => {
        await page.getByRole("button", { name: "Whole plan" }).click();
        await expect(pop(page).getByRole("heading", { level: 2, name: SHORT.gets, exact: true })).toBeVisible();
      };
      await page.goto(at);
      await whole();
      await page.goto("about:blank");
      await again("seen", { "contract/orders/strong": line("Most orders are there") });
      // They never opened the second version, and the third says nothing about what became weaker in it.
      await again("seen", { build: "Middle. One agent" }, { remove: ["contract/orders/export", "decisions/sort"] });
      await page.goto(at);
      for (const text of ["The list can be exported", "The newest first"]) await expect(changes(page).filter({ hasText: text })).toContainText("Removed");
      // Those two stand on the screen. Only the third one doesn't.
      await expect(page.getByText("since your last view").filter({ visible: true })).toBeVisible();
      await expect(changes(page).filter({ hasText: "Most orders are there" })).toContainText("Every order is there");
      await whole();
      await expect(pop(page).getByRole("button", { name: "Most orders are there" })).toContainText("Every order is there");
      for (const text of [/The list can be exported/i, /The newest first/i]) {
        await pop(page).locator(".to-page").filter({ hasText: text }).filter({ hasText: "Removed" }).click();
        await expect(pop(page).locator(".page > header h2").filter({ visible: true })).toContainText(text);
        await expect(pop(page).getByRole("button", { name: PUT_BACK }).filter({ visible: true })).toBeVisible();
        // Below the finger another row may lie by now, so the plan is opened anew.
        await page.goto("about:blank");
        await page.goto(at);
        await whole();
      }
    });

    test("a large decision that they didn’t look at stands under Agent decisions", async ({ page }) => {
      const at = `${await agent.sends("large", plan())}/plan`;
      await trial.ask("page", { do: "say", project: agent.project, plan: "large", args: { on: "decisions/who", seen: true, saw: (await trial.ask("page", { do: "read", project: agent.project, plan: "large" })).result.marks["decisions/who"] } });
      await page.goto(at);
      const row = page.locator(".approval").getByRole("button", { name: /The orders of a deleted user stay, without the name/ });
      await expect(row).toContainText("Not reviewed");
      await row.click();
      await expect(pop(page).getByText("They are deleted too").filter({ visible: true }).first()).toBeVisible();
      await page.goBack();
      await expect.poll(async () => Object.keys((await agent.read("large")).seen).sort()).toEqual(["orders", "who"]);
      // It stays there, also when the page is opened anew.
      await page.reload();
      await expect(row).toBeVisible();
      await expect(row.getByText("Not reviewed", { exact: true }).filter({ visible: true })).toHaveCount(0);
    });

    test("what they looked at stays on the plan with all that it says, and only “Not reviewed” goes", async ({ page }) => {
      const lost = "The bills of a deleted user are gone";
      const all = { "decisions/big": { ...small(1), weight: "large", lost }, "decisions/lasts": { ...small(2), lasting: true }, "decisions/plain": small(3), "contract/orders/a": line("The first"), "contract/orders/b": line("The second"), "setup/key": { what: "Make a key", how: "In its settings", name: "your mail key" }, short: { gets: "A list", lost: [{ what: lost }, { what: "The old lists" }] } };
      const at = `${await agent.sends("looks", plain(all))}/plan`;
      await yes("looks");
      await again("looks", { "contract/orders/a": line("The first, sorted") }, { remove: ["contract/orders/b"] });
      const tells = async () => {
        await page.goto("about:blank");
        await page.goto(at);
        await expect(approve(page)).toBeVisible();
        const plan = await page.locator("main.approval").innerText();
        await page.goto(`${at}/approve`);
        await expect(pop(page).locator(".before-yes")).toBeVisible();
        return [plan, await pop(page).locator(".before-yes").innerText()].map((text) => text.replace(/Not reviewed\s*\d*/g, "").replace(/\s+/g, " ").trim());
      };
      const before = await tells();
      expect(before[0]).toContain("Danger");
      await page.goto(at);
      const rows = page.locator(".approval").locator(".change .cover, .to-page");
      const n = await rows.count();
      expect(n).toBeGreaterThanOrEqual(6);
      for (let one = 0; one < n; one++) {
        await rows.nth(one).click();
        await expect(pop(page)).toBeVisible();
        await pop(page).getByRole("button", { name: "Close" }).click();
        await expect(pop(page)).toHaveCount(0);
      }
      await expect.poll(async () => Object.keys((await agent.read("looks")).seen).length).toBe(3);
      expect(await tells()).toEqual(before);
      await expect(page.getByText("Not reviewed").filter({ visible: true })).toHaveCount(0);
    });

    test("the browser ends right after they left, and the plan still says that it waits", async ({ page }) => {
      for (const [id, isKept] of [["ended", true], ["forgot", false]] as const) {
        const at = await agent.sends(id, example());
        await page.goto(`${at}/plan`);
        // Nothing goes out any more, not even as the page closes. What the page kept may be lost with it.
        await page.route("**/ask", (route) => (route.request().postDataJSON().do === "approve" ? route.abort() : route.continue()));
        await page.context().addInitScript(() => void (navigator.sendBeacon = () => false));
        await approves(page);
        const state = await page.context().storageState();
        const next = await page.context().browser()!.newContext({ viewport, storageState: isKept ? state : { cookies: [], origins: [] } });
        const again = await next.newPage();
        await trial.known(again);
        await again.goto(`${trial.page}/#/`);
        const card = again.locator(`a[href="#/${agent.project}/${id}"]`);
        await expect(card).toContainText(isKept ? /Your yes didn’t go out|Waits for your yes/ : "Waits for your yes");
        await again.goto(`${at}/plan`);
        await expect(again.locator(".act .yes")).toHaveText(/Approve/);
        await expect(approve(again)).toBeEnabled({ timeout: 15_000 });
        await expect(progress(again)).toHaveCount(0);
        await expect(again.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
        expect(await stage(id)).toBe("with the owner");
        await page.unroute("**/ask");
        await next.close();
        await page.goto("about:blank");
      }
    });

    test("the list says of a yes what became of it, for the version that waits", async ({ page, context }) => {
      test.setTimeout(60_000);
      const card = (tab: Page, plan: string) => tab.locator(`a[href="#/${agent.project}/${plan}"]`);
      const presses = async (tab: Page, plan: string) => {
        await tab.goto(`${await agent.sends(plan, example())}/plan`);
        await approves(tab);
        await tab.waitForTimeout(1000);
      };
      // It arrived while the page closed. The next version waits for a yes like any other.
      const tab = await context.newPage();
      await trial.known(tab);
      await presses(tab, "closed");
      await tab.close({ runBeforeUnload: true });
      await expect.poll(() => stage("closed")).toBe("approved");
      await again("closed", { about: "Another one" });
      await page.goto(`${trial.page}/#/`);
      await expect(card(page, "closed")).toContainText("Waits for your yes");
      const marks = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)), `blueprint/said/${agent.project}/closed/`);
      await expect.poll(marks).toEqual([]);
      await page.reload();
      await expect(card(page, "closed")).toContainText("Waits for your yes");

      // Blueprint can't save it.
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "approve") return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      await presses(page, "store");
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(card(page, "store")).toContainText("Your yes didn’t go out");
      await page.unroute("**/ask");

      // The agent sent another plan before the yes went out.
      await presses(page, "anew");
      await again("anew", { about: "Another one" });
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(card(page, "anew")).toContainText("Your yes didn’t count");
      expect(await stage("anew")).toBe("with the owner");
      // The same, and they close the tab.
      const other = await context.newPage();
      await trial.known(other);
      await presses(other, "shut");
      await again("shut", { about: "Another one" });
      const isClosed = other.waitForEvent("close");
      await other.close({ runBeforeUnload: true });
      await isClosed;
      await page.goto(`${trial.page}/#/`);
      await page.reload();
      await expect(card(page, "shut")).toContainText("Your yes didn’t count");
      // Once they opened that one, it waits like any other.
      await page.goto(`${trial.page}/#/${agent.project}/anew/plan`);
      await expect(page.locator(".bar")).toContainText("nothing is approved");
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(card(page, "anew")).toContainText("Waits for your yes");
    });

    test("a yes that got lost leaves no mark when it was given elsewhere, or the plan is dropped", async ({ page, browser }) => {
      const context = await browser.newContext({ viewport });
      const other = await context.newPage();
      await trial.known(other);
      const card = (plan: string) => page.locator(`a[href="#/${agent.project}/${plan}"]`);
      for (const [plan, does] of [["given", async (at: string) => { await other.goto(`${at}/plan`); await approves(other); }], ["dropped", () => trial.ask("page", { do: "drop", project: agent.project, plan: "dropped" })]] as const) {
        const at = await agent.sends(plan, example());
        await page.route("**/ask", (route) => (route.request().postDataJSON().do === "approve" ? route.abort() : route.continue()));
        await page.goto(`${at}/plan`);
        await approves(page);
        await page.getByRole("link", { name: "Plans" }).click();
        await expect(card(plan)).toContainText("Your yes didn’t go out");
        await page.unroute("**/ask");
        await does(at);
        await expect.poll(() => stage(plan), { timeout: 9000 }).toBe(plan === "given" ? "approved" : "dropped");
        if (plan === "given") await again(plan, { about: "Another one" });
        await page.reload();
        await expect(card(plan)).toContainText(plan === "given" ? "Waits for your yes" : "Dropped");
        const kept = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)), `blueprint/said/${agent.project}/${plan}/`);
        await expect.poll(kept).toEqual([]);
      }
      await context.close();
    });

    test("whatever field a loss stands in, the window has it, and its decision the mark", async ({ page }) => {
      const text = (n: number) => `The bills of ${n} are gone for good`;
      /** Every field in which something that can't be undone can stand. `picks`: the owner takes the other way. */
      const fields: { set: object; lost?: object[]; picks?: boolean }[] = [
        { set: {}, lost: [{ what: text(0), when: "Seven days after deleting", more: "Old backups have it for thirty days" }] },
        { set: { ...small(1), lost: text(1) } },
        { set: { ...small(2), weight: "large", lost: text(2) } },
        { set: { ...small(3), lasting: true, name: text(3) } },
        { set: { ...small(4), instead: [{ says: "Other 4", ...inShort("Other 4"), means: "Longer", lost: text(4) }] }, picks: true },
        // The agent wrote the same words in both places.
        { set: { ...small(5), lasting: true, lost: text(5) }, lost: [{ what: text(5) }] },
      ];
      for (const [n, { set, lost = [], picks }] of fields.entries()) {
        const id = `field${n}`;
        const at = await agent.sends(id, plain({ ...(Object.keys(set).length > 0 && { [`decisions/d${n}`]: set }), short: { gets: "A list", lost } }));
        if (picks) await trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on: `decisions/d${n}`, choose: `Other ${n}`, saw: (await agent.read(id)).marks[`decisions/d${n}`] } });
        await page.goto(`${at}/plan`);
        const holds = page.locator(".approval").locator(n === 0 ? "li" : ".to-page");
        await expect(holds.filter({ has: page.getByText("Danger", { exact: true }) }), id).toHaveCount(1);
        // With a way of theirs open they can't approve yet. The window has an address all the same.
        await page.goto(`${at}/plan/approve`);
        await expect(pop(page).locator(".losses > li"), id).toHaveText([new RegExp(`^${text(n)}`)]);
        await expect(pop(page), id).not.toContainText("Nothing lost for good");
      }
    });

    test("a way that loses something has the mark as soon as they took it, and no more once they went back", async ({ page }) => {
      const lost = "The bills of a deleted user are gone";
      const at = await agent.sends("takes", plain({ "decisions/d1": { ...small(1), instead: [{ says: "Other 1", means: "Longer", ...inShort("Other 1"), lost }] }, short: { gets: "A list", lost: [] } }));
      const row = page.locator(".approval").getByRole("button", { name: /Small thing 1|Way 1|Other 1/ });
      const has = async (is: boolean) => {
        await page.goto(`${at}/plan`);
        await expect(row.getByText("Danger", { exact: true })).toBeVisible({ visible: is });
        await page.goto(`${at}/plan/approve`);
        await expect(pop(page).locator(".before-yes")).toContainText(is ? lost : "Nothing lost for good");
        await page.goto(`${at}/plan`);
      };
      const takes = async (way: string) => {
        await row.click();
        await pop(page).locator(".way-of").filter({ has: page.getByText(way, { exact: true }) }).getByRole("button", { name: "Use this instead" }).click();
        await pop(page).getByRole("button", { name: "Close" }).click();
      };
      await has(false);
      await takes("Other 1");
      await has(true);
      await takes("Way 1");
      await has(false);
    });

    for (const what of ["yes", "look for what became of it"]) {
      test(`a ${what} that hangs leaves only its own plan open in the list`, async ({ page }, { testId }) => {
        const other = await trial.project(`other-${testId}`);
        await other.sends("other", { ...example(), title: "The other" });
        const at = await agent.sends("hangs", { ...example(), title: `Hangs ${testId}` });
        await agent.sends("beside", { ...example(), title: "The one beside" });
        const card = (project: string, plan: string) => page.locator(`a[href="#/${project}/${plan}"]`);
        await page.goto(`${at}/plan`);
        let isLeft = false;
        let goOn = () => {};
        const held = new Promise<void>((done) => (goOn = done));
        const hangs = what === "yes" ? "approve" : "read";
        await page.route("**/ask", async (route) => {
          if (isLeft && route.request().postDataJSON().do === hangs) await held;
          await route.continue();
        });
        await approves(page);
        isLeft = true;
        await page.getByRole("link", { name: "Plans" }).click();
        await expect(card(other.project, "other")).toContainText("Waits for your yes", { timeout: 6000 });
        await expect(card(agent.project, "beside")).toContainText("Waits for your yes");
        // The list itself says by now that it is approved.
        await expect(card(agent.project, "hangs")).toContainText(what === "yes" ? "Your yes is on its way" : "Waits for your setup");
        if (what === "yes") await expect(page.locator("#now")).not.toContainText(`Hangs ${testId}`);
        // News of the others still comes.
        await other.sends("more", { ...example(), title: "One more" });
        // As long as one press and the look after it had: 12 seconds for the button, and 5 for the plan.
        await showsUntil(page, () => expect(card(other.project, "more")).toBeVisible({ timeout: 200 }), 17_000);
        goOn();
        if (what === "yes") {
          // The line says it by itself. What the plan needs now waits for a press, and the page may offer that more than once.
          await expect(card(agent.project, "hangs")).toContainText("Approved");
          await showsUntil(page, () => expect(card(agent.project, "hangs")).toContainText("Waits for your setup", { timeout: 200 }), 5000);
        }
        await expect(card(agent.project, "hangs")).toContainText("Waits for your setup");
      });
    }

    const isList = ({ do: does, project }: { do: string; project?: string }) => does === "list" && !project;
    /** Only these projects are in the list, and `broken` has one more plan that can't be read. The other checks write plans at the same time. */
    const only = (page: Page, agents: Agent[], broken?: Agent) =>
      page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (!isList(ask)) return route.fallback();
        const response = await route.fetch();
        const got = await response.json();
        const mine = agents.map((one) => one.project);
        if (got.projects) got.projects = Object.fromEntries(Object.entries(got.projects).filter(([name]) => mine.includes(name)));
        got.result = got.result.filter(({ project }: { project: string }) => mine.includes(project));
        if (broken && !ask.args?.done) got.result.push({ project: broken.project, plan: "broken", unreadable: true });
        await route.fulfill({ response, json: got });
      });
    const busy = (id: string) => ({ json: { id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
    /** They approve this plan, and go to the list while the yes hangs. Gives what lets it go on. */
    const hangs = async (page: Page, plan: string, isSaved = true, { project } = agent): Promise<() => void> => {
      let goOn = () => {};
      const held = new Promise<void>((done) => (goOn = done));
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "approve" || ask.project !== project || ask.plan !== plan) return route.fallback();
        await held;
        if (isSaved) return route.continue();
        await route.fulfill(busy(ask.id));
      });
      // On a busy computer a check can take longer than half a minute, and the page would give up on the yes by then.
      await page.addInitScript(() => {
        const real = AbortSignal.timeout.bind(AbortSignal);
        AbortSignal.timeout = (ms) => (ms === 30_000 ? new AbortController().signal : real(ms));
      });
      await page.goto(`${trial.page}/#/${project}/${plan}/plan`);
      await approves(page);
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(row(page, project, plan)).toContainText("Your yes is on its way", { timeout: 6000 });
      return goOn;
    };
    /** Every line that the plan has from now on, one after the other. It takes them down with each frame, so whoever reads them waits for one more. */
    const linesOf = async (page: Page, plan: string): Promise<() => Promise<string[]>> => {
      await page.evaluate((to) => {
        const all: string[] = [];
        (window as unknown as { lines: string[] }).lines = all;
        const look = () => {
          const says = document.querySelector(`a[href="${to}"] .tag`)?.textContent ?? "";
          if (all.at(-1) !== says) all.push(says);
          requestAnimationFrame(look);
        };
        look();
      }, `#/${agent.project}/${plan}`);
      return () => page.evaluate(() => new Promise<string[]>((drawn) => requestAnimationFrame(() => drawn((window as unknown as { lines: string[] }).lines))));
    };
    /** The list looked anew, from the start to the end. */
    const looks = async (page: Page) => {
      const isOpen = (one: Response) => one.url().endsWith("/ask") && isList(one.request().postDataJSON()) && !one.request().postDataJSON().args.done;
      // One may be under way already, so the second is whole.
      for (let n = 0; n < 2; n++) {
        const ends = page.waitForResponse(isOpen, { timeout: 12_000 });
        await page.evaluate(() => dispatchEvent(new Event("online")));
        await ends;
        await page.waitForTimeout(300);
      }
    };
    const WAY = "Your yes is on its way";

    for (const [became, says] of [["saved", "Approved"], ["not saved", "Your yes didn’t go out"], ["for an older version", "Your yes didn’t count"]] as const) {
      for (const isBeside of [false, true]) {
        test(`the list says by itself that a yes was ${became}${isBeside ? ", also while another plan changed" : ""}, and the rest waits for a press`, async ({ page }, { testId }) => {
          test.setTimeout(60_000);
          const other = await trial.project(`z-${testId}`);
          await only(page, [agent, other]);
          await agent.sends("yes", plain({ title: "The one with the yes" }));
          await agent.sends("beside", plain({ title: "The one beside" }));
          await other.sends("other", plain({ title: "The other" }));
          const goOn = await hangs(page, "yes", became !== "not saved");
          if (isBeside) {
            await other.run({ do: "write", plan: "other", args: { rev: (await other.read("other")).rev, set: { title: "The other, changed" } } });
            await expect(offer(page)).toBeVisible({ timeout: 12_000 });
          }
          if (became === "for an older version") await again("yes", { about: "Another one" });
          /** All but the line: the card on top, and the plans in their order. */
          const rest = async () => [await page.locator("#now").innerText(), ...(await page.locator(".project .go b").allInnerTexts())];
          const before = await rest();
          goOn();
          await expect(row(page, agent.project, "yes")).toContainText(says);
          expect(await rest()).toEqual(before);
          // The card on top says by now what isn't so any more, so the page offers the new one.
          await expect(offer(page)).toBeVisible();
          expect(await rest()).toEqual(before);
          await expect(row(page, agent.project, "yes")).toContainText(says);
          await showsUntil(page, async () => expect(await rest()).not.toEqual(before), 5000);
          await expect(row(page, agent.project, "yes")).toContainText(says);
          if (became !== "saved") await expect(page.locator("#now")).toContainText("The one with the yes");
          expect(await stage("yes")).toBe(became === "saved" ? "approved" : "with the owner");
          await page.unrouteAll({ behavior: "ignoreErrors" });
        });
      }
    }

    for (const isSent of [false, true]) {
      test(`the line of a yes stays with it while the agent writes${isSent ? " and sends" : ""}, and then says that it didn’t count`, async ({ page }) => {
        test.setTimeout(60_000);
        await only(page, [agent]);
        await agent.sends("yes", plain({ title: "The one with the yes" }));
        await agent.sends("beside", plain({ title: "The one beside" }));
        const goOn = await hangs(page, "yes");
        const lines = await linesOf(page, "yes");
        const wrote = await agent.run({ do: "write", plan: "yes", args: { rev: (await agent.read("yes")).rev, set: { about: "Another one" } } });
        await looks(page);
        expect(await lines()).toEqual([WAY]);
        if (isSent) {
          await agent.run({ do: "send", plan: "yes", args: { rev: wrote.rev } });
          await looks(page);
          expect(await lines()).toEqual([WAY]);
        }
        goOn();
        await expect(row(page, agent.project, "yes")).toContainText("Your yes didn’t count");
        if (!isSent) await agent.run({ do: "send", plan: "yes", args: { rev: wrote.rev } });
        await looks(page);
        expect(await lines()).toEqual([WAY, "Your yes didn’t count"]);
        await page.unrouteAll({ behavior: "ignoreErrors" });
      });
    }

    test("the line of a yes that isn’t saved stays with it while nobody can read the plan", async ({ page }) => {
      test.setTimeout(60_000);
      await only(page, [agent]);
      await agent.sends("yes", plain({ title: "The one with the yes" }));
      const goOn = await hangs(page, "yes", false);
      const lines = await linesOf(page, "yes");
      let fails = 3;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "read" || fails === 0) return route.fallback();
        fails--;
        await route.fulfill(busy(ask.id));
      });
      goOn();
      // Nothing else is new meanwhile, so the page has to ask once more by itself.
      await expect(row(page, agent.project, "yes")).toContainText("Your yes didn’t go out", { timeout: 20_000 });
      expect(fails).toBe(0);
      expect(await lines()).toEqual([WAY, "Your yes didn’t go out"]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    for (const when of ["before the list is made", "after the list is made, and before it comes"]) {
      test(`a yes that is saved while the list looks is told as approved: ${when}`, async ({ page }) => {
        test.setTimeout(60_000);
        await only(page, [agent]);
        await agent.sends("yes", plain({ title: "The one with the yes" }));
        await agent.sends("beside", plain({ title: "The one beside" }));
        const goOn = await hangs(page, "yes");
        const lines = await linesOf(page, "yes");
        // The page asked what became of it, and nobody knew. Then it is approved, and the list knows that or doesn't.
        let isBetween = false;
        await page.route("**/ask", async (route) => {
          const ask = route.request().postDataJSON();
          if (isBetween || !isList(ask) || ask.args.done) return route.fallback();
          isBetween = true;
          const response = when.startsWith("after") ? await route.fetch() : undefined;
          const json = await response?.json();
          if (json) expect(json.result.find((one: { project: string; plan: string }) => one.project === agent.project && one.plan === "yes").stage).toBe("with the owner");
          goOn();
          await expect.poll(() => stage("yes")).toBe("approved");
          if (!json) return route.fallback();
          // As `only` does it.
          await route.fulfill({ response: response!, json: { ...json, projects: { [agent.project]: json.projects[agent.project] }, result: json.result.filter((one: { project: string }) => one.project === agent.project) } });
        });
        await page.evaluate(() => dispatchEvent(new Event("online")));
        await expect.poll(() => isBetween, { timeout: 12_000 }).toBe(true);
        await looks(page);
        expect(await lines()).toEqual([WAY, "Approved"]);
        await page.unrouteAll({ behavior: "ignoreErrors" });
      });

    }

    test("the line of a yes changes also while other plans begin to wait between any two pages of the list", async ({ page }) => {
      test.setTimeout(60_000);
      await only(page, [agent]);
      await agent.sends("yes", plain({ title: "The one with the yes" }));
      await agent.sends("beside", plain({ title: "The one beside" }));
      let isRestless = false;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (!isRestless || !isList(ask) || ask.args.done) return route.fallback();
        if (ask.args.page_token) return route.fulfill({ json: { v: "0.9", id: ask.id, ok: true, parts: {}, waiting: 1, result: [], start_again: true } });
        const response = await route.fetch();
        const got = await response.json();
        const mine = (one: { project: string }) => one.project === agent.project;
        await route.fulfill({ response, json: { ...got, projects: { [agent.project]: got.projects[agent.project] }, result: got.result.filter(mine), next_page_token: "next" } });
      });
      const goOn = await hangs(page, "yes");
      const lines = await linesOf(page, "yes");
      isRestless = true;
      // The look that is under way by now ends as it began. The next one is restless from its start.
      await looks(page);
      goOn();
      await expect.poll(async () => (await lines()).at(-1), { timeout: 8000 }).toBe("Approved");
      expect(await lines()).toEqual([WAY, "Approved"]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("the line of a yes says by itself that its plan was dropped meanwhile", async ({ page }) => {
      test.setTimeout(60_000);
      await only(page, [agent]);
      await agent.sends("yes", plain({ title: "The one with the yes" }));
      await agent.sends("beside", plain({ title: "The one beside" }));
      const goOn = await hangs(page, "yes");
      const lines = await linesOf(page, "yes");
      await trial.ask("page", { do: "drop", project: agent.project, plan: "yes", args: {} });
      await looks(page);
      // The list of the open ones doesn't have it any more, and doesn't say why.
      expect(await lines()).toEqual([WAY, "Done or dropped"]);
      goOn();
      await looks(page);
      expect(await lines()).toEqual([WAY, "Done or dropped"]);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("more that are done or dropped come while a yes is on its way, and stay when its line says what became of it", async ({ page }) => {
      test.setTimeout(60_000);
      await only(page, [agent]);
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (!isList(ask) || !ask.args.done) return route.fallback();
        const at = Number(ask.args.page_token ?? 0);
        const row = (n: number) => ({ project: agent.project, plan: `z${n}`, title: `Done ${n}`, stage: "done", has: "w1", agent: { is: "not heard", since: 1 }, steps: 0, accepted: 0, bugs: 0 });
        const result = Array.from({ length: at ? 50 : 100 }, (_, n) => row(at + n));
        await route.fulfill({ json: { v: "0.9", id: ask.id, ok: true, parts: {}, waiting: 0, result, ...(!at && { projects: { [agent.project]: ["read", "search", "answer", "approve"] }, next_page_token: "100" }) } });
      });
      await agent.sends("yes", plain({ title: "The one with the yes" }));
      const goOn = await hangs(page, "yes");
      const done = page.locator(".project a[href*='/z']");
      await expect(done).toHaveCount(100);
      await page.getByRole("button", { name: "Show more that are done or dropped" }).click();
      await expect(done).toHaveCount(150);
      await expect(row(page, agent.project, "yes")).toContainText(WAY);
      const rows = () => page.locator(".project .go b").allInnerTexts();
      const before = await rows();
      goOn();
      await expect(row(page, agent.project, "yes")).toContainText("Approved");
      expect(await rows()).toEqual(before);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    for (const what of ["a plan of it can’t be read", "a plan of another project can’t be read", "a yes of another project is still on its way"] as const) {
      test(`when only the line of a yes is new and ${what}, the list offers nothing`, async ({ page }, { testId }) => {
        test.setTimeout(60_000);
        // So the card on top can't tell what waits, before the yes and after it.
        const other = await trial.project(`z-${testId}`);
        await only(page, [agent, other], what === "a plan of it can’t be read" ? agent : what === "a plan of another project can’t be read" ? other : undefined);
        await agent.sends("yes", plain({ title: "The one with the yes" }));
        let second = () => {};
        if (what === "a yes of another project is still on its way") {
          await other.sends("second", plain({ title: "The second yes" }));
          second = await hangs(page, "second", true, other);
        }
        const goOn = await hangs(page, "yes");
        await looks(page);
        await page.evaluate(() => {
          const look = () => {
            if (document.querySelector(".bar .more:not([hidden])")) document.body.dataset.offered = "yes";
            requestAnimationFrame(look);
          };
          look();
        });
        goOn();
        await expect(row(page, agent.project, "yes")).toContainText("Approved");
        // Another look comes to the same.
        await looks(page);
        await expect(page.locator("body[data-offered]")).toHaveCount(0);
        second();
        await agent.sends("more", plain({ title: "One more" }));
        await expect(offer(page)).toBeVisible({ timeout: 12_000 });
        await expect(page.locator("body[data-offered]")).toHaveCount(1);
        await page.unrouteAll({ behavior: "ignoreErrors" });
      });
    }

    for (const [became, says] of [["saved", "Approved"], ["not saved", "Your yes didn’t go out"], ["for an older version", "Your yes didn’t count"]] as const) {
      test(`no row moves when the line says that a yes was ${became}, also with large letters`, async ({ page }, { testId }) => {
        test.setTimeout(60_000);
        const other = await trial.project(`z-${testId}`);
        await only(page, [agent, other]);
        await agent.sends("yes", plain({ title: "The one with the yes" }));
        await other.sends("below", plain({ title: "The one below" }));
        const goOn = await hangs(page, "yes", became !== "not saved");
        if (became === "for an older version") await again("yes", { about: "Another one" });
        /** The top and the height of each row and each card, in windows of these widths and with letters of these sizes. They change while the page is open. */
        const places = async () => {
          const all: Record<string, number[][]> = {};
          for (const width of [320, 360, 390, 1440]) {
            await page.setViewportSize({ width, height: 800 });
            for (const percent of [100, 150, 200, 300]) {
              all[`${width} px, ${percent} %`] = await page.evaluate((percent) => {
                document.documentElement.style.fontSize = `${percent}%`;
                // Whoever sets other letters knows that all of it moves.
                dispatchEvent(new Event("resize"));
                return [...document.querySelectorAll("#now, .project, .project li")].map((one) => {
                  const { top, height } = one.getBoundingClientRect();
                  return [Math.round(top + scrollY), Math.round(height)];
                });
              }, percent);
            }
          }
          return all;
        };
        const before = await places();
        goOn();
        await expect(row(page, agent.project, "yes")).toContainText(says);
        expect(await places()).toEqual(before);
        await page.unrouteAll({ behavior: "ignoreErrors" });
      });
    }

    test("a yes goes out before the list asks for anything", async ({ page }) => {
      for (const n of [1, 2, 3, 4]) await agent.sends(`more${n}`, example());
      await page.goto(`${await agent.sends("first", example())}/plan`);
      await approves(page);
      // Of the plan, a look may still be under way. Only the list asks for all projects.
      const asks: string[] = [];
      page.on("request", (one) => {
        const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
        if (ask?.do === "approve" || (ask?.do === "list" && !ask.project)) asks.push(ask.do);
      });
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(page.locator("#now")).toBeVisible();
      expect(asks).toContain("list");
      expect(asks[0]).toBe("approve");
    });

    test("the button for a newer plan waits for the end of a press, takes none at first, and keeps its place", async ({ page }) => {
      const at = await changed("newer");
      await page.goto(at);
      await expect(changes(page)).toHaveCount(8);
      const button = page.getByRole("button", { name: "Show the new one" });
      const below = async () => [await page.locator(".act .ask").boundingBox(), await approve(page).boundingBox()];
      const before = await below();
      // Whatever is under the finger stays there until it is lifted.
      const { x, y } = (await page.locator(".plan-title").boundingBox())!;
      await page.mouse.move(x + 5, y + 5);
      await page.mouse.down();
      await again("newer", { about: "Another one" });
      await page.waitForTimeout(3000);
      await expect(button).toHaveCount(0);
      // A press in the first moment, before anybody can have seen it.
      const first = page.evaluate(() => new Promise<string>((done) => {
        const look = () => {
          const one = [...document.querySelectorAll<HTMLElement>(".act button")].find(({ textContent }) => textContent === "Show the new one");
          if (!one?.checkVisibility()) return requestAnimationFrame(look);
          one.click();
          const from = performance.now();
          const opens = () => (one.matches("[aria-disabled=true]") ? void requestAnimationFrame(opens) : done(`${one.isConnected} ${performance.now() - from > 250}`));
          opens();
        };
        look();
      }));
      await page.mouse.up();
      expect(await first, "it is there still, and was off for a moment").toBe("true true");
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await below()).toEqual(before);
      const place = await button.boundingBox();
      for (let to = 0; to < 1500; to += 100) {
        await page.evaluate((to) => scrollTo(0, to), to);
        expect(await button.boundingBox(), `scrolled by ${to}`).toEqual(place);
      }
      await button.click();
      await expect(button).toHaveCount(0);
    });

    test("a press that fails in a popup is told in the popup", async ({ page }) => {
      await page.goto(`${await agent.sends("fails", example())}/plan/drop`);
      const button = pop(page).getByRole("button", { name: "Drop it for good" });
      const before = await button.boundingBox();
      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "drop" ? route.abort() : route.continue()));
      await button.click();
      const told = pop(page).getByRole("alert").filter({ visible: true });
      await expect(told).toContainText("Not saved: that you drop the plan.");
      await expect(told).toBeInViewport({ ratio: 1 });
      expect(await button.boundingBox()).toEqual(before);
    });

    test("however long what is lost is, and however large the letters, the first is in sight, the rest is announced, and all can be read", async ({ page }) => {
      test.setTimeout(120_000);
      const long = (n: number) => `${n} ${"All of the orders and invoices of every customer from the years before are deleted from each of the places where they stand today. ".repeat(3)}`;
      const sizes = name === "phone" ? [[320, 640], [390, 844], [844, 390], [640, 360]] : [[1440, 900], [1280, 460]];
      const plans = { nine: Array.from({ length: 9 }, (_, n) => ({ what: `The bills of ${n + 1}, and every address in them`, when: "When a user is deleted" })), long: Array.from({ length: 4 }, (_, n) => ({ what: long(n + 1) })) };
      for (const [id, lost] of Object.entries(plans)) {
        const at = await agent.sends(id, plain({ short: { gets: "A list", lost } }));
        for (const percent of [100, 200]) {
          await letters(page, percent);
          for (const [width, height] of sizes) {
            const where = `${id}, ${width} by ${height}, ${percent} %`;
            await page.setViewportSize({ width: width!, height: height! });
            await page.goto("about:blank");
            await page.goto(`${at}/plan`);
            await approve(page).click();
            await expect(sure(page), where).toBeInViewport({ ratio: 1 });
            await expect(pop(page).locator(".before-yes .head-of .n"), where).toHaveText(`${lost.length}`);
            const all = pop(page).locator(".losses > li");
            await expect(all).toHaveCount(3);
            const more = pop(page).getByRole("button", { name: "More" });
            // The part of a line that nothing covers.
            const sees = (n: number) => all.nth(n).evaluate((one) => {
              // Each line of its text, and not the box around them.
              const texts = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
              const lines: DOMRect[] = [];
              while (texts.nextNode()) {
                const range = document.createRange();
                range.selectNodeContents(texts.currentNode);
                lines.push(...range.getClientRects());
              }
              return lines.map(({ left, top, bottom }) => one.contains(document.elementFromPoint(left + 2, (top + bottom) / 2)));
            });
            const first = await sees(0);
            expect(id === "nine" ? first.every(Boolean) : first[0], `${where}: the first one is in sight`).toBe(true);
            // Three stand there at once, and the others open in place.
            await pop(page).getByRole("button", { name: `Show all ${lost.length}` }).click();
            await expect(all).toHaveCount(lost.length);
            await pop(page).locator(".page:not([hidden]) .in").evaluate((one) => {
              one.scrollTop = 0;
              one.parentElement!.scrollTop = 0;
            });
            await page.waitForTimeout(60);
            const read = new Set<string>();
            for (let turn = 0; turn < 80; turn++) {
              for (let n = 0; n < lost.length; n++) for (const [part, is] of (await sees(n)).entries()) if (is) read.add(`${n}/${part}`);
              if (!(await more.isVisible())) break;
              await more.click();
              await page.waitForTimeout(60);
            }
            await expect(more, where).toBeHidden();
            for (let n = 0; n < lost.length; n++) for (const [part] of (await sees(n)).entries()) expect(read.has(`${n}/${part}`), `${where}: line ${part + 1} of loss ${n + 1}`).toBe(true);
            await expect(sure(page), where).toBeInViewport({ ratio: 1 });
          }
        }
      }
    });

    test("while nothing can be saved, Approve can’t be pressed, and the bar says why", async ({ page }) => {
      const at = await agent.sends("nosave", example());
      let isAway = false;
      await page.route("**/health", async (route) => {
        const response = await route.fetch();
        await route.fulfill(isAway ? { json: { ...(await response.json()), store: false } } : { response });
      });
      await page.goto(`${at}/plan`);
      await expect(approve(page)).toBeEnabled();
      isAway = true;
      await expect(page.locator(".bar")).toContainText("Can’t save. The store doesn’t answer.", { timeout: 40_000 });
      await expect(approve(page)).toBeDisabled();
      isAway = false;
      await expect(approve(page)).toBeEnabled({ timeout: 40_000 });
      // The same in the window, when it is open already.
      await approve(page).click();
      await expect(sure(page)).toBeEnabled();
      isAway = true;
      await expect(sure(page)).toBeDisabled({ timeout: 40_000 });
      await expect(pop(page)).toContainText("Can’t save. The store doesn’t answer.");
      isAway = false;
      await expect(sure(page)).toBeEnabled({ timeout: 40_000 });
      expect(await stage("nosave")).toBe("with the owner");
    });

    test("the bar says Approving for as long as the yes is on its way", async ({ page }) => {
      const at = await agent.sends("under-way", example());
      const goes = Promise.withResolvers<void>();
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do === "approve") await goes.promise;
        await route.continue();
      });
      await page.goto(`${at}/plan`);
      await approves(page);
      const says = (text: string) => expect(page.locator(".act .yes")).toHaveText(text, { useInnerText: true });
      await says("Approving");
      await expect(undo(page)).toBeHidden({ timeout: 9000 });
      await page.waitForTimeout(1500);
      await says("Approving");
      expect(await stage("under-way")).toBe("with the owner");
      goes.resolve();
      await expect(approved(page)).toBeVisible({ timeout: 15_000 });
      await says("Approved");
    });

    test("the first time the window of Approve has all requirements", async ({ page }) => {
      await page.goto(`${await agent.sends("first-yes", plain({ "contract/orders/more": line("Each order has its day"), short: { gets: "A list", lost: [] } }))}/plan`);
      await approve(page).click();
      await expect(pop(page).getByRole("button", { name: /^Changes/ })).toHaveCount(0);
      await pop(page).getByRole("button", { name: /^Requirements 2$/ }).click();
      await expect(pop(page).locator(".before-yes .read li")).toHaveText(["All orders stand in one list", "Each order has its day"]);
    });

    test("in a narrow window with large letters nothing in the details of a change is cut off", async ({ page }) => {
      const long = { "contract/orders/more": line("Each order has its day"), "steps/count": { title: "A count of the orders", checks: [{ does: "Open the list", gives: "The count stands there" }] } };
      const at = await agent.sends("narrow", plain({ ...long, short: { gets: "A list", lost: [] } }));
      await yes("narrow");
      await again("narrow", { short: { gets: "A list", lost: [], was: [{ line: "orders/more", name: "The day", why: "Nobody asked for it" }, { step: "count", why: "The list has it" }] } }, { remove: Object.keys(long) });
      await page.setViewportSize({ width: 320, height: 640 });
      await letters(page, 200);
      await page.goto(`${at}/plan`);
      await expect(changes(page)).toHaveCount(2);
      for (const n of [0, 1]) {
        await changes(page).nth(n).locator(".cover").click();
        await expect(pop(page)).toBeVisible();
        const over = await pop(page).evaluate((box) => [...box.querySelectorAll(".in *")].filter((one) => one.checkVisibility({ visibilityProperty: true }) && one.getBoundingClientRect().right > box.getBoundingClientRect().right).map((one) => one.textContent));
        expect(over).toEqual([]);
        await pop(page).getByRole("button", { name: "Close" }).click();
        await expect(pop(page)).toBeHidden();
      }
    });

    /** The words in sight that break, or go over the edge in a row. */
    const broken = (page: Page, within = "dialog[open]") => page.evaluate((within) => {
      const all = new Set<string>();
      const root = document.querySelector(within) ?? document.body;
      const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let one = texts.nextNode(); one; one = texts.nextNode()) {
        if (!one.parentElement?.checkVisibility({ visibilityProperty: true })) continue;
        for (const word of (one.textContent ?? "").matchAll(/[^\s\u200b-]+/g)) {
          const range = document.createRange();
          range.setStart(one, word.index);
          range.setEnd(one, word.index + word[0].length);
          if (new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1) all.add(word[0]);
          else if (one.parentElement.closest(".to-page, .part-of") && range.getBoundingClientRect().right > innerWidth) all.add(`${word[0]} goes over the edge`);
        }
      }
      return [...all];
    }, within);

    test("no word breaks in the buttons of the details, also beside Undo", async ({ page }) => {
      const at = await changed("beside", [1]);
      for (const [width, size] of [[390, 100], [320, 100], [320, 200]] as const) {
        await page.goto("about:blank");
        await page.setViewportSize({ width, height: 700 });
        await letters(page, size);
        await page.goto(at);
        for (const [n, name] of [[7, "Revert"], [3, "Restore"]] as const) {
          await one(page, n).locator(".cover").click();
          await expect(act(page, name)).toBeVisible();
          const places = () => pop(page).locator(".does button").evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
          const before = await places();
          expect.soft(await broken(page, "dialog[open] .page:not([hidden]) .does"), `${width} ${size} ${name}`).toEqual([]);
          await act(page, name).click();
          const undo = pop(page).getByRole("button", { name: "Undo" });
          await expect(undo).toBeVisible();
          expect.soft(await broken(page, "dialog[open] .page:not([hidden]) .does"), `${width} ${size} ${name}, with Undo`).toEqual([]);
          expect.soft(await places(), `${width} ${size} ${name}: nothing moves`).toEqual(before);
          await undo.click();
          await expect(act(page, name)).toBeEnabled();
          await pop(page).getByRole("button", { name: "Close" }).click();
        }
      }
    });

    test("in a narrow window with large letters no word breaks, and none of a row is cut off", async ({ page }) => {
      const step = (what: string) => ({ what, how: "In its settings", name: what });
      const at = await agent.sends("words", plain({ "decisions/d1": small(1), "setup/one": step("Switch on the service"), "contract/orders/more": line("Each order has its day"), short: { gets: "A list", lost: [] } }));
      await yes("words");
      await again("words", { "decisions/d1": { ...small(1), lost: "The notes on each order" }, "setup/one": step("Switch both on"), "setup/two": step("Pay for it"), short: { gets: "A list", lost: [{ what: "The old list" }], was: [{ line: "orders/more", name: "The day", why: "Nobody asked" }] } }, { remove: ["contract/orders/more"] });
      await page.setViewportSize({ width: 320, height: 640 });
      await letters(page, 200);
      await page.goto(`${at}/plan`);
      const row = page.locator('.approval .to-page[data-to="setup/one"]');
      await expect(row).toContainText("Replaced");
      expect.soft(await broken(page), "the screen").toEqual([]);
      await approve(page).click();
      await pop(page).getByRole("button", { name: /^Your setup/ }).click();
      expect.soft(await broken(page), "the window of Approve").toEqual([]);
      await sure(page).click();
      await expect(progress(page)).toBeVisible();
      await expect(approved(page)).toBeVisible({ timeout: 20_000 });
      await expect(progress(page).getByRole("checkbox")).toHaveCount(2);
      expect.soft(await broken(page), "the progress").toEqual([]);
      await page.goto("about:blank");
      await page.goto(`${at}/plan/whole`);
      await expect(pop(page)).toBeVisible();
      expect.soft(await broken(page), "the whole plan").toEqual([]);
    });

    /** The card of one of the eight, its button, and its own Undo. */
    const one = (page: Page, n: number) => page.locator(".change .one").filter({ hasText: new RegExp(`Old ${n}(?!\\d)`) });
    const press = (page: Page, n: number, name: string) => one(page, n).getByRole("button", { name, exact: true });
    const undoOf = (page: Page, n: number) => one(page, n).getByRole("button", { name: "Undo" });
    /** What the plan has from them: the places that they want back, and how many lines of the agent they took. */
    const asked = async (plan: string) => (await agent.read(plan)).lines.filter((line: { by: string; back?: boolean }) => line.by === "owner" && line.back).length;
    const taken = async (plan: string) => (await agent.read(plan)).lines.filter((line: { by: string; closed?: unknown; change?: unknown }) => line.by === "agent" && line.change !== undefined && line.closed).length;

    test("each press has five seconds of its own, and Undo takes back only the one that it stands at", async ({ page }) => {
      await page.goto(await changed("own-five", [1, 2, 3]));
      await press(page, 4, "Restore").click();
      await page.waitForTimeout(1500);
      // They go on at once.
      await press(page, 5, "Restore").click();
      await press(page, 1, "Accept").click();
      await press(page, 2, "Accept").click();
      for (const n of [4, 5, 1, 2]) await expect(undoOf(page, n)).toBeVisible();
      await expect(approve(page)).toBeDisabled();
      expect(await asked("own-five")).toBe(0);
      await undoOf(page, 5).click();
      await undoOf(page, 1).click();
      for (const n of [5, 1]) await expect(undoOf(page, n)).toBeHidden();
      for (const n of [4, 2]) await expect(undoOf(page, n)).toBeVisible();
      await expect(press(page, 5, "Restore")).toBeEnabled();
      await expect(press(page, 1, "Accept")).toBeEnabled();
      await expect.poll(() => asked("own-five"), { timeout: 15_000 }).toBe(1);
      await expect.poll(() => taken("own-five"), { timeout: 15_000 }).toBe(1);
      await expect(one(page, 4).getByRole("button", { name: "Restore requested" })).toBeVisible();
      await page.waitForTimeout(5500);
      expect([await asked("own-five"), await taken("own-five")]).toEqual([1, 1]);
    });

    test("a double press on Restore takes nothing back, and whatever meets the place of Undo sends nothing", async ({ page }) => {
      test.setTimeout(60_000);
      const at = await changed("twice", [1, 2]);
      for (const wait of [0, 120, 400, 900]) {
        await page.goto("about:blank");
        await page.goto(at);
        await press(page, 3, "Restore").evaluate((one) => one.scrollIntoView({ block: "center" }));
        const box = (await press(page, 3, "Restore").boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.click(x, y);
        await page.waitForTimeout(wait);
        await page.mouse.click(x, y);
        await expect(undoOf(page, 3)).toBeVisible();
        const there = (await undoOf(page, 3).boundingBox())!;
        const [left, top] = [there.x + there.width / 2, there.y + there.height / 2];
        await page.mouse.click(left, top);
        await page.waitForTimeout(wait);
        await page.mouse.click(left, top);
        await expect(undoOf(page, 3)).toBeHidden();
        await page.waitForTimeout(5300);
        // At worst the second one opened the details. By now they are there, also in a slow browser.
        if (await pop(page).isVisible()) await pop(page).getByRole("button", { name: "Close" }).click();
        expect(await asked("twice"), `${wait} ms`).toBe(0);
      }
      // After the five seconds too.
      await press(page, 3, "Restore").click();
      const there = (await undoOf(page, 3).boundingBox())!;
      await expect(undoOf(page, 3)).toBeHidden({ timeout: 9000 });
      expect(await changesAt(page, there)).toEqual([]);
      await expect.poll(() => asked("twice")).toBe(1);
    });

    test("Undo stands beside another way, Take it and Restore in the details too, and is in sight wherever they press", async ({ page }) => {
      const at = await agent.sends("places", plain({ "decisions/d1": small(1), short: { gets: "A list", lost: [] } }));
      await page.goto(`${at}/plan`);
      await page.locator('.approval .to-page[data-to="chose/d1"]').click();
      const way = pop(page).locator(".uses").filter({ visible: true });
      await way.getByRole("button", { name: "Use this instead" }).filter({ visible: true }).first().click();
      const undo = pop(page).getByRole("button", { name: "Undo" });
      await expect(undo).toHaveCount(1);
      await expect(undo).toBeInViewport({ ratio: 1 });
      await undo.click();
      await page.waitForTimeout(5500);
      expect((await agent.read("places")).lines.filter(({ by }: { by: string }) => by === "owner")).toEqual([]);
      await page.goto("about:blank");
      await page.goto(await changed("details", [1]));
      await one(page, 3).locator(".cover").click();
      await act(page, "Restore").click();
      await expect(pop(page).getByRole("button", { name: "Undo" })).toBeInViewport({ ratio: 1 });
      await expect(act(page, "Change")).toHaveCount(0);
      await pop(page).getByRole("button", { name: "Undo" }).click();
      await expect(act(page, "Change")).toBeVisible();
      await expect(act(page, "Restore")).toBeEnabled();
      await pop(page).getByRole("button", { name: "Close" }).click();
      // The button at the lower end of the window, with the head of its card out of sight.
      await page.setViewportSize({ width: 320, height: 400 });
      const revert = page.getByRole("button", { name: "Revert", exact: true }).first();
      await revert.evaluate((one) => scrollBy(0, one.getBoundingClientRect().top - 150));
      await revert.click();
      await expect(page.locator(".change").getByRole("button", { name: "Undo" })).toBeInViewport({ ratio: 1 });
      expect(await asked("details")).toBe(0);
    });

    test("whoever leaves, closes or hides the page sends all that still has its Undo", async ({ context }) => {
      test.setTimeout(90_000);
      const ways: Record<string, (tab: Page) => Promise<unknown>> = {
        left: (tab) => tab.evaluate(() => void (location.hash = "#/")),
        closed: (tab) => tab.close({ runBeforeUnload: true }),
        gone: (tab) => tab.goto("about:blank"),
        // Hidden, and right then the phone ends the browser: that tells the page nothing.
        hidden: async (tab) => {
          await tab.evaluate(() => {
            Object.defineProperty(document, "visibilityState", { value: "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
          });
          await tab.close();
        },
      };
      for (const [how, goes] of Object.entries(ways)) {
        const at = await changed(how, [1, 2]);
        const tab = await context.newPage();
        await trial.known(tab);
        if (how === "hidden") await tab.addInitScript(() => addEventListener("pagehide", (e) => e.stopImmediatePropagation(), true));
        await tab.goto(at);
        for (const n of [3, 4, 5]) await press(tab, n, "Restore").click();
        for (const n of [1, 2]) await press(tab, n, "Accept").click();
        expect(await asked(how)).toBe(0);
        const pressed = await waitingOf(tab, agent.project, how);
        expect(pressed, how).toHaveLength(5);
        await goes(tab);
        // They come to Blueprint at once, and not only when the five seconds are over.
        await expect.poll(() => trial.hasCome(pressed), { message: how, timeout: 4000 }).toBe(true);
        await expect.poll(() => asked(how), { message: how, ...SAVED }).toBe(3);
        await expect.poll(() => taken(how), { message: how, ...SAVED }).toBe(2);
        if (!tab.isClosed()) await tab.close();
        // Whoever comes back finds nothing that isn't saved, and nothing goes out twice.
        const next = await context.newPage();
        await trial.known(next);
        await next.goto(at);
        await expect(next.getByRole("button", { name: "Restore requested" })).toHaveCount(3);
        await expect(next.getByRole("button", { name: "Not saved" }).filter({ visible: true })).toHaveCount(0);
        expect([await asked(how), await taken(how)]).toEqual([3, 2]);
        await next.close();
      }
    });

    test("of two ways that wait on one decision, the last one counts when the page closes", async ({ context }) => {
      const more = { ...small(1), instead: [...small(1).instead, { says: "Third 1", name: "Third 1", means: "Shorter", good: "Quick", bad: "Dear" }] };
      const at = await agent.sends("last-way", plain({ "decisions/d1": more, short: { gets: "A list", lost: [] } }));
      const tab = await context.newPage();
      await trial.known(tab);
      await tab.goto(`${at}/plan/${encodeURIComponent("chose/d1")}`);
      const use = pop(tab).getByRole("button", { name: "Use this instead" }).filter({ visible: true });
      await use.first().click();
      await use.last().click();
      await tab.close({ runBeforeUnload: true });
      const chosen = async () => (await agent.read("last-way")).lines.filter((line: { chosen?: boolean }) => line.chosen).map(({ words }: { words: string }) => words);
      await expect.poll(chosen).toEqual(["Third 1"]);
    });

    test("what couldn’t go out as the browser ended is told as not saved when they come back", async ({ page }) => {
      const at = await changed("lost", [1]);
      await page.goto(at);
      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.continue()));
      await press(page, 3, "Restore").click();
      await press(page, 1, "Accept").click();
      const next = await page.context().browser()!.newContext({ viewport, storageState: await page.context().storageState() });
      const again = await next.newPage();
      await trial.known(again);
      await again.goto(at);
      const lost = again.locator(".bar .to-lost");
      await expect(lost).toContainText("2", { timeout: 15_000 });
      await expect(approve(again)).toBeDisabled();
      expect([await asked("lost"), await taken("lost")]).toEqual([0, 0]);
      await lost.getByRole("button").click();
      for (const text of ["Restore", "Accept"]) await expect(pop(again).locator("li b").filter({ hasText: text })).toHaveCount(1);
      await pop(again).locator("li").filter({ hasText: "Old 3" }).getByRole("button", { name: "Try again" }).click();
      await expect.poll(() => asked("lost")).toBe(1);
      await next.close();
    });

    test("Approve never overtakes what waits: not in the same tab, not from another one, and not at a slow network", async ({ page, context }) => {
      test.setTimeout(90_000);
      const slow = async (tab: Page) => tab.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do === "say") await new Promise((resolve) => setTimeout(resolve, 3000));
        await route.continue();
      });
      const other = await context.newPage();
      await trial.known(other);
      // Undo of the yes runs in one tab, and in the other they want something back: the plan goes to the agent, and nobody approved it.
      const at = await changed("from-other");
      await page.goto(at);
      await other.goto(at);
      await slow(other);
      await approves(page);
      await press(other, 3, "Restore").click();
      await expect(progress(page)).toBeHidden({ timeout: 9000 });
      await expect.poll(() => asked("from-other"), { timeout: 15_000 }).toBe(1);
      await page.waitForTimeout(1500);
      expect(await stage("from-other")).toBe("with the owner");
      await expect(approve(page)).toBeDisabled();
      // An Accept goes out before the yes: Approve waits for it, and then it is their press.
      const next = await changed("accept-first", [1]);
      await page.goto(next);
      await slow(page);
      await press(page, 1, "Accept").click();
      await expect(approve(page)).toBeDisabled();
      await page.waitForTimeout(6000);
      expect(await taken("accept-first")).toBe(0);
      await expect(approve(page)).toBeDisabled();
      await expect(approve(page)).toBeEnabled({ timeout: 15_000 });
      expect(await taken("accept-first")).toBe(1);
      await approves(page);
      await expect.poll(() => stage("accept-first"), { timeout: 15_000 }).toBe("approved");
    });

    test("a late press after the cross and after Cancel sends nothing that they can’t take back", async ({ page }) => {
      const at = await changed("under-cross");
      let met = 0;
      await page.goto(at);
      for (const opens of [() => one(page, 3).locator(".cover").click(), () => approve(page).click()]) {
        for (const name of ["Close", "Cancel"]) {
          await opens();
          const by = pop(page).getByRole("button", { name, exact: true });
          await expect(pop(page)).toBeVisible();
          if ((await by.filter({ visible: true }).count()) === 0) {
            await pop(page).getByRole("button", { name: "Close" }).click();
            await expect(pop(page)).toBeHidden();
            continue;
          }
          const box = (await by.boundingBox())!;
          const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
          // Restore of a card lies right there.
          const place = await press(page, 4, "Restore").evaluate((one) => one.getBoundingClientRect().top + one.getBoundingClientRect().height / 2);
          await page.evaluate((by) => scrollBy(0, by), place - y);
          await by.click();
          await expect(pop(page)).toBeHidden();
          await page.waitForTimeout(900);
          await page.mouse.click(x, y);
          await page.waitForTimeout(300);
          if (await pop(page).isVisible()) await pop(page).getByRole("button", { name: "Close" }).click();
          const undo = page.locator(".change").getByRole("button", { name: "Undo" });
          for (const one of await undo.filter({ visible: true }).all()) {
            await one.click();
            met++;
          }
          await page.waitForTimeout(5300);
          expect(await asked("under-cross"), name).toBe(0);
        }
      }
      expect(met, "it met Restore").toBeGreaterThan(0);
    });

    test("another setting, a line that ends, and one that is so today are changes", async ({ page }) => {
      const set = (value: string) => ({ ...line("The list has so many orders"), setting: { name: "ROWS", type: "A number", default: value } });
      const at = await agent.sends("kinds-of", plain({ "contract/orders/many": set("20"), "contract/orders/ends": line("Old orders stand there too"), "contract/orders/today": line("Each order has its day"), short: { gets: "A list", lost: [] } }));
      await yes("kinds-of");
      const was = [["many", "Twenty were too few"], ["ends", "Nobody read them"]].map(([key, why]) => ({ line: `orders/${key}`, name: key, why }));
      await again("kinds-of", { "contract/orders/many": set("50"), "contract/orders/ends": { ...line("Old orders stand there too"), ends: true }, "contract/orders/today": { ...line("Each order has its day"), already: true }, short: { gets: "A list", lost: [], was } });
      await page.goto(`${at}/plan`);
      await expect(changes(page)).toHaveCount(3);
      await expect(page.getByRole("button", { name: /other changes?$/ })).toHaveCount(0);
      const card = (text: string) => changes(page).filter({ hasText: text });
      for (const text of ["20", "50", "Twenty were too few"]) await expect(card("The list has so many orders")).toContainText(text);
      for (const text of ["Removed", "Nobody read them"]) await expect(card("Old orders stand there too")).toContainText(text);
      await expect(card("Each order has its day").getByText("So today", { exact: true })).toBeVisible();
      await expect(card("Each order has its day")).not.toContainText(/No reason given|Replaced/);
      await expect(card("Each order has its day").getByRole("button", { name: /Accept|Restore|Revert/ })).toHaveCount(0);
      await expect(approve(page)).toBeEnabled();
      await approve(page).click();
      await pop(page).getByRole("button", { name: /^Changes 3$/ }).click();
      await expect(pop(page).locator(".both .read > li").filter({ hasText: "Each order has its day" })).toContainText("So today");
    });

    test("a setup and a loss that are new since the approval say so, on the screen and in the window", async ({ page }) => {
      const step = (what: string) => ({ what, how: "In its settings", name: what });
      const lost = [{ what: "The old list" }];
      const at = await agent.sends("news", plain({ "decisions/d1": small(1), "setup/same": step("Make a key"), "setup/other": step("Switch it on"), short: { gets: "A list", lost } }));
      const { marks } = await agent.read("news");
      await trial.ask("page", { do: "say", project: agent.project, plan: "news", args: { on: "setup/other", ready: true, saw: marks["setup/other"] } });
      await yes("news");
      await again("news", { "decisions/d1": { ...small(1), lost: "The notes on each order" }, "setup/other": step("Switch both on"), "setup/more": step("Pay for it"), short: { gets: "A list", lost: [...lost, { what: "The day of each order" }] } });
      await page.goto(`${at}/plan`);
      const row = (on: string) => page.locator(`.approval [id="${on}"]`);
      await expect(row("setup/same")).toHaveText("Make a key");
      // They did it for the text that stood there, and not for this one.
      await expect(row("setup/other").getByRole("checkbox")).not.toBeChecked();
      await expect(row("setup/other")).toHaveText("ReplacedSwitch both on");
      await expect(row("setup/more")).toHaveText("NewPay for it");
      await expect(page.locator(".alone li").filter({ hasText: "The old list" })).toHaveText("The old list Danger");
      await expect(page.locator(".alone li").filter({ hasText: "The day of each order" })).toHaveText("The day of each order DangerNew");
      await expect(page.locator('.approval .to-page[data-to="chose/d1"]').getByText("New", { exact: true }).filter({ visible: true })).toHaveCount(1);
      await approve(page).click();
      const losses = pop(page).locator(".losses > li");
      await expect(losses).toHaveText(["The old list", "NewThe day of each order", "NewThe notes on each order"]);
      const setup = pop(page).getByRole("button", { name: /^Your setup 3/ });
      await expect(setup).toContainText(/New|Replaced/);
      await setup.click();
      for (const text of ["Make a key", "ReplacedSwitch both on", "NewPay for it"]) await expect(pop(page).locator(".before-yes .read li").getByText(text.replace(/^(New|Replaced)/, ""), { exact: true }).locator("..")).toHaveText(text);
    });

    test("what they type within the five seconds takes the yes back, until it is sent or thrown away", async ({ page }) => {
      await page.goto(`${await agent.sends("asks", example())}/plan`);
      await approves(page);
      await changesAtOnce(page);
      await pop(page).getByRole("textbox", { name: "Question or change" }).fill("What about the bills?");
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect(page.locator(".bar")).toContainText("Not sent: Change");
      await expect(approve(page)).toBeDisabled();
      await page.waitForTimeout(6000);
      expect(await stage("asks")).toBe("with the owner");
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await pop(page).getByRole("button", { name: "Discard" }).filter({ visible: true }).click();
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect(approve(page)).toBeEnabled();
    });

    test("a page that was hidden within the five seconds says Approved, and offers Stop", async ({ page }) => {
      await page.goto(`${await agent.sends("shown", example())}/plan`);
      await approves(page);
      await expect(undo(page)).toBeVisible();
      const turns = (state: string) => page.evaluate((state) => {
        Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
      await turns("hidden");
      await turns("visible");
      // The five seconds aren't over yet.
      await expect(undo(page)).toHaveCount(0, { timeout: 2500 });
      await expect(approved(page)).toBeVisible({ timeout: 2500 });
      expect(await stage("shown")).toBe("approved");
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect.poll(() => stage("shown")).toBe("with the owner");
    });

    test("what the agent answered stands on top, and what it didn’t do waits for a word", async ({ page }) => {
      const at = await agent.sends("answer", example());
      for (const [on, words] of [["plan", "Shorter, please"], ["contract/delete-user/undo", "Without this"]]) await trial.ask("page", { do: "say", project: agent.project, plan: "answer", args: { on, words } });
      const [a, b] = (await agent.read("answer")).lines;
      await again("answer", { about: "Shorter" }, { handled: [{ n: a.n, did: "done", how: "It is one sentence now" }, { n: b.n, did: "not", how: "The law asks for it" }] });
      await page.goto(`${at}/plan`);
      const waits = page.locator("#waits");
      for (const text of ["Without this", "Not done: The law asks for it"]) await expect(waits.getByText(text)).toBeVisible();
      await expect(page.locator(".answered")).toContainText("It is one sentence now");
      await expect(approve(page)).toBeDisabled();
      await waits.getByRole("button", { name: "All right" }).click();
      await undone(page);
      await expect(approve(page)).toBeEnabled();
    });
  });
}

test("a yes that couldn’t go out is told in the list and on the plan", async ({ browser }) => {
  const other = Trial.first("6");
  await other.start();
  try {
    const agent = await other.project("away");
    const at = await agent.sends("yes", example());
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await other.known(page);
    await page.goto(`${at}/plan`);
    await expect(approve(page)).toBeEnabled();
    await other.stop();
    await approves(page);
    await page.close({ runBeforeUnload: true });
    await other.start();
    const list = await context.newPage();
    await other.known(list);
    await list.goto(`${other.page}/#/`);
    await expect(list.getByText("Your yes didn’t go out")).toHaveCount(1);
    await list.getByRole("button", { name: "Approve it again" }).click();
    await expect(list.locator(".bar")).toContainText("Your yes didn’t go out. Press again.");
    await approves(list);
    await expect.poll(async () => (await agent.read("yes")).stage, { timeout: 10_000 }).toBe("approved");
    await context.close();
  } finally {
    await other.stop();
  }
});

test("with letters of twice the size the bar is whole in a window of 320, with Undo and without", async () => {
  const browser = await chromium.launch({ args: ["--blink-settings=defaultFontSize=32"] });
  const agent = await trial.project("letters");
  const page = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await trial.known(page);
  await page.goto(`${await agent.sends("bar", example())}/plan`);
  const inside = async () => {
    for (const one of await page.locator(".bar button, .progress button").filter({ visible: true }).all()) {
      const cut = await one.evaluate((one) => {
        const { left, right } = one.getBoundingClientRect();
        return left < 0 || right > document.documentElement.clientWidth || one.scrollWidth > one.clientWidth + 1;
      });
      expect(cut, (await one.textContent()) ?? "").toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  };
  await expect(approve(page)).toBeVisible();
  await inside();
  await approves(page);
  await expect(undo(page)).toBeVisible();
  await inside();
  await browser.close();
});

for (const [width, height, letters] of [[844, 390, 16], [1280, 460, 16], [1440, 900, 32], [390, 844, 32], [320, 640, 32]] as const) {
  test(`in a window of ${width} by ${height} with letters of ${letters} the bar keeps its place, and a slow second press on Approve does nothing`, async () => {
    const browser = await chromium.launch({ args: [`--blink-settings=defaultFontSize=${letters}`] });
    const agent = await trial.project(`low-${width}-${letters}`);
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await trial.known(page);
    const said: string[] = [];
    page.on("request", (one) => {
      const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
      if (ask && !["read", "list", "todo"].includes(ask.do)) said.push(ask.do);
    });
    const lost = ["The names of buyers", "All orders from before 2020", "The old numbers of the bills", "Every address that was typed by hand"].map((what) => ({ what }));
    await page.goto(`${await agent.sends("low", { ...example(), short: { gets: "A list", lost } })}/plan`);
    const place = async () => {
      const { x, y, width, height } = (await page.locator(".act .yes").boundingBox())!;
      return [x, y, width, height].map(Math.round);
    };
    await expect(approve(page)).toBeInViewport({ ratio: 1 });
    const at = await place();
    for (const part of [0.4, 1, 0]) {
      await page.evaluate((part) => scrollTo(0, part * document.documentElement.scrollHeight), part);
      expect(await place(), `scrolled to ${part}`).toEqual(at);
    }
    // Most of a low window is for the plan.
    const isWide = width >= 40 * letters;
    await page.evaluate(() => scrollTo(0, 300));
    const line = (await page.locator(".plan-head").boundingBox())!;
    const left = (await page.locator(".bar .box").boundingBox())!.y - Math.max(0, line.y + line.height);
    expect(left / height).toBeGreaterThan(isWide ? 0.45 : 0.2);
    // The button for a newer plan is in view wherever they scrolled to, and moves nothing.
    const { rev } = await agent.read("low");
    const fresh = page.getByRole("button", { name: "Show the new one" });
    await expect(fresh).toHaveCount(0);
    const written = await agent.run({ do: "write", plan: "low", args: { rev, set: { about: "Another one" } } });
    await agent.run({ do: "send", plan: "low", args: { rev: written.rev } });
    await expect(fresh).toHaveCount(1);
    await expect(fresh).toBeInViewport({ ratio: 1 });
    expect(await place()).toEqual(at);
    await fresh.click();
    await expect(approve(page)).toBeEnabled();
    expect(await place()).toEqual(at);
    const [x, y] = [at[0]! + at[2]! / 2, at[1]! + at[3]! / 2];
    // The window lies above the button, so a slow second press there meets nothing.
    for (const wait of [0, 700, 1500]) {
      await page.waitForTimeout(wait);
      await page.mouse.click(x, y);
      await expect(sure(page)).toBeInViewport({ ratio: 1 });
    }
    expect(said).toEqual([]);
    expect(await place()).toEqual(at);
    // The window closes, and nothing that changes anything lies where they pressed, however late the second press comes.
    const its = (await sure(page).boundingBox())!;
    await page.mouse.click(its.x + its.width / 2, its.y + its.height / 2);
    await expect(pop(page)).toHaveCount(0);
    await expect(progress(page).getByRole("heading", { level: 2, name: "Approving" })).toBeInViewport();
    expect(await pressableAt(page, its)).toEqual([]);
    await page.mouse.click(its.x + its.width / 2, its.y + its.height / 2);
    await expect(pop(page)).toHaveCount(0);
    for (const wait of [700, 1500, 5000]) {
      await page.waitForTimeout(wait);
      expect(await place()).toEqual(at);
      expect(await pressableAt(page, its)).toEqual([]);
      await page.mouse.click(x, y);
      await expect(pop(page)).toHaveCount(0);
    }
    await expect.poll(async () => (await agent.read("low")).stage).toBe("approved");
    expect(said).toEqual(["approve"]);
    expect(page.url()).toContain("/low/plan");
    await browser.close();
  });
}

test("whoever presses Next or To the end once more, late, meets at most Change or Approve, which only open a window", async () => {
  test.setTimeout(120_000);
  const agent = await trial.project("late");
  const lost = [{ what: "The names of buyers" }, { what: "All orders from before 2020" }];
  for (const letters of [16, 32]) {
    const browser = await chromium.launch({ args: [`--blink-settings=defaultFontSize=${letters}`] });
    for (const [width, height] of [[320, 640], [360, 740], [390, 844], [463, 900], [464, 900], [600, 900], [819, 1100], [820, 1100], [844, 390], [1024, 768], [1199, 700], [1280, 720], [1280, 460], [1440, 900], [1920, 1080]] as const) {
      const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
      await trial.known(page);
      const id = `late-${width}-${height}-${letters}`;
      const at = await agent.sends(id, { ...example(), short: { gets: "A list", lost } });
      // Something that they typed, so that a link stands in the bar too.
      await page.goto(`${at}/plan/whole/${encodeURIComponent("contract/delete-user/ask")}`);
      await pop(page).getByRole("button", { name: "Change", exact: true }).click();
      await pop(page).getByRole("textbox").fill("What about the bills?");
      await page.goto(`${at}/decide/orders`);
      const places = [];
      for (const one of [page.getByRole("button", { name: "Next", exact: true }), page.getByRole("link", { name: "To the end" })]) places.push((await one.boundingBox())!);
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(jump(page)).toBeVisible();
      const met = await page.evaluate(([places, BUTTONS]) => places.flatMap((a) => [...document.querySelectorAll<HTMLElement>(BUTTONS)].filter((one) => {
        const b = one.getBoundingClientRect();
        const isThere = getComputedStyle(one).visibility === "visible" && !!one.closest(".bar") && b.width > 0;
        return isThere && Math.min(a.x + a.width, b.right) - Math.max(a.x, b.left) > 1 && Math.min(a.y + a.height, b.bottom) - Math.max(a.y, b.top) > 1;
      }).map((one) => one.textContent)), [places, BUTTONS] as const);
      expect(met.filter((one) => !["Change", "Approve"].some((name) => one?.startsWith(name))), `${width} by ${height}, letters of ${letters}`).toEqual([]);
      // Late means after the third of a second in which the bar takes no press.
      await page.waitForTimeout(400);
      for (const { x, y, width: w, height: h } of places) {
        await page.mouse.click(x + w / 2, y + h / 2);
        await page.waitForTimeout(100);
        const got = await agent.read(id);
        expect([got.stage, got.lines], `${width} by ${height}, letters of ${letters}`).toEqual(["with the owner", []]);
        await page.goto(`${at}/plan`);
      }
      await page.close();
    }
    await browser.close();
  }
});

test("whoever presses the link in the bar once more, late, finds nothing to press there, in any window", async () => {
  test.setTimeout(180_000);
  const agent = await trial.project("shows");
  const at = await agent.sends("shows", example());
  for (const percent of [100, 200]) {
    const browser = await chromium.launch();
    for (const [width, height] of [[320, 640], [360, 740], [390, 780], [390, 844], [600, 900], [820, 1100], [844, 390], [1024, 768], [1280, 720], [1280, 800], [1440, 900], [1920, 1080]] as const) {
      for (const [on, opens] of [["contract/delete-user/ask", "Rewrite"], ["contract/delete-user/ask", "Change"], ["setup/mail", "Change"], ["decisions/orders", "Change"]] as const) {
        const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
        await trial.known(page);
        if (percent !== 100) await letters(page, percent);
        await page.goto(`${at}/plan/whole/${encodeURIComponent(on)}`);
        await act(page, opens).click();
        await pop(page).getByRole("textbox").fill("Ask me twice");
        await page.goto(`${at}/plan`);
        const a = (await jump(page).boundingBox())!;
        await jump(page).click();
        await expect(act(page, opens)).toBeVisible();
        await expect(pop(page).getByRole("heading", { name: "Not sent" }).filter({ visible: true })).toHaveCount(1);
        // The words themselves are in view, as text, and above the buttons. The field comes with its button.
        const words = pop(page).getByText("Ask me twice", { exact: true }).filter({ visible: true });
        // The browser scrolls to whole pixels, so a part of one may be missing.
        await expect(words).toBeInViewport({ ratio: 0.95 });
        const isCovered = await words.evaluate((one) => one.getBoundingClientRect().bottom > one.closest(".page")!.querySelector("footer")!.getBoundingClientRect().top + 1);
        expect(isCovered, `${on}, ${width} by ${height}, ${percent} %`).toBe(false);
        await expect(pop(page).getByRole("textbox")).toHaveCount(0);
        const met = [];
        for (const one of await page.locator(".pop").locator("button, textarea").filter({ visible: true }).all()) {
          const b = (await one.boundingBox())!;
          if (Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1) met.push(await one.textContent());
        }
        expect(met, `${on}, ${width} by ${height}, ${percent} %`).toEqual([]);
        await act(page, opens).click();
        await expect(pop(page).getByRole("textbox")).toHaveValue("Ask me twice");
        await page.context().close();
      }
    }
    await browser.close();
  }
});

test("a look that is refused is told once, and not again and again", async ({ page }) => {
  const agent = await trial.project("looks");
  const at = await agent.sends("looks", example());
  await trial.known(page);
  let looks = 0;
  await page.route("**/ask", async (route) => {
    const ask = route.request().postDataJSON();
    if (!ask.args?.seen) return route.continue();
    looks++;
    await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "not_in_plan", field: "on", says: "Not now", instead: "again" } } });
  });
  await page.goto(`${at}/plan/whole/${encodeURIComponent("decisions/orders")}`);
  await pop(page).getByRole("button", { name: "Back" }).click();
  await expect.poll(() => looks).toBe(1);
  await page.waitForTimeout(3000);
  expect(looks).toBe(1);
});

test("a plan loads only the letters that it has", async ({ page }) => {
  const agent = await trial.project("few-letters");
  const at = await agent.sends("letters", example());
  await trial.known(page);
  const fonts = new Set<string>();
  page.on("request", (one) => one.url().endsWith(".woff2") && fonts.add(one.url().split("/").at(-1)!));
  for (const where of ["plan", "plan/whole"]) {
    await page.goto("about:blank");
    await page.goto(`${at}/${where}`);
    await expect(approve(page)).toBeVisible();
    await page.waitForTimeout(1000);
  }
  expect([...fonts].filter((one) => one.startsWith("inter-latin-wght"))).toHaveLength(1);
  expect([...fonts].filter((one) => /cyrillic|greek|vietnamese/.test(one))).toEqual([]);
});

test("a popup that somebody opens by its address has its size from the start, however late the letters come", async ({ page }) => {
  const agent = await trial.project("late-letters");
  const at = await agent.sends("letters", example());
  await trial.known(page);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.route("**/*.woff2", async (route) => {
    await page.waitForTimeout(500);
    await route.continue();
  });
  await page.addInitScript(() => {
    const sizes: number[] = [];
    Object.assign(window, { sizes });
    const looks = () => {
      const height = document.querySelector("dialog[open]")?.getBoundingClientRect().height;
      if (height && sizes.at(-1) !== height) sizes.push(height);
      requestAnimationFrame(looks);
    };
    looks();
  });
  await page.goto(`${at}/plan/drop`);
  await expect(pop(page).getByRole("heading", { level: 2, name: "Drop this plan" })).toBeFocused();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { sizes: number[] }).sizes)).toHaveLength(1);
});
