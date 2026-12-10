/** What the bar shows. `null` where Claude Code has no reading yet. */
export type Numbers = {
  context: number | null
  fiveHour: number | null
  sevenDay: number | null
  /** Whole minutes until the prompt cache expires; 0 is cold. */
  warmMinutes: number
}

/** What the Undo button puts back; after an undo it holds the rewrite, as Redo. */
export type Undo = { text: string; label: 'Undo' | 'Redo' }

declare module 'claude-code' {
  interface PluginState {
    'prompt-bar': { numbers: Numbers; isWriting: boolean; undo: Undo | null }
  }
}
