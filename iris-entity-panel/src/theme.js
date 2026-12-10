import Aura from "@primeuix/themes/aura";

export const primeVueTheme = {
  preset: Aura,
  options: {
    darkModeSelector: ".iris-dark",
    cssLayer: false,
  },
};

export function applyThemeHint(theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("iris-dark", theme === "dark");
}