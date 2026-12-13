package com.localread.app

import android.app.Application
import android.content.Context
import androidx.room.Room
import com.localread.app.data.ArticleStorage
import com.localread.app.data.LocalDatabase
import com.localread.app.data.LocalLibraryRepository
import com.localread.app.extractor.LocalArticleExtractor

/**
 * Local-only manual dependency container for LocalRead.
 * Wires the Room SQLite database, private file storage, and on-device HTML extractor.
 */
class AppContainer(context: Context) {
    private val appContext = context.applicationContext

    val database: LocalDatabase = Room.databaseBuilder(
        appContext,
        LocalDatabase::class.java,
        "localread.db",
    ).build()

    val storage = ArticleStorage(appContext.filesDir)
    val extractor = LocalArticleExtractor()

    val repository = LocalLibraryRepository(
        dao = database.libraryDao(),
        storage = storage,
        extractor = extractor,
    )
}

class LocalReadApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
