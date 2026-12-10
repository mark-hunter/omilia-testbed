import { createApp } from "vue";
import PrimeVue from "primevue/config";
import App from "./App.vue";
import { primeVueTheme } from "./theme.js";
import "primeicons/primeicons.css";
import "./style.css";

createApp(App).use(PrimeVue, { theme: primeVueTheme }).mount("#app");