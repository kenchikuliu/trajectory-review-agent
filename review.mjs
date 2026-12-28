import { associateTimestamps, measureResiduals } from "./trajectory.mjs";

export const DECISIONS = {
  clock: "Clock correction needs review",
  coverage: "Tracking coverage is too low",
  drift: "Position residual grows late in the run",
  abstain: "Synchronization is ambiguous",
  healthy: "No configured threshold triggered"
};

export function review(input) {
  const evidence = [];
  const trace = [];
  const findings = [];
  const put = (id, label, value, unit) => evidence.push({ id, label, value, unit });
  const call = (tool, status, detail) => trace.push({ tool, status, detail });
  const finding = (kind, ids, next) => findings.push({ kind, title: DECISIONS[kind], evidence: ids, next });

  const { timing, pairs } = associateTimestamps(input);
  call("Associate timestamps", "completed", `${timing.matchedCount} of ${timing.referenceCount} matched`);
  const coverage = timing.matchedCount / timing.referenceCount;
  put("coverage", "Reference poses matched", coverage * 100, "%");
  put("matches", "Matched poses", timing.matchedCount, "poses");
  put("tolerance", "Matching tolerance", timing.tolerance * 1000, "ms");
  put("ambiguity", "Similar timestamp solutions", timing.ambiguous ? "Multiple" : "One preferred", "");

  if (timing.ambiguous) {
    finding("abstain", ["ambiguity", "matches"], "Check hardware synchronization or rerun with irregular motion and timestamps.");
  } else {
    put("correction", "Timestamp correction", timing.correction * 1000, "ms");
    if (Math.abs(timing.correction) > 0.01) {
      finding("clock", ["correction", "matches"], "Verify the proposed correction against sensor timestamps.");
    }
  }
  if (coverage < 0.85 || timing.matchedCount < 8) {
    finding("coverage", ["coverage", "matches"], "Inspect dropped frames and the interval covered by both recordings.");
  }

  let residualPoints = [];
  if (timing.ambiguous || coverage < 0.85 || timing.matchedCount < 8) {
    call("Measure position residuals", "withheld", "Timing or coverage did not meet the review gate");
  } else {
    const { metrics, points } = measureResiduals({ pairs });
    residualPoints = points.map(({ seconds, error }) => ({ seconds, error }));
    call("Measure position residuals", "completed", "Translation anchored on early matches");
    put("early", "Early median position residual", metrics.early, "m");
    put("late", "Late median position residual", metrics.late, "m");
    put("rmse", "Position RMSE", metrics.rmse, "m");
    if (metrics.late - metrics.early > 0.1 && metrics.late > metrics.early * 2) {
      finding("drift", ["early", "late", "coverage"], "Inspect the late interval for drift or a tracking failure.");
    }
  }
  if (!findings.length) {
    finding("healthy", ["coverage", "rmse"], "Check the residual plot for localized failures before approving the run.");
  }
  const identifiers = new Set(evidence.map(item => item.id));
  if (findings.some(item => item.evidence.length < 2 || item.evidence.some(id => !identifiers.has(id)))) {
    throw new Error("A proposed finding cites evidence outside this run.");
  }
  call("Check evidence references", "completed", "Each finding points to measurements from this run");
  call("Prepare release", "awaiting reviewer", "A reviewer must approve the report before export");

  return {
    schema: "trajectory-review/v1",
    scope: "Timestamp and translation-aligned position review in one coordinate frame. Rotation and scale are outside the measured scope.",
    findings, evidence, trace, residualPoints,
    approval: "pending"
  };
}

export function approve(report) {
  if (report.approval !== "pending") throw new Error("The current report is not awaiting a review.");
  return {
    ...report,
    approval: "approved",
    trace: [...report.trace, { tool: "Review report", status: "approved", detail: "Reviewer approved JSON export" }]
  };
}
