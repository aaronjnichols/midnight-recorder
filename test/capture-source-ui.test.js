import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { _electron } from "playwright";

test(
  "the recorder selects a screen first and preserves explicit window choices",
  { timeout: 30000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "midnight-source-test-"));
    const app = await _electron.launch({
      args: ["."],
      env: { ...process.env, MIDNIGHT_DATA: root },
    });
    t.after(async () => {
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
      await app.close().catch(() => {});
    });
    const page =
      app.windows().find((page) => page.url().endsWith("/ui/index.html")) ||
      (await app.waitForEvent("window", {
        predicate: async (page) => {
          await page.waitForLoadState();
          return page.url().endsWith("/ui/index.html");
        },
        timeout: 8000,
      }));
    await page.waitForSelector("#source", { state: "attached" });

    const window = { id: "window:100:0", name: "Application window" };
    const screen = { id: "screen:0:0", name: "Entire screen" };
    const setSources = (sources) =>
      app.evaluate(({ ipcMain }, sources) => {
        ipcMain.removeHandler("command");
        ipcMain.handle("command", (_, name) => {
          if (name === "capture.sources") return sources;
          if (name === "app.status")
            return { recording: { state: "idle" }, jobs: [] };
          return [];
        });
      }, sources);

    const source = page.locator("#source");
    const refresh = () => page.locator("#refresh-sources").click();
    const waitForOption = (id) =>
      source.locator(`option[value="${id}"]`).waitFor({ state: "attached" });

    await setSources([window, screen]);
    await page.reload();
    await waitForOption(screen.id);
    assert.equal(await source.inputValue(), screen.id);

    await source.selectOption(window.id);
    const secondScreen = { id: "screen:1:0", name: "Second display" };
    await setSources([screen, window, secondScreen]);
    await refresh();
    await waitForOption(secondScreen.id);
    assert.equal(await source.inputValue(), window.id);

    await setSources([screen]);
    await refresh();
    await source
      .locator(`option[value="${window.id}"]`)
      .waitFor({ state: "detached" });
    assert.equal(await source.inputValue(), "");

    await setSources([window]);
    await page.reload();
    await waitForOption(window.id);
    assert.equal(await source.inputValue(), "");
  },
);
