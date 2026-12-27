"use client";

import { useEffect } from "react";
import { applyTheme, currentPreference, darkQuery, preference, themeKey } from "../utils/theme";

export default function ThemeSync() {
  useEffect(()=>{
    const media = window.matchMedia?.(darkQuery);
    function device() {
      if (currentPreference() === "system") applyTheme("system");
    }
    function storage(event: StorageEvent) {
      if (event.key !== themeKey && event.key !== null) return;
      try {
        if (event.storageArea === window.localStorage) applyTheme(preference(localStorage.getItem(themeKey)));
      } catch { /* Retain this tab's selection. */ }
    }
    media?.addEventListener("change",device);
    window.addEventListener("storage",storage);
    device();
    return ()=>{
      media?.removeEventListener("change",device);
      window.removeEventListener("storage",storage);
    };
  },[]);
  return null;
}
