package com.localread.app

import com.localread.app.extractor.LocalArticleExtractor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalExtractorTest {
    private val extractor = LocalArticleExtractor()

    @Test
    fun stripsTrackingParametersAndFragmentsOnNormalize() {
        val cleaned = extractor.normalizeUrl(
            "https://example.com/essay?utm_source=newsletter&ref=home&id=7#section-2"
        )
        assertEquals("https://example.com/essay?id=7", cleaned)
    }

    @Test
    fun extractsArticleMetadataAndStripsScriptsLocally() {
        val html = """
            <html>
              <head>
                <title>Fallback Title</title>
                <meta property="og:title" content="Self-Reliance" />
                <meta name="author" content="Ralph Waldo Emerson" />
              </head>
              <body>
                <nav>Site Navigation</nav>
                <article>
                  <h1>Self-Reliance</h1>
                  <p>To believe your own thought, to believe that what is true for you in your private heart is true for all men.</p>
                  <script>alert('xss')</script>
                </article>
              </body>
            </html>
        """.trimIndent()

        val result = extractor.extractFromHtml("https://example.com/self-reliance", html)
        assertEquals("Self-Reliance", result.title)
        assertEquals("Ralph Waldo Emerson", result.author)
        assertEquals("example.com", result.domain)
        assertFalse(result.sanitizedHtml.contains("<script"))
        assertTrue(result.sanitizedHtml.contains("To believe your own thought"))
        assertTrue(result.wordCount >= 20)
    }
}
