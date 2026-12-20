# Can I (We) Quit Yet?

A retirement planner that runs in your browser. Enter your income, savings,
home, loans and spending. Press **Find out!** to see if your money lasts.

Use it at [caniquityet.net](https://caniquityet.net). Or download
[Can-I-Quit-Yet.html](Can-I-Quit-Yet.html) and double-click it. Your numbers are
saved in that browser. To move them to another computer, use **Save to file**
and **Open file**.

It projects year by year, with average returns and estimated taxes. It's not
financial advice.

## Developing

Needs Node 22.12 or later.

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build   # writes Can-I-Quit-Yet.html
```

Commit the rebuilt `Can-I-Quit-Yet.html` with each change. Pushing to `main`
publishes caniquityet.net.

- `src/engine/`: the projection, taxes and RMDs
- `src/components/`, `src/charts/`: the desktop page
- `src/mobile/`: the phone layout
- `src/scenarios/`: comparing scenarios
- `src/brand/`: the header's cartoon and question
