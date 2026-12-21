<script setup lang="ts">
import { computed, watchEffect } from 'vue';
import { useI18n } from 'vue-i18n';
import AppHeader from './components/AppHeader.vue';
import PlaceholderPane from './components/PlaceholderPane.vue';
import WizardPane from './components/WizardPane.vue';
import { provideSession } from './composables/sessionContext.ts';
import { browserStorage, useSession } from './composables/useSession.ts';
import { loadFixtureInput } from './toolData/fixtureInput.ts';

const { t, locale } = useI18n();

// The input is built once and never changes; useSession keeps it in a shallowRef.
const session = useSession(loadFixtureInput(), { storage: browserStorage() });
provideSession(session);
const { notice, dismissNotice } = session;

const noticeText = computed(() => {
  if (notice.value === 'restoreFailed') return t('notice.restoreFailed');
  if (notice.value === 'saveFailed') return t('notice.saveFailed');
  return '';
});

// Screen readers and hyphenation use the page language, so keep it in step with the UI.
watchEffect(() => {
  document.documentElement.lang = locale.value;
});
</script>

<template>
  <AppHeader />

  <p v-if="notice" class="notice" role="status">
    <span>{{ noticeText }}</span>
    <button type="button" @click="dismissNotice">{{ t('notice.dismiss') }}</button>
  </p>

  <main class="layout">
    <PlaceholderPane :title="t('pane.source')" />
    <section class="pane pane--wizard" aria-labelledby="pane-wizard-title">
      <h2 id="pane-wizard-title" class="pane__title">{{ t('pane.wizard') }}</h2>
      <WizardPane />
    </section>
    <PlaceholderPane :title="t('pane.result')" />
  </main>
</template>
