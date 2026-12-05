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
  assert.equal(state.releases, 4);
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

test("demo guests recover their own profiles and keep their events separate", () => {
  const { api, state } = createBackend({ demoMode: true });
  const firstGuest = api.init();
  const secondGuest = api.init();
  const batch = JSON.stringify([{ time: new Date().toISOString() }]);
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

  api.finalizingUploadAccountsRequest(batch, store, null, secondGuest.demoProfileToken);
  api.finalizingUploadAccountsRequest(batch, store, null, firstGuest.demoProfileToken);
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
  assert.throws(() => api.finalizingUploadAccountsRequest(request, store, null, invalidToken), /token gościa demo/);
  assert.throws(() => api.getUserStatsData(store), /tokenu gościa demo/);
  assert.throws(() => api.getUserUnitStatsData(store, invalidToken), /token gościa demo/);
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
