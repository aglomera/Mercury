package com.mercury.remote.ui.screens

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.mercury.remote.data.model.WindowInfo
import com.mercury.remote.ui.theme.MercuryBg
import com.mercury.remote.ui.theme.MercuryMuted
import com.mercury.remote.ui.theme.MercurySurfaceAlt

@Composable
fun RemoteControlScreen(
    bitmap: Bitmap?,
    streaming: Boolean,
    windows: List<WindowInfo>,
    onCapture: () -> Unit,
    onToggleStream: () -> Unit,
    onClickNormalized: (Float, Float, String, Int) -> Unit,
    onScroll: (Int) -> Unit,
    onTypeText: (String) -> Unit,
    onPressHotkey: (List<String>) -> Unit,
    onRefreshWindows: () -> Unit,
    onFocusWindow: (String) -> Unit,
    onCloseWindow: (String) -> Unit,
    onLaunchApp: (String) -> Unit,
) {
    var rightClickMode by remember { mutableStateOf(false) }
    var textInput by remember { mutableStateOf("") }
    var appCommand by remember { mutableStateOf("") }
    var viewSize by remember { mutableStateOf(IntSize(1, 1)) }

    val quickKeys = listOf(
        "Esc" to listOf("Escape"),
        "Tab" to listOf("Tab"),
        "Enter" to listOf("Return"),
        "Super" to listOf("Super"),
        "Ctrl+C" to listOf("ctrl", "c"),
        "Ctrl+V" to listOf("ctrl", "v"),
        "Alt+Tab" to listOf("alt", "Tab"),
        "Terminal" to listOf("ctrl", "alt", "t"),
    )

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Button(onClick = onToggleStream, modifier = Modifier.weight(1f)) {
                    Text(if (streaming) "Pausar tela" else "Tela ao vivo")
                }
                OutlinedButton(onClick = onCapture) {
                    Icon(Icons.Default.Refresh, contentDescription = "Capturar")
                }
                FilterChip(
                    selected = rightClickMode,
                    onClick = { rightClickMode = !rightClickMode },
                    label = { Text(if (rightClickMode) "Botão Dir." else "Botão Esq.") },
                )
            }
        }

        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .background(MercuryBg)
                    .onSizeChanged { viewSize = it }
                    .pointerInput(rightClickMode, viewSize) {
                        detectTapGestures(
                            onTap = { offset ->
                                val nx = (offset.x / viewSize.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                val ny = (offset.y / viewSize.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                                onClickNormalized(nx, ny, if (rightClickMode) "right" else "left", 1)
                            },
                            onDoubleTap = { offset ->
                                val nx = (offset.x / viewSize.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                val ny = (offset.y / viewSize.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                                onClickNormalized(nx, ny, "left", 2)
                            },
                            onLongPress = { offset ->
                                val nx = (offset.x / viewSize.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                val ny = (offset.y / viewSize.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                                onClickNormalized(nx, ny, "right", 1)
                            },
                        )
                    },
                contentAlignment = Alignment.Center,
            ) {
                if (bitmap != null) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = "Tela do computador",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Text(
                        "Toque em 'Tela ao vivo' ou atualizar para ver o desktop Debian.",
                        color = MercuryMuted,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { onScroll(-4) }, modifier = Modifier.weight(1f)) { Text("Rolar ↑") }
                OutlinedButton(onClick = { onScroll(4) }, modifier = Modifier.weight(1f)) { Text("Rolar ↓") }
            }
        }

        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(quickKeys) { (label, combo) ->
                    OutlinedButton(onClick = { onPressHotkey(combo) }) {
                        Text(label)
                    }
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = textInput,
                    onValueChange = { textInput = it },
                    label = { Text("Digitar texto no PC") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                Button(onClick = {
                    onTypeText(textInput)
                    textInput = ""
                }) { Text("Enviar") }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Apps & Janelas Abertas", fontWeight = FontWeight.Bold)
                        IconButton(onClick = onRefreshWindows) {
                            Icon(Icons.Default.Refresh, contentDescription = "Atualizar janelas")
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = appCommand,
                            onValueChange = { appCommand = it },
                            label = { Text("Abrir app (ex.: firefox, code)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        Button(onClick = {
                            onLaunchApp(appCommand)
                            appCommand = ""
                        }) { Text("Abrir") }
                    }

                    if (windows.isEmpty()) {
                        Text("Nenhuma janela listada (verifique wmctrl/xdotool no Debian).", color = MercuryMuted, style = MaterialTheme.typography.bodySmall)
                    } else {
                        windows.forEach { win ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                TextButtonOrLabel(
                                    title = win.title,
                                    onClick = { onFocusWindow(win.id) },
                                    modifier = Modifier.weight(1f),
                                )
                                IconButton(onClick = { onCloseWindow(win.id) }) {
                                    Icon(Icons.Default.Close, contentDescription = "Fechar janela", tint = MercuryMuted)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TextButtonOrLabel(title: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    androidx.compose.material3.TextButton(onClick = onClick, modifier = modifier) {
        Text(text = title, maxLines = 1, modifier = Modifier.fillMaxWidth())
    }
}
