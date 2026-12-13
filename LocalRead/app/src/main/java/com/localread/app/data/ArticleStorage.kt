package com.localread.app.data

import java.io.File

/**
 * Stores offline sanitized HTML bodies and archived images in app-private storage
 * so Room rows stay compact and WebViewAssetLoader can serve `/articles/<id>/images/`.
 */
class ArticleStorage(private val baseDir: File) {
    fun articlesRootDir(): File = File(baseDir, "articles").apply { mkdirs() }

    private fun safeId(articleId: String): String {
        require(articleId.matches(Regex("^[a-zA-Z0-9_-]+$"))) {
            "Invalid article id format"
        }
        return articleId
    }

    fun bodyFile(articleId: String): File {
        val dir = File(articlesRootDir(), safeId(articleId)).apply { mkdirs() }
        return File(dir, "body.html")
    }

    fun imagesDir(articleId: String): File {
        return File(File(articlesRootDir(), safeId(articleId)), "images").apply { mkdirs() }
    }

    fun writeBody(articleId: String, html: String) {
        bodyFile(articleId).writeText(html, Charsets.UTF_8)
    }

    fun readBody(articleId: String): String? {
        val file = bodyFile(articleId)
        return if (file.exists()) file.readText(Charsets.UTF_8) else null
    }

    fun deleteArticleFiles(articleId: String) {
        File(articlesRootDir(), safeId(articleId)).deleteRecursively()
    }
}
