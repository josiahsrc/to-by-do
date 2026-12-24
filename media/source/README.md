# The README video

`stage.html` loads the real `ui/` in a frame and `stage.js` adds the words, arrows, cursor and falling tasks. `render.mjs` steps the app and the stage through a controlled clock, saves each frame, and writes `../to-by-do.mp4` and `../to-by-do.gif`.

From the top of the repo, with Node and ffmpeg installed:

```sh
npm install --prefix /tmp/to-by-do-video playwright-core gifsicle
npx --prefix /tmp/to-by-do-video playwright-core install chromium-headless-shell
node media/source/render.mjs /tmp/to-by-do-video
```

It takes a few minutes and uses the Mac system font, so run it on a Mac. To check a few moments without encoding, add times in seconds:

```sh
node media/source/render.mjs /tmp/to-by-do-video 0,5.4,9.7
```

The lettering is [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), under the SIL Open Font License in `OFL.txt`.
