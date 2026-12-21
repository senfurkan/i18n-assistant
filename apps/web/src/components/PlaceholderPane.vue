<script setup lang="ts">
import { useId } from 'vue';
import { useI18n } from 'vue-i18n';

defineProps<{ title: string }>();

const { t } = useI18n();
const titleId = useId();
</script>

<template>
  <section class="pane pane--placeholder" :aria-labelledby="titleId">
    <h2 :id="titleId" class="pane__title">{{ title }}</h2>
    <p class="placeholder">{{ t('pane.comingSoon') }}</p>
  </section>
</template>
