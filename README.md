# Orbit Ops

**Small windows. Big discoveries.** A dependency-free, interactive mission-planning puzzle: schedule observations and downlinks, balance power and recorder capacity, and compare your decisions with a deliberately shortsighted greedy baseline and an exact finite-model solver.

## Run

Requires **Node.js 20+**. No install or build step.

```sh
npm test
npm start
```

Open **http://127.0.0.1:4173/orbit-ops/**. `PORT` overrides the preview port. Any static HTTP server also works; opening HTML directly with `file:` may block ES modules.

On Windows PowerShell with restricted script execution, use `npm.cmd test` and `npm.cmd start`.

## Controls

1. Select one of three scenarios. **↻** deterministically remixes mission point values and starts a fresh plan. Both controls reset the plan and undo history.
2. Select a mission card. Its legal start windows light up on the timeline.
3. Pick a timeline slot or use the labeled start-slot dropdown, then **Schedule**. Scheduling an existing mission moves it. Deliberately invalid assignments are allowed so you can inspect the reason and repair the plan. Dropdown `!` marks an unavailable start.
4. **Remove**, **Undo** (last 50 edits), and **Clear** help you iterate. **Try this plan** loads greedy; **Reveal best plan** loads the exact solution. Both can be undone.
5. Expand the **Flight manual** or **What's behind the numbers?** for the model and reasoning.

Everything works using keyboard-operable native controls; dragging is unnecessary. Focus is visible, validation is announced in a polite live region, and reduced-motion preferences disable transitions and smooth scrolling. On small screens only the timeline scrolls horizontally. Mode, variant, and the current plan persist locally when browser storage is available; selection and undo history do not.

## Precise simplified model

- Eight discrete slots and seven optional missions in the shipped scenarios. The engine accepts 1–8 slots and 0–7 missions.
- A mission has a unique ID, integer duration, allowed **start** slots, nonnegative integer energy cost and point value, and a signed integer data change.
- Numeric resource fields and aggregate mission totals must fit JavaScript's safe integer range; unsafe models are rejected rather than silently losing precision.
- One shared antenna: no overlapping missions. Each mission runs at most once and must finish inside the horizon. Idle time is legal.
- A fixed energy budget; all energy is charged at mission start. There is no recharge.
- Recorder begins empty. At mission completion, observations add data and downlinks remove exactly their specified amount. Recorded data must remain between zero and capacity after every completion. A downlink cannot run without enough data.
- Every completed mission earns its listed points, including downlinks. Data left onboard still counts; no final-empty constraint exists.
- Any violation makes the whole plan invalid and awards **zero**, with explanations. Raw resource usage is still displayed to help repairs.
- Objective: maximize points, then minimize energy, then choose the lexicographically smallest chronological `start:mission-ID` key. The empty plan wins a zero-score/zero-energy tie.

This is **not orbital science**: windows are authored, not computed from real trajectories. There are no real-time commands, real spacecraft, stochastic failures, deadlines outside the horizon, fractional resource dynamics, or production planning guarantees. “Exact best” means only a maximum for this fully enumerated toy model.

## Architecture and tradeoffs

- **`engine.js`** — pure deterministic validation, simulation, scenario generation, greedy heuristic, and exact depth-first enumeration. It has no DOM, storage, network, or runtime dependencies.
- **`app.js`** — UI state and rendering. Scenario changes recompute references; schedule edits go through one commit path with snapshot undo and optional guarded `localStorage`. Corrupt/unsupported saved data is discarded.
- **`index.html` / `styles.css` / `orbit.svg`** — semantic controls, responsive control-room styling, and entirely local artwork. System font stacks; no CDN.
- **`test/engine.test.js`** — Node's built-in test runner. An independently implemented Cartesian-product oracle checks 32 small fixtures without using the engine's evaluator. Further cases cover resource order, duration, empty/impossible plans, greedy failure, deterministic ties, invalid schedules/model inputs, and nonmutation.
- **`server.js`** — optional local-only development preview; serves only the five public runtime files. Not deployed.

The solver explores every feasible chronological mission choice plus waiting. Infeasible prefixes are pruned because energy cannot recover and out-of-range data at completion cannot be repaired retroactively. A rough worst-case upper bound is `(missions + 1)^(slots + 1)` search nodes; bitmasks prevent repeats, and durations/windows prune heavily. The hard 7-mission/8-slot cap keeps the shipped cases tiny, so synchronous enumeration is a conscious choice. For a substantially larger model, use a worker and cancellation or a different optimization technique rather than removing the caps.

Rendering small view sections afresh keeps UI state explicit without a framework. Recreated interactive controls restore focus after activation. It trades some DOM churn for a small, inspectable codebase. Storage is convenience, not correctness: it is optional and never consulted by the solver. Remixes vary points only, preserving familiar windows for meaningful repeat comparisons; they are deterministic variants, not randomness or procedural orbital generation.

**Skills demonstrated:** exact combinatorial search, independent correctness oracles, constraint modeling, explainable heuristics, immutable state snapshots, deterministic replay, accessible interaction design, responsive visual design, and least-surface static deployment.

## GitHub Pages

Publish this folder as its own repository with a `main` branch. In repository **Settings → Pages → Build and deployment**, select **GitHub Actions**. The included workflow runs `npm test` on Node 22 and stages **only** `index.html`, `styles.css`, `app.js`, `engine.js`, and `orbit.svg` into `_site` before deployment. Tests, development server, README, and package metadata are not public assets.

The workflow runs on pushes to `main` and manual dispatch, uses Pages/OIDC permissions and one cancellable Pages concurrency group. All runtime URLs are relative, so both `https://OWNER.github.io/REPO/` project paths and custom-domain roots work. No dependency installation, secrets, remote data, analytics, AI service, or build output is needed.

## Browser smoke check

At `/orbit-ops/`, select `[data-mission="reef"]`, choose `#start-slot` value `0`, submit `#assignment-form`, and expect **32** in `#player-score`. Select a conflicting mission and schedule it to see `.validation.invalid`. `#undo` restores the previous plan. `#load-optimal` yields **128** for the default scenario; `#load-greedy` yields **104**. Test `#scenario`, `#remix`, `#rules-open`, narrow screens, keyboard focus, reload persistence, and reduced motion.
