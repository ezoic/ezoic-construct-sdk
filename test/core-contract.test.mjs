import test from "node:test";
import assert from "node:assert/strict";
import { requireCore, verifyMode } from "../src/core-contract.js";
test("legacy capability cannot initialize even with a mode field", () => {
 const sdk = { mode: "live", init() {}, commercialBreak() {}, rewardedBreak() {} };
 assert.throws(() => requireCore(sdk));
 sdk.destroy = () => {};
 assert.equal(requireCore(sdk), sdk);
});
test("init must explicitly confirm simulation matches the requested mode", () => {
 for (const mode of ["live", "test"]) {
  const sdk = { mode };
  const info = { mode, environment: mode === "test" ? "local" : "ezoic" };
  assert.throws(() => verifyMode(sdk, info, mode));
  assert.throws(() => verifyMode(sdk, { ...info, simulated: mode !== "test" }, mode));
  assert.doesNotThrow(() => verifyMode(sdk, { ...info, simulated: mode === "test" }, mode));
 }
});
