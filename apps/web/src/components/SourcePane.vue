<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSessionContext } from '../composables/sessionContext.ts';
import { splitIntoSegments } from '../source/segments.ts';
import { findingState } from '../source/status.ts';
import type { FindingDisplay, FindingState } from '../source/status.ts';
import { scrollWithin } from '../ui/scroll.ts';
import { panelDomId, tabDomId } from '../ui/tabs.ts';
import TabList from './TabList.vue';

const { t } = useI18n();
const { input, view } = useSessionContext();
const prefix = useId();

const files = computed(() => input.value.files);
const tabs = computed(() =>
  files.value.map((file) => ({ id: file.path, label: file.path.split('/').pop() ?? file.path })),
);
const activePath = ref(files.value[0]?.path ?? '');
const activeIndex = computed(() => files.value.findIndex((file) => file.path === activePath.value));

const currentId = computed(() => view.value.current?.id ?? null);
const states = computed(
  () => new Map(view.value.items.map((item) => [item.id, findingState(item, currentId.value)])),
);

/** The ORIGINAL source of the open tab, split around its findings. */
const lines = computed(() => {
  const file = files.value.find((candidate) => candidate.path === activePath.value);
  if (!file) return [];
  const ranges = view.value.items
    .filter((item) => item.path === file.path)
    .map((item) => ({ id: item.id, start: item.finding.start, end: item.finding.end }));
  return splitIntoSegments(file.source, ranges);
});

/** A symbol per status, so the status is not told by color alone. */
const SYMBOLS: Record<FindingDisplay, string> = {
  current: '▶',
  open: '?',
  auto: '=',
  answered: '✓',
  skipped: '–',
};

const legend = computed(() => [
  { display: 'current' as const, label: t('source.legend.current') },
  { display: 'open' as const, label: t('source.legend.open') },
  { display: 'auto' as const, label: t('source.legend.auto') },
  { display: 'answered' as const, label: t('source.legend.answered') },
  { display: 'skipped' as const, label: t('source.legend.skipped') },
]);

/** Status and key in words, for the title tooltip and screen readers. */
function describe(state: FindingState): string {
  const key = state.key ?? '';
  switch (state.display) {
    case 'current':
      return t('source.status.current');
    case 'open':
      return t('source.status.open');
    case 'auto':
      return t('source.status.auto', { key });
    case 'answered':
      return state.fromEarlierAnswer
        ? t('source.status.answeredEarlier', { key })
        : t('source.status.answered', { key });
    case 'skipped':
      return t('source.status.skipped');
  }
}

const labels = computed(() => {
  const result = new Map<string, string>();
  for (const [id, state] of states.value) result.set(id, describe(state));
  return result;
});

// Follow the wizard: open the file of the current question and scroll to it.
const scroller = useTemplateRef<HTMLElement>('scroller');
async function followCurrent(): Promise<void> {
  const current = view.value.current;
  if (!current) return;
  if (current.path !== activePath.value) activePath.value = current.path;
  await nextTick();
  const container = scroller.value;
  const target = container?.querySelector<HTMLElement>(
    `[data-finding="${CSS.escape(current.id)}"]`,
  );
  if (container && target) scrollWithin(container, target);
}
watch(currentId, followCurrent);
onMounted(followCurrent);
</script>

<template>
  <div class="source">
    <TabList v-model="activePath" :tabs="tabs" :id-prefix="prefix" :label="t('source.tabsLabel')" />

    <ul class="legend" :aria-label="t('source.legendLabel')">
      <li v-for="entry in legend" :key="entry.display">
        <span :class="['hl', `hl--${entry.display}`, 'legend__sample']" aria-hidden="true">
          <span class="badge">{{ SYMBOLS[entry.display] }}</span>
        </span>
        <span>{{ entry.label }}</span>
      </li>
    </ul>

    <div
      :id="panelDomId(prefix)"
      ref="scroller"
      class="scroller"
      role="tabpanel"
      :aria-labelledby="tabDomId(prefix, activeIndex)"
      tabindex="0"
    >
      <!-- One element per segment and a lone {{ }} in each: no template whitespace can end up
           inside the white-space: pre code, and the source is only ever text, never HTML. -->
      <ol class="code">
        <li v-for="line in lines" :key="line.number" class="code__line">
          <span class="code__num" aria-hidden="true">{{ line.number }}</span>
          <span class="code__text">
            <template v-for="(segment, index) in line.segments" :key="index">
              <mark
                v-if="segment.findingId"
                :class="['hl', `hl--${states.get(segment.findingId)?.display ?? 'open'}`]"
                :data-finding="segment.isFindingStart ? segment.findingId : undefined"
                :title="labels.get(segment.findingId)"
              >
                <span v-if="segment.isFindingStart" class="badge" aria-hidden="true">{{
                  SYMBOLS[states.get(segment.findingId)?.display ?? 'open']
                }}</span>
                <span>{{ segment.text }}</span>
                <span v-if="segment.isFindingStart" class="sr-only">{{
                  ` (${labels.get(segment.findingId) ?? ''})`
                }}</span>
              </mark>
              <span v-else>{{ segment.text }}</span>
            </template>
          </span>
        </li>
      </ol>
    </div>
  </div>
</template>
