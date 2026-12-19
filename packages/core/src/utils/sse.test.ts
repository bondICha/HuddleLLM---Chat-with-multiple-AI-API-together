/** @jest-environment node */
import { parseSSEResponse } from './sse'

jest.mock('lodash-es', () => ({ isEmpty: (obj: object) => Object.keys(obj).length === 0 }))

test('SSE preserves split UTF-8 characters and event names across native chunks', async () => {
  const bytes = new TextEncoder().encode('event: reply\ndata: こんにちは\n\ndata: [DONE]\n\n')
  const response = new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  }))
  const onMessage = jest.fn()
  await parseSSEResponse(response, onMessage)
  expect(onMessage.mock.calls).toEqual([['こんにちは', 'reply'], ['[DONE]', undefined]])
})
