export const THEME_KEY = "minirackable:theme";

/**
 * Runs before first paint (see layout.tsx) so the page never flashes the
 * wrong theme: a saved choice wins, otherwise the system preference.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}`;

