import { expect, test } from "@playwright/test";

// scripts/up.sh says where its copy listens. No default: that would be the owner's own copy.
const ports = process.env.BLUEPRINT_PORTS;
if (!ports) throw new Error("BLUEPRINT_PORTS isn't set. Run scripts/up.sh, or say which copy to look at.");

test("the page shows that every part is up, and hears the bell", async ({ page }) => {
  await page.goto(`http://127.0.0.1:${ports}0`);
  for (const line of ["Server: up", "Store: up", "Events: up", "Bell: heard"])
    await expect(page.getByText(line)).toBeVisible();
});
