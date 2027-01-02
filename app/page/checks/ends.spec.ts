// A requirement that the plan ends is told so in every list of requirements that the page has: crossed out, with "Removed" beside it.
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, Trial, undone, inShort } from "./trial.ts";

const trial = new Trial();
test.describe.configure({ mode: "parallel" });

const LIST = "All orders stand in one list";
const ADMIN = "Only an admin sees the addresses";
const line = (says: string, more: object = {}) => ({ says, step: "list", no_check: "Only a trial", ...more });
const decision = { about: "How long the list is", decided: "Fifty rows", ...inShort("Fifty rows"), why: "The shortest", instead: [{ says: "All rows", ...inShort("All rows"), means: "Longer" }], weight: "large", settles: ["orders/list", "orders/admin"] };
const short = (why?: string, line = "orders/admin") => ({ gets: "A list", lost: [], ...(why && { was: [{ line, name: "A name", why }] }) });
const plain = (more: object) => ({
  title: "Orders in a list", about: "One list of all orders", why: "The owner asked on Dec 28", today: "Orders stand in five places", build: "Small. One agent",
  "steps/list": { title: "The list" }, "things/orders": { name: "Orders", label: "feature", about: "What people bought", state: "changes", uses: [] }, "contract/orders/list": line(LIST), short: short(), ...more,
});
const pop = (page: Page) => page.getByRole("dialog");
/** Opens all that opens in place. */
const unfolds = async (page: Page) => {
  const closed = page.locator(".pop .unfold[aria-expanded=false]").filter({ visible: true });
  for (let n = await closed.count(); n > 0; n = await closed.count()) await closed.first().click();
  await page.evaluate(() => document.querySelectorAll("details").forEach((one) => (one.open = true)));
};
/** How each place in sight tells this sentence. Its mark has to stand in the same row, or on the same page when that is about this one alone. */
const toldOf = (page: Page, says: string) =>
  page.evaluate((says) => {
    const all: string[] = [];
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const one = texts.currentNode.parentElement;
      if (texts.currentNode.textContent?.trim() !== says || !one?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const row = one.closest("li, .to-page, .one, .gone, .part, .page");
      const isRemoved = [...(row?.querySelectorAll(".mark, .tag") ?? [])].some((mark) => ["Removed", "Taken out"].includes(mark.textContent));
      const isStays = [...(row?.querySelectorAll("*") ?? [])].some((it) => it.textContent === "Stays");
      const isOut = [...(row?.querySelectorAll("*") ?? [])].some((it) => it.textContent === "Not in this plan any more");
      all.push(`${one.closest("s") ? "crossed out" : "plain"}, ${isRemoved ? "Removed" : "no mark"}${isStays ? ", Stays" : ""}${isOut ? ", not in this plan" : ""}`);
    }
    return [...new Set(all)];
  }, says);

/** Whether each place in sight with this sentence has the colour of "Not in this plan any more" beside it. With a popup open, only what is in it. */
const isQuiet = (page: Page, says: string) =>
  page.evaluate((says) => {
    const all = [...(document.querySelector("[role=dialog], dialog[open]") ?? document).querySelectorAll(".mark.out")].filter((one) => one.checkVisibility()).flatMap((mark) => {
      const row = mark.closest("li, .to-page, .one, .gone, .page");
      const names = [...(row?.querySelectorAll("*") ?? [])].filter((one) => one.children.length === 0 && one.textContent === says && one.checkVisibility());
      return names.map((one) => getComputedStyle(one).color === getComputedStyle(mark).color);
    });
    return [...new Set(all)];
  }, says);

for (const [name, viewport] of Object.entries({ wide: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeEach(async ({ page }, { testId }) => {
      agent = await trial.project(`ends-${name}-${testId}`);
      await trial.known(page);
    });
    const yes = async (plan: string) => trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } });
    const again = async (plan: string, set: object, handled?: object[]) => {
      const { rev } = await agent.run({ do: "write", plan, args: { rev: (await agent.read(plan)).rev, set } });
      await agent.run({ do: "send", plan, args: { rev, ...(handled && { handled }) } });
    };
    /** This page tells of the one that ends, and of the one that holds. */
    const tells = async (page: Page, ends = ADMIN, holds = LIST) => {
      await expect.poll(() => toldOf(page, ends), page.url()).toEqual(["crossed out, Removed"]);
      if (holds) expect((await toldOf(page, holds)).filter((one) => one.startsWith("crossed")), page.url()).toEqual([]);
    };
    const goes = async (page: Page, to: string) => {
      await page.goto("about:blank");
      await page.goto(to);
    };

    test("a sentence of their own that they approved and that ends is told as removed in the window, right after they took it", async ({ page }) => {
      const [on, mine] = ["contract/orders/admin", "Only an admin and I see the addresses"];
      const at = await agent.sends("mine", plain({ [on]: line(ADMIN) }));
      await trial.ask("page", { do: "say", project: agent.project, plan: "mine", args: { on, says: mine, saw: (await agent.read("mine")).marks[on] } });
      const { n } = (await agent.read("mine")).lines.find((one: { by: string; closed: boolean }) => one.by === "owner" && !one.closed);
      await again("mine", { [on]: line(mine) }, [{ n, did: "done", how: "As you wrote it" }]);
      await yes("mine");
      await again("mine", { [on]: line(mine, { ends: true }), short: short("Nobody needs it") });
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Take it" }).click();
      await undone(page);
      await approve(page).click();
      await pop(page).getByRole("button", { name: "1 other change" }).click();
      const told = pop(page).locator(".before-yes li").filter({ hasText: mine });
      await expect(told).toContainText("Removed");
      await expect(told).toContainText("Nobody needs it");
      await expect(told).not.toContainText("Replaced");
      await tells(page, mine);
    });

    test("the approved version names its requirements, also when every one of them ends", async ({ page }) => {
      const at = await agent.sends("all-end", plain({ "contract/orders/list": line(LIST, { ends: true }), short: short("Nobody needs it", "orders/list") }));
      await yes("all-end");
      await again("all-end", { why: "Another reason" });
      await page.goto(`${at}/plan/about/approved`);
      await expect(pop(page).getByRole("heading", { name: "Requirements" })).toBeVisible();
      await tells(page, LIST, "");
    });

    test("no list of requirements tells one that ends as one that holds", async ({ page }) => {
      test.setTimeout(120_000);
      const on = "contract/orders/admin";
      const whole = ["whole", `whole/${encodeURIComponent("decisions/rows")}`, `whole/${encodeURIComponent(on)}`];
      /** Every place of this plan that has requirements. */
      const everywhere = async (at: string, says: string, more: string[] = []) => {
        for (const to of [...whole, "approve", ...more]) {
          await goes(page, `${at}/plan/${to}`);
          await expect(pop(page)).toBeVisible();
          await unfolds(page);
          await tells(page, says);
        }
        await goes(page, `${at}/decide/rows`);
        await expect(page.getByRole("article")).toBeVisible();
        await unfolds(page);
        await tells(page, says);
      };
      const at = await agent.sends("ends", plain({ [on]: line(ADMIN, { ends: true }), "decisions/rows": decision, short: short("Nobody needs it") }));
      await everywhere(at, ADMIN);
      await goes(page, `${at}/plan`);
      await tells(page);
      // It is approved to end, and only the step that does it is another one, so it has no card.
      await yes("ends");
      await again("ends", { "steps/other": { title: "Another step" }, [on]: line(ADMIN, { ends: true, step: "other" }) });
      await everywhere(at, ADMIN, ["about/approved"]);
      // It still ends, with other words.
      await again("ends", { [on]: line("Only two admins see the addresses", { ends: true, step: "other" }) });
      await everywhere(at, "Only two admins see the addresses");
      // Only what other code relies on is another text.
      await again("ends", { [on]: line("Only two admins see the addresses", { ends: true, step: "other", detail: "GET /orders" }) });
      await everywhere(at, "Only two admins see the addresses");
      // A draft has a page of its own.
      await agent.run({ do: "write", plan: "ends", args: { rev: (await agent.read("ends")).rev, set: { why: "Another reason" } } });
      await goes(page, `${at}/plan`);
      await expect(page.getByText("This is the contract")).toBeVisible();
      await tells(page, "Only two admins see the addresses");
    });

    test("one that would have ended, that they approved so, and is left out, stays in every place that tells what changed", async ({ page }) => {
      test.setTimeout(60_000);
      const on = "contract/orders/admin";
      const at = await agent.sends("left", plain({ [on]: line(ADMIN, { ends: true }), short: short("Nobody needs it") }));
      await yes("left");
      // They see that it ends.
      await page.goto(`${at}/plan/whole`);
      await tells(page);
      const writes = async (args: object) => agent.run({ do: "write", plan: "left", args: { rev: (await agent.read("left")).rev, ...args } });
      const stays = (to: string) => expect.poll(() => toldOf(page, ADMIN), to).toEqual(["plain, no mark, Stays"]);
      const draft = async () => {
        await goes(page, `${at}/plan`);
        await expect(page.getByText("This is the contract")).toBeVisible();
      };
      // In the draft it is there and doesn't end, and then it isn't there.
      await writes({ set: { [on]: line(ADMIN), short: short() } });
      await draft();
      await expect(page.locator(".changes li").filter({ hasText: ADMIN })).toHaveText(`${ADMIN} Stays`);
      const { rev } = await writes({ set: { why: "Another reason" }, remove: [on] });
      await draft();
      await stays("the draft");
      await expect(page.getByText("Taken out")).toHaveCount(0);
      await agent.run({ do: "send", plan: "left", args: { rev } });
      await goes(page, `${at}/plan`);
      await stays("the screen");
      for (const to of ["whole", "approve"]) {
        await goes(page, `${at}/plan/${to}`);
        await expect(pop(page)).toBeVisible();
        await unfolds(page);
        await stays(to);
      }
      // Its own page has the old one too, with its mark.
      await goes(page, `${at}/plan/whole/${encodeURIComponent(on)}`);
      await expect.poll(() => toldOf(page, ADMIN)).toContain("plain, Removed, Stays");
      await expect(pop(page).getByRole("button", { name: "Revert" }).filter({ visible: true })).toBeVisible();
    });

    for (const [where, isSeen] of [["in a browser that saw it", true], ["in a new browser", false]] as const) {
      test(`one that left a plan that they never approved isn't told as gone, nor as one that stays, ${where}`, async ({ page }) => {
        test.setTimeout(90_000);
        // A rule that the plan was to end, and a requirement that was only proposed.
        const [rule, proposed] = [["contract/orders/admin", ADMIN], ["contract/orders/export", "The list can be exported"]] as const;
        const both = [rule, proposed];
        const at = await agent.sends("out", plain({ [rule[0]]: line(ADMIN, { ends: true }), [proposed[0]]: line(proposed[1]), short: short("Nobody needs it") }));
        if (isSeen) {
          await page.goto(`${at}/plan/whole`);
          await tells(page);
        }
        // With words of theirs there, it has a card in each browser.
        for (const [on] of both) await trial.ask("page", { do: "say", project: agent.project, plan: "out", args: { on, words: "Better not" } });
        const { rev: from, lines } = await agent.read("out");
        const { rev } = await agent.run({ do: "write", plan: "out", args: { rev: from, set: { short: short() }, remove: both.map(([on]) => on) } });
        const OUT = "plain, no mark, not in this plan";
        // What the agent answered has the line as its title, without a mark. It stands on the screen, also behind a popup.
        const told = async (to: string, all = ["plain, no mark", OUT]) => {
          for (const [, says] of both) await expect.poll(() => toldOf(page, says), `${to}: ${says}`).toEqual(all);
          for (const word of ["Taken out", "Removed", "Removed by agent", "Removed by you", "Stays"]) await expect(page.getByText(word, { exact: true }).filter({ visible: true }), `${to}: ${word}`).toHaveCount(0);
        };
        await goes(page, `${at}/plan`);
        await expect(page.getByText("This is the contract")).toBeVisible();
        await told("the draft", [OUT]);
        for (const [, says] of both) expect(await isQuiet(page, says), `the draft: ${says}`).toEqual([true]);
        const handled = lines.filter((one: { by: string; closed: boolean }) => one.by === "owner" && !one.closed).map(({ n }: { n: number }) => ({ n, did: "done", how: "It is out" }));
        await agent.run({ do: "send", plan: "out", args: { rev, handled } });
        await goes(page, `${at}/plan`);
        const cards = page.getByRole("region", { name: "Changes" }).getByRole("article");
        for (const [, says] of both) await expect(cards.filter({ hasText: says }).getByRole("button", { name: "Restore", exact: true })).toBeEnabled();
        await told("the screen");
        for (const [, says] of both) expect(await isQuiet(page, says), `the card: ${says}`).toEqual([false]);
        await goes(page, `${at}/plan/whole`);
        await expect(pop(page)).toBeVisible();
        await unfolds(page);
        await told("the whole plan");
        for (const [, says] of both) expect(await isQuiet(page, says), `the whole plan: ${says}`).toEqual([true]);
        for (const [on, says] of both) {
          await goes(page, `${at}/plan/whole/${encodeURIComponent(on)}`);
          await expect(pop(page).getByRole("button", { name: "Restore", exact: true }).filter({ visible: true })).toBeVisible();
          await expect.poll(() => toldOf(page, says), on).toEqual(["plain, no mark", OUT]);
          expect(await isQuiet(page, says), on).toEqual([false]);
          for (const word of ["Taken out", "Removed", "Removed by agent", "Removed by you", "Stays"]) await expect(pop(page).getByText(word, { exact: true }).filter({ visible: true }), `${on}: ${word}`).toHaveCount(0);
        }
      });
    }

    for (const [what, says] of [["", ADMIN], [" with other words", "Only two admins see the addresses"]] as const) {
      test(`one that was to end in a plan that they never approved, and that is in it again${what}, is told without a guess`, async ({ page }) => {
        const [on, plan] = ["contract/orders/admin", says === ADMIN ? "again" : "again-anew"];
        const at = await agent.sends(plan, plain({ [on]: line(ADMIN, { ends: true }), short: short("Nobody needs it") }));
        await page.goto(`${at}/plan/whole`);
        await tells(page);
        const { rev } = await agent.run({ do: "write", plan, args: { rev: (await agent.read(plan)).rev, set: { [on]: line(says), short: short() } } });
        await goes(page, `${at}/plan`);
        await expect(page.locator(".changes li").filter({ hasText: says })).toHaveText(says);
        await agent.run({ do: "send", plan, args: { rev } });
        // Each text beside the one that it took the place of: a sentence that changed too is told like any other.
        const pairs = [...(says === ADMIN ? [] : [["Before", ADMIN, "After", says]]), ["Before", "Removed", "After", says]];
        const isTold = async (where: Locator) => {
          await expect(where.locator("dl").filter({ hasText: "Before" })).toHaveText(pairs.map((pair) => pair.join("")));
          await expect(page.getByText("Stays", { exact: true })).toHaveCount(0);
        };
        await goes(page, `${at}/plan`);
        const card = page.getByRole("region", { name: "Changes" }).getByRole("article").filter({ hasText: says });
        await isTold(card);
        expect(await toldOf(page, says)).toEqual(["plain, no mark"]);
        await goes(page, `${at}/plan/whole/${encodeURIComponent(on)}`);
        await isTold(page.getByRole("dialog"));
      });
    }
  });
}
