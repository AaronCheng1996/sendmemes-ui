<script setup lang="ts">
import type { IconName } from './VIcon.vue'
import VIcon from './VIcon.vue'

defineProps<{ immersive?: boolean }>()

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Library', icon: 'library' },
  { to: '/shuffle', label: 'Shuffle', icon: 'shuffle' },
  { to: '/favorites', label: 'Saved', icon: 'heart' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
]
</script>

<template>
  <nav class="tabs" :class="{ 'tabs--immersive': immersive }" aria-label="Sections">
    <RouterLink v-for="t in tabs" :key="t.to" :to="t.to" class="tab" exact-active-class="tab--active">
      <VIcon :name="t.icon" :size="22" />
      <span>{{ t.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.tabs {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  height: calc(var(--tabbar-h) + var(--safe-bottom));
  padding-bottom: var(--safe-bottom);
  background: var(--v-surface-glass);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  border-top: 1px solid var(--v-border);
}

/* Under the black shuffle feed the bar goes black whatever the theme. */
.tabs--immersive {
  background: var(--v-media-bg);
  border-top-color: transparent;
  color: var(--v-text-on-media);
}

.tab {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 2px;
  font-size: var(--fs-xs);
  color: var(--v-text-muted);
  transition: color var(--t-fast);
}

.tabs--immersive .tab {
  color: var(--v-text-on-media);
  opacity: 0.7;
}

.tab--active,
.tabs--immersive .tab--active {
  color: var(--v-accent);
  opacity: 1;
}
</style>
