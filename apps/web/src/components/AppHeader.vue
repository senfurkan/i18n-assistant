<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { UI_LOCALES } from '../i18n.ts';

const { t, locale } = useI18n();

const LABEL_KEYS = { en: 'language.en', tr: 'language.tr' } as const;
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
        {{ t(LABEL_KEYS[code]) }}
      </button>
    </div>
  </header>
</template>
