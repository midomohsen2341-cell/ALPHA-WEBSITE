/**
 * Runs before the first paint: the locale layout renders it as the first node
 * of <body>, so it executes while the document is still parsing and before any
 * content is laid out or painted. It mirrors src/lib/theme.ts:
 * same storage key, same fallback to "system". Because it is inline and
 * synchronous, the document never paints the wrong theme (no flash), and the
 * server markup stays theme-neutral (no hydration mismatch).
 */
const script = `(function(){try{
var k='alpha-theme',m=localStorage.getItem(k);
if(m!=='light'&&m!=='dark')m='system';
var d=m==='dark'||(m!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
var r=document.documentElement;
r.dataset.theme=d?'dark':'light';
r.style.colorScheme=d?'dark':'light';
}catch(e){document.documentElement.dataset.theme='light';}})();`

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />
}
