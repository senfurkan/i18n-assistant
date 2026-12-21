<script setup lang="ts">
import { nextTick } from 'vue';
import { nextTabIndex, panelDomId, tabDomId } from '../ui/tabs.ts';

export interface Tab {
  id: string;
  label: string;
  /** Shows a dot; `changedLabel` is read out for it. */
  changed?: boolean;
}

const props = defineProps<{
  tabs: Tab[];
  /** Prefix for the DOM ids; the panel uses `panelDomId(idPrefix)`. */
  idPrefix: string;
  /** Accessible name of the tab list. */
  label: string;
  changedLabel?: string;
}>();
const active = defineModel<string>({ required: true });

// WAI-ARIA tabs with automatic activation: an arrow key selects the tab and moves focus.
// Only the selected tab is in the Tab order (roving tabindex), Tab then goes to the panel.
async function onKeydown(event: KeyboardEvent, index: number): Promise<void> {
  const next = nextTabIndex(event.key, index, props.tabs.length);
  const tab = next === null ? undefined : props.tabs[next];
  if (next === null || !tab) return;
  event.preventDefault();
  active.value = tab.id;
  await nextTick();
  // By id: Vue does not promise that a ref array in v-for keeps the order of the list.
  document.getElementById(tabDomId(props.idPrefix, next))?.focus();
}
</script>

<template>
  <div class="tabs" role="tablist" :aria-label="label">
    <button
      v-for="(tab, index) in tabs"
      :id="tabDomId(idPrefix, index)"
      :key="tab.id"
      type="button"
      role="tab"
      class="tab"
      :aria-selected="tab.id === active"
      :aria-controls="panelDomId(idPrefix)"
      :tabindex="tab.id === active ? 0 : -1"
      @click="active = tab.id"
      @keydown="onKeydown($event, index)"
    >
      <span>{{ tab.label }}</span>
      <template v-if="tab.changed">
        <span class="tab__dot" aria-hidden="true"></span>
        <span class="sr-only">{{ ` ${changedLabel ?? ''}` }}</span>
      </template>
    </button>
  </div>
</template>
