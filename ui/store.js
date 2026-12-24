const store = window.__TAURI__ ? diskStore(window.__TAURI__) : pageStore()

function diskStore({ core, event }) {
  let failed = () => {}
  return {
    menu: true,
    save(doc) {
      core.invoke('save', { revision: performance.timeOrigin + performance.now(), doc }).catch((reason) => failed(reason))
    },
    quit() { core.invoke('quit') },
    async connect(app) {
      failed = app.failed
      event.listen('command', (e) => app.command(e.payload))
      event.listen('save-failed', (e) => app.failed(e.payload))
      try {
        app.start(await core.invoke('load'))
      } catch (reason) {
        app.start(null)
        app.failed(reason)
      }
      core.invoke('ready')
    },
  }
}

function pageStore() {
  const key = 'two-by-do-wireframe'
  return {
    menu: false,
    save(doc) { localStorage.setItem(key, JSON.stringify(doc)) },
    connect(app) {
      addEventListener('message', ({ data }) => {
        if (data.theme) document.documentElement.dataset.theme = data.theme
        if (data.doc) {
          const kept = !data.reset && localStorage.getItem(key)
          app.start(kept ? JSON.parse(kept) : data.doc)
        }
      })
      app.start(JSON.parse(localStorage.getItem(key)))
      if (parent !== window) parent.postMessage('ready', '*')
    },
  }
}
