package com.localread.app.extractor

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.jsoup.Jsoup
import org.jsoup.nodes.Document
import org.jsoup.safety.Safelist
import java.io.IOException
import java.util.concurrent.TimeUnit

data class ExtractedArticle(
    val normalizedUrl: String,
    val title: String,
    val author: String?,
    val siteName: String?,
    val domain: String,
    val excerpt: String?,
    val sanitizedHtml: String,
    val wordCount: Int,
    val readingTimeMinutes: Int,
)

/**
 * On-device article fetcher and HTML sanitizer running directly inside LocalRead
 * without needing any external backend service.
 */
class LocalArticleExtractor {
    private val client = OkHttpClient.Builder()
        .followRedirects(true)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val articleSafelist: Safelist = Safelist.relaxed()
        .addTags("article", "section", "figure", "figcaption", "mark", "hr", "pre", "code", "span")
        .addAttributes("span", "data-formula")
        .addAttributes("a", "href", "title")
        .addAttributes("img", "src", "alt", "title")
        .addProtocols("a", "href", "http", "https")
        .addProtocols("img", "src", "http", "https")

    fun normalizeUrl(rawUrl: String): String {
        val parsed = rawUrl.trim().toHttpUrlOrNull()
            ?: throw IllegalArgumentException("URL must start with http:// or https://")
        val trackingParams = setOf("fbclid", "gclid", "mc_cid", "mc_eid", "ref")
        val builder = parsed.newBuilder().fragment(null)
        for (name in parsed.queryParameterNames) {
            if (name.startsWith("utm_") || name in trackingParams) {
                builder.removeAllQueryParameters(name)
            }
        }
        return builder.build().toString()
    }

    suspend fun fetchAndExtract(rawUrl: String): ExtractedArticle = withContext(Dispatchers.IO) {
        val cleanUrl = normalizeUrl(rawUrl)
        val request = Request.Builder()
            .url(cleanUrl)
            .header("User-Agent", "Mozilla/5.0 (Android 15; Mobile) LocalRead/1.0")
            .get()
            .build()

        val rawHtml = client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException("Server returned HTTP ${response.code}")
            }
            response.body?.string() ?: throw IOException("Empty response body")
        }

        extractFromHtml(cleanUrl, rawHtml)
    }

    fun extractFromHtml(sourceUrl: String, rawHtml: String): ExtractedArticle {
        val parsedUrl = sourceUrl.toHttpUrlOrNull()
        val domain = parsedUrl?.host ?: "local"
        val doc = Jsoup.parse(rawHtml, sourceUrl)

        doc.select("script, style, nav, footer, aside, form, noscript, iframe, svg").remove()

        val title = doc.selectFirst("meta[property=og:title]")?.attr("content")?.takeIf { it.isNotBlank() }
            ?: doc.selectFirst("h1")?.text()?.takeIf { it.isNotBlank() }
            ?: doc.title().ifBlank { sourceUrl }

        val author = doc.selectFirst("meta[name=author]")?.attr("content")?.takeIf { it.isNotBlank() }
            ?: doc.selectFirst("[rel=author]")?.text()?.takeIf { it.isNotBlank() }

        val siteName = doc.selectFirst("meta[property=og:site_name]")?.attr("content")?.takeIf { it.isNotBlank() }
            ?: domain

        val mainContainer = pickMainContentElement(doc)
        val rawBodyHtml = mainContainer.html()
        val sanitizedHtml = Jsoup.clean(rawBodyHtml, sourceUrl, articleSafelist)
        val plainText = Jsoup.parse(sanitizedHtml).text().trim()
        val words = plainText.split(Regex("\\s+")).filter { it.isNotBlank() }
        val wordCount = words.size
        val readingTime = maxOf(1, (wordCount + 224) / 225)
        val excerpt = plainText.take(240).ifBlank { null }

        return ExtractedArticle(
            normalizedUrl = sourceUrl,
            title = title,
            author = author,
            siteName = siteName,
            domain = domain,
            excerpt = excerpt,
            sanitizedHtml = sanitizedHtml.ifBlank { "<p>No readable text found.</p>" },
            wordCount = wordCount,
            readingTimeMinutes = readingTime,
        )
    }

    private fun pickMainContentElement(doc: Document) =
        doc.selectFirst("article")
            ?: doc.selectFirst("main")
            ?: doc.selectFirst("[role=main]")
            ?: doc.body()
}
