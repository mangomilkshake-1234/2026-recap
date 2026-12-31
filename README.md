# 2026 Recap

Turn your photos into a vertical recap video. It looks like a phone's share sheet: your photos flick past on the beat, and the people in them pop out of their cards.

**[Open the editor](https://mangomilkshake-1234.github.io/2026-recap/)**

It's free, with no sign-up. It's just me trying to be creative. If you make something with it, I'd love to see it: [@femmyycaliso](https://www.instagram.com/femmyycaliso/) on Instagram.

## How to use it

1. **Add your photos.** Use JPEG or PNG, up to 50 on a computer or 30 on a phone. If the photos have dates, the months fill in and the photos sort themselves.
2. **Wait for the cutouts.** People are cut out automatically. You can remove a cutout or add your own transparent PNG.
3. **Add a song.** The tempo is found for you. Use music you have the right to post.
4. **Change the look.** Pick dark or light, and a colour or photo for the background. Type a place for each photo if you like.
5. **Export.** You get a 1080 × 1920 MP4 with sound.

## Your photos stay with you

Photos, songs and videos are never uploaded. All the work happens in your browser, and your project is saved there so you can come back to it. **Start over** deletes it.

The first time you add photos, your browser downloads the cutout tool (about 35 MB) from jsDelivr and Hugging Face. They can see that your browser asked for it, but never your photos.

## Good to know

- Works best in an up-to-date Chrome on a computer. Safari needs a recent version to export.
- Chrome can't open HEIC photos. On a Mac, export them from Photos as JPEG.
- Keep the page open while it exports.

## Run it yourself

There is nothing to build. Serve the folder and open it:

```bash
python3 -m http.server 8000
```

Then go to http://localhost:8000.

| File | What it does |
|---|---|
| `index.html`, `editor.css`, `editor.js` | The editor |
| `renderer.js` | Draws any moment of the video |
| `tiles.js`, `placeholders.js` | Number tiles and sample pictures |
| `beat.js` | Finds a song's tempo and first beat |
| `cutout-worker.js` | Cuts people out of photos |
| `export.js` | Makes the MP4 |
| `store.js` | Saves your project in your browser |

## Credits

- Cutouts: [MODNet](https://github.com/ZHKKKe/MODNet) ([this version](https://huggingface.co/Xenova/modnet)), run with [Transformers.js](https://github.com/huggingface/transformers.js). Both Apache 2.0.
- Font: [Gabarito](https://fonts.google.com/specimen/Gabarito), SIL Open Font License ([`fonts/OFL.txt`](fonts/OFL.txt)).

An independent project, not affiliated with or endorsed by Apple.

## Licence

[MIT](LICENSE), so you can use it, change it and share it. The photo in `brand/` is of me and isn't included: please replace it, and the Instagram links, if you publish your own version.
