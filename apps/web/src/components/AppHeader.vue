<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { UI_LOCALES } from '../i18n.ts';

const { t, locale } = useI18n();

// Literal keys, so the i18n key test can find them (see i18nKeys.test.ts).
const labels = computed(() => ({ en: t('language.en'), tr: t('language.tr') }));
</script>

<template>
  <header class="header">
    <div>
      <h1 class="header__title">{{ t('app.title') }}</h1>
      <p class="header__tagline">{{ t('app.tagline') }}</p>
    </div>
    <div class="toggle" role="group" :aria-label="t('language.label')">
      <button
        v-for="code in UI_LOCALES"
        :key="code"
        type="button"
        :lang="code"
        :aria-pressed="locale === code"
        @click="locale = code"
      >
        {{ labels[code] }}
      </button>
    </div>
  </header>
</template>
