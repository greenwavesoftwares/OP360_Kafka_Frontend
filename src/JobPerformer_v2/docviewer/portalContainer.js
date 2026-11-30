/* Where should the viewer dialog portal to?
   The nearest themed element (.dark / .light / [data-theme]) so the app's theme variables stay in scope,
   otherwise <body>. The dialog carries its own `jab-dv-scope` class, so it never depends on a page wrapper. */
export function getPortalContainer() {
  if (typeof document === "undefined") return undefined;
  const themed = document.querySelector(".dark, .light, [data-theme]");
  // Never portal into <html>; <body> inherits from it anyway.
  return themed && themed !== document.documentElement ? themed : document.body;
}

export default getPortalContainer;
