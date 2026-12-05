import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function compile(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
}

const constants = {};
runInNewContext(compile("../consts/constants.ts"), { exports: constants });
const backend = compile("../src/main.ts");
const demoProfileModule = compile("../src/lib/demo-profile.ts");
const store = { nr: "0001", name: "Test store", country: "PL" };
const email = "worker@example.test";
const request = JSON.stringify([{ time: "2026-11-15T12:00:00.000Z" }]);

function createBackend({ failDrive = false, failFirstWrite = false, failLock = false, demoMode = false } = {}) {
  const state = { locked: false, releases: 0, employees: [], events: [] };
  let pendingEmployee;
  const countEvents = address => state.events.filter(row => row[0] === address).length;

  const summary = {
    getLastRow() {
      if (!demoMode) assert.equal(state.locked, true);
      return 2 + state.employees.length;
    },
    getRange: () => ({ getValues: () => state.employees.map(address => [address, countEvents(address)]) }),
    appendRow(row) {
      assert.equal(state.locked, true);
      pendingEmployee = row[1];
    },
  };
  const monthly = {
    getLastRow: () => 1 + state.events.length,
    getRange: () => ({
      getDisplayValues: () => state.events.map(([address, time]) => [address, time.toISOString()]),
      getValues: () => state.employees.map(address => [address, countEvents(address)]),
      setValues(rows) {
        assert.equal(state.locked, true);
        if (failFirstWrite) {
          failFirstWrite = false;
          throw new Error("Sheets write failed");
        }
        state.events.push(...rows);
      },
    }),
  };
  const yearFolder = {
    getFilesByName: () => ({
      hasNext: () => true,
      next: () => ({ getId: () => "test-spreadsheet" }),
    }),
  };
  const rootFolder = {
    getFoldersByName() {
      assert.equal(state.locked, true);
      if (failDrive) throw new Error("Drive lookup failed");
      return { hasNext: () => true, next: () => yearFolder };
    },
  };

  const properties = {
    DEMO_PROFILE_SECRET: "a1".repeat(32),
    TURNSTILE_SECRET_KEY: "test-secret",
  };
  const propertiesService = {
    getScriptProperties: () => ({ getProperty: name => properties[name] ?? null }),
  };
  const demoProfiles = {};
  runInNewContext(demoProfileModule, {
    exports: demoProfiles,
    PropertiesService: propertiesService,
    Utilities: {
      getUuid: randomUUID,
      computeHmacSha256Signature: (value, secret) => [...createHmac("sha256", secret).update(value).digest()],
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString("base64url"),
    },
  });

  const global = {};
  runInNewContext(backend, {
    global,
    exports: {},
    require(path) {
      if (path === "./lib/demo-profile") return demoProfiles;
      assert.equal(path, "../consts/constants");
      return { ...constants, APP_CONFIG: { ...constants.APP_CONFIG, demoMode } };
    },
    Session: {
      getActiveUser() {
        assert.equal(demoMode, false, "Demo must not read the Google session");
        return { getEmail: () => email };
      },
    },
    People: { People: { searchDirectoryPeople({ query }) {
      assert.equal(query, email);
      return { people: [{
        resourceName: "people/firm-id",
        externalIds: [{ value: "firm-login" }],
        organizations: [{ costCenter: "Store 001 xPLxxxxxxxxx0001" }],
        names: [{ displayName: "Anna Testowa" }],
      }] };
    } } },
    PropertiesService: propertiesService,
    Logger: { log() {} },
    UrlFetchApp: { fetch: () => ({
      getResponseCode: () => 200,
      getContentText: () => JSON.stringify({ success: true, action: "sync-data" }),
    }) },
    LockService: {
      getScriptLock: () => ({
        waitLock() {
          assert.equal(state.locked, false);
          if (failLock) throw new Error("Lock acquisition timed out");
          state.locked = true;
        },
        releaseLock() {
          assert.equal(state.locked, true);
          state.locked = false;
          state.releases++;
        },
      }),
    },
    DriveApp: {
      getFoldersByName: () => ({ hasNext: () => true, next: () => rootFolder }),
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: name => name === constants.monthlySummarySheetName ? summary : monthly,
      }),
      flush() {
        assert.equal(state.locked, true);
        if (pendingEmployee !== undefined) {
          state.employees.push(pendingEmployee);
          pendingEmployee = undefined;
        }
      },
    },
  }, { filename: "src/main.ts" });

  return {
    state,
    api: global,
    upload: () => global.finalizingUploadAccountsRequest(request, store, null),
  };
}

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
