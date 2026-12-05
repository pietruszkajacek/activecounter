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
        const result = await window.callAppsScript(method, args);

        // Leave the initial upload pending until the page reloads.
        if (method === "saveLocalAccounts") return;
        if (method === "finalizingUploadAccountsRequest") {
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
      finalizingUploadAccountsRequest: (...args) => invoke("finalizingUploadAccountsRequest", args),
    };
  }

  window.google = { script: { run: runner() } };
  window.turnstile = {
    render(_container, options) {
      queueMicrotask(() => options.callback("test-turnstile-token"));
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

async function verifyUploadRecovery(page, { writeBeforeDisconnect }) {
  const { api, state } = createBackend({ demoMode: true });
  const requests = [];
  let guest;

  await page.route("**/*", (route) => route.request().url() === appUrl
    ? route.fulfill({ path: join(buildDirectory, "index.html") })
    : route.abort());
  await page.exposeFunction("callAppsScript", (method, args) => {
    requests.push({ method, args });
    if (method === "saveLocalAccounts" && !writeBeforeDisconnect) return;

    const result = api[method](...args);
    if (method === "init") guest ??= result;
    return result;
  });
  await page.addInitScript(installBrowserStubs);
  page.on("dialog", dialog => dialog.accept());

  await page.goto(appUrl);
  await page.getByRole("dialog", { name: "Ustawienia..." }).getByRole("button", { name: "Anuluj" }).click();
  const addAccount = page.getByRole("button", { name: "Dodaj konto" });
  const firstTime = new Date();
  await page.clock.setFixedTime(firstTime);
  await addAccount.click();
  await page.clock.setFixedTime(new Date(firstTime.getTime() + 1000));
  await addAccount.click();
  await expect.poll(async () => (await readGuestBuffer(page, guest.userID)).accounts.length).toBe(2);

  const synchronize = page.getByRole("button", { name: "Synchronizuj dane", exact: true });
  await synchronize.click();
  await page.getByRole("radio", { name: "POK" }).click();
  await page.getByRole("button", { name: "Wyślij", exact: true }).click();
  await expect.poll(() => requests.filter(({ method }) => method === "saveLocalAccounts").length).toBe(1);
  expect(state.events).toHaveLength(writeBeforeDisconnect ? 2 : 0);
  const pending = await readGuestBuffer(page, guest.userID);
  expect(pending.needToVerifyData).toBe(true);
  expect(pending.accounts).toHaveLength(2);

  await page.reload();
  await page.waitForFunction(() => typeof window.acknowledgeRecovery === "function");

  const saves = requests.filter(({ method }) => method === "saveLocalAccounts");
  const recoveries = requests.filter(({ method }) => method === "finalizingUploadAccountsRequest");
  expect(saves).toHaveLength(1);
  expect(recoveries).toEqual([{
    method: "finalizingUploadAccountsRequest",
    args: [saves[0].args[0], pending.store, pending.consolidation, guest.demoProfileToken],
  }]);
  expect(state.events.map(([email, time]) => ({ email, time: time.toISOString() }))).toEqual(
    pending.accounts.map(({ time }) => ({ email: guest.email, time })),
  );
  expect(await readGuestBuffer(page, guest.userID)).toEqual(pending);

  await page.evaluate(() => window.acknowledgeRecovery());
  await expect.poll(() => readGuestBuffer(page, guest.userID)).toMatchObject({
    accounts: [],
    needToVerifyData: false,
  });
  await expect(synchronize).toBeDisabled();
}

test("recovers an upload interrupted before its events were written", async ({ page }) => {
  await verifyUploadRecovery(page, { writeBeforeDisconnect: false });
});

test("recovers an upload whose response was lost without writing the events twice", async ({ page }) => {
  await verifyUploadRecovery(page, { writeBeforeDisconnect: true });
});
