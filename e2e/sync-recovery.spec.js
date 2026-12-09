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
        const { result, dropResponse, holdResponse, scriptError } = await window.callAppsScript(method, args);

        // Leave the initial upload pending until the page reloads.
        if (dropResponse) return;
        if (holdResponse) {
          window.deliverHeldResponse = () => scriptError ? failure(scriptError) : success(result);
          return;
        }
        if (scriptError) {
          failure(scriptError);
          return;
        }
        if (method === "getSavedAccountTimes") {
          window.acknowledgeRecovery = () => success(result);
          return;
        }
        success(result);
      } catch (error) {
        failure({ name: "ScriptError", message: error.message });
      }
    }

    return {
      withSuccessHandler: callback => runner(callback, failure),
      withFailureHandler: callback => runner(success, callback),
      init: (...args) => invoke("init", args),
      getScriptURL: (...args) => invoke("getScriptURL", args),
      getIndividualTabStatsData: (...args) => invoke("getIndividualTabStatsData", args),
      getIndividualUnitStatsData: (...args) => invoke("getIndividualUnitStatsData", args),
      getUnitTabStatsData: (...args) => invoke("getUnitTabStatsData", args),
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

const missingTemplateOptions = {
  demoMode: true,
  demoDataRoot: "ActiveCounterDemoTest",
  missingDatabase: "year",
  missingTemplate: true,
};
const missingTemplateMessage = "Brak szablonu pliku sklepu „0000 consotemplate” w katalogu „ActiveCounterDemoTest”.";
const blockedStoreDialogTitle = "Nie udało się przygotować danych sklepu";

for (const lateResponse of ["statistics", "a missing template error"]) {
  test(`ignores ${lateResponse} from the previous store after a change of store`, async ({ page }) => {
    const { api } = createBackend({ demoMode: true });
    const previousStats = { day: 12, month: Array(12).fill(0), year: 12 };
    const currentStats = { day: 7, month: Array(12).fill(0), year: 7 };

    await page.route("**/*", route => route.request().url() === appUrl
      ? route.fulfill({ path: join(buildDirectory, "index.html") })
      : route.abort());
    await page.exposeFunction("callAppsScript", (method, args) => {
      if (method === "getIndividualTabStatsData") {
        if (args[0].nr !== "0001") return { result: currentStats };
        return lateResponse === "statistics"
          ? { result: previousStats, holdResponse: true }
          : { scriptError: { name: "ScriptError", message: missingTemplateMessage }, holdResponse: true };
      }
      const result = api[method](...args);
      if (method === "getIndividualUnitStatsData") return { result: { ...result, userData: currentStats } };
      return { result };
    });
    await page.addInitScript(installBrowserStubs);
    await page.goto(appUrl);

    const settings = page.getByRole("dialog", { name: "Ustawienia..." });
    await settings.getByRole("button", { name: "Anuluj" }).click();
    await page.waitForFunction(() => typeof window.deliverHeldResponse === "function");
    await page.getByRole("button", { name: "Open user menu" }).click();
    await page.getByRole("menuitem", { name: "Ustawienia..." }).click();
    await settings.getByRole("button", { name: "0001 - Sklep 001" }).click();
    await page.getByRole("option", { name: "0002 - Sklep 002" }).click();
    await settings.getByRole("button", { name: "Zapisz" }).click();

    await expect(page.getByRole("tab", { name: "Stat. Sklep 002" })).toBeVisible();
    const yearTotal = page.getByText("Założone aplikacje (rok)", { exact: true }).locator("..").locator("dd");
    await expect(yearTotal).toHaveText("7");

    await page.evaluate(() => new Promise(resolve => {
      window.deliverHeldResponse();
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));

    await expect(yearTotal).toHaveText("7");
    await expect(page.getByRole("dialog", { name: blockedStoreDialogTitle })).toHaveCount(0);
  });
}

test("blocks the app until it is refreshed when the active store needs a missing template", async ({ page }) => {
  const { api: unavailableStoreApi } = createBackend(missingTemplateOptions);
  const { api } = createBackend({ demoMode: true });
  const googleAppsScriptUrl = "http://apps-script.localhost/";
  const errors = [];
  let templateRestored = false;

  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.route("**/*", route => {
    const url = route.request().url();
    if (url === googleAppsScriptUrl) {
      return route.fulfill({
        contentType: "text/html",
        body: `<iframe sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation" src="${appUrl}" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>`,
      });
    }
    if (url === appUrl) return route.fulfill({ path: join(buildDirectory, "index.html") });
    return route.abort();
  });
  await page.exposeFunction("callAppsScript", (method, args) => {
    if (method === "getScriptURL") return { result: googleAppsScriptUrl };
    const activeApi = templateRestored ? api : unavailableStoreApi;
    return { result: activeApi[method](...args) };
  });
  await page.addInitScript(installBrowserStubs);
  await page.goto(googleAppsScriptUrl);

  const app = page.frameLocator("iframe");
  const dialog = app.getByRole("dialog", { name: blockedStoreDialogTitle });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button")).toHaveText("Odśwież");
  await expect(app.getByText(missingTemplateMessage)).toHaveCount(0);
  await expect.poll(() => errors).toContain(missingTemplateMessage);
  await page.keyboard.press("Escape");
  await page.mouse.click(10, 10);
  await expect(dialog).toBeVisible();
  await expect(app.getByText("Stat. Sklep 001", { exact: true })).toBeVisible();
  await expect(app.locator("#app")).toHaveJSProperty("inert", true);
  await expect(app.getByRole("dialog", { name: "Ustawienia..." })).toHaveCount(0);
  await expect(app.getByRole("tab", { name: "Stat. Sklep 001" })).toHaveCount(0);

  templateRestored = true;
  await dialog.getByRole("button", { name: "Odśwież" }).click();
  await expect(app.getByRole("button", { name: "Dodaj konto" })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test("shows a missing template during a change of store and during synchronization", async ({ page }) => {
  const { api, state } = createBackend(missingTemplateOptions);
  const { api: initialApi } = createBackend({ demoMode: true });
  const calls = [];
  let activeApi = initialApi;
  let guest;

  await page.route("**/*", route => route.request().url() === appUrl
    ? route.fulfill({ path: join(buildDirectory, "index.html") })
    : route.abort());
  await page.exposeFunction("callAppsScript", (method, args) => {
    calls.push(method);
    if (method === "getScriptURL") return { result: appUrl };
    try {
      const result = activeApi[method](...args);
      if (method === "init") guest = result;
      return { result };
    } catch (error) {
      const details = `Error: ${error.message}`;
      return { scriptError: method === "getIndividualUnitStatsData" ? { name: "Error", message: details } : details };
    }
  });
  await page.addInitScript(installBrowserStubs);
  await page.goto(appUrl);

  const settings = page.getByRole("dialog", { name: "Ustawienia..." });
  await settings.getByRole("button", { name: "Anuluj" }).click();
  await expect.poll(() => calls.includes("getIndividualTabStatsData")).toBe(true);
  activeApi = api;

  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Ustawienia..." }).click();
  await settings.getByRole("button", { name: "0001 - Sklep 001" }).click();
  await page.getByRole("option", { name: "0002 - Sklep 002" }).click();
  await settings.getByRole("button", { name: "Zapisz" }).click();
  await expect(settings.getByText("Nie udało się przygotować danych wybranego sklepu.")).toBeVisible();
  await expect(settings.getByRole("button", { name: "0002 - Sklep 002", exact: true })).toBeDisabled();
  await settings.getByRole("button", { name: "Zamknij" }).click();
  await expect(page.getByRole("tab", { name: "Stat. Sklep 001" })).toBeVisible();

  await page.getByRole("button", { name: "Dodaj konto" }).click();
  await page.getByRole("button", { name: "Synchronizuj dane", exact: true }).click();
  await page.getByRole("radio", { name: "POK" }).click();
  await page.getByRole("button", { name: "Wyślij", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: blockedStoreDialogTitle });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Synchronizuj dane..." })).toHaveCount(0);

  const buffer = await readGuestBuffer(page, guest.userID);
  expect(buffer.store.nr).toBe("0001");
  expect(buffer.accounts).toHaveLength(1);
  expect(buffer.needToVerifyData).toBe(true);
  expect(state.createdFolders).toEqual([]);
  expect(state.events).toEqual([]);

  activeApi = initialApi;
  await dialog.getByRole("button", { name: "Odśwież" }).click();
  await page.waitForFunction(() => typeof window.acknowledgeRecovery === "function");
  await page.evaluate(() => window.acknowledgeRecovery());
  await expect(page.getByRole("button", { name: "Synchronizuj dane", exact: true })).toBeEnabled();
  await expect.poll(() => readGuestBuffer(page, guest.userID)).toEqual({ ...buffer, needToVerifyData: false });
});
