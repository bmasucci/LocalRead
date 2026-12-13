package com.localread.app.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(
    tableName = "folders",
    indices = [Index(value = ["name"], unique = true)],
)
data class FolderEntity(
    @PrimaryKey val id: String,
    val name: String,
    val position: Int,
    val createdAt: String,
)

@Entity(
    tableName = "articles",
    foreignKeys = [
        ForeignKey(
            entity = FolderEntity::class,
            parentColumns = ["id"],
            childColumns = ["folderId"],
            onDelete = ForeignKey.SET_NULL,
        ),
    ],
    indices = [
        Index(value = ["archived", "liked", "savedAt"]),
        Index(value = ["folderId"]),
        Index(value = ["url"], unique = true),
    ],
)
data class ArticleEntity(
    @PrimaryKey val id: String,
    val url: String,
    val title: String,
    val author: String? = null,
    val siteName: String? = null,
    val domain: String? = null,
    val excerpt: String? = null,
    val wordCount: Int = 0,
    val readingTime: Int = 1,
    val status: String = "ready", // pending | ready | failed
    val errorMessage: String? = null,
    val liked: Boolean = false,
    val archived: Boolean = false,
    val folderId: String? = null,
    val progressFraction: Double = 0.0,
    val progressPosition: Int = 0,
    val savedAt: String,
    val updatedAt: String,
)

@Entity(
    tableName = "highlights",
    foreignKeys = [
        ForeignKey(
            entity = ArticleEntity::class,
            parentColumns = ["id"],
            childColumns = ["articleId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index(value = ["articleId"])],
)
data class HighlightEntity(
    @PrimaryKey val id: String,
    val articleId: String,
    val quoteExact: String,
    val quotePrefix: String = "",
    val quoteSuffix: String = "",
    val startOffset: Int = 0,
    val endOffset: Int = 0,
    val color: String = "yellow", // yellow | green | blue | pink | purple
    val comment: String? = null,
    val createdAt: String,
    val updatedAt: String,
)

@Entity(
    tableName = "tags",
    indices = [Index(value = ["normalizedName"], unique = true)],
)
data class TagEntity(
    @PrimaryKey val id: String,
    val name: String,
    val normalizedName: String,
    val createdAt: String,
)

@Entity(
    tableName = "article_tags",
    primaryKeys = ["articleId", "tagId"],
    foreignKeys = [
        ForeignKey(
            entity = ArticleEntity::class,
            parentColumns = ["id"],
            childColumns = ["articleId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = TagEntity::class,
            parentColumns = ["id"],
            childColumns = ["tagId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index(value = ["tagId"])],
)
data class ArticleTagCrossRef(
    val articleId: String,
    val tagId: String,
)

@Entity(tableName = "reader_preferences")
data class ReaderPreferencesEntity(
    @PrimaryKey val id: Int = 1,
    val theme: String = "light", // light | sepia | dark | black
    val autoDark: Boolean = true,
    val condensed: Boolean = false,
    val thumbnails: Boolean = true,
    val font: String = "literata", // literata | georgia | charter | system | helvetica | atkinson
    val fontSize: Int = 4, // 1..7
    val width: Int = 2, // 1..3
    val justify: Boolean = false,
)

data class LibraryCounts(
    val unread: Int,
    val liked: Int,
    val archived: Int,
    val highlights: Int,
)

data class NoteWithArticleTitle(
    val highlightId: String,
    val articleId: String,
    val articleTitle: String,
    val quoteExact: String,
    val comment: String?,
    val color: String,
    val updatedAt: String,
)

@Dao
interface LibraryDao {
    @Query(
        """
        SELECT * FROM articles
        WHERE (:section = 'all'
               OR (:section = 'unread' AND archived = 0)
               OR (:section = 'liked' AND liked = 1)
               OR (:section = 'archived' AND archived = 1))
          AND (:folderId IS NULL OR folderId = :folderId)
          AND (:search = ''
               OR title LIKE '%' || :search || '%'
               OR author LIKE '%' || :search || '%'
               OR domain LIKE '%' || :search || '%'
               OR excerpt LIKE '%' || :search || '%')
        ORDER BY savedAt DESC
        LIMIT :limit
        """
    )
    fun observeWindow(
        section: String,
        folderId: String?,
        search: String,
        limit: Int,
    ): Flow<List<ArticleEntity>>

    @Query("SELECT * FROM articles WHERE id = :id LIMIT 1")
    fun observeArticle(id: String): Flow<ArticleEntity?>

    @Query(
        """
        SELECT
            COALESCE(SUM(CASE WHEN archived = 0 THEN 1 ELSE 0 END), 0) AS unread,
            COALESCE(SUM(CASE WHEN liked = 1 THEN 1 ELSE 0 END), 0) AS liked,
            COALESCE(SUM(CASE WHEN archived = 1 THEN 1 ELSE 0 END), 0) AS archived,
            (SELECT COUNT(*) FROM highlights) AS highlights
        FROM articles
        """
    )
    fun observeLibraryCounts(): Flow<LibraryCounts>

    @Query("SELECT COUNT(*) FROM articles")
    suspend fun articleCount(): Int

    @Query("SELECT * FROM articles WHERE url = :url LIMIT 1")
    suspend fun findByUrl(url: String): ArticleEntity?

    @Query("SELECT * FROM articles WHERE id = :id LIMIT 1")
    suspend fun getArticle(id: String): ArticleEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertArticle(article: ArticleEntity)

    @Query("UPDATE articles SET liked = :liked, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setLiked(id: String, liked: Boolean, updatedAt: String)

    @Query("UPDATE articles SET archived = :archived, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setArchived(id: String, archived: Boolean, updatedAt: String)

    @Query("UPDATE articles SET folderId = :folderId, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setFolder(id: String, folderId: String?, updatedAt: String)

    @Query(
        """
        UPDATE articles
        SET progressFraction = :fraction, progressPosition = :position, updatedAt = :updatedAt
        WHERE id = :id
        """
    )
    suspend fun updateProgress(id: String, fraction: Double, position: Int, updatedAt: String)

    @Query("DELETE FROM articles WHERE id = :id")
    suspend fun deleteArticle(id: String)

    @Query("SELECT * FROM highlights WHERE articleId = :articleId ORDER BY startOffset ASC, createdAt ASC")
    fun observeHighlightsForArticle(articleId: String): Flow<List<HighlightEntity>>

    @Query(
        """
        SELECT
            h.id AS highlightId,
            h.articleId AS articleId,
            a.title AS articleTitle,
            h.quoteExact AS quoteExact,
            h.comment AS comment,
            h.color AS color,
            h.updatedAt AS updatedAt
        FROM highlights h
        INNER JOIN articles a ON a.id = h.articleId
        ORDER BY h.updatedAt DESC
        LIMIT :limit
        """
    )
    fun observeNotes(limit: Int): Flow<List<NoteWithArticleTitle>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertHighlight(highlight: HighlightEntity)

    @Query("UPDATE highlights SET color = :color, comment = :comment, updatedAt = :updatedAt WHERE id = :id")
    suspend fun updateHighlight(id: String, color: String, comment: String?, updatedAt: String)

    @Query("DELETE FROM highlights WHERE id = :id")
    suspend fun deleteHighlight(id: String)

    @Query("SELECT * FROM folders ORDER BY position ASC, name ASC")
    fun observeFolders(): Flow<List<FolderEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFolder(folder: FolderEntity)

    @Query("DELETE FROM folders WHERE id = :id")
    suspend fun deleteFolder(id: String)

    @Query("SELECT * FROM tags ORDER BY name ASC")
    fun observeTags(): Flow<List<TagEntity>>

    @Query("SELECT * FROM tags WHERE normalizedName = :normalized LIMIT 1")
    suspend fun findTagByNormalizedName(normalized: String): TagEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTag(tag: TagEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun attachTag(crossRef: ArticleTagCrossRef)

    @Query("DELETE FROM article_tags WHERE articleId = :articleId AND tagId = :tagId")
    suspend fun detachTag(articleId: String, tagId: String)

    @Query("SELECT * FROM reader_preferences WHERE id = 1")
    fun observePreferences(): Flow<ReaderPreferencesEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun savePreferences(prefs: ReaderPreferencesEntity)
}

@Database(
    entities = [
        FolderEntity::class,
        ArticleEntity::class,
        HighlightEntity::class,
        TagEntity::class,
        ArticleTagCrossRef::class,
        ReaderPreferencesEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class LocalDatabase : RoomDatabase() {
    abstract fun libraryDao(): LibraryDao
}
