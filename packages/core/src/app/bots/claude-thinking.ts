export type ClaudeReasoningEffort = 'low' | 'medium' | 'high'

/** Claude 4.6+ uses adaptive thinking; older versions require a token budget. */
export function usesAdaptiveClaudeThinking(model: string): boolean {
  const match = /(?:^|[./])claude-(?:opus|sonnet|haiku)-(\d+)(?:-(\d+))?(?=$|[-:.@])/i.exec(model)
  if (!match) return false
  const major = Number(match[1])
  const minor = Number(match[2] ?? 0)
  return major > 4 || (major === 4 && minor >= 6)
}

export function getClaudeThinkingRequest(
  model: string,
  budget: number | undefined,
  effort: ClaudeReasoningEffort | 'none' | undefined,
  legacyResponseTokens: number,
) {
  if (usesAdaptiveClaudeThinking(model)) {
    if (effort === 'none') throw new Error('Claude adaptive thinking does not support reasoning effort "none"')
    return {
      thinking: { type: 'adaptive' as const },
      output_config: { effort: effort ?? 'high' },
      maxTokens: 32768,
    }
  }

  const budgetTokens = Math.max(budget || 2000, 1024)
  return {
    thinking: { type: 'enabled' as const, budget_tokens: budgetTokens },
    maxTokens: Math.min(budgetTokens + legacyResponseTokens, 64000),
  }
}
