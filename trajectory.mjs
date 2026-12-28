// Timestamp association and residual calculation adapted from the entrant's earlier Trajectory Triage project.
const minimumPairs = 8;
function median(values) {
  const numbers = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(numbers.length / 2);
  return numbers.length % 2 ? numbers[middle] : (numbers[middle - 1] + numbers[middle]) / 2;
}

function parsePoses(source) {
  if (typeof source !== "string" || source.length > 2_000_000) {
    throw new Error("Provide each trajectory as text under 2 MB.");
  }
  const rows = source.split(/\r?\n/).flatMap((line, index) => {
    const clean = line.split("#")[0].trim();
    if (!clean) return [];
    const row = clean.split(/\s+/).map(Number);
    if (![4, 8].includes(row.length) || row.some(value => !Number.isFinite(value))) {
      throw new Error(`Line ${index + 1} must contain timestamp x y z, with an optional quaternion.`);
    }
    return [{ time: row[0], xyz: row.slice(1, 4) }];
  });
  if (rows.length < minimumPairs || rows.length > 5000) {
    throw new Error("Use 8–5,000 poses per trajectory.");
  }
  rows.sort((a, b) => a.time - b.time);
  if (rows.some((row, index) => index && row.time === rows[index - 1].time)) {
    throw new Error("Each trajectory must have unique timestamps.");
  }
  return rows;
}

function pair(reference, estimate, correction, tolerance) {
  const pairs = [];
  let refIndex = 0;
  for (const pose of estimate) {
    const time = pose.time + correction;
    while (refIndex + 1 < reference.length
      && Math.abs(reference[refIndex + 1].time - time) < Math.abs(reference[refIndex].time - time)) {
      refIndex += 1;
    }
    if (refIndex === reference.length) break;
    const relativeTime = time - reference[refIndex].time;
    if (Math.abs(relativeTime) > tolerance) continue;
    pairs.push({ reference: reference[refIndex], estimate: pose, timeResidual: relativeTime });
    refIndex += 1;
  }
  return pairs;
}

export function associateTimestamps({ reference, estimate }) {
  const referencePoses = parsePoses(reference);
  const estimatePoses = parsePoses(estimate);
  const period = median(referencePoses.slice(1).map((pose, i) => pose.time - referencePoses[i].time));
  const tolerance = Math.min(0.025, period * 0.35);
  const baseline = pair(referencePoses, estimatePoses, 0, tolerance);
  const step = Math.min(0.005, tolerance / 2);
  const steps = Math.min(100, Math.floor(0.5 / step));
  const candidates = [{ correction: 0, pairs: baseline, quality: quality(baseline) }];
  for (let index = 1; index <= steps; index += 1) {
    for (const direction of [-1, 1]) {
      const correction = step * index * direction;
      const pairs = pair(referencePoses, estimatePoses, correction, tolerance);
      candidates.push({ correction, pairs, quality: quality(pairs) });
    }
  }
  candidates.sort((a, b) => b.pairs.length - a.pairs.length || a.quality - b.quality
    || Math.abs(a.correction) - Math.abs(b.correction));
  const best = candidates[0];
  const ambiguous = best.pairs.length > 0 && candidates.some(candidate =>
    Math.abs(candidate.correction - best.correction) >= period * 0.8
    && candidate.pairs.length >= best.pairs.length - 1
    && candidate.quality <= best.quality + tolerance * 0.1);
  const chosen = ambiguous ? candidates.find(candidate => candidate.correction === 0) : best;
  return {
    pairs: chosen.pairs,
    timing: {
      correction: chosen.correction,
      candidateCorrection: best.correction,
      ambiguous,
      baselinePairs: baseline.length,
      referenceCount: referencePoses.length,
      estimateCount: estimatePoses.length,
      matchedCount: chosen.pairs.length,
      searchRadius: step * steps,
      tolerance
    }
  };
}

function quality(pairs) {
  return pairs.length ? median(pairs.map(match => Math.abs(match.timeResidual))) : Infinity;
}

export function measureResiduals({ pairs }) {
  if (pairs.length < minimumPairs) return { points: [], metrics: null };
  const anchor = pairs.slice(0, Math.max(3, Math.floor(pairs.length * 0.15)));
  const translation = [0, 1, 2].map(axis =>
    median(anchor.map(match => match.reference.xyz[axis] - match.estimate.xyz[axis])));
  const points = pairs.map(match => {
    const aligned = match.estimate.xyz.map((position, i) => position + translation[i]);
    return {
      seconds: match.reference.time - pairs[0].reference.time,
      reference: match.reference.xyz,
      aligned,
      error: Math.hypot(...aligned.map((position, i) => position - match.reference.xyz[i]))
    };
  });
  const windowSize = Math.max(2, Math.floor(points.length * 0.2));
  const early = median(points.slice(0, windowSize).map(point => point.error));
  const late = median(points.slice(-windowSize).map(point => point.error));
  const rmse = Math.sqrt(points.reduce((sum, point) => sum + point.error ** 2, 0) / points.length);
  return { points, metrics: { translation, early, late, rmse } };
}

