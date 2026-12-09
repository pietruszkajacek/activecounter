import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackend, email, request, store } from "../test-support/apps-script.js";

test("releases the write lock after a Sheets error and avoids a second employee row on retry", () => {
  const { state, upload } = createBackend({ failFirstWrite: true });

  assert.throws(upload, /Sheets write failed/);
  assert.equal(state.locked, false);
  assert.equal(state.releases, 2);
  assert.deepEqual(state.employees, [email]);
  assert.equal(state.events.length, 0);

  upload();
  assert.deepEqual(state.employees, [email]);
  assert.equal(state.events.length, 1);
  assert.equal(state.locked, false);
  assert.equal(state.releases, 5);
});

test("releases the folder lock after a Drive error", () => {
  const { state, upload } = createBackend({ failDrive: true });

  assert.throws(upload, /Drive lookup failed/);
  assert.equal(state.locked, false);
  assert.equal(state.releases, 1);
});

test("does not release a lock that could not be acquired", () => {
  const { state, upload } = createBackend({ failLock: true });

  assert.throws(upload, /Lock acquisition timed out/);
  assert.equal(state.locked, false);
  assert.equal(state.releases, 0);
});

test("reports the missing store template without creating a folder or writing events", () => {
  for (const missingDatabase of ["year", "store"]) {
    const { api, state } = createBackend({
      demoMode: true,
      demoDataRoot: "ActiveCounterDemoTest",
      missingDatabase,
      missingTemplate: true,
    });
    const guest = api.init();

    assert.throws(
      () => api.saveLocalAccounts(request, store, null, "turnstile-token", guest.demoProfileToken),
      /Brak szablonu pliku sklepu „0000 consotemplate” w katalogu „ActiveCounterDemoTest”/,
    );
    assert.deepEqual(state.createdFolders, []);
    assert.deepEqual(state.templateCopies, []);
    assert.equal(state.events.length, 0);
    assert.equal(state.locked, false);
    assert.equal(state.releases, 1);
  }
});

test("creates the year folder and copies a present template once on repeated uploads", () => {
  const { state, upload } = createBackend({ missingDatabase: "year" });

  upload();
  upload();

  assert.deepEqual(state.createdFolders, ["2026"]);
  assert.deepEqual(state.templateCopies, ["0001 / 2026"]);
  assert.equal(state.storeName, store.name.toUpperCase());
  assert.equal(state.events.length, 1);
});

test("demo guests recover their own profiles and keep their events separate", () => {
  const { api, state } = createBackend({ demoMode: true });
  const firstGuest = api.init();
  const secondGuest = api.init();
  const time = new Date().toISOString();
  const batch = JSON.stringify([{ time }]);
  const resumedGuest = api.init(firstGuest.demoProfileToken);

  assert.equal(firstGuest.firstName, "Demo");
  assert.match(firstGuest.email, /\.invalid$/);
  assert.notEqual(firstGuest.userID, secondGuest.userID);
  assert.notEqual(firstGuest.email, secondGuest.email);
  assert.equal(resumedGuest.userID, firstGuest.userID);
  assert.equal(resumedGuest.email, firstGuest.email);

  api.saveLocalAccounts(batch, store, null, "turnstile-token", firstGuest.demoProfileToken);
  assert.equal(api.getIndividualTabStatsData(store, firstGuest.demoProfileToken).year, 1);
  assert.equal(api.getIndividualTabStatsData(store, secondGuest.demoProfileToken).year, 0);

  assert.deepEqual([...api.getSavedAccountTimes(batch, store, secondGuest.demoProfileToken)], []);
  assert.deepEqual([...api.getSavedAccountTimes(batch, store, firstGuest.demoProfileToken)], [Date.parse(time)]);
  assert.equal(state.events.length, 1);

  api.saveLocalAccounts(batch, store, null, "turnstile-token", secondGuest.demoProfileToken);
  assert.deepEqual(state.events.map(row => row[0]), [firstGuest.email, secondGuest.email]);
  assert.equal(api.getIndividualTabStatsData(store, secondGuest.demoProfileToken).year, 1);
});

test("demo requires a valid profile token for returning guests and personal operations", () => {
  const { api, state } = createBackend({ demoMode: true });
  const guest = api.init();
  const token = guest.demoProfileToken;
  const invalidToken = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");

  assert.throws(() => api.init(invalidToken), /token gościa demo/);
  assert.throws(() => api.saveLocalAccounts(request, store, null, "turnstile-token"), /tokenu gościa demo/);
  assert.throws(() => api.getSavedAccountTimes(request, store, invalidToken), /token gościa demo/);
  assert.throws(() => api.getUserStatsData(store), /tokenu gościa demo/);
  assert.throws(() => api.getUserUnitStatsData(store, invalidToken), /token gościa demo/);
  assert.equal(state.releases, 0);
  assert.equal(state.events.length, 0);
});

test("verification leaves missing files and folders untouched", () => {
  for (const missingDatabase of ["year", "store"]) {
    const { api, state } = createBackend({ demoMode: true, missingDatabase });
    const guest = api.init();

    assert.deepEqual([...api.getSavedAccountTimes(request, store, guest.demoProfileToken)], []);
    assert.equal(state.employees.length, 0);
    assert.equal(state.events.length, 0);
    assert.deepEqual(state.turnstileTokens, []);
    assert.deepEqual(state.createdFolders, []);
    assert.deepEqual(state.templateCopies, []);
  }
});

test("a valid demo profile still needs a successful Turnstile verification to write events", () => {
  const { api, state } = createBackend({ demoMode: true, rejectTurnstile: true });
  const guest = api.init();

  assert.equal(api.finalizingUploadAccountsRequest, undefined);
  assert.throws(
    () => api.saveLocalAccounts(request, store, null, "rejected-token", guest.demoProfileToken),
    /Turnstile verification failed/,
  );
  assert.deepEqual(state.turnstileTokens, ["rejected-token"]);
  assert.equal(state.releases, 0);
  assert.equal(state.events.length, 0);
});

test("company mode still resolves the signed-in employee and their store through People", () => {
  const { api } = createBackend();
  const employee = api.init("unused-demo-token");

  assert.equal(employee.email, email);
  assert.equal(employee.userID, "firm-id");
  assert.equal(employee.storeID, "0001");
  assert.equal(employee.country, "PL");
  assert.equal(employee.demoProfileToken, null);
});
