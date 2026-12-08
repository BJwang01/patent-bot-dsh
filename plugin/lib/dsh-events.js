/**
 * Session 事件 → 面板 SSE 事件 的映射（纯函数，可离线测试）。
 *
 * DSH 的会话日志事件类型见 SessionEventMap：turn/start、tool/call、tool/result、
 * assistant/message、turn/end。我们用一份 `state` 在多次映射间保留上下文
 * （callId → 工具名、已生成的正文字段），因此本模块不含任何 IO。
 */

function textOfMessage(message) {
  const blocks = message?.content
  if (typeof blocks === 'string') return blocks
  if (Array.isArray(blocks)) {
    return blocks
      .filter(block => block && block.type === 'text' && typeof block.text === 'string')
      .map(block => block.text)
      .join('')
  }
  return ''
}

export function createMapper() {
  return { names: new Map(), reply: '', turns: 0 }
}

/** Parse a tool-call argument string without throwing on malformed JSON. */
export function safeJson(text) {
  if (text === undefined || text === null || text === '') return {}
  if (typeof text === 'object') return text
  try {
    return JSON.parse(String(text))
  } catch {
    return { _raw: String(text).slice(0, 200) }
  }
}

/**
 * Map one session event to zero or more panel events.
 * Returns [] for events the panel does not care about.
 */
export function mapSessionEvent(event, state = createMapper()) {
  const data = event?.data ?? {}
  switch (event?.type) {
    case 'turn/start':
      state.turns = Number(data.turn ?? state.turns)
      return [{ type: 'stage', stage: 'planning', label: `第 ${data.turn ?? 1} 轮`, turn: data.turn ?? 1 }]

    case 'step/start':
      return [{ type: 'stage', stage: 'acting', label: `执行第 ${data.step ?? 1} 步`, turn: data.turn ?? 1 }]

    case 'tool/call': {
      state.names.set(data.callId, data.name)
      return [{ type: 'tool_start', name: String(data.name ?? ''), turn: data.turn ?? 1, args: safeJson(data.arguments) }]
    }

    case 'tool/result': {
      const callId = data.message?.toolCallId
      const name = state.names.get(callId) ?? ''
      if (callId) state.names.delete(callId)
      const failed = Boolean(data.error)
      const detail = failed
        ? String(data.error?.reason ?? data.error?.code ?? '失败').slice(0, 80)
        : '完成'
      return [{ type: 'tool_end', name, turn: data.turn ?? 1, ok: !failed, detail }]
    }

    case 'assistant/message': {
      const text = textOfMessage(data.message)
      if (!text) return []
      state.reply = text
      return [{ type: 'assistant', text }]
    }

    case 'turn/end': {
      const reason = data.reason?.kind ?? 'completed'
      const message = data.reason?.error?.message
      return [{ type: 'turn_end', reason, turn: data.turn ?? state.turns, ...(message ? { error: String(message) } : {}) }]
    }

    default:
      return []
  }
}

/** Extract the final reply from a run's mapper state. */
export function replyOf(state) {
  return String(state?.reply ?? '')
}
