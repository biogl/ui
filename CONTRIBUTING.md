# Contributing

One pull request adds or fixes one component. For now, pull requests are open to the org's collaborators.

The tools live in [biogl/lab](https://github.com/biogl/lab), which ui expects next to it:

```sh
git clone https://github.com/biogl/lab
git clone https://github.com/biogl/ui
(cd lab && pnpm i && pnpm build)
cd ui && pnpm i
```

Then:

```sh
pnpm lab new button/heart-cell # writes button/heart-cell.tsx
pnpm lab dev                   # shows it in the gallery
pnpm lab check --browser       # runs the checks CI runs
```

The folder is what the component is, one of: background, hero, card, button, toggle, slider, input, select, tabs, menu, modal, tooltip, toast, loader, progress, skeleton, badge, avatar, chart, counter, timeline, text, icon, illustration, scene, cursor, scroll, transition. What it is about goes in its tags.

A component is one file. Replace what is in quotes:

```tsx
export const meta = {
  title: "Name shown in the gallery",
  gesture: "idle", // how you play with it: drag, press, hover, type, scroll or idle
  // what it is about, 1 to 5 free words, lowercase, hyphen between words: "cell", "dna", "cell-division"
  tags: ["your-subject"],
  caption: "One sentence that says what the component shows.",
  author: {
    name: "Your name",
    url: "https://your-x-github-or-site",
    avatar: "https://a-square-picture-of-you.png",
  },
}

// Optional. Each entry becomes a control in the gallery, and a prop of the component.
export const params = {
  // speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
  // shape: { value: "round", options: ["round", "flat"] },
  // tint: { color: "#10ba82" },
}

export default function YourComponent() {
  // It takes the size of its parent: no margin, no background of its own.
  return <svg viewBox="0 0 100 100" width="100%" height="100%" />
}
```

React only: no CSS file, no network. `pnpm lab check` says what is missing.

Title the pull request `Add button/heart-cell`, or `Fix button/heart-cell: what changed`.

Every component is reviewed by eye before it is merged. By opening a pull request, you agree that your code is published under the MIT license.
