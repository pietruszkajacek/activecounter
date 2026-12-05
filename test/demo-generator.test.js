import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackend } from "../test-support/apps-script.js";

test("the demo generator applies the configured weights to event areas", () => {
  const draws = [
    [0, "pok"],
    [0.649, "pok"],
    [0.65, "dzs"],
    [0.929, "dzs"],
    [0.93, "ser"],
    [0.989, "ser"],
    [0.99, "hos"],
    [0.999, "hos"],
  ];

  for (const [areaDraw, expectedArea] of draws) {
    // Generate one event in the first store for employee 01.
    const randomValues = [0.1, 0, 0, areaDraw];
    const { api, state } = createBackend({
      demoMode: true,
      demoGeneratorEnabled: true,
      random: () => randomValues.shift(),
    });

    api.generateDemoAccounts_();

    assert.equal(state.events.length, 1);
    assert.equal(state.events[0][3], expectedArea, `area draw ${areaDraw}`);
  }
});
