<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

/** The title row every page starts with: title, one line of context, actions. */
defineProps<{
  title: string
  description?: string
  /** A "← Back" link above the title, for pages one level down. */
  back?: { to: RouteLocationRaw; label: string }
}>()
</script>

<template>
  <header class="pageHeader">
    <div class="pageHeaderText">
      <RouterLink v-if="back" :to="back.to" class="pageBack">← {{ back.label }}</RouterLink>
      <h1 class="pageTitle">
        <slot name="title">{{ title }}</slot>
      </h1>
      <p v-if="description || $slots.description" class="pageDesc">
        <slot name="description">{{ description }}</slot>
      </p>
    </div>
    <div v-if="$slots.actions" class="pageActions">
      <slot name="actions" />
    </div>
  </header>
</template>
