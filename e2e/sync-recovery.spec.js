import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { createBackend } from "../test-support/apps-script.js";

const appUrl = "http://activecounter.localhost/";
let buildDirectory;

test.beforeAll(async () => {
  buildDirectory = await mkdtemp(join(tmpdir(), "activecounter-browser-"));
  await promisify(execFile)(process.execPath, [
    "node_modules/.bin/parcel", "build", "src/index.html",
    "--dist-dir", buildDirectory,
    "--cache-dir", join(buildDirectory, "cache"),
    "--no-cache",
  ]);
});

test.afterAll(async () => {
  if (buildDirectory) await rm(buildDirectory, { recursive: true, force: true });
});

function installBrowserStubs() {
  function runner(success, failure) {
    async function invoke(method, args) {
      try {
        const { result, dropResponse } = await window.callAppsScript(method, args);

        // Leave the initial upload pending until the page reloads.
        if (dropResponse) return;
        if (method === "getSavedAccountTimes") {
          window.acknowledgeRecovery = () => success(result);
          return;
        }
        success(result);
      } catch (error) {
        failure(error);
      }
    }

    return {
      withSuccessHandler: callback => runner(callback, failure),
      withFailureHandler: callback => runner(success, callback),
      init: (...args) => invoke("init", args),
      getIndividualTabStatsData: (...args) => invoke("getIndividualTabStatsData", args),
      saveLocalAccounts: (...args) => invoke("saveLocalAccounts", args),
      getSavedAccountTimes: (...args) => invoke("getSavedAccountTimes", args),
    };
  }

  window.google = { script: { run: runner() } };
  window.turnstile = {
    render(_container, options) {
      queueMicrotask(() => options.callback(crypto.randomUUID()));
      return "test-widget";
    },
    remove() {},
  };
}

function readGuestBuffer(page, guestID) {
  return page.evaluate(async (id) => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("keyval-store");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    try {
      return await new Promise((resolve, reject) => {
        const request = database.transaction("keyval").objectStore("keyval").get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      database.close();
    }
  }, guestID);
}

async function verifyUploadRecovery(page, writtenBeforeDisconnect) {
  const { api, state } = createBackend({ demoMode: true });
  const requests = [];
  let firstSave = true;
  let guest;

  await page.route("**/*", (route) => route.request().url() === appUrl
    ? route.fulfill({ path: join(buildDirectory, "index.html") })
    : route.abort());
  await page.exposeFunction("callAppsScript", (method, args) => {
    requests.push({ method, args });
    if (method === "saveLocalAccounts" && firstSave) {
      firstSave = false;
      if (writtenBeforeDisconnect > 0) {
        const [request, ...otherArgs] = args;
        const saved = JSON.parse(request).slice(0, writtenBeforeDisconnect);
        api.saveLocalAccounts(JSON.stringify(saved), ...otherArgs);
      }
      return { dropResponse: true };
    }

    const result = api[method](...args);
    if (method === "init") guest ??= result;
    return { result };
  });
  await page.addInitScript(installBrowserStubs);
  page.on("dialog", dialog => dialog.accept());

  await page.goto(appUrl);
  await page.getByRole("dialog", { name: "Ustawienia..." }).getByRole("button", { name: "Anuluj" }).click();
  const addAccount = page.getByRole("button", { name: "Dodaj konto" });
  const firstTime = new Date();
  await page.clock.setFixedTime(firstTime);
  await addAccount.click();
  await expect.poll(async () => (await readGuestBuffer(page, guest.userID)).accounts)
    .toEqual([{ time: firstTime.toISOString() }]);
  await page.clock.setFixedTime(new Date(firstTime.getTime() + 1000));
  await addAccount.click();
  await expect.poll(async () => (await readGuestBuffer(page, guest.userID)).accounts.length).toBe(2);

  const synchronize = page.getByRole("button", { name: "Synchronizuj dane", exact: true });
  await synchronize.click();
  await page.getByRole("radio", { name: "POK" }).click();
  await page.getByRole("button", { name: "Wyślij", exact: true }).click();
  await expect.poll(() => requests.filter(({ method }) => method === "saveLocalAccounts").length).toBe(1);
  expect(state.events).toHaveLength(writtenBeforeDisconnect);
  const pending = await readGuestBuffer(page, guest.userID);
  expect(pending.needToVerifyData).toBe(true);
  expect(pending.accounts).toHaveLength(2);

  await page.reload();
  await page.waitForFunction(() => typeof window.acknowledgeRecovery === "function");

  const saves = requests.filter(({ method }) => method === "saveLocalAccounts");
  const recoveries = requests.filter(({ method }) => method === "getSavedAccountTimes");
  expect(saves).toHaveLength(1);
  expect(recoveries).toEqual([{
    method: "getSavedAccountTimes",
    args: [saves[0].args[0], pending.store, guest.demoProfileToken],
  }]);
  expect(state.events).toHaveLength(writtenBeforeDisconnect);
  expect(state.turnstileTokens).toEqual(writtenBeforeDisconnect > 0 ? [saves[0].args[3]] : []);
  expect(await readGuestBuffer(page, guest.userID)).toEqual(pending);

  const remainingAccounts = pending.accounts.slice(writtenBeforeDisconnect);
  await page.evaluate(() => window.acknowledgeRecovery());
  await expect.poll(() => readGuestBuffer(page, guest.userID)).toMatchObject({
    accounts: remainingAccounts,
    needToVerifyData: false,
  });

  if (remainingAccounts.length > 0) {
    await synchronize.click();
    await page.getByRole("button", { name: "Wyślij", exact: true }).click();
    await expect(page.getByText("Dane zostały pomyślnie zapisane.")).toBeVisible();
    await page.getByRole("button", { name: "Mamy to!" }).click();

    const uploads = requests.filter(({ method }) => method === "saveLocalAccounts");
    expect(uploads).toHaveLength(2);
    const [retryBatch, , , retryToken] = uploads[1].args;
    expect(JSON.parse(retryBatch)).toEqual(remainingAccounts);
    expect(retryToken).not.toBe(saves[0].args[3]);
    expect(state.turnstileTokens.at(-1)).toBe(retryToken);
  }

  expect(state.events.map(([email, time]) => ({ email, time: time.toISOString() }))).toEqual(
    pending.accounts.map(({ time }) => ({ email: guest.email, time })),
  );
  await expect.poll(() => readGuestBuffer(page, guest.userID)).toMatchObject({
    accounts: [],
    needToVerifyData: false,
  });
  await expect(synchronize).toBeDisabled();
}

test("keeps an unwritten batch for a new upload protected by Turnstile", async ({ page }) => {
  await verifyUploadRecovery(page, 0);
});

test("confirms saved events and retries only the missing part of the batch", async ({ page }) => {
  await verifyUploadRecovery(page, 1);
});

test("confirms a completed upload whose response was lost", async ({ page }) => {
  await verifyUploadRecovery(page, 2);
});

test("only the tab holding the browser lock can initialize the app", async ({ context }) => {
  const { api } = createBackend({ demoMode: true });
  const googleAppsScriptUrl = "http://apps-script.localhost/";
  const requests = [];

  await context.route("**/*", route => {
    const url = route.request().url();
    if (url === googleAppsScriptUrl) {
      return route.fulfill({
        contentType: "text/html",
        body: `<iframe sandbox="allow-scripts allow-same-origin" src="${appUrl}" style="width: 100%; height: 95vh"></iframe>`,
      });
    }
    if (url === appUrl) return route.fulfill({ path: join(buildDirectory, "index.html") });
    return route.abort();
  });
  await context.exposeBinding("callAppsScript", ({ page }, method, args) => {
    requests.push({ page, method });
    return { result: api[method](...args) };
  });
  await context.addInitScript(installBrowserStubs);

  const activeTab = await context.newPage();
  await activeTab.goto(googleAppsScriptUrl);
  await expect(activeTab.frameLocator("iframe").getByRole("dialog", { name: "Ustawienia..." })).toBeVisible();

  const nextTab = await context.newPage();
  await nextTab.goto(googleAppsScriptUrl);
  const nextApp = nextTab.frameLocator("iframe");
  await expect(nextApp.getByText("APLIKACJA DZIAŁA JUŻ W INNEJ KARCIE")).toBeVisible();
  expect(requests.filter(({ page }) => page === nextTab)).toEqual([]);

  await activeTab.close();
  await nextTab.reload();
  await expect(nextApp.getByRole("button", { name: "Dodaj konto" })).toBeVisible();
  expect(requests.filter(({ page, method }) => page === nextTab && method === "init")).toHaveLength(1);
});
