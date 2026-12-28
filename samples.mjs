export const CASES = [
  { id: "clean", label: "Clean run", expected: ["healthy"] },
  { id: "clock", label: "Clock skew", shift: 0.165, expected: ["clock"] },
  { id: "dropout", label: "Tracker dropout", drop: [31, 76], expected: ["coverage"] },
  { id: "drift", label: "Accumulated drift", drift: 0.87, expected: ["drift"] },
  { id: "mixed", label: "Clock skew and drift", shift: -0.13, drift: 0.92, expected: ["clock", "drift"] },
  { id: "ambiguous", label: "Periodic timestamps", periodic: true, expected: ["abstain"] },
  { id: "reverse-clock", label: "Negative timestamp skew", shift: -0.23, expected: ["clock"] },
  { id: "short-dropout", label: "Short coverage loss", drop: [108, 130], expected: ["coverage"] },
  { id: "dropout-drift", label: "Drift with insufficient coverage", drop: [20, 55], drift: 1.1, expected: ["coverage"] },
  { id: "periodic-drift", label: "Drift with ambiguous timing", periodic: true, drift: 0.95, expected: ["abstain"] }
];

export function sample(config) {
  const reference = [];
  const estimate = [];
  const format = row => row.map(value => value.toFixed(6)).join(" ");
  for (let i = 0; i < 136; i++) {
    const time = i * 0.092 + (config.periodic ? 0 : 0.018 * Math.sin(i * 0.73) + 0.013 * Math.sin(i * 0.25));
    const x = 0.48 * time + 0.29 * Math.sin(time * 0.9);
    const y = Math.sin(time * 0.41) + 0.11 * time;
    const z = 0.13 * Math.cos(time * 0.62);
    reference.push(format([time, x, y, z]));
    if (config.drop && i >= config.drop[0] && i < config.drop[1]) continue;
    const drift = (config.drift || 0) * (i / 135) ** 2;
    const noise = 0.008 * Math.sin(i * 1.71);
    estimate.push(format([time + (config.shift || 0), x - 0.2 + noise, y + 0.37 + drift, z + noise]));
  }
  return { reference: reference.join("\n"), estimate: estimate.join("\n") };
}
