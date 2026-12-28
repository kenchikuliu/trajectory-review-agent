# Trajectory Review

Trajectory Review turns two timestamped robot trajectories into a reviewable diagnostic report. It measures timestamp association, tracking coverage and position residuals. Each proposed finding links to the measurements from that run. The reviewer approves the report before exporting JSON.

Built for the Research and Knowledge Work track of Future AGI Hacks by Trajectory Evidence.

## Run

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000. Choose one of the labelled synthetic examples or supply reference and estimated TUM pose files. Each trajectory may contain 8–5,000 rows. Timestamps use seconds, and positions use metres in a common coordinate frame. The analysis aligns translation on early matched poses. It does not evaluate rotation or scale. The application runs entirely in the browser and keeps the input files there.

## Review policy

- Clock association runs first. A correction is reported only when the matching result supports a preferred offset.
- The agent withholds geometric findings when timing solutions are ambiguous, coverage falls below 85%, or fewer than eight poses match.
- For runs that pass the gate, the early and late median position residuals support the drift diagnosis. Every finding references evidence in the same report.

## Reproduce the checks

```sh
node validate.mjs --write
pip install agent-learning-kit==0.3.9
agent-learn eval future-agi-eval.json --output future-agi-eval-results.json
```

The Node check runs the real review functions on 10 labelled synthetic cases, including motion with ambiguous clocks and low coverage. Future AGI Agent Learning Kit then scores the actual decision labels from those runs against the fixture labels, using its offline evaluator. The fixture suite is a regression check and makes no claim about performance on field recordings.

The timestamp association and position residual functions are adapted from the entrant's earlier [Trajectory Triage](https://github.com/kenchikuliu/trajectory-triage) prototype. The conditional review policy, evidence and approval flow, synthetic evaluation suite, and interface were created for this entry with AI-assisted development.
