import { createApp } from 'vue';
import App from './App.vue';
import { uiI18n } from './i18n.ts';
import './style.css';

createApp(App).use(uiI18n).mount('#app');
