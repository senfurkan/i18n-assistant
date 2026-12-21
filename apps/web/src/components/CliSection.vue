<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { REPO_DIR, REPO_URL } from '../config.ts';

const { t } = useI18n();

// Commands are code, the same in every language, so they are not translated.
const COMMANDS = [
  `git clone ${REPO_URL}`,
  `cd ${REPO_DIR}`,
  'npm install',
  'npm run demo:cli:reset',
];
</script>

<template>
  <section id="cli" class="cli" aria-labelledby="cli-title">
    <h2 id="cli-title">{{ t('cli.title') }}</h2>
    <p>{{ t('cli.intro') }}</p>
    <pre
      class="cli__commands"
    ><code><span v-for="command in COMMANDS" :key="command" class="cli__command">{{ command }}</span></code></pre>
    <p class="cli__note">{{ t('cli.note') }}</p>
  </section>
</template>
