<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import { isDemo } from './api'
import TabBar from './components/TabBar.vue'

const route = useRoute()
const showTabs = computed(() => route.meta.tab === true)
</script>

<template>
  <div class="shell" :class="{ 'shell--demo': isDemo }">
    <RouterView v-slot="{ Component }">
      <!-- Library and Shuffle keep their lists and scroll position when you
           step into an album and come back. -->
      <KeepAlive include="LibraryView,FeedView">
        <component :is="Component" />
      </KeepAlive>
    </RouterView>
    <TabBar v-if="showTabs" :immersive="route.meta.immersive === true" />
  </div>
</template>

<style scoped>
.shell {
  max-width: 960px;
  margin: 0 auto;
  min-height: 100dvh;
}
</style>
