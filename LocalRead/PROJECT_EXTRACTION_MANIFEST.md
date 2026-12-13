# LocalRead — Standalone Local-Only Android Project

This directory (`android-project/`) is a complete, build-ready standalone Android project renamed to **LocalRead** (`com.localread.app`).

## Build Toolchain (Stable, Verified)

- **Gradle Wrapper**: 8.11.1 (`gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.properties`, and bundled `gradle/wrapper/gradle-wrapper.jar`)
- **Android Gradle Plugin**: 8.7.3
- **Kotlin / KSP**: 2.1.0 / `2.1.0-1.0.29`
- **SDK Targets**: `minSdk = 29` (Android 10), `compileSdk = 35` / `targetSdk = 35` (Android 15), Java 17 target (compatible with JDK 17 & JDK 21)
- **Decoupled Reader Assets**: `copyReaderAssets` in `app/build.gradle.kts` bundles local `reader/reader.js`, `reader/reader.css`, and `vendor/fonts/` via `assets.srcDir(generatedReaderAssetsDir)`

## Package Structure (`com.localread.app`)

- `LocalReadApp.kt` — Application & manual `AppContainer` wired to `localread.db`
- `data/LocalDatabase.kt` — Room SQLite database with 6 tables (`articles`, `highlights`, `folders`, `tags`, `article_tags`, `reader_preferences`)
- `data/ArticleStorage.kt` — Private file store for offline HTML and cached images
- `data/LocalLibraryRepository.kt` — Local source of truth + Welcome Guide seeding
- `extractor/LocalArticleExtractor.kt` — On-device OkHttp + Jsoup article fetcher & HTML sanitizer
- `ui/MainActivity.kt` & `ui/ReaderWebView.kt` — Zero-login adaptive 840dp 3-pane Compose UI + offline WebView reader
- `share/ShareActivity.kt` — Android Share Sheet target saving links and notes directly to SQLite
- `test/.../LocalExtractorTest.kt` — JUnit tests for URL normalization & HTML sanitization
