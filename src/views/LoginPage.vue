<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useConnection } from '../composables/useConnection'
import { useToast } from '../composables/useToast'

const router = useRouter()
const route = useRoute()
const { pushToast } = useToast()
const { apiBase, setSessionKey, probeAdminAuth } = useConnection()

const keyInput = ref('')
const busy = ref(false)
// Shown under the form rather than only as a toast: a failed sign-in is the
// one error the user has to read before they can do anything else.
const error = ref('')

async function onSubmit() {
  const key = keyInput.value.trim()
  if (!key) {
    error.value = 'Enter the admin API key.'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await probeAdminAuth(apiBase.value, key)
    setSessionKey(key)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect || '/')
    pushToast('Signed in', 'success')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel loginPanel">
    <div class="loginBrand">
      <span class="brandMark" aria-hidden="true">
        <svg viewBox="0 0 20 20"><path d="M3 4.5A2.5 2.5 0 015.5 2h9A2.5 2.5 0 0117 4.5v7a2.5 2.5 0 01-2.5 2.5H9l-4 3.5V14h0a2 2 0 01-2-2zM6.5 6.5a1.2 1.2 0 102.4 0 1.2 1.2 0 00-2.4 0zm4.6 0a1.2 1.2 0 102.4 0 1.2 1.2 0 00-2.4 0zM6.6 9.6c.9 1.4 2 2 3.4 2s2.5-.6 3.4-2z" /></svg>
      </span>
      <div>
        <h1 class="loginTitle">SendMemes Console</h1>
        <p class="loginHint">Sign in with the bot's address and admin key.</p>
      </div>
    </div>

    <form class="loginForm" novalidate @submit.prevent="onSubmit">
      <label class="field">
        API base URL
        <input v-model="apiBase" type="url" autocomplete="url" placeholder="http://localhost:8080" required />
        <span class="fieldHint">Remembered in this browser.</span>
      </label>
      <label class="field">
        Admin API key
        <input
          v-model="keyInput"
          type="password"
          autocomplete="current-password"
          placeholder="ADMIN_API_KEY"
          required
          :aria-invalid="error ? 'true' : undefined"
          aria-describedby="loginKeyHint"
        />
        <span id="loginKeyHint" class="fieldHint">Kept for this tab only — closing it signs you out.</span>
      </label>
      <p v-if="error" class="notice noticeDanger" role="alert">{{ error }}</p>
      <button type="submit" class="btnPrimary loginSubmit" :disabled="busy">
        <span v-if="busy" class="btnSpinner" aria-hidden="true"></span>
        {{ busy ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>
  </section>
</template>
