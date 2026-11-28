# Pitch docs

Standalone pages for the deck and the pitch. They do not use the app's UI kit in `ui/`.

| File | What it is |
| --- | --- |
| `executive-summary.html` | The team's source of truth: problem, users, solution, how it answers the brief, scoring against the five criteria, flow, feedback loop, vision, and the table of every stat used on slides. |
| `animated-flow.html` | The twelve-step animated flow, full screen. Add `#step=8&paused` to the address to open it on a given step. |
| `assets/animated-flow.mp4` | The same animation as a 1080p video for slides. |
| `assets/system-flowchart-full.png` and `.svg` | The static six-stage flowchart. |

## Rules

- Add a stat to the "Stats we use" table in `executive-summary.html` before it goes on a slide. Give its source and mark it solid, check or estimate.
- All data shown in the animation is fictional sample data.
- The animation is also built into `executive-summary.html`, so a change to one needs the same change in the other.
