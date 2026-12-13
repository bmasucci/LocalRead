# Reader Fonts

Place the font binaries (`Literata`, `Geist`, and `Instrument Serif` `.woff2` / `.ttf` files) from the monorepo's `vendor/fonts/` folder here.

The standalone Gradle task `copyReaderAssets` in `app/build.gradle.kts` bundles everything in this directory into `assets/fonts/` inside the APK so `reader/reader.css` renders offline via `WebViewAssetLoader`.
