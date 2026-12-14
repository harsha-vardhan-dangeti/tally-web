import { describe, expect, it } from "vitest";
import { describeError } from "./telemetry";

describe("a crash report", () => {
  it("says what kind of error and where, never its message", () => {
    const e = new TypeError("Can't read ₹25,000 rent to Ravi");
    e.stack = `TypeError: Can't read ₹25,000 rent to Ravi\nsecond line about Ravi\n    at saveRavi (https://tally.test/assets/app-x1.js:12:345)\n    at https://tally.test/assets/app-x1.js:1:2`;
    expect(describeError(e, "https://tally.test")).toEqual({ message: "TypeError", stack: "/assets/app-x1.js:12:345\n/assets/app-x1.js:1:2" });
  });
  it("reads Safari's and Firefox's stacks too", () => {
    const e = new RangeError("secret");
    e.stack = "fn@https://tally.test/assets/a.js:3:4\n@https://tally.test/assets/b.js:5:6";
    expect(describeError(e, "https://tally.test").stack).toBe("/assets/a.js:3:4\n/assets/b.js:5:6");
  });
  it("leaves out addresses outside Tally, and anything after a ?", () => {
    const e = new Error("x");
    e.stack = "at a (https://evil.test/ravi.js:1:1)\nat b (https://tally.test/app?log=250&note=Ravi:1:1)";
    expect(describeError(e, "https://tally.test").stack).toBe("");
  });
  it("doesn't trust an error's own name", () => {
    const e = new Error("x");
    e.name = "Rent 25000 to Ravi";
    expect(describeError(e, "https://tally.test").message).toBe("Error");
    expect(describeError("Ravi owes 500", "https://tally.test")).toEqual({ message: "Error", stack: "" });
  });
});
