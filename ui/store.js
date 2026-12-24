const store = window.__TAURI__ ? diskStore(window.__TAURI__) : pageStore()

function diskStore({ core, event }) {
  let failed = () => {}
  return {
    menu: true,
    save(doc) {
      core.invoke('save', { revision: performance.timeOrigin + performance.now(), doc }).catch((reason) => failed(reason))
    },
    quit() { core.invoke('quit') },
    update: () => core.invoke('update'),
    async addImage(file) { return core.invoke('add_image', new Uint8Array(await file.arrayBuffer())) },
    savePdf: (note) => core.invoke('save_pdf', { note }),
    image: (name) => core.convertFileSrc(name, 'note'),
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
      event.listen('newer-version', (e) => app.newer(e.payload))
      const version = await core.invoke('newer_version')
      if (version) app.newer(version)
    },
  }
}

function pageStore() {
  const key = 'two-by-do-wireframe'
  return {
    menu: false,
    save(doc) { localStorage.setItem(key, JSON.stringify(doc)) },
    addImage: (file) => new Promise((done, fail) => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result)
      reader.onerror = fail
      reader.readAsDataURL(file)
    }),
    savePdf: async () => { throw 'only the installed app makes PDFs' },
    image: (source) => source,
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
