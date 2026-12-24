package com.mercury.remote.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mercury.remote.data.model.LlmProviderInput
import com.mercury.remote.data.model.LlmProviderPublic
import com.mercury.remote.ui.theme.MercuryDanger
import com.mercury.remote.ui.theme.MercuryMuted
import com.mercury.remote.ui.theme.MercuryOk
import com.mercury.remote.ui.theme.MercurySurfaceAlt
import com.mercury.remote.ui.theme.MercuryWarn

@Composable
fun LlmSettingsScreen(
    providers: List<LlmProviderPublic>,
    onUpsert: (LlmProviderInput) -> Unit,
    onDelete: (String) -> Unit,
    onMove: (Int, Int) -> Unit,
    onTest: (String) -> Unit,
) {
    var editing by remember { mutableStateOf<LlmProviderPublic?>(null) }
    var showDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Fila de LLMs (Failover)", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Gemini, OpenRouter, NVIDIA Build ou qualquer API custom.", style = MaterialTheme.typography.bodySmall, color = MercuryMuted)
            }
            Button(onClick = {
                editing = null
                showDialog = true
            }) {
                Icon(Icons.Default.Add, contentDescription = null)
            }
        }

        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            itemsIndexed(providers, key = { _, p -> p.id }) { index, provider ->
                val ready = provider.enabled && (provider.hasApiKey || provider.baseUrl.contains("127.0.0.1") || provider.baseUrl.contains("localhost"))
                Card(colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("#${index + 1} ${provider.name}", fontWeight = FontWeight.Bold)
                                Text(
                                    text = "${provider.model} • ${provider.kind}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = if (ready) MercuryOk else MercuryWarn,
                                )
                                Text(
                                    text = if (provider.hasApiKey) "Chave: ${provider.apiKeyMasked}" else "Sem chave salva",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MercuryMuted,
                                )
                            }
                            Row {
                                IconButton(enabled = index > 0, onClick = { onMove(index, -1) }) {
                                    Icon(Icons.Default.ArrowUpward, contentDescription = "Subir")
                                }
                                IconButton(enabled = index < providers.lastIndex, onClick = { onMove(index, 1) }) {
                                    Icon(Icons.Default.ArrowDownward, contentDescription = "Descer")
                                }
                            }
                        }
                        if (!provider.lastError.isNullOrBlank()) {
                            Text("Último erro: ${provider.lastError}", color = MercuryDanger, style = MaterialTheme.typography.labelSmall)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { onTest(provider.id) }) { Text("Testar") }
                            OutlinedButton(onClick = {
                                editing = provider
                                showDialog = true
                            }) { Text("Editar") }
                            IconButton(onClick = { onDelete(provider.id) }) {
                                Icon(Icons.Default.Delete, contentDescription = "Excluir", tint = MercuryMuted)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDialog) {
        ProviderEditorDialog(
            initial = editing,
            onDismiss = { showDialog = false },
            onSave = {
                onUpsert(it)
                showDialog = false
            },
        )
    }
}

@Composable
private fun ProviderEditorDialog(
    initial: LlmProviderPublic?,
    onDismiss: () -> Unit,
    onSave: (LlmProviderInput) -> Unit,
) {
    var preset by remember { mutableStateOf(initial?.preset ?: "openrouter") }
    var name by remember { mutableStateOf(initial?.name ?: "OpenRouter") }
    var kind by remember { mutableStateOf(initial?.kind ?: "openai-compatible") }
    var baseUrl by remember { mutableStateOf(initial?.baseUrl ?: "https://openrouter.ai/api/v1") }
    var model by remember { mutableStateOf(initial?.model ?: "google/gemini-2.5-flash") }
    var apiKey by remember { mutableStateOf("") }
    var enabled by remember { mutableStateOf(initial?.enabled ?: true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Nova API de LLM" else "Editar ${initial.name}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    FilterChip(selected = preset == "gemini", onClick = {
                        preset = "gemini"; name = "Google Gemini"; kind = "gemini"
                        baseUrl = "https://generativelanguage.googleapis.com/v1beta"; model = "gemini-2.5-flash"
                    }, label = { Text("Gemini") })
                    FilterChip(selected = preset == "openrouter", onClick = {
                        preset = "openrouter"; name = "OpenRouter"; kind = "openai-compatible"
                        baseUrl = "https://openrouter.ai/api/v1"; model = "google/gemini-2.5-flash"
                    }, label = { Text("OpenRouter") })
                    FilterChip(selected = preset == "nvidia", onClick = {
                        preset = "nvidia"; name = "NVIDIA Build"; kind = "openai-compatible"
                        baseUrl = "https://integrate.api.nvidia.com/v1"; model = "meta/llama-3.3-70b-instruct"
                    }, label = { Text("NVIDIA") })
                }
                OutlinedTextField(name, { name = it }, label = { Text("Nome") }, singleLine = true)
                OutlinedTextField(baseUrl, { baseUrl = it }, label = { Text("Base URL / Endereço") }, singleLine = true)
                OutlinedTextField(model, { model = it }, label = { Text("Modelo") }, singleLine = true)
                OutlinedTextField(
                    apiKey,
                    { apiKey = it },
                    label = { Text(if (initial == null) "API Key" else "API Key (vazio mantém atual)") },
                    singleLine = true,
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = enabled, onCheckedChange = { enabled = it })
                    Text("Habilitado na fila de failover", style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                onSave(
                    LlmProviderInput(
                        id = initial?.id,
                        name = name.trim(),
                        preset = preset,
                        kind = kind,
                        baseUrl = baseUrl.trim(),
                        model = model.trim(),
                        apiKey = apiKey.trim().ifBlank { null },
                        enabled = enabled,
                    ),
                )
            }) { Text("Salvar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}
