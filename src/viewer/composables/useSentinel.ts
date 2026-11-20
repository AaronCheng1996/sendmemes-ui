import { onBeforeUnmount, useTemplateRef, watch } from 'vue'

/**
 * Calls onVisible whenever the element with template ref `refName` scrolls
 * within margin of the viewport — the trigger for loading the next page of an
 * endless list.
 *
 * An observer only fires on a change, so a sentinel that is still on screen
 * after a short page loaded would never fire again; recheck() re-arms it.
 */
export function useSentinel(refName: string, onVisible: () => void, margin = '600px') {
  const el = useTemplateRef<HTMLElement>(refName)
  let observer: IntersectionObserver | null = null

  watch(el, (node) => {
    observer?.disconnect()
    if (!node) return
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onVisible()
      },
      { rootMargin: `0px 0px ${margin} 0px` },
    )
    observer.observe(node)
  })

  function recheck() {
    if (!observer || !el.value) return
    observer.unobserve(el.value)
    observer.observe(el.value)
  }

  onBeforeUnmount(() => observer?.disconnect())

  return { recheck }
}
