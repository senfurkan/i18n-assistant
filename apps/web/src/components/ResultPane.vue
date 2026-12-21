<script setup lang="ts">
import { serializeMessages, unflattenMessages } from '@i18n-assistant/core';
import type { ApplyResult } from '@i18n-assistant/core';
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSessionContext } from '../composables/sessionContext.ts';
import { addedLineNumbers, lineDiff, splitLines, unifiedHunks } from '../diff/lineDiff.ts';
import { scrollWithin } from '../ui/scroll.ts';
import { panelDomId, tabDomId } from '../ui/tabs.ts';
import TabList from './TabList.vue';

const { t } = useI18n();
const { input, state, result } = useSessionContext();
const prefix = useId();

const TR = 'locales/tr.json';
const EN = 'locales/en.json';

// The locale files before the session, in the same format applySession writes, so the diff
// shows only the keys the session adds and not a formatting difference.
const originalTr = computed(() => serializeMessages(unflattenMessages(input.value.tr)));
const originalEn = computed(() => serializeMessages(unflattenMessages(input.value.en)));

/** Every output document by id: the .vue files in input order, then tr.json and en.json. */
function documentsOf(applied: ApplyResult): Map<string, string> {
  const documents = new Map(applied.files.map((file) => [file.path, file.source]));
  documents.set(TR, applied.tr);
  documents.set(EN, applied.en);
  return documents;
}

const documents = computed(() => {
  const current = documentsOf(result.value);
  const original = new Map(input.value.files.map((file) => [file.path, file.source]));
  original.set(TR, originalTr.value);
  original.set(EN, originalEn.value);
  return [...current].map(([id, text]) => ({
    id,
    label: id.split('/').pop() ?? id,
    original: original.get(id) ?? '',
    text,
    changed: text !== original.get(id),
  }));
});

const tabs = computed(() =>
  documents.value.map((doc) => ({ id: doc.id, label: doc.label, changed: doc.changed })),
);
const activeId = ref(documents.value[0]?.id ?? '');
const activeIndex = computed(() => documents.value.findIndex((doc) => doc.id === activeId.value));
const active = computed(() => documents.value.find((doc) => doc.id === activeId.value));

type Mode = 'diff' | 'full';
const mode = ref<Mode>('diff');

const diff = computed(() =>
  active.value ? lineDiff(active.value.original, active.value.text) : [],
);
const hunks = computed(() => unifiedHunks(diff.value));
/** The resulting file; `added` marks lines that differ from the original. */
const fullLines = computed(() => {
  const added = new Set(
    diff.value.flatMap((line) => (line.type === 'add' ? [line.newNumber] : [])),
  );
  return splitLines(active.value?.text ?? '').map((text, index) => ({
    number: index + 1,
    text,
    added: added.has(index + 1),
  }));
});

const stats = computed(() => [
  { id: 'replaced', label: t('result.stats.replaced'), value: result.value.stats.replaced },
  { id: 'created', label: t('result.stats.created'), value: result.value.stats.created },
  { id: 'skipped', label: t('result.stats.skipped'), value: result.value.stats.skipped },
  { id: 'pending', label: t('result.stats.pending'), value: result.value.stats.pending },
]);

// --- Highlight what the last answer changed -------------------------------------------------

/** Document id -> line numbers (in the new text) that the last answer changed. */
const flashed = ref(new Map<string, Set<number>>());
const isFlashed = (line: number | null) =>
  line !== null && (flashed.value.get(activeId.value)?.has(line) ?? false);

const FLASH_MS = 1800;
let timer: ReturnType<typeof setTimeout> | undefined;
let frame = 0;
const scroller = useTemplateRef<HTMLElement>('scroller');

watch(
  () => [result.value, state.value.history.length] as const,
  ([next, length], [previous, previousLength]) => {
    // Only after an answer: undo and reset change the files too, but highlighting a reset
    // would light up everything.
    if (length !== previousLength + 1) return;
    const before = documentsOf(previous);
    const changes = new Map<string, Set<number>>();
    for (const [id, text] of documentsOf(next)) {
      const old = before.get(id) ?? '';
      if (old === text) continue;
      const lines = addedLineNumbers(old, text);
      if (lines.size > 0) changes.set(id, lines);
    }
    if (changes.size === 0) return;
    // Show a changed file if the open tab did not change (a skip changes nothing at all).
    if (!changes.has(activeId.value)) activeId.value = [...changes.keys()][0] ?? activeId.value;
    flash(changes);
  },
);

function flash(changes: Map<string, Set<number>>): void {
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  // Remove the class first and add it two frames later, so the CSS animation starts again
  // when two answers come quickly one after the other.
  flashed.value = new Map();
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(async () => {
      flashed.value = changes;
      await nextTick();
      const container = scroller.value;
      const target = container?.querySelector<HTMLElement>('.is-flashed');
      if (container && target) scrollWithin(container, target);
      timer = setTimeout(() => (flashed.value = new Map()), FLASH_MS);
    });
  });
}

onBeforeUnmount(() => {
  clearTimeout(timer);
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div class="result">
    <div class="result__bar">
      <ul class="stats-row" :aria-label="t('result.stats.label')">
        <li v-for="stat in stats" :key="stat.id" :class="`stat stat--${stat.id}`">
          <span class="stat__value">{{ stat.value }}</span>
          <span class="stat__label">{{ stat.label }}</span>
        </li>
      </ul>

      <div class="segmented" role="group" :aria-label="t('result.modeLabel')">
        <button type="button" :aria-pressed="mode === 'diff'" @click="mode = 'diff'">
          {{ t('result.modeDiff') }}
        </button>
        <button type="button" :aria-pressed="mode === 'full'" @click="mode = 'full'">
          {{ t('result.modeFull') }}
        </button>
      </div>
    </div>

    <TabList
      v-model="activeId"
      :tabs="tabs"
      :id-prefix="prefix"
      :label="t('result.tabsLabel')"
      :changed-label="t('result.changed')"
    />

    <div
      :id="panelDomId(prefix)"
      ref="scroller"
      class="scroller"
      role="tabpanel"
      :aria-labelledby="tabDomId(prefix, activeIndex)"
      tabindex="0"
    >
      <template v-if="mode === 'diff'">
        <p v-if="hunks.length === 0" class="empty">{{ t('result.noChanges') }}</p>
        <ol v-else class="code code--diff">
          <template v-for="(row, index) in hunks" :key="index">
            <li v-if="row.type === 'gap'" class="code__gap">
              <span>{{ t('result.unchanged', row.count) }}</span>
            </li>
            <li
              v-else
              :class="[
                'code__line',
                `diff--${row.type}`,
                { 'is-flashed': isFlashed(row.newNumber) },
              ]"
            >
              <span class="code__num" aria-hidden="true">{{ row.oldNumber ?? '' }}</span>
              <span class="code__num" aria-hidden="true">{{ row.newNumber ?? '' }}</span>
              <span class="code__sign" aria-hidden="true">{{
                row.type === 'add' ? '+' : row.type === 'remove' ? '−' : ''
              }}</span>
              <span v-if="row.type === 'add'" class="sr-only">{{ t('result.added') }}</span>
              <span v-else-if="row.type === 'remove'" class="sr-only">{{
                t('result.removed')
              }}</span>
              <span class="code__text">{{ row.text }}</span>
            </li>
          </template>
        </ol>
      </template>

      <ol v-else class="code code--full">
        <li
          v-for="line in fullLines"
          :key="line.number"
          :class="['code__line', { 'diff--add': line.added, 'is-flashed': isFlashed(line.number) }]"
        >
          <span class="code__num" aria-hidden="true">{{ line.number }}</span>
          <span class="code__sign" aria-hidden="true">{{ line.added ? '+' : '' }}</span>
          <span v-if="line.added" class="sr-only">{{ t('result.added') }}</span>
          <span class="code__text">{{ line.text }}</span>
        </li>
      </ol>
    </div>
  </div>
</template>
