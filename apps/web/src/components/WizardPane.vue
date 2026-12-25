<script setup lang="ts">
import type { AnswerError, Decision } from '@i18n-assistant/core';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSessionContext } from '../composables/sessionContext.ts';
import { createErrorField } from '../createErrorField.ts';
import type { CreateErrorField } from '../createErrorField.ts';
import { sessionErrorText } from '../sessionErrorText.ts';

const { t, locale } = useI18n();
const { input, view, result, existingKeys, suggestedKey, canUndo, answer, undo, reset } =
  useSessionContext();

const current = computed(() => view.value.current);
const progress = computed(() => view.value.progress);

const location = computed(() =>
  current.value
    ? t('wizard.location', { path: current.value.path, line: current.value.finding.line })
    : '',
);

/** Candidate keys of an ambiguous item, with their tr value. Empty for a new item. */
const candidates = computed(() => {
  const match = current.value?.match;
  if (match?.status !== 'ambiguous') return [];
  return match.keys.map((key) => ({ key, value: input.value.tr.get(key) ?? '' }));
});

// What the user typed. Reset only when another question appears, so a rejected answer
// keeps every value for a retry.
const draftKey = ref('');
const draftTr = ref('');
const draftEn = ref('');
const otherKey = ref('');
/** The last error from answer(), and which part of the form it belongs to. */
const error = ref<{ where: 'create' | 'other' | 'choice'; error: AnswerError } | null>(null);
// Translated on render, so switching the UI language also translates a shown error.
const errorText = computed(() =>
  error.value ? sessionErrorText(error.value.error, t, locale.value) : '',
);

/** Where a create-form error belongs; null when the create form has no error. */
const createTarget = computed<CreateErrorField | null>(() =>
  error.value?.where === 'create' ? createErrorField(error.value.error.code) : null,
);

/** aria-invalid only on the field the error is about; absent elsewhere. */
function invalidIf(field: CreateErrorField): 'true' | undefined {
  return createTarget.value === field ? 'true' : undefined;
}

/** Links a field (or the form) to the error text, so a screen reader reads why it is wrong. */
function describedBy(field: CreateErrorField, ...ids: string[]): string | undefined {
  const all = createTarget.value === field ? ['create-error', ...ids] : ids;
  return all.length > 0 ? all.join(' ') : undefined;
}

const currentId = computed(() => current.value?.id ?? null);

watch(
  currentId,
  () => {
    draftKey.value = suggestedKey.value ?? '';
    draftTr.value = '';
    draftEn.value = '';
    otherKey.value = '';
    error.value = null;
  },
  { immediate: true },
);

// Focus the first field of each new question. 'post' runs after the DOM shows the new
// question. Not on the first load, so the page does not jump or open a mobile keyboard.
const paneEl = useTemplateRef<HTMLElement>('pane');
watch(
  currentId,
  () => {
    paneEl.value?.querySelector<HTMLElement>('[data-first-field]')?.focus();
  },
  { flush: 'post' },
);

function submit(where: 'create' | 'other' | 'choice', decision: Decision): void {
  const result = answer(decision);
  error.value = result === null ? null : { where, error: result };
}

function submitCreate(): void {
  submit('create', {
    type: 'create',
    key: draftKey.value.trim(),
    tr: draftTr.value,
    en: draftEn.value,
  });
}

function submitOther(): void {
  if (otherKey.value === '') return;
  submit('other', { type: 'useExisting', key: otherKey.value });
}

function confirmReset(): void {
  if (window.confirm(t('wizard.resetConfirm'))) reset();
}
</script>

<template>
  <div ref="pane" class="wizard">
    <div class="progress">
      <progress
        :value="progress.done"
        :max="Math.max(progress.total, 1)"
        :aria-label="t('wizard.progressLabel')"
      ></progress>
      <span class="progress__count">{{
        t('wizard.progress', { done: progress.done, total: progress.total })
      }}</span>
    </div>

    <template v-if="current">
      <p class="location">
        <code>{{ location }}</code>
      </p>
      <blockquote class="finding" lang="tr">{{ current.finding.text }}</blockquote>

      <template v-if="candidates.length > 0">
        <p>{{ t('wizard.ambiguous', { count: candidates.length }) }}</p>
        <ul class="candidates">
          <li v-for="(candidate, index) in candidates" :key="candidate.key">
            <button
              type="button"
              class="candidate"
              :data-first-field="index === 0 ? '' : undefined"
              @click="submit('choice', { type: 'useExisting', key: candidate.key })"
            >
              <code>{{ candidate.key }}</code>
              <span lang="tr">{{ candidate.value }}</span>
            </button>
          </li>
        </ul>
        <p v-if="error?.where === 'choice'" class="error" role="alert">{{ errorText }}</p>
      </template>

      <template v-else>
        <p>{{ t('wizard.new') }}</p>

        <!-- novalidate: the core checks every field and its error is shown below, translated. -->
        <form
          class="form"
          novalidate
          :aria-describedby="describedBy('form')"
          @submit.prevent="submitCreate"
        >
          <h3>{{ t('wizard.create.title') }}</h3>
          <label class="field">
            <span>{{ t('wizard.create.key') }}</span>
            <input
              v-model="draftKey"
              data-first-field
              autocomplete="off"
              spellcheck="false"
              :aria-invalid="invalidIf('key')"
              :aria-describedby="describedBy('key')"
            />
          </label>
          <label class="field">
            <span>{{ t('wizard.create.tr') }}</span>
            <input
              v-model="draftTr"
              lang="tr"
              :placeholder="current.finding.text"
              :aria-invalid="invalidIf('tr')"
              :aria-describedby="describedBy('tr', 'tr-hint')"
            />
            <small id="tr-hint">{{ t('wizard.create.trHint') }}</small>
          </label>
          <label class="field">
            <span>{{ t('wizard.create.en') }}</span>
            <input
              v-model="draftEn"
              lang="en"
              aria-required="true"
              :aria-invalid="invalidIf('en')"
              :aria-describedby="describedBy('en')"
            />
          </label>
          <button type="submit" class="primary">{{ t('wizard.create.submit') }}</button>
          <p v-if="error?.where === 'create'" id="create-error" class="error" role="alert">
            {{ errorText }}
          </p>
        </form>

        <form class="form" novalidate @submit.prevent="submitOther">
          <h3>{{ t('wizard.other.title') }}</h3>
          <label class="field">
            <span>{{ t('wizard.other.label') }}</span>
            <select v-model="otherKey">
              <option value="" disabled>{{ t('wizard.other.placeholder') }}</option>
              <option v-for="option in existingKeys" :key="option.key" :value="option.key">
                {{ t('wizard.other.option', { key: option.key, value: option.value }) }}
              </option>
            </select>
          </label>
          <button type="submit" :disabled="otherKey === ''">{{ t('wizard.other.submit') }}</button>
          <p v-if="error?.where === 'other'" class="error" role="alert">{{ errorText }}</p>
        </form>
      </template>
    </template>

    <section v-else class="done">
      <h3 data-first-field tabindex="-1">{{ t('wizard.done.title') }}</h3>
      <p>{{ t('wizard.done.summary') }}</p>
      <dl class="stats">
        <dt>{{ t('wizard.done.replaced') }}</dt>
        <dd>{{ result.stats.replaced }}</dd>
        <dt>{{ t('wizard.done.created') }}</dt>
        <dd>{{ result.stats.created }}</dd>
        <dt>{{ t('wizard.done.skipped') }}</dt>
        <dd>{{ result.stats.skipped }}</dd>
        <dt>{{ t('wizard.done.pending') }}</dt>
        <dd>{{ result.stats.pending }}</dd>
      </dl>
    </section>

    <div class="actions">
      <button v-if="current" type="button" @click="submit('choice', { type: 'skip' })">
        {{ t('wizard.skip') }}
      </button>
      <button type="button" :disabled="!canUndo" @click="undo">{{ t('wizard.undo') }}</button>
      <button type="button" class="danger" @click="confirmReset">{{ t('wizard.reset') }}</button>
    </div>
  </div>
</template>
