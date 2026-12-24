if (location.pathname.includes('/ui/')) {
  const EPOCH = Date.UTC(2026, 2, 9, 17)
  const timers = new Map()
  const frames = new Map()
  const begun = new WeakMap()
  let now = 0
  let next = 1

  performance.now = () => now
  Date.now = () => EPOCH + now
  window.setTimeout = (fn, wait = 0) => { timers.set(next, { at: now + wait, fn }); return next++ }
  window.clearTimeout = (id) => timers.delete(id)
  window.requestAnimationFrame = (fn) => { frames.set(next, fn); return next++ }

  window.tick = (ms) => {
    now += ms
    const due = [...timers].filter(([, timer]) => timer.at <= now).sort((a, b) => a[1].at - b[1].at)
    for (const [id, timer] of due) if (timers.delete(id)) timer.fn()
    const waiting = [...frames.values()]
    frames.clear()
    waiting.forEach((fn) => fn(now))
  }

  window.pose = () => {
    for (const motion of document.getAnimations()) {
      if (motion.timeline !== document.timeline || motion.playState === 'finished') continue
      if (!begun.has(motion)) { begun.set(motion, now); motion.pause() }
      const at = now - begun.get(motion)
      if (at >= motion.effect.getComputedTiming().endTime) motion.finish()
      else motion.currentTime = at
    }
  }
}
