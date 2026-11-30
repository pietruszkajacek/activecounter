import assert from "node:assert/strict";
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
const store = { nr: "0001", name: "Test store", country: "PL" };
const email = "worker@example.test";
const request = JSON.stringify([{ time: "2026-11-15T12:00:00.000Z" }]);

function createBackend({ failDrive = false, failFirstWrite = false, failLock = false } = {}) {
  const state = { locked: false, releases: 0, employees: [], events: [] };
  let pendingEmployee;

  const summary = {
    getLastRow() {
      assert.equal(state.locked, true);
      return 2 + state.employees.length;
    },
    getRange: () => ({ getValues: () => state.employees.map(address => [address, 0]) }),
    appendRow(row) {
      assert.equal(state.locked, true);
      pendingEmployee = row[1];
    },
  };
  const monthly = {
    getLastRow: () => 1 + state.events.length,
    getRange: () => ({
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

  const global = {};
  runInNewContext(backend, {
    global,
    exports: {},
    require(path) {
      assert.equal(path, "../consts/constants");
      return constants;
    },
    Session: { getActiveUser: () => ({ getEmail: () => email }) },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: () => null }),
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
