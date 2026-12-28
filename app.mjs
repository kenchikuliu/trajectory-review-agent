import { approve, review } from "./review.mjs";
import { CASES, sample } from "./samples.mjs";

const byId = id => document.getElementById(id);
const pick = byId("sample");
const status = byId("status");
const reference = byId("reference");
const estimate = byId("estimate");
let report = null;

function element(tag, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
}

function display(value, unit) {
  if (typeof value !== "number") return value;
  const digits = unit === "m" ? 3 : unit === "%" ? 1 : unit === "ms" ? 1 : 0;
  return `${value.toFixed(digits)} ${unit}`.trim();
}

function plot(points) {
  byId("plot-panel").hidden = points.length === 0;
  if (!points.length) return;
  const canvas = byId("plot");
  const ctx = canvas.getContext("2d");
  const left = 65, right = canvas.width - 24, top = 20, bottom = canvas.height - 42;
  const maxY = Math.max(0.05, ...points.map(point => point.error));
  const maxX = Math.max(1, points.at(-1).seconds);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "16px system-ui";
  ctx.strokeStyle = "#d3e2df";
  ctx.fillStyle = "#466069";
  for (let i = 0; i <= 4; i += 1) {
    const y = bottom - (bottom - top) * i / 4;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
    ctx.fillText(`${(maxY * i / 4).toFixed(2)} m`, 3, y + 4);
  }
  ctx.fillText("0 s", left, bottom + 27);
  ctx.fillText(`${maxX.toFixed(1)} s`, right - 55, bottom + 27);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#007b6c";
  ctx.beginPath();
  for (const [i, point] of points.entries()) {
    const x = left + (right - left) * point.seconds / maxX;
    const y = bottom - (bottom - top) * point.error / maxY;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.lineWidth = 1;
}

function render() {
  byId("findings").replaceChildren(...report.findings.map(finding => {
    const line = element("article");
    line.className = "finding";
    line.append(element("strong", finding.title), element("p", finding.next));
    for (const id of finding.evidence) {
      const datum = report.evidence.find(item => item.id === id);
      const link = element("a", datum.label);
      link.href = `#evidence-${id}`;
      line.append(link);
    }
    return line;
  }));
  byId("trace").replaceChildren(...report.trace.map(step => {
    const line = element("li");
    line.append(element("strong", step.tool), element("span", `${step.status} · ${step.detail}`));
    return line;
  }));
  byId("evidence").replaceChildren(...report.evidence.map(datum => {
    const pair = element("div");
    pair.id = `evidence-${datum.id}`;
    pair.append(element("dt", datum.label), element("dd", display(datum.value, datum.unit)));
    return pair;
  }));
  byId("scope").textContent = report.scope;
  byId("approve").disabled = report.approval !== "pending";
  byId("export").disabled = report.approval !== "approved";
  plot(report.residualPoints);
}

function run(input, name) {
  try {
    report = review(input);
    render();
    status.textContent = `${name} reviewed. Check the findings before approving export.`;
  } catch (error) {
    report = null;
    for (const id of ["findings", "trace", "evidence", "scope"]) byId(id).replaceChildren();
    byId("approve").disabled = true;
    byId("export").disabled = true;
    byId("plot-panel").hidden = true;
    status.textContent = error.message;
  }
}

for (const config of CASES.slice(0, 6)) {
  const option = element("option", config.label);
  option.value = config.id;
  pick.append(option);
}
byId("run").addEventListener("click", () => {
  const config = CASES.find(candidate => candidate.id === pick.value);
  run(sample(config), config.label);
});
for (const field of [reference, estimate]) {
  field.addEventListener("change", () => { byId("run-files").disabled = !reference.files.length || !estimate.files.length; });
}
byId("run-files").addEventListener("click", async () => {
  const files = [reference.files[0], estimate.files[0]];
  if (files.some(file => file.size > 2_000_000)) {
    run({ reference: null, estimate: null }, "Pose files");
    return;
  }
  try {
    const [ref, trial] = await Promise.all(files.map(file => file.text()));
    run({ reference: ref, estimate: trial }, "Pose files");
  } catch {
    run({ reference: null, estimate: null }, "Pose files");
  }
});
byId("approve").addEventListener("click", () => {
  report = approve(report);
  render();
  status.textContent = "Report approved and ready to download.";
});
byId("export").addEventListener("click", () => {
  if (report?.approval !== "approved") return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const link = element("a");
  link.href = url;
  link.download = "trajectory-review.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
run(sample(CASES[0]), CASES[0].label);
