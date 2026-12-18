import { useMeta } from '../composables/useMeta'
import { useOptions } from '../composables/useOptions'
import type { DisplaySpec } from '../types/admin'

/** The built-in album displays the bot offers; a plugin's renderer id is
 *  accepted on top of these. */
export function displays(): DisplaySpec[] {
  return useMeta().value.displays
}

/** The plugin renderers listed in Settings → Viewer extensions. */
export function pluginDisplays(): DisplaySpec[] {
  return useOptions().value.viewer_displays ?? []
}

/** Whether value is one of the built-in displays ('' is auto). */
export function isBuiltinDisplay(value: string): boolean {
  return displays().some((d) => d.value === value)
}

/** How a stored display reads in a list: the built-in's or the listed
 *  renderer's label, else the renderer id itself. */
export function displayLabel(value?: string): string {
  const v = value ?? ''
  return [...displays(), ...pluginDisplays()].find((d) => d.value === v)?.label ?? v
}

/** The bot's own rule for a renderer id: lower case letters, digits, '.',
 *  '_' and '-', starting with a letter or digit, at most 64 characters. */
export const RENDERER_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/

/**
 * Reads an attributes textarea. Empty is no attributes ({}); anything else
 * must be a JSON object. Returns the object, or an error message.
 */
export function parseAttributes(raw: string): { value: Record<string, unknown> } | { error: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { value: {} }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { error: 'Not valid JSON.' }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { error: 'Must be a JSON object, like {"my-plugin": {"key": "value"}}.' }
  }
  return { value: parsed as Record<string, unknown> }
}

/** Attributes as the editor shows them: pretty-printed, '' when empty. */
export function formatAttributes(attrs?: Record<string, unknown>): string {
  if (!attrs || Object.keys(attrs).length === 0) return ''
  return JSON.stringify(attrs, null, 2)
}
