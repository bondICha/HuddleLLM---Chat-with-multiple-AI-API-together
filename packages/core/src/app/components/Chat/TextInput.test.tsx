import { createRoot, Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import TextInput from './TextInput'

jest.mock('~/utils', () => ({ cx: (...values: unknown[]) => values.filter(Boolean).join(' ') }))
jest.mock('react-textarea-autosize', () => {
  const React = require('react')
  return { __esModule: true, default: React.forwardRef(({ minRows, maxRows, onHeightChange, ...props }: any, ref: any) => React.createElement('textarea', { ...props, ref })) }
})

let container: HTMLDivElement
let root: Root
let touchKeyboard: boolean

beforeEach(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  touchKeyboard = false
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: touchKeyboard }))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function renderInput() {
  const onSubmit = jest.fn()
  act(() => root.render(<TextInput value="こんにちは" onValueChange={jest.fn()} onSubmit={onSubmit} autoFocus />))
  return { input: container.querySelector('textarea')!, onSubmit }
}

function enter(input: HTMLTextAreaElement, isComposing = false) {
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing })
  act(() => { input.dispatchEvent(event) })
  return event
}

test('desktop Enter submits while IME confirmation does not', () => {
  const { input, onSubmit } = renderInput()
  expect(enter(input, true).defaultPrevented).toBe(false)
  expect(onSubmit).not.toHaveBeenCalled()
  expect(enter(input).defaultPrevented).toBe(true)
  expect(onSubmit).toHaveBeenCalledTimes(1)
})

test('touch keyboard preserves Enter for newlines and does not autofocus', () => {
  touchKeyboard = true
  const { input, onSubmit } = renderInput()
  expect(document.activeElement).not.toBe(input)
  expect(enter(input).defaultPrevented).toBe(false)
  expect(onSubmit).not.toHaveBeenCalled()
})
