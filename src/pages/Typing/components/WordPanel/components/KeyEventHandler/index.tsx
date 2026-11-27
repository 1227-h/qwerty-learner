import type { WordUpdateAction } from '../InputHandler'
import { TypingContext, TypingStateActionType } from '@/pages/Typing/store'
import { isImeText, isLegal } from '@/utils'
import type { FormEvent } from 'react'
import { useCallback, useContext, useEffect } from 'react'

export default function KeyEventHandler({
  updateInput,
  onImeText,
}: {
  updateInput: (updateObj: WordUpdateAction) => void
  onImeText?: () => void
}) {
  // eslint-disable-next-line  @typescript-eslint/no-non-null-assertion
  const { state, dispatch } = useContext(TypingContext)!

  const onKeydown = useCallback(
    (e: KeyboardEvent) => {
      // Composition and auto-repeat are not committed letters.
      if (e.isComposing || e.keyCode === 229 || e.repeat) return
      if (e.target instanceof HTMLElement && e.target.classList.contains('typing-touch-input')) return

      const char = e.key

      if (isLegal(char) && !e.altKey && !e.ctrlKey && !e.metaKey) {
        // Firefox uses these unmodified keys for find-as-you-type.
        if (char === "'" || char === '/') e.preventDefault()
        updateInput({ type: 'add', value: char, event: e })
      }
    },
    [updateInput],
  )

  useEffect(() => {
    if (!state.isTyping) return

    // A committed IME string often never arrives as a keydown.
    const onCompositionEnd = (event: CompositionEvent) => {
      if (isImeText(event.data)) onImeText?.()
    }

    window.addEventListener('keydown', onKeydown)
    window.addEventListener('compositionend', onCompositionEnd)
    return () => {
      window.removeEventListener('keydown', onKeydown)
      window.removeEventListener('compositionend', onCompositionEnd)
    }
  }, [onKeydown, onImeText, state.isTyping])

  const handleTouchInput = (e: FormEvent<HTMLTextAreaElement>) => {
    const { data, isComposing } = e.nativeEvent as InputEvent
    if (isComposing) return
    e.currentTarget.value = ''
    if (state.isTyping && data && isLegal(data)) updateInput({ type: 'add', value: data, event: e })
  }

  return (
    <textarea
      className="typing-touch-input mx-auto mt-3 rounded-md border-indigo-200 text-center dark:bg-gray-800"
      aria-label="触屏键盘"
      placeholder={state.isTyping ? '输入下一字母' : '点这里开始打字'}
      lang="en"
      inputMode="text"
      autoCapitalize="none"
      autoComplete="off"
      spellCheck={false}
      rows={1}
      onFocus={() => dispatch({ type: TypingStateActionType.SET_IS_TYPING, payload: true })}
      onInput={handleTouchInput}
    />
  )
}
