import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAR = {
  plugin: 'prompt-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const
const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const
const MINUTE = 60_000

type Reply = { text?: string; fails?: true; outputTokens?: number; whileWriting?: () => void }

// Stands for Claude Code beneath the mod.
function world(on: On, reply: Reply = {}) {
  const seen = { draft: '', models: 0, toasts: [] as string[], prompt: '', expiresAt: 60 * MINUTE }
  const clock = mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('session.model', () => ({ value: 'opus' }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000, tokens: 84_000, percent: 42 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 13.4 },
        { kind: 'seven_day', percentUsed: 28.6 },
      ],
      promptCache: { isWarm: seen.expiresAt > clock.now(), expiresAt: seen.expiresAt, ttl: '1h' as const },
    },
  }))
  on('prompt.read', () => ({ value: { text: seen.draft, cursor: 0 } }))
  on('prompt.fill', (_, e) => {
    seen.draft = e.text
    return { isFilled: true }
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('model.complete', (_, e) => {
    seen.models += 1
    seen.prompt = String(e.prompt)
    reply.whileWriting?.()
    const usage = {
      input_tokens: 1,
      output_tokens: reply.outputTokens ?? 1,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    }
    return {
      value: reply.fails
        ? { isAnswered: false as const, reason: 'empty-reply' as const, usage }
        : { isAnswered: true as const, text: reply.text ?? 'a stronger prompt', usage },
    }
  })
  return { seen, clock }
}

test('the bar shows the numbers on every surface and calls no model', async ($, on) => {
  const { seen } = world(on)
  await $.session.start(START)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAR, surface })
    for (const text of [/42%/, /13%/, /28%/, /warm 60m/]) {
      expect(await ui.find({ type: 'Text', text })).toBeDefined()
    }
    await ui.unmount()
  }
  expect(seen.models).toBe(0)
})

test('the cache counts down to cold with no turn running', async ($, on) => {
  const { seen, clock } = world(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAR, surface: 'terminal' })
  await clock.advance(13 * MINUTE)
  expect(await ui.find({ type: 'Text', text: /warm 47m/ })).toBeDefined()
  await clock.advance(47 * MINUTE)
  expect(await ui.find({ type: 'Text', text: /cold/ })).toBeDefined()
  expect(seen.models).toBe(0)
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`Master prompt rewrites the draft on ${surface}`, async ($, on) => {
    const { seen } = world(on)
    await $.session.start(START)
    seen.draft = 'fix the login'
    const ui = await $.ui.mount({ ...BAR, surface })
    await ui.press({ key: 'master-prompt' })
    expect(seen.models).toBe(1)
    expect(seen.prompt).toContain('fix the login')
    expect(seen.draft).toBe('a stronger prompt')
    await ui.unmount()
  })
}

test('an empty draft calls no model', async ($, on) => {
  const { seen } = world(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })
  expect(seen.models).toBe(0)
  expect(seen.toasts.length).toBe(1)
  await ui.unmount()
})

test('a failed or cut-short reply keeps the draft', async ($, on) => {
  const reply: Reply = { fails: true }
  const { seen } = world(on, reply)
  await $.session.start(START)
  seen.draft = 'fix the login'
  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })
  expect(seen.draft).toBe('fix the login')
  reply.fails = undefined
  reply.outputTokens = 16_000
  await ui.press({ key: 'master-prompt' })
  expect(seen.draft).toBe('fix the login')
  expect(seen.toasts.length).toBe(2)
  await ui.unmount()
})

test('a draft edited while the model writes is left alone', async ($, on) => {
  const reply: Reply = {}
  const { seen } = world(on, reply)
  await $.session.start(START)
  seen.draft = 'fix the login'
  reply.whileWriting = () => (seen.draft = 'fix the login and the logout')
  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })
  expect(seen.draft).toBe('fix the login and the logout')
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`Undo brings the draft back and Redo the edited rewrite on ${surface}`, async ($, on) => {
    const { seen } = world(on)
    await $.session.start(START)
    seen.draft = 'fix the login'
    const ui = await $.ui.mount({ ...BAR, surface })
    expect(await ui.find({ key: 'undo' })).toBeUndefined()
    await ui.press({ key: 'master-prompt' })
    seen.draft = 'a stronger prompt, edited'
    await ui.press({ key: 'undo' })
    expect(seen.draft).toBe('fix the login')
    await ui.press({ key: 'undo' })
    expect(seen.draft).toBe('a stronger prompt, edited')
    expect(seen.models).toBe(1)
    await ui.unmount()
  })
}

test('Undo goes away once the person sends, not on a background prompt', async ($, on) => {
  const { seen } = world(on)
  await $.session.start(START)
  seen.draft = 'fix the login'
  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })
  await $.prompt.submit({ text: 'task done', origin: { kind: 'task-notification' }, wait: true })
  expect(await ui.find({ key: 'undo' })).toBeDefined()
  await $.prompt.submit({ text: 'a stronger prompt', origin: { kind: 'composer' }, wait: true })
  expect(await ui.find({ key: 'undo' })).toBeUndefined()
  await ui.unmount()
})
