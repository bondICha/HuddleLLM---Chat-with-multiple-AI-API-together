import { getClaudeThinkingRequest, usesAdaptiveClaudeThinking } from './claude-thinking'

describe('Claude thinking request', () => {
  it.each([
    'claude-sonnet-4-6',
    'claude-opus-4-6-20260805',
    'publishers/anthropic/models/claude-sonnet-4-6@2026',
    'us.anthropic.claude-opus-4-7-v1:0',
    'claude-opus-5',
  ])('uses adaptive thinking for %s', (model) => {
    expect(usesAdaptiveClaudeThinking(model)).toBe(true)
    expect(getClaudeThinkingRequest(model, 20000, undefined, 12000)).toEqual({
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high' },
      maxTokens: 32768,
    })
  })

  it('honors the selected adaptive effort', () => {
    expect(getClaudeThinkingRequest('claude-sonnet-4-6', 20000, 'low', 12000)).toMatchObject({
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
    })
  })

  it.each(['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-3-7-sonnet-20250219'])(
    'retains manual thinking for %s',
    (model) => {
      expect(usesAdaptiveClaudeThinking(model)).toBe(false)
      expect(getClaudeThinkingRequest(model, 20000, undefined, 12000)).toEqual({
        thinking: { type: 'enabled', budget_tokens: 20000 },
        maxTokens: 32000,
      })
    },
  )

  it('rejects an unsupported adaptive effort', () => {
    expect(() => getClaudeThinkingRequest('claude-sonnet-4-6', 20000, 'none', 12000)).toThrow(
      'Claude adaptive thinking does not support reasoning effort "none"',
    )
  })
})
