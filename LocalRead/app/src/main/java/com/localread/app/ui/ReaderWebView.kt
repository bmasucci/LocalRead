package com.localread.app.ui

import android.annotation.SuppressLint
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import com.localread.app.data.ArticleStorage
import com.localread.app.data.ReaderPreferencesEntity
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class SelectionQuotePayload(
    val exact: String,
    val prefix: String = "",
    val suffix: String = "",
)

@Serializable
data class SelectionPositionPayload(
    val start: Int = 0,
    val end: Int = 0,
)

@Serializable
data class SelectionDescriptorPayload(
    val quote: SelectionQuotePayload,
    val position: SelectionPositionPayload,
)

class ReaderJsBridge(
    private val onProgress: (Double, Int) -> Unit,
    private val onSelection: (SelectionDescriptorPayload) -> Unit,
) {
    private val json = Json { ignoreUnknownKeys = true }

    @JavascriptInterface
    fun onProgressChanged(fraction: Double, position: Int) {
        onProgress(fraction, position)
    }

    @JavascriptInterface
    fun onSelectionCaptured(descriptorJson: String) {
        runCatching { json.decodeFromString<SelectionDescriptorPayload>(descriptorJson) }
            .onSuccess(onSelection)
    }
}

/**
 * Local-only WebView reader rendering archived HTML using bundled reader/reader.js
 * and reader/reader.css via WebViewAssetLoader.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun ReaderWebView(
    articleId: String,
    title: String,
    bodyHtml: String,
    preferences: ReaderPreferencesEntity,
    storage: ArticleStorage,
    onProgress: (Double, Int) -> Unit,
    onSelection: (SelectionDescriptorPayload) -> Unit,
    onWebViewReady: (WebView) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val safeTheme = preferences.theme.takeIf { it in setOf("light", "sepia", "dark", "black") } ?: "light"
    val safeFont = preferences.font.takeIf {
        it in setOf("literata", "georgia", "charter", "system", "helvetica", "atkinson")
    } ?: "literata"
    val safeFontSize = preferences.fontSize.coerceIn(1, 7)
    val safeWidth = preferences.width.coerceIn(1, 3)

    val renderKey = listOf(articleId, title, bodyHtml.hashCode(), safeTheme, safeFont, safeFontSize, safeWidth, preferences.justify).joinToString("|")

    AndroidView(
        modifier = modifier,
        factory = { context ->
            // Serve /articles/ from the articles root so switching articles resolves images dynamically
            val assetLoader = WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
                .addPathHandler(
                    "/articles/",
                    WebViewAssetLoader.InternalStoragePathHandler(
                        context,
                        storage.articlesRootDir(),
                    ),
                )
                .build()

            WebView(context).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = false
                settings.allowFileAccess = false
                addJavascriptInterface(
                    ReaderJsBridge(onProgress = onProgress, onSelection = onSelection),
                    "AndroidBridge",
                )
                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView,
                        request: WebResourceRequest,
                    ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)
                }
                onWebViewReady(this)
            }
        },
        update = { webView ->
            onWebViewReady(webView)
            if (webView.tag == renderKey) return@AndroidView
            webView.tag = renderKey

            val document = """
                <!doctype html>
                <html lang="en" data-theme="$safeTheme" data-font="$safeFont" data-font-size="$safeFontSize" data-width="$safeWidth" data-justify="${preferences.justify}">
                  <head>
                    <meta charset="utf-8" />
                    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                    <link rel="stylesheet" href="https://appassets.androidplatform.net/assets/reader/reader.css" />
                  </head>
                  <body>
                    <article id="localread-article">
                      <h1>${escapeHtml(title)}</h1>
                      $bodyHtml
                    </article>
                    <script src="https://appassets.androidplatform.net/assets/reader/reader.js"></script>
                    <script src="https://appassets.androidplatform.net/assets/bridge/bridge.js"></script>
                  </body>
                </html>
            """.trimIndent()

            webView.loadDataWithBaseURL(
                "https://appassets.androidplatform.net/articles/$articleId/",
                document,
                "text/html",
                "UTF-8",
                null,
            )
        },
    )
}

private fun escapeHtml(raw: String): String =
    raw.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
