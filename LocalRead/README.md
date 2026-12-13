# LocalRead for Android

An offline-first, 100% local read-it-later article archive, reader, and highlight vault for Android phones, tablets, and foldables. No account, no OAuth, no login screen, and no external server required.

Everything lives directly on your device in a local Room SQLite database (`localread.db`) and private app storage (`filesDir/articles/`).

## Build & Run

Requires JDK 17 or JDK 21 and the Android SDK (API 29+ runtime, compileSdk 35 / Android 15). Open this directory in Android Studio or run:

```sh
./gradlew :app:assembleDebug          # Build debug APK
./gradlew :app:installDebug           # Install on emulator or USB device
./gradlew :app:testDebugUnitTest      # Run local unit tests
./gradlew :app:assembleRelease        # Build minified release APK
```

To share a link directly into your local library from the command line:

```sh
adb shell am start -a android.intent.action.SEND -t text/plain \
  --es android.intent.extra.TEXT "https://example.com/post" \
  -n com.localread.app.debug/com.localread.app.share.ShareActivity
```

## Architecture

- `data/LocalDatabase.kt` — Room SQLite database (`localread.db`) with 6 tables: `articles`, `highlights`, `folders`, `tags`, `article_tags`, and `reader_preferences`.
- `data/ArticleStorage.kt` — Private file store for sanitized article HTML (`body.html`) and local images (`images/`).
- `data/LocalLibraryRepository.kt` — Single local source of truth for saving URLs, offline notes, highlights, folders, tags, reading progress, and preferences.
- `extractor/LocalArticleExtractor.kt` — On-device OkHttp + Jsoup article fetcher and HTML sanitizer.
- `ui/` — Opens directly into the adaptive Jetpack Compose library (840dp+ 3-pane layout: Sections/Folders, Article List, Offline WebView Reader).
- `share/ShareActivity.kt` — Android Share Sheet target saving links and text notes straight to local SQLite.
- `reader/` — Bundled `reader.js` and `reader.css` served locally via `WebViewAssetLoader` on `https://appassets.androidplatform.net`.
