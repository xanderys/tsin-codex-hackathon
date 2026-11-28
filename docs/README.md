# Pitch docs

Standalone pages for the deck and the pitch. They do not use the app's UI kit in `ui/`.

| File | What it is |
| --- | --- |
| `executive-summary.html` | The team's source of truth: problem, users, solution, how it answers the brief, scoring against the five criteria, flow, feedback loop, vision, and the table of every stat used on slides. |
| `decisions.md` | Every decision made since the summary, what the app does today, known limits and open questions. Updated in the same commit as any change of direction. |
| `animated-flow.html` | The twelve-step animated flow, full screen. Add `#step=8&paused` to the address to open it on a given step. |
| `assets/system-flowchart-full.png` and `.svg` | The static six-stage flowchart. |
| `assets/explainer.mp4` | A 62-second narrated explainer of the six steps, using the sample stall. 1080p. The voice is generated on device with the open-source Kokoro model. |
| `assets/income-record.png` | A screenshot of the income record page, `ui/record.html`. |

## Rules

- `docs/` is the single source of truth. A change of direction is written here first, in `decisions.md` or the summary, and the build follows it. If the app and the docs disagree, fix one in the same commit.
- Add a stat to the "Stats we use" table in `executive-summary.html` before it goes on a slide. Give its source and mark it solid, check or estimate.
- All data shown in the animation is fictional sample data.
- The animation is also built into `executive-summary.html`, so a change to one needs the same change in the other.
