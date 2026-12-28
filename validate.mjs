import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { review, approve } from "./review.mjs";
import { associateTimestamps, measureResiduals } from "./trajectory.mjs";
import { CASES, sample } from "./samples.mjs";

function ungated(input) {
  const { pairs, timing } = associateTimestamps(input);
  const { metrics } = measureResiduals({ pairs });
  const labels = [];
  if (Math.abs(timing.candidateCorrection) > .01) labels.push("clock");
  if (timing.matchedCount / timing.referenceCount < .85) labels.push("coverage");
  if (metrics && metrics.late - metrics.early > .1 && metrics.late > metrics.early * 2) labels.push("drift");
  return labels.length ? labels : ["healthy"];
}

const rows = CASES.map(config => {
  const input = sample(config);
  const report = review(input);
  const actual = report.findings.map(item => item.kind);
  const validReferences = report.findings.every(finding => finding.evidence.every(id => report.evidence.some(e => e.id === id)));
  assert(validReferences);
  assert.equal(report.approval, "pending");
  assert.equal(approve(report).approval, "approved");
  assert.equal(report.approval, "pending");
  assert.throws(() => approve(approve(report)));
  return { id: config.id, expected: config.expected, actual, ungated: ungated(input), validReferences };
});

assert.throws(() => review({ reference: "corrupt input", estimate: "corrupt input" }), /Line 1/);
const exact = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const summary = {
  cases: rows.length,
  matchingDecisions: rows.filter(row => exact(row.actual, row.expected)).length,
  ungatedMatchingDecisions: rows.filter(row => exact(row.ungated, row.expected)).length,
  evidenceReferencesValid: rows.every(row => row.validReferences),
  invalidInputAndApprovalTested: true,
  rows
};
console.log(JSON.stringify(summary, null, 2));
if (process.argv.includes("--write")) {
  writeFileSync(new URL("validation.json", import.meta.url), JSON.stringify(summary, null, 2) + "\n");
  const suite = {
    version: "agent-learning.eval.v1",
    name: "trajectory-review-exact-decisions",
    providers: [{ id: "recorded-report", type: "echo" }],
    prompts: [{ id: "agent-output", template: "{{actual}}" }],
    tests: rows.map(row => ({ id: row.id, vars: { actual: row.actual.join("+") }, assert: [{ type: "equals", value: row.expected.join("+") }] }))
  };
  writeFileSync(new URL("future-agi-eval.json", import.meta.url), JSON.stringify(suite, null, 2) + "\n");
}
assert.equal(summary.matchingDecisions, summary.cases, "Review logic must match the hand-labeled cases");
