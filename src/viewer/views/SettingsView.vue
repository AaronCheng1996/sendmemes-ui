<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { isDemo } from '../api'
import { prefs, useFavorites } from '../composables/usePrefs'
import { useSession } from '../session'

const router = useRouter()
const { normalizedBase, disconnect } = useSession()
const { favorites } = useFavorites()

const host = computed(() => {
  try {
    return new URL(normalizedBase.value).host
  } catch {
    return normalizedBase.value
  }
})

const columns = [2, 3, 4] as const

function signOut() {
  disconnect()
  void router.replace({ name: 'connect' })
}
</script>

<template>
  <div class="v-page">
    <header class="v-topbar">
      <h1 class="v-topbar__title">Settings</h1>
    </header>

    <section class="group">
      <h2 class="group__title">Display</h2>
      <div class="row">
        <div class="row__label">
          Album grid
          <small>Thumbnails per row inside an album</small>
        </div>
        <div class="seg" role="radiogroup" aria-label="Thumbnails per row">
          <button
            v-for="c in columns"
            :key="c"
            class="seg__btn"
            :class="{ 'seg__btn--on': prefs.gridColumns.value === c }"
            role="radio"
            :aria-checked="prefs.gridColumns.value === c"
            @click="prefs.gridColumns.value = c"
          >
            {{ c }}
          </button>
        </div>
      </div>
      <label class="row">
        <div class="row__label">
          Data saver in Shuffle
          <small>Load full files only for the picture on screen and its neighbors</small>
        </div>
        <input v-model="prefs.feedDataSaver.value" class="switch" type="checkbox" />
      </label>
      <label class="row">
        <div class="row__label">
          Start videos muted
          <small>In Shuffle. Tap a video to toggle sound.</small>
        </div>
        <input v-model="prefs.feedMuted.value" class="switch" type="checkbox" />
      </label>
    </section>

    <section class="group">
      <h2 class="group__title">Library</h2>
      <div class="row">
        <div class="row__label">
          Saved albums
          <small>Kept on this device</small>
        </div>
        <span class="row__value">{{ favorites.length }}</span>
      </div>
    </section>

    <section class="group">
      <h2 class="group__title">Connection</h2>
      <div class="row">
        <div class="row__label">
          Server
          <small>{{ isDemo ? 'Demo data, no server' : host }}</small>
        </div>
      </div>
      <div v-if="!isDemo" class="row">
        <button class="v-btn danger" @click="signOut">Disconnect this device</button>
      </div>
    </section>

    <p class="foot">sendmemes viewer · prototype{{ isDemo ? ' · demo build' : '' }}</p>
  </div>
</template>

<style scoped>
.group {
  margin: var(--sp-6) var(--sp-5) 0;
  border-radius: var(--radius-lg);
  background: var(--v-surface);
  border: 1px solid var(--v-border);
  overflow: hidden;
}

.group__title {
  margin: 0;
  padding: var(--sp-5) var(--sp-6) var(--sp-2);
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--v-text-muted);
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-6);
  min-height: 56px;
  padding: var(--sp-4) var(--sp-6);
  border-top: 1px solid var(--v-border);
}

.group__title + .row {
  border-top: 0;
}

.row__label {
  display: grid;
  gap: 2px;
  font-weight: 550;
}

.row__label small {
  font-weight: 400;
  font-size: var(--fs-sm);
  color: var(--v-text-muted);
}

.row__value {
  color: var(--v-text-muted);
  font-variant-numeric: tabular-nums;
}

.seg {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: var(--v-surface-2);
}

.seg__btn {
  min-width: 40px;
  height: 32px;
  border-radius: var(--radius-pill);
  font-weight: 650;
  color: var(--v-text-soft);
}

.seg__btn--on {
  background: var(--v-accent);
  color: var(--v-text-on-media);
}

.switch {
  appearance: none;
  flex: none;
  position: relative;
  width: 50px;
  height: 30px;
  margin: 0;
  border-radius: var(--radius-pill);
  background: var(--v-surface-2);
  border: 1px solid var(--v-border-strong);
  transition: background var(--t-fast);
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--v-text-on-media);
  box-shadow: var(--shadow-float);
  transition: transform var(--t-fast) var(--ease);
}

.switch:checked {
  background: var(--v-accent);
  border-color: transparent;
}

.switch:checked::after {
  transform: translateX(20px);
}

.danger {
  width: 100%;
  color: var(--v-danger);
}

.foot {
  text-align: center;
  color: var(--v-text-muted);
  font-size: var(--fs-xs);
  padding: var(--sp-8) 0;
}
</style>
