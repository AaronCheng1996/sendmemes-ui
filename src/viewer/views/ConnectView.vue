<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { probe } from '../api/http'
import { useSession } from '../session'

const route = useRoute()
const router = useRouter()
const { apiBase, connect } = useSession()

const base = ref(apiBase.value)
const key = ref('')
const busy = ref(false)
const error = ref(route.query.reason === 'rejected' ? 'This device’s key was rejected. It may have been rotated.' : '')
const showAdvanced = ref(base.value !== location.origin)

async function submit() {
  if (!key.value.trim()) return
  busy.value = true
  error.value = ''
  try {
    await probe(base.value, key.value)
    connect(base.value, key.value)
    const next = typeof route.query.next === 'string' ? route.query.next : '/'
    await router.replace(next)
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not connect'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="connect">
    <div class="brand">
      <img src="/viewer-icon.svg" alt="" width="72" height="72" />
      <h1>Your meme library</h1>
      <p>Connect this phone with the viewer key from the bot’s settings.</p>
    </div>

    <form class="form" @submit.prevent="submit">
      <label class="field">
        <span>Viewer key</span>
        <input
          v-model="key"
          type="password"
          autocomplete="current-password"
          autocapitalize="off"
          spellcheck="false"
          placeholder="VIEWER_API_KEY"
          required
        />
      </label>

      <button v-if="!showAdvanced" type="button" class="link" @click="showAdvanced = true">Use a different server</button>
      <label v-else class="field">
        <span>Server address</span>
        <input v-model="base" type="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://memes.example.com" />
      </label>

      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <button class="v-btn v-btn--primary submit" type="submit" :disabled="busy || !key.trim()">
        <span v-if="busy" class="v-spinner spin" />
        <span v-else>Connect</span>
      </button>
    </form>

    <p class="hint">A pairing link (<code>/m/#pair=…</code>) connects a device without typing.</p>
  </main>
</template>

<style scoped>
.connect {
  min-height: 100dvh;
  display: grid;
  align-content: center;
  gap: var(--sp-8);
  padding: calc(var(--safe-top) + var(--sp-8)) var(--sp-7) calc(var(--safe-bottom) + var(--sp-8));
  max-width: 420px;
  margin: 0 auto;
}

.brand {
  display: grid;
  justify-items: center;
  gap: var(--sp-3);
  text-align: center;
}

.brand h1 {
  margin: var(--sp-3) 0 0;
  font-size: var(--fs-xl);
}

.brand p {
  margin: 0;
  color: var(--v-text-muted);
}

.form {
  display: grid;
  gap: var(--sp-6);
}

.field {
  display: grid;
  gap: var(--sp-2);
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--v-text-soft);
}

.field input {
  height: 50px;
  padding: 0 var(--sp-6);
  border-radius: var(--radius-md);
  border: 1px solid var(--v-border-strong);
  background: var(--v-surface);
  font-size: var(--fs-lg);
  font-weight: 400;
  color: var(--v-text);
}

.field input:focus {
  outline: 2px solid var(--v-accent);
  outline-offset: 0;
  border-color: transparent;
}

.link {
  justify-self: start;
  color: var(--v-accent-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.error {
  margin: 0;
  color: var(--v-danger);
  font-size: var(--fs-sm);
}

.submit {
  height: 50px;
  font-size: var(--fs-lg);
}

.spin {
  width: 20px;
  height: 20px;
  border-width: 2px;
  border-top-color: var(--v-text-on-media);
}

.hint {
  margin: 0;
  text-align: center;
  color: var(--v-text-muted);
  font-size: var(--fs-sm);
}
</style>
