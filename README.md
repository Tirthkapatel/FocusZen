# FocusZen — Pomodoro Timer

A clean, distraction-aware Pomodoro timer that runs entirely in your browser.
No account, no server — your tasks and stats stay in `localStorage`.

## Features

- **Pomodoro timer** — Focus / Short break / Long break with a progress ring,
  session-cycle dots, and automatic long break after a full cycle.
- **Custom durations** — set focus, break lengths and sessions per cycle in Settings.
- **Task list** — add tasks, pick the current one, and see how many Pomodoros each task took.
- **Distraction counter (the FocusZen twist)** — tap *"I got distracted"* during a
  session. Your daily **Focus Score** drops with every distraction, so the stats stay honest.
- **Stats** — today's sessions, focused minutes, focus score, day streak,
  and a last-7-days chart.
- **Sound + notifications** — gentle chime and optional browser notifications when a session ends.
- **Keyboard shortcuts** — `Space` start/pause, `R` reset, `S` skip.
- **Dark-first design** with a light theme toggle, fully responsive and keyboard accessible.

## Screenshots

> Add screenshots here after deploying (desktop + mobile, dark + light).

## Setup

Zero build step. Clone and open:

```bash
git clone https://github.com/Tirthkapatel/FocusZen.git
cd FocusZen
# open index.html in any modern browser, or serve it:
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Project structure

```
index.html      Page structure
css/styles.css  Design system (dark/light themes, 8px grid)
js/app.js       Timer engine, tasks, stats, settings
```

## Roadmap

- [ ] Ambient focus sounds
- [ ] Weekly / monthly reports with CSV export
- [ ] PWA install + offline support
- [ ] Sync across devices

## License

MIT — see [LICENSE](LICENSE).

Built by [Tirth Kapatel](https://github.com/Tirthkapatel).
