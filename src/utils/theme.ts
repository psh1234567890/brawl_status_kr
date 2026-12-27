export type ThemePreference = "system" | "light" | "dark";
export const themeKey = "brawloop.theme.v1";
export const themeEvent = "brawloop:theme";
export const darkQuery = "(prefers-color-scheme: dark)";

export function preference(value: unknown): ThemePreference {
  return value === "dark" || value === "light" ? value : "system";
}

// Run before the body. No cookies or dynamic rendering for the shared layout.
export const initialThemeScript = `(()=>{const root=document.documentElement;
let value="system",dark=false;
try{const stored=localStorage.getItem("${themeKey}");if(stored==="light"||stored==="dark")value=stored}catch{}
try{dark=matchMedia("${darkQuery}").matches}catch{}
root.dataset.themePreference=value;
root.dataset.theme=value==="system"?(dark?"dark":"light"):value;
})();`;

export function currentPreference() {
  return preference(document.documentElement.dataset.themePreference);
}
export function applyTheme(value: ThemePreference) {
  const root = document.documentElement;
  const selected = preference(value);
  root.dataset.themePreference = selected;
  root.dataset.theme = selected === "system"
    ? (window.matchMedia?.(darkQuery).matches ? "dark" : "light") : selected;
  window.dispatchEvent(new Event(themeEvent));
}
let localOverride = false;
export function restoreTheme() {
  // A different tab may have saved a change before the storage listener mounted.
  if (localOverride) return;
  try { applyTheme(preference(window.localStorage.getItem(themeKey))); }
  catch { applyTheme(currentPreference()); }
}
export function chooseTheme(value: ThemePreference) {
  applyTheme(value);
  try {
    window.localStorage.setItem(themeKey,preference(value));
    localOverride = false;
  } catch { localOverride = true; }
}
export function subscribeTheme(notify:()=>void) {
  window.addEventListener(themeEvent,notify);
  return ()=>window.removeEventListener(themeEvent,notify);
}
