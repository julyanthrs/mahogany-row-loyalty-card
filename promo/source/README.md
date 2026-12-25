# The promo video

`mahogany-row-promo.mp4` in the folder above is made by the files here. The players, court and logo come from `art/scene.js`,
so they always match the app. The app screens in `shots` are pictures of the demo, with made-up customers and numbers.

To change it (needs Microsoft Edge and ffmpeg):

1. In the `art` folder, run `npm install --no-save three playwright-core`.
2. Edit a scene. The words on screen are the `words('…')` lines in `s1.js` to `s5.js`.
3. Look at single moments: `node still.cjs 2,8.5,24 12 .5 look` makes `out/look.png`.
4. Make the sound: `node sound.cjs`. Render the picture: `node render.cjs 0 48 60 16 1 out/film.mp4 15`.
5. Join them: `ffmpeg -i out/film.mp4 -i out/sound.wav -c:v copy -c:a aac -b:a 256k -t 48 ../mahogany-row-promo.mp4`

`letters.json` holds the headline letters. `node glyphs.cjs` remakes it, and also needs `potrace` installed in the `art` folder.
