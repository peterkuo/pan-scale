# Pan Scale

True-scale translucent baking pan and pizza area overlay converter for iPhone, iPad, Android phones and tablets, and desktop browsers.

**Live site:** [https://peterkuo.github.io/pan-scale/](https://peterkuo.github.io/pan-scale/)

**Directory:** [TaiOne Web Apps](https://peterkuo.github.io/webApps/)

## Features

- **True-scale tracing overlay:** Original and target pans (round, square, or rectangular) share the exact same pixel-per-centimeter drafting scale. Drag the rim or corner handle directly to resize.
- **Multiple pans comparison:** Adjust pan count (`×1` to `×6`) to compare area honestly—for example, two 9″ pizzas equal **1.13×** the area of one 12″ pizza.
- **Optional height (volume) mode:** Toggle pan height comparison when depths differ.
- **Synchronized recipe scaler:** Edit ingredients and gram weights inline to see scaled amounts update live with smart rounding (`0.1 g` under 20 g, whole grams at 20 g+).
- **Private shareable links:** Copy a link containing only pan dimensions, shapes, counts, and height mode. Your ingredient list is never added to the URL.
- **18 languages, offline ready:** Zero external CDNs, zero uploads, and a standalone single-file offline HTML export (`Ctrl+S` / `⌘S` or **? → Download offline HTML**).

## Status

Currently published as `v001 · Beta` (working prototype ready for everyday use; further mobile hardware polish planned).

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/pan-scale/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, user input, and recipes. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy. Use **? → Check for updates and install** in the installed app to upgrade it. Both modes work offline with their last complete cached copy.

For iPhone and iPad, use Safari’s Share menu → **Add to Home Screen**. For Android phones and tablets, open Chrome’s menu → **Install** or **Add to Home screen**. Launch once online to cache the app.

## Version history

Open Help (`?`) and expand **Version history** while online to open or download older releases once published. `v001` is the initial release, so the archive index starts empty (`[]`).

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Open [the local preview](http://127.0.0.1:4173/). Publish via the sibling `webapp-kit` tooling after authorization: `node ../webapp-kit/tools/publish-app.mjs pan-scale --publish --queue`.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md) · [Rights](docs/RIGHTS.md)
