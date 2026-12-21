<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { REPO_URL } from '../config.ts';
import { UI_LOCALES } from '../i18n.ts';

const { t, locale } = useI18n();

// Literal keys, so the i18n key test can find them (see i18nKeys.test.ts).
const labels = computed(() => ({ en: t('language.en'), tr: t('language.tr') }));
</script>

<template>
  <header class="header">
    <div class="header__intro">
      <h1 class="header__title">{{ t('app.title') }}</h1>
      <p class="header__tagline">{{ t('app.tagline') }}</p>
      <p class="header__howto">{{ t('app.howTo') }}</p>
    </div>
    <nav class="header__nav" :aria-label="t('app.navLabel')">
      <a class="link-button" :href="REPO_URL" target="_blank" rel="noopener noreferrer">
        {{ t('app.github') }}
        <span class="sr-only">{{ t('app.newTab') }}</span>
      </a>
      <a class="link-button" href="#cli">{{ t('app.cli') }}</a>
      <div class="segmented" role="group" :aria-label="t('language.label')">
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
    </nav>
  </header>
</template>
