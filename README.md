# prompt-bar

A Claude Code mod that adds one bar above the prompt box, in the terminal and the desktop app:

- rings for how full the context window is and how much of the 5-hour and 7-day usage limits is used
- the prompt cache: "warm" with the minutes left, or "cold"
- a **Master prompt** button that rewrites your draft into a stronger prompt and puts it back in the box for you to read before sending

The bar reads Claude Code's own numbers and makes no model calls. Only pressing Master prompt calls the model, which uses some of your limits. An **Undo** button then brings your own draft back until you send.

## Install

At the prompt of a terminal session:

```
/plugin install prompt-bar --marketplace lukyguna1423-art/prompt-bar
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `lukyguna1423-art/prompt-bar`, then Add plugin.

The bar appears in sessions started after that.
