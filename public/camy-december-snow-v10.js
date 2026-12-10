(() => {
  'use strict'
  if (window.__camyDecemberSnowV10) return
  window.__camyDecemberSnowV10 = true
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const month = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Colombo', month: 'numeric' })
  let layer
  let style
  const remove = () => {
    layer?.remove()
    style?.remove()
    layer = style = undefined
  }
  const sync = () => {
    const enabled = month.format(new Date()) === '12' && !motion.matches && !document.hidden
    if (!enabled) return remove()
    if (layer || !document.body) return
    style = document.createElement('style')
    style.textContent = `
      #camy-december-snow-v10 { position:fixed; inset:0; overflow:hidden; pointer-events:none; z-index:2147483646; }
      #camy-december-snow-v10 span { position:absolute; top:-32px; color:#fff; text-shadow:0 0 3px #7295af; opacity:.65; user-select:none; animation:camy-snow-v10-fall linear infinite; }
      @keyframes camy-snow-v10-fall { from { transform:translate3d(0,-32px,0) rotate(0deg); } to { transform:translate3d(35px,calc(100vh + 64px),0) rotate(180deg); } }
      @media print { #camy-december-snow-v10 { display:none !important; } }
      @media (prefers-reduced-motion:reduce) { #camy-december-snow-v10 { display:none !important; } }
    `
    layer = document.createElement('div')
    layer.id = 'camy-december-snow-v10'
    layer.setAttribute('aria-hidden', 'true')
    const count = window.innerWidth < 640 ? 16 : 30
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('span')
      flake.textContent = '\u2744'
      flake.style.cssText = `left:${Math.random() * 100}%;font-size:${10 + Math.random() * 12}px;animation-duration:${12 + Math.random() * 14}s;animation-delay:-${Math.random() * 26}s`
      layer.appendChild(flake)
    }
    document.head.appendChild(style)
    document.body.appendChild(layer)
  }
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  // Recheck open tabs across December/January without requiring a reload.
  window.setInterval(sync, 60000)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync, { once: true })
  else sync()
})()
