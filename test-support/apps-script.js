import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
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
export const store = { nr: "0001", name: "Test store", country: "PL" };
export const email = "worker@example.test";
export const request = JSON.stringify([{ time: "2026-11-15T12:00:00.000Z" }]);

export function createBackend({
  failDrive = false,
  failFirstWrite = false,
  failLock = false,
  demoMode = false,
  demoGeneratorEnabled = false,
  missingDatabase = null,
  rejectTurnstile = false,
  random = Math.random,
} = {}) {
  const state = { locked: false, releases: 0, employees: [], events: [], turnstileTokens: [] };
  let pendingEmployee;
  const countEvents = address => state.events.filter(row => row[0] === address).length;

  const summary = {
    getLastRow: () => 2 + state.employees.length,
    getRange: () => ({ getValues: () => state.employees.map(address => [address, countEvents(address)]) }),
    appendRow(row) {
      assert.equal(state.locked, true);
      pendingEmployee = row[1];
    },
  };
  const monthly = {
    getLastRow: () => 1 + state.events.length,
    getRange: (start, column, rowCount) => ({
      getValues: () => column === 1
        ? state.events.slice(start - 2, start - 2 + rowCount).map(([address, time]) => [address, time])
        : state.employees.map(address => [address, countEvents(address)]),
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
      hasNext: () => missingDatabase !== "store",
      next: () => ({ getId: () => "test-spreadsheet" }),
    }),
  };
  const rootFolder = {
    getFoldersByName() {
      assert.equal(state.locked, true);
      if (failDrive) throw new Error("Drive lookup failed");
      return { hasNext: () => missingDatabase !== "year", next: () => yearFolder };
    },
  };

  const properties = {
    DEMO_PROFILE_SECRET: "a1".repeat(32),
    DEMO_GENERATOR_ENABLED: String(demoGeneratorEnabled),
    DEMO_DATA_ROOT: demoGeneratorEnabled ? "ActiveCounterDemoTest" : null,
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
    Math: Object.assign(Object.create(Math), { random }),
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
    UrlFetchApp: {
      fetch(_url, { payload }) {
        state.turnstileTokens.push(payload.response);
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ success: !rejectTurnstile, action: "sync-data" }),
        };
      },
    },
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
    upload: () => global.saveLocalAccounts(request, store, null, "turnstile-token"),
  };
}
