/**
 * Browser tests of the complete flow against the real Shop sample repository:
 * project selection → branch selection → analysis → card review → results.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createSampleRepo, demoScenario } from "../fixtures/scenarios";

let root: string;

test.beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "naming-review-e2e-"));
  createSampleRepo(root);
});

test.afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

async function selectProject(page: Page, file: string) {
  await page.goto("/");
  await page.getByLabel("Absolute path to a .sln, .slnx or .csproj file").fill(path.join(root, file));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to compare" })).toBeVisible();
}

async function startReview(page: Page, target?: string) {
  if (target) await page.getByLabel(/Target/).selectOption(target);
  await page.getByRole("button", { name: "Start review" }).click();
}

const card = (page: Page) => page.locator("[data-testid=review-card]:not([data-exiting])");
const progress = (page: Page) => page.getByTestId("progress");

/** Reads the fully qualified name of the current card from its expanded details. */
async function qualifiedNameOfCurrentCard(page: Page): Promise<string> {
  const toggle = card(page).getByRole("button", { name: "Show context" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const details = card(page).getByTestId("card-details");
  await expect(details).toBeVisible();
  const name = await details.locator("dt", { hasText: /^Fully qualified name$/ }).locator("xpath=following-sibling::dd[1]").innerText();
  await card(page).getByRole("button", { name: "Hide context" }).click();
  return name.trim();
}

async function swipe(page: Page, direction: 1 | -1) {
  const box = (await card(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(x + direction * i * 30, y + i, { steps: 2 });
  await page.mouse.up();
}

async function waitForNextCard(page: Page, expectedPosition: number, total: number) {
  await expect(progress(page)).toHaveText(`${expectedPosition} / ${total}`);
  await waitUntilReady(page);
}

/** Decisions are ignored while a card transition is running. */
async function waitUntilReady(page: Page) {
  await expect(page.getByTestId("card-stack")).toHaveAttribute("data-ready", "true");
  await expect(card(page)).toHaveCount(1);
}

test("full review with buttons, keyboard and swipes produces only the rejected names", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await selectProject(page, "Shop.sln");

  // Defaults: base main, target = the checked-out branch.
  await expect(page.getByLabel(/Base/)).toHaveValue("main");
  await expect(page.getByLabel(/Target/)).toHaveValue(demoScenario.branch);
  await startReview(page);

  await expect(page.getByText("Reading Git revisions", { exact: true })).toBeVisible();
  const total = demoScenario.expected.length;
  await waitForNextCard(page, 1, total);

  // Collapsed card: kind label and name only, no paths or code.
  await expect(card(page).getByTestId("card-kind")).not.toBeEmpty();
  await expect(card(page).getByTestId("card-details")).toHaveCount(0);
  await expect(card(page)).not.toContainText("src/");

  const decide: Array<(page: Page) => Promise<void>> = [
    (p) => p.getByRole("button", { name: "Reject name" }).click(),
    (p) => p.keyboard.press("ArrowRight"),
    (p) => p.keyboard.press("ArrowLeft"),
    (p) => swipe(p, 1),
    (p) => swipe(p, -1),
    (p) => p.getByRole("button", { name: "Approve name" }).click(),
    (p) => p.getByRole("button", { name: "Reject name" }).click(),
  ];
  const approvedByStep = [false, true, false, true, false, true, false];

  const seen: string[] = [];
  const rejected: string[] = [];
  for (let i = 0; i < total; i++) {
    const name = await qualifiedNameOfCurrentCard(page);
    seen.push(name);
    if (!approvedByStep[i]) rejected.push(name);
    await decide[i](page);
    if (i < total - 1) await waitForNextCard(page, i + 2, total);
  }

  expect([...seen].sort()).toEqual([...demoScenario.expected].sort());

  await expect(page.getByRole("heading", { name: "Review complete" })).toBeVisible();
  await expect(page.getByTestId("stat-reviewed")).toHaveText(String(total));
  await expect(page.getByTestId("stat-approved")).toHaveText(String(total - rejected.length));
  await expect(page.getByTestId("stat-rejected")).toHaveText(String(rejected.length));

  const output = await page.getByLabel("Rejected names").inputValue();
  expect(output.split("\n")).toEqual(rejected);

  await page.getByRole("button", { name: "Copy results" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  // The Windows clipboard hands text back with CRLF line endings.
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replace(/\r\n/g, "\n")).toBe(output);
});

test("expanded context shows declaration details and resets on the next card", async ({ page }) => {
  await selectProject(page, "src/Shop.Core/Shop.Core.csproj");
  await startReview(page);
  await expect(progress(page)).toHaveText(/^1 \/ \d+$/);
  await waitUntilReady(page);

  await card(page).getByRole("button", { name: "Show context" }).click();
  const details = card(page).getByTestId("card-details");
  for (const label of ["Change", "Namespace", "Fully qualified name", "File", "Source", "Git diff"]) {
    await expect(details.getByText(label, { exact: true }).first()).toBeVisible();
  }
  // The decision controls stay visible when the card is expanded.
  await expect(page.getByRole("button", { name: "Approve name" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Reject name" })).toBeInViewport();

  await page.getByRole("button", { name: "Approve name" }).click();
  await expect(progress(page)).toHaveText(/^2 \/ \d+$/);
  await expect(card(page).getByRole("button", { name: "Show context" })).toHaveAttribute("aria-expanded", "false");
});

test("rapid repeated decisions only advance one card", async ({ page }) => {
  await selectProject(page, "Shop.sln");
  await startReview(page);
  await expect(progress(page)).toHaveText(/^1 \/ /);
  await waitUntilReady(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Approve name" }).click({ force: true });
  await expect(progress(page)).toHaveText(/^2 \/ /);
  await page.waitForTimeout(600);
  await expect(progress(page)).toHaveText(/^2 \/ /);
});

test("cards are shuffled per session and a refresh resets the session", async ({ page }) => {
  const orders: string[][] = [];
  for (let session = 0; session < 3; session++) {
    await selectProject(page, "Shop.sln");
    await startReview(page);
    await expect(progress(page)).toHaveText(/^1 \/ /);
    const order: string[] = [];
    const total = demoScenario.expected.length;
    for (let i = 0; i < total; i++) {
      await expect(progress(page)).toHaveText(`${i + 1} / ${total}`);
      await waitUntilReady(page);
      order.push(await card(page).getByTestId("card-name").innerText());
      await page.keyboard.press("ArrowRight");
    }
    await expect(page.getByRole("heading", { name: "Review complete" })).toBeVisible();
    orders.push(order);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Pick a C# solution or project" })).toBeVisible();
  }
  expect([...orders[0]].sort()).toEqual([...orders[1]].sort());
  // Three identical shuffles of seven cards would be a 1 in 25 million coincidence.
  expect(new Set(orders.map((o) => o.join("|"))).size).toBeGreaterThan(1);
});

test("branches without eligible changes show an empty result", async ({ page }) => {
  await selectProject(page, "Shop.sln");
  await startReview(page, "scenario/no-eligible-changes");
  await expect(page.getByRole("heading", { name: "Nothing to review" })).toBeVisible();
  await expect(page.getByTestId("stat-reviewed")).toHaveText("0");
});

test("invalid selections show understandable errors", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Absolute path to a .sln, .slnx or .csproj file");
  const submit = page.getByRole("button", { name: "Continue" });
  const alert = page.locator("[role=alert]:not(#__next-route-announcer__)");

  await input.fill(path.join(root, "Missing.sln"));
  await submit.click();
  await expect(alert).toContainText("does not exist");

  await input.fill(path.join(root, "README.md"));
  await submit.click();
  await expect(alert).toContainText("is not a .sln, .slnx or .csproj file");

  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "naming-review-nogit-"));
  fs.writeFileSync(path.join(outside, "Loose.csproj"), "<Project />");
  try {
    await input.fill(path.join(outside, "Loose.csproj"));
    await submit.click();
    await expect(alert).toContainText("not inside a Git repository");
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test("the file browser can open a directory and pick a solution", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Absolute path to a .sln, .slnx or .csproj file").fill(root);
  await page.getByRole("button", { name: "Continue" }).click();
  const listing = page.getByRole("list", { name: "Directory contents" });
  await expect(listing.getByRole("button", { name: "Shop.slnx" })).toBeVisible();
  await listing.getByRole("button", { name: "src" }).click();
  await listing.getByRole("button", { name: "Shop.Core" }).click();
  await listing.getByRole("button", { name: "Shop.Core.csproj" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to compare" })).toBeVisible();
  await expect(page.getByText("src/Shop.Core/Shop.Core.csproj")).toBeVisible();
});
