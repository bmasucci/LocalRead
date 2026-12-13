package com.localread.app.data

import com.localread.app.extractor.LocalArticleExtractor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import org.jsoup.nodes.Entities
import java.time.Instant
import java.util.UUID

/**
 * Single local source of truth for LocalRead combining Room SQLite,
 * private ArticleStorage, and on-device HTML extraction.
 */
class LocalLibraryRepository(
    private val dao: LibraryDao,
    private val storage: ArticleStorage,
    private val extractor: LocalArticleExtractor,
) {
    fun observeArticles(
        section: String,
        folderId: String?,
        search: String,
        limit: Int,
    ): Flow<List<ArticleEntity>> = dao.observeWindow(section, folderId, search, limit)

    fun observeArticle(articleId: String): Flow<ArticleEntity?> = dao.observeArticle(articleId)

    fun observeCounts(): Flow<LibraryCounts> = dao.observeLibraryCounts()

    fun observeFolders(): Flow<List<FolderEntity>> = dao.observeFolders()

    fun observeTags(): Flow<List<TagEntity>> = dao.observeTags()

    fun observeNotes(limit: Int = 100): Flow<List<NoteWithArticleTitle>> = dao.observeNotes(limit)

    fun observeHighlights(articleId: String): Flow<List<HighlightEntity>> =
        dao.observeHighlightsForArticle(articleId)

    fun observePreferences(): Flow<ReaderPreferencesEntity> =
        dao.observePreferences().map { it ?: ReaderPreferencesEntity() }

    suspend fun updatePreferences(prefs: ReaderPreferencesEntity) = withContext(Dispatchers.IO) {
        dao.savePreferences(prefs.copy(id = 1))
    }

    suspend fun saveUrl(rawUrl: String, fallbackTitle: String? = null): Result<ArticleEntity> =
        withContext(Dispatchers.IO) {
            runCatching {
                val cleanUrl = extractor.normalizeUrl(rawUrl)
                val existing = dao.findByUrl(cleanUrl)
                if (existing != null && existing.status == "ready") {
                    return@runCatching existing
                }

                val now = Instant.now().toString()
                val id = existing?.id ?: UUID.randomUUID().toString()

                val pending = ArticleEntity(
                    id = id,
                    url = cleanUrl,
                    title = fallbackTitle?.takeIf { it.isNotBlank() } ?: cleanUrl,
                    status = "pending",
                    savedAt = existing?.savedAt ?: now,
                    updatedAt = now,
                )
                dao.upsertArticle(pending)

                try {
                    val extracted = extractor.fetchAndExtract(cleanUrl)
                    storage.writeBody(id, extracted.sanitizedHtml)
                    val ready = pending.copy(
                        title = extracted.title,
                        author = extracted.author,
                        siteName = extracted.siteName,
                        domain = extracted.domain,
                        excerpt = extracted.excerpt,
                        wordCount = extracted.wordCount,
                        readingTime = extracted.readingTimeMinutes,
                        status = "ready",
                        errorMessage = null,
                        updatedAt = Instant.now().toString(),
                    )
                    dao.upsertArticle(ready)
                    ready
                } catch (err: Exception) {
                    val failed = pending.copy(
                        status = "failed",
                        errorMessage = err.message ?: "Could not fetch page locally",
                        updatedAt = Instant.now().toString(),
                    )
                    dao.upsertArticle(failed)
                    failed
                }
            }
        }

    /**
     * Creates a 100% offline local note with properly HTML-escaped paragraphs.
     */
    suspend fun saveLocalNote(title: String, plainTextBody: String): ArticleEntity =
        withContext(Dispatchers.IO) {
            val now = Instant.now().toString()
            val id = UUID.randomUUID().toString()
            val paragraphs = plainTextBody
                .trim()
                .split(Regex("\\n\\s*\\n"))
                .filter { it.isNotBlank() }
                .joinToString("\n") { p ->
                    "<p>${Entities.escape(p.trim())}</p>"
                }
                .ifBlank { "<p></p>" }

            val words = plainTextBody.trim().split(Regex("\\s+")).filter { it.isNotBlank() }.size
            val entity = ArticleEntity(
                id = id,
                url = "local://note/$id",
                title = title.trim().ifBlank { "Untitled Note" },
                siteName = "LocalRead",
                domain = "local",
                excerpt = plainTextBody.trim().take(220),
                wordCount = words,
                readingTime = maxOf(1, (words + 224) / 225),
                status = "ready",
                savedAt = now,
                updatedAt = now,
            )
            storage.writeBody(id, paragraphs)
            dao.upsertArticle(entity)
            entity
        }

    fun readArticleHtml(articleId: String): String? = storage.readBody(articleId)

    suspend fun toggleLike(article: ArticleEntity) = withContext(Dispatchers.IO) {
        dao.setLiked(article.id, !article.liked, Instant.now().toString())
    }

    suspend fun toggleArchive(article: ArticleEntity) = withContext(Dispatchers.IO) {
        dao.setArchived(article.id, !article.archived, Instant.now().toString())
    }

    suspend fun moveToFolder(articleId: String, folderId: String?) = withContext(Dispatchers.IO) {
        dao.setFolder(articleId, folderId, Instant.now().toString())
    }

    suspend fun updateProgress(articleId: String, fraction: Double, position: Int) =
        withContext(Dispatchers.IO) {
            dao.updateProgress(
                id = articleId,
                fraction = fraction.coerceIn(0.0, 1.0),
                position = position.coerceAtLeast(0),
                updatedAt = Instant.now().toString(),
            )
        }

    suspend fun deleteArticle(articleId: String) = withContext(Dispatchers.IO) {
        dao.deleteArticle(articleId)
        storage.deleteArticleFiles(articleId)
    }

    suspend fun addHighlight(
        articleId: String,
        quoteExact: String,
        quotePrefix: String,
        quoteSuffix: String,
        startOffset: Int,
        endOffset: Int,
        color: String = "yellow",
        comment: String? = null,
    ): HighlightEntity = withContext(Dispatchers.IO) {
        val now = Instant.now().toString()
        val highlight = HighlightEntity(
            id = UUID.randomUUID().toString(),
            articleId = articleId,
            quoteExact = quoteExact,
            quotePrefix = quotePrefix,
            quoteSuffix = quoteSuffix,
            startOffset = startOffset,
            endOffset = endOffset,
            color = color,
            comment = comment?.takeIf { it.isNotBlank() },
            createdAt = now,
            updatedAt = now,
        )
        dao.upsertHighlight(highlight)
        highlight
    }

    suspend fun deleteHighlight(highlightId: String) = withContext(Dispatchers.IO) {
        dao.deleteHighlight(highlightId)
    }

    suspend fun createFolder(name: String): FolderEntity = withContext(Dispatchers.IO) {
        val cleaned = name.trim()
        require(cleaned.isNotBlank()) { "Folder name cannot be blank" }
        val folder = FolderEntity(
            id = UUID.randomUUID().toString(),
            name = cleaned,
            position = 0,
            createdAt = Instant.now().toString(),
        )
        dao.upsertFolder(folder)
        folder
    }

    suspend fun addTag(articleId: String, rawTagName: String) = withContext(Dispatchers.IO) {
        val cleaned = rawTagName.trim().removePrefix("#").trim()
        if (cleaned.isBlank()) return@withContext
        val normalized = cleaned.lowercase()
        val existing = dao.findTagByNormalizedName(normalized)
        val tagId = if (existing != null) {
            existing.id
        } else {
            val newTag = TagEntity(
                id = UUID.randomUUID().toString(),
                name = cleaned,
                normalizedName = normalized,
                createdAt = Instant.now().toString(),
            )
            dao.upsertTag(newTag)
            newTag.id
        }
        dao.attachTag(ArticleTagCrossRef(articleId = articleId, tagId = tagId))
    }

    suspend fun seedWelcomeArticleIfEmpty() = withContext(Dispatchers.IO) {
        if (dao.articleCount() > 0) return@withContext

        val now = Instant.now().toString()
        val id = "welcome-localread-guide"
        val html = """
            <p>Welcome to <strong>LocalRead</strong>. Every article, highlight, folder, tag, and reading preference in this app is stored directly on your Android device in a local Room SQLite database.</p>
            <p>There is no sign-in screen, no OAuth token, and no external backend. When you save a web link from the in-app button or the Android Share Sheet, LocalRead fetches and cleans the page on-device and stores readable HTML privately in your library.</p>
            <p>Select any passage and tap Highlight to save a local quote, switch reading themes in the toolbar, or create offline notes whenever you have no network connection.</p>
        """.trimIndent()

        storage.writeBody(id, html)
        dao.upsertArticle(
            ArticleEntity(
                id = id,
                url = "local://guide/welcome",
                title = "Welcome to LocalRead",
                author = "LocalRead",
                siteName = "On-Device Library",
                domain = "local",
                excerpt = "Every article, highlight, folder, tag, and reading preference is stored directly on your Android device in SQLite.",
                wordCount = 98,
                readingTime = 1,
                status = "ready",
                savedAt = now,
                updatedAt = now,
            )
        )
        dao.savePreferences(ReaderPreferencesEntity())
    }
}
