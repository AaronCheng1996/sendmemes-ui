<script setup lang="ts">
import { useConfirm } from '../composables/useConfirm'
import ModalDialog from './ModalDialog.vue'

// The single confirmation dialog behind useConfirm(); mounted once in App.vue.
const { pending, settle } = useConfirm()
</script>

<template>
  <ModalDialog :open="Boolean(pending)" :title="pending?.title ?? ''" alert @close="settle(false)">
    <p v-if="pending?.message" class="modalText">{{ pending.message }}</p>
    <template #actions>
      <button type="button" :autofocus="pending?.danger || undefined" @click="settle(false)">{{ pending?.cancelLabel ?? 'Cancel' }}</button>
      <button type="button" :class="pending?.danger ? 'btnDangerSolid' : 'btnPrimary'" :autofocus="!pending?.danger || undefined" @click="settle(true)">
        {{ pending?.confirmLabel ?? 'Confirm' }}
      </button>
    </template>
  </ModalDialog>
</template>
