package com.localread.app.ui

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.localread.app.AppContainer
import com.localread.app.LocalReadApp
import com.localread.app.data.ArticleEntity
import com.localread.app.data.FolderEntity
import com.localread.app.data.LibraryCounts
import com.localread.app.data.NoteWithArticleTitle
import com.localread.app.data.ReaderPreferencesEntity
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as LocalReadApp).container
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    LocalReadRoot(container = container)
                }
            }
        }
    }
}

@Composable
fun LocalReadRoot(container: AppContainer) {
    val scope = rememberCoroutineScope()
    val repo = container.repository

    var section by remember { mutableStateOf("unread") } // unread | liked | archived | notes
    var activeFolderId by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var windowLimit by remember { mutableIntStateOf(60) }
    var selectedArticleId by remember { mutableStateOf<String?>(null) }
    var showAddDialog by remember { mutableStateOf(false) }
    var showFolderDialog by remember { mutableStateOf(false) }

    val counts by repo.observeCounts().collectAsState(initial = LibraryCounts(0, 0, 0, 0))
    val folders by repo.observeFolders().collectAsState(initial = emptyList())
    val preferences by repo.observePreferences().collectAsState(initial = ReaderPreferencesEntity())
    val notes by repo.observeNotes(100).collectAsState(initial = emptyList())
    val articles by repo.observeArticles(
        section = if (section == "notes") "all" else section,
        folderId = activeFolderId,
        search = search,
        limit = windowLimit,
    ).collectAsState(initial = emptyList())

    val selectedArticleFlow = remember(selectedArticleId) {
        if (selectedArticleId != null) repo.observeArticle(selectedArticleId!!) else flowOf(null)
    }
    val selectedArticle by selectedArticleFlow.collectAsState(initial = null)

    LaunchedEffect(Unit) {
        repo.seedWelcomeArticleIfEmpty()
    }

    if (showAddDialog) {
        AddLocalContentDialog(
            onDismiss = { showAddDialog = false },
            onSaveUrl = { url ->
                scope.launch {
                    repo.saveUrl(url).onSuccess { saved ->
                        selectedArticleId = saved.id
                    }
                    showAddDialog = false
                }
            },
            onSaveNote = { title, body ->
                scope.launch {
                    val saved = repo.saveLocalNote(title, body)
                    selectedArticleId = saved.id
                    showAddDialog = false
                }
            },
        )
    }

    if (showFolderDialog) {
        CreateFolderDialog(
            onDismiss = { showFolderDialog = false },
            onCreate = { name ->
                scope.launch {
                    runCatching { repo.createFolder(name) }
                    showFolderDialog = false
                }
            },
        )
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val isExpanded = maxWidth >= 840.dp

        if (isExpanded) {
            Row(modifier = Modifier.fillMaxSize()) {
                SectionsPane(
                    activeSection = section,
                    activeFolderId = activeFolderId,
                    counts = counts,
                    folders = folders,
                    onSelectSection = {
                        section = it
                        activeFolderId = null
                    },
                    onSelectFolder = { folderId ->
                        section = "all"
                        activeFolderId = folderId
                    },
                    onAddClick = { showAddDialog = true },
                    onNewFolderClick = { showFolderDialog = true },
                    modifier = Modifier.width(236.dp).fillMaxHeight(),
                )
                VerticalDivider()
                if (section == "notes") {
                    NotesListPane(
                        notes = notes,
                        onOpenArticle = { articleId -> selectedArticleId = articleId },
                        onDeleteNote = { id -> scope.launch { repo.deleteHighlight(id) } },
                        modifier = Modifier.width(360.dp).fillMaxHeight(),
                    )
                } else {
                    ArticleListPane(
                        articles = articles,
                        search = search,
                        onSearchChange = { search = it },
                        onSelectArticle = { selectedArticleId = it.id },
                        onLoadMore = { windowLimit += 60 },
                        onAddClick = { showAddDialog = true },
                        modifier = Modifier.width(360.dp).fillMaxHeight(),
                    )
                }
                VerticalDivider()
                ReaderPane(
                    article = selectedArticle,
                    preferences = preferences,
                    container = container,
                    onDeleted = { selectedArticleId = null },
                    onCycleTheme = {
                        val themes = listOf("light", "sepia", "dark", "black")
                        val next = themes[(themes.indexOf(preferences.theme) + 1) % themes.size]
                        scope.launch { repo.updatePreferences(preferences.copy(theme = next)) }
                    },
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
            }
        } else if (selectedArticle != null) {
            ReaderPane(
                article = selectedArticle,
                preferences = preferences,
                container = container,
                onBack = { selectedArticleId = null },
                onDeleted = { selectedArticleId = null },
                onCycleTheme = {
                    val themes = listOf("light", "sepia", "dark", "black")
                    val next = themes[(themes.indexOf(preferences.theme) + 1) % themes.size]
                    scope.launch { repo.updatePreferences(preferences.copy(theme = next)) }
                },
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            ArticleListPane(
                articles = articles,
                search = search,
                onSearchChange = { search = it },
                onSelectArticle = { selectedArticleId = it.id },
                onLoadMore = { windowLimit += 60 },
                onAddClick = { showAddDialog = true },
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
private fun SectionsPane(
    activeSection: String,
    activeFolderId: String?,
    counts: LibraryCounts,
    folders: List<FolderEntity>,
    onSelectSection: (String) -> Unit,
    onSelectFolder: (String) -> Unit,
    onAddClick: () -> Unit,
    onNewFolderClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("LocalRead", style = MaterialTheme.typography.titleMedium)
        Button(onClick = onAddClick, modifier = Modifier.fillMaxWidth()) {
            Text("Save URL or Note")
        }
        HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
        listOf(
            Triple("unread", "Reading List", counts.unread),
            Triple("liked", "Liked", counts.liked),
            Triple("archived", "Archive", counts.archived),
            Triple("notes", "Highlights", counts.highlights),
        ).forEach { (id, label, count) ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelectSection(id) }
                    .padding(vertical = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = label,
                    color = if (activeSection == id && activeFolderId == null) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurface
                    },
                )
                Text(count.toString(), style = MaterialTheme.typography.bodySmall)
            }
        }
        HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Folders", style = MaterialTheme.typography.labelMedium)
            Text(
                text = "+ New",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clickable { onNewFolderClick() },
            )
        }
        folders.forEach { folder ->
            Text(
                text = folder.name,
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelectFolder(folder.id) }
                    .padding(vertical = 6.dp),
                color = if (activeFolderId == folder.id) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurface
                },
            )
        }
    }
}

@Composable
private fun ArticleListPane(
    articles: List<ArticleEntity>,
    search: String,
    onSearchChange: (String) -> Unit,
    onSelectArticle: (ArticleEntity) -> Unit,
    onLoadMore: () -> Unit,
    onAddClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = search,
                onValueChange = onSearchChange,
                placeholder = { Text("Search LocalRead") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedButton(onClick = onAddClick) {
                Text("Add")
            }
        }
        LazyColumn(modifier = Modifier.weight(1f)) {
            items(articles, key = { it.id }) { article ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSelectArticle(article) }
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                ) {
                    Text(article.title, style = MaterialTheme.typography.titleSmall)
                    val meta = listOfNotNull(
                        article.domain,
                        "${article.readingTime} min",
                        if (article.status == "failed") "Failed" else null,
                    ).joinToString(" · ")
                    Text(meta, style = MaterialTheme.typography.bodySmall)
                }
                HorizontalDivider()
            }
            if (articles.size >= 60) {
                item {
                    Button(
                        onClick = onLoadMore,
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                    ) {
                        Text("Load more articles")
                    }
                }
            }
        }
    }
}

@Composable
private fun NotesListPane(
    notes: List<NoteWithArticleTitle>,
    onOpenArticle: (String) -> Unit,
    onDeleteNote: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyColumn(modifier = modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text("Saved Highlights", style = MaterialTheme.typography.titleMedium)
        }
        items(notes, key = { it.highlightId }) { note ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenArticle(note.articleId) },
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(note.articleTitle, style = MaterialTheme.typography.labelMedium)
                Text("\"${note.quoteExact}\"", style = MaterialTheme.typography.bodyMedium)
                note.comment?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                TextButton(onClick = { onDeleteNote(note.highlightId) }) {
                    Text("Delete highlight")
                }
                HorizontalDivider()
            }
        }
    }
}

@Composable
private fun ReaderPane(
    article: ArticleEntity?,
    preferences: ReaderPreferencesEntity,
    container: AppContainer,
    onDeleted: () -> Unit,
    onCycleTheme: () -> Unit,
    onBack: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val repo = container.repository
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    if (article == null) {
        Box(modifier = modifier.padding(24.dp)) {
            Text("Select an article or note to read offline.")
        }
        return
    }

    val html = remember(article.id, article.updatedAt) {
        repo.readArticleHtml(article.id) ?: "<p>No local article HTML found.</p>"
    }

    Column(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (onBack != null) {
                OutlinedButton(onClick = onBack) { Text("Back") }
            }
            OutlinedButton(onClick = { scope.launch { repo.toggleLike(article) } }) {
                Text(if (article.liked) "Liked" else "Like")
            }
            OutlinedButton(onClick = { scope.launch { repo.toggleArchive(article) } }) {
                Text(if (article.archived) "Unarchive" else "Archive")
            }
            OutlinedButton(onClick = {
                webViewRef?.evaluateJavascript("window.LocalReadAndroid && window.LocalReadAndroid.captureSelection();", null)
            }) {
                Text("Highlight")
            }
            OutlinedButton(onClick = onCycleTheme) {
                Text("Theme: ${preferences.theme}")
            }
            TextButton(onClick = {
                scope.launch {
                    repo.deleteArticle(article.id)
                    onDeleted()
                }
            }) {
                Text("Delete")
            }
        }
        HorizontalDivider()
        ReaderWebView(
            articleId = article.id,
            title = article.title,
            bodyHtml = html,
            preferences = preferences,
            storage = container.storage,
            onProgress = { fraction, position ->
                scope.launch { repo.updateProgress(article.id, fraction, position) }
            },
            onSelection = { payload ->
                scope.launch {
                    repo.addHighlight(
                        articleId = article.id,
                        quoteExact = payload.quote.exact,
                        quotePrefix = payload.quote.prefix,
                        quoteSuffix = payload.quote.suffix,
                        startOffset = payload.position.start,
                        endOffset = payload.position.end,
                    )
                }
            },
            onWebViewReady = { webViewRef = it },
            modifier = Modifier.weight(1f).fillMaxWidth(),
        )
    }
}

@Composable
private fun AddLocalContentDialog(
    onDismiss: () -> Unit,
    onSaveUrl: (String) -> Unit,
    onSaveNote: (String, String) -> Unit,
) {
    var mode by remember { mutableStateOf("url") }
    var url by remember { mutableStateOf("") }
    var noteTitle by remember { mutableStateOf("") }
    var noteBody by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (mode == "url") "Save Web Article Locally" else "New Offline Note") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { mode = "url" }) { Text("Web URL") }
                    TextButton(onClick = { mode = "note" }) { Text("Offline Note") }
                }
                if (mode == "url") {
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it },
                        label = { Text("https://...") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    OutlinedTextField(
                        value = noteTitle,
                        onValueChange = { noteTitle = it },
                        label = { Text("Title") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = noteBody,
                        onValueChange = { noteBody = it },
                        label = { Text("Note text") },
                        minLines = 4,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (mode == "url") onSaveUrl(url) else onSaveNote(noteTitle, noteBody)
                },
            ) {
                Text("Save Locally")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}

@Composable
private fun CreateFolderDialog(
    onDismiss: () -> Unit,
    onCreate: (String) -> Unit,
) {
    var name by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New Folder") },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Folder name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = {
            Button(
                onClick = { onCreate(name) },
                enabled = name.isNotBlank(),
            ) {
                Text("Create")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}
