import { onScopeDispose, ref, watch, type Ref } from 'vue'

/** A copy of `source` that only follows it once it has been still for `ms`. */
export function useDebounced<T>(source: Ref<T>, ms = 300) {
  const out = ref(source.value) as Ref<T>
  let t: ReturnType<typeof setTimeout> | null = null
  watch(source, (v) => {
    if (t) clearTimeout(t)
    t = setTimeout(() => (out.value = v), ms)
  })
  onScopeDispose(() => {
    if (t) clearTimeout(t)
  })
  return out
}
