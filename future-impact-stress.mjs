import { writeFileSync } from "node:fs";
import { review } from "./review.mjs";
import { associateTimestamps, measureResiduals } from "./trajectory.mjs";

export const scenarios = [
  { id: "nominal", label: "Nominal motion", expected: ["healthy"] },
  { id: "clock", label: "Clock offset", expected: ["clock"] },
  { id: "dropout", label: "Tracking loss", expected: ["coverage"] },
  { id: "drift", label: "Late drift", expected: ["drift"] },
  { id: "mixed", label: "Clock offset and drift", expected: ["clock", "drift"] },
  { id: "periodic", label: "Periodic timestamps", expected: ["abstain"] }
];

function randomStream(seed) {
  let state = seed;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function buildStressCase(scenario, seed) {
  const random = randomStream(seed);
  const step = 0.055 + 0.075 * random();
  const phase = random() * Math.PI * 2;
  const jitter = step * (0.10 + 0.13 * random());
  const noise = 0.004 + 0.026 * random();
  const shift = scenario.id === "clock" || scenario.id === "mixed"
    ? (seed % 2 ? -1 : 1) * (0.08 + 0.16 * random()) : 0;
  const drift = scenario.id === "drift" || scenario.id === "mixed" || scenario.id === "periodic"
    ? 0.42 + 0.63 * random() : 0;
  const missingStart = 23 + Math.floor(random() * 36);
  const missingWidth = 30 + Math.floor(random() * 27);
  const reference = [];
  const estimate = [];
  const format = row => row.map(value => value.toFixed(6)).join(" ");
  for (let i = 0; i < 144; i++) {
    const t = i * step + (scenario.id === "periodic" ? 0 : jitter * Math.sin(i * 0.67 + phase));
    const x = 0.44 * t + 0.24 * Math.cos(t * 0.91 + phase);
    const y = 0.12 * t + 0.72 * Math.sin(t * 0.47 + phase);
    const z = 0.12 * Math.sin(t * 0.37);
    reference.push(format([t, x, y, z]));
    if (scenario.id === "dropout" && i >= missingStart && i < missingStart + missingWidth) continue;
    const n = (random() - 0.5) * noise;
    const bias = drift * (i / 143) ** 2;
    estimate.push(format([t + shift, x + 0.31 + n, y - 0.15 + bias, z + n]));
  }
  return { reference: reference.join("\n"), estimate: estimate.join("\n") };
}

function ungated(input) {
  const { pairs, timing } = associateTimestamps(input);
  const { metrics } = measureResiduals({ pairs });
  const labels = [];
  if (Math.abs(timing.candidateCorrection) > 0.01) labels.push("clock");
  if (timing.matchedCount / timing.referenceCount < 0.85) labels.push("coverage");
  if (metrics && metrics.late - metrics.early > 0.1 && metrics.late > metrics.early * 2) labels.push("drift");
  return labels.length ? labels : ["healthy"];
}

const exact = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rows = scenarios.flatMap(scenario => Array.from({ length: 12 }, (_, index) => {
  const seed = 101 + index * 17;
  const input = buildStressCase(scenario, seed);
  return { scenario: scenario.id, seed, expected: scenario.expected,
    agent: review(input).findings.map(item => item.kind), baseline: ungated(input) };
}));
const byScenario = scenarios.map(scenario => {
  const cases = rows.filter(row => row.scenario === scenario.id);
  return { id: scenario.id, label: scenario.label, count: cases.length,
    agent: cases.filter(row => exact(row.agent, row.expected)).length,
    baseline: cases.filter(row => exact(row.baseline, row.expected)).length,
    agentAbstained: cases.filter(row => row.agent.includes("abstain")).length };
});
const summary = { cases: rows.length, agent: byScenario.reduce((n, row) => n + row.agent, 0),
  baseline: byScenario.reduce((n, row) => n + row.baseline, 0), byScenario, rows };
writeFileSync(new URL("future-impact-stress-results.json", import.meta.url), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ cases: summary.cases, agent: summary.agent, baseline: summary.baseline, byScenario }, null, 2));
