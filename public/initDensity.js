try {
  const d = localStorage.getItem('vng-density');
  if (d) document.documentElement.dataset.density = d;
} catch { /* ignore */ }
