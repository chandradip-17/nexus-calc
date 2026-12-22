// Runs before first paint so the page never flashes the wrong theme.
try {
  var t = (JSON.parse(localStorage.getItem('nexus-settings') || '{}').state || {}).theme || 'dark'
  if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.dataset.theme = t
} catch (e) {}
