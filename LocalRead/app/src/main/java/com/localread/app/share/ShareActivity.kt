package com.localread.app.share

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.localread.app.LocalReadApp

/**
 * LocalRead Android Share Sheet target.
 * Saves shared URLs directly into Room SQLite and extracts article HTML on-device.
 */
class ShareActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val sharedText = intent?.takeIf { it.action == Intent.ACTION_SEND }
            ?.getStringExtra(Intent.EXTRA_TEXT)
            .orEmpty()
        val subject = intent?.getStringExtra(Intent.EXTRA_SUBJECT)
        val extractedUrl = Regex("https?://\\S+").find(sharedText)?.value
        val repository = (application as LocalReadApp).container.repository

        setContent {
            var status by remember { mutableStateOf("Saving to LocalRead…") }

            LaunchedEffect(extractedUrl) {
                if (extractedUrl == null) {
                    if (sharedText.isNotBlank()) {
                        repository.saveLocalNote(subject ?: "Shared Note", sharedText)
                        status = "Saved as local offline note"
                    } else {
                        status = "Nothing to save."
                    }
                    return@LaunchedEffect
                }

                val result = repository.saveUrl(extractedUrl, fallbackTitle = subject)
                val saved = result.getOrNull()
                status = when {
                    saved == null -> "Invalid URL"
                    saved.status == "ready" -> "Saved & extracted locally"
                    else -> "Saved locally (extraction failed — retry later)"
                }
            }

            MaterialTheme {
                Surface(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(status, style = MaterialTheme.typography.titleMedium)
                        (extractedUrl ?: sharedText.take(120)).takeIf { it.isNotBlank() }?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall)
                        }
                        Button(onClick = { finish() }) {
                            Text("Done")
                        }
                    }
                }
            }
        }
    }
}
