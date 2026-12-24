package com.mercury.remote.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mercury.remote.data.model.AgentTaskSnapshot
import com.mercury.remote.data.model.FailoverEvent
import com.mercury.remote.data.model.PermissionRequest
import com.mercury.remote.ui.components.PermissionCard
import com.mercury.remote.ui.theme.MercuryAccent
import com.mercury.remote.ui.theme.MercuryDanger
import com.mercury.remote.ui.theme.MercuryMuted
import com.mercury.remote.ui.theme.MercuryOk
import com.mercury.remote.ui.theme.MercurySurfaceAlt
import com.mercury.remote.ui.theme.MercuryWarn

@Composable
fun AgentScreen(
    activeTask: AgentTaskSnapshot?,
    pendingPermissions: List<PermissionRequest>,
    lastFailover: FailoverEvent?,
    onStartTask: (prompt: String, mode: String, includeScreenshot: Boolean) -> Unit,
    onStopTask: () -> Unit,
    onSetTaskMode: (String) -> Unit,
    onRespondPermission: (requestId: String, decision: String, reason: String) -> Unit,
) {
    var prompt by remember { mutableStateOf("") }
    var selectedMode by remember { mutableStateOf("always_ask") }
    var includeScreenshot by remember { mutableStateOf(false) }

    val running = activeTask?.status == "running" || activeTask?.status == "waiting_permission"

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items(pendingPermissions, key = { it.id }) { req ->
            PermissionCard(
                request = req,
                onAllowOnce = { onRespondPermission(req.id, "allow_once", "") },
                onAllowTask = { onRespondPermission(req.id, "allow_task", "") },
                onDeny = { reason -> onRespondPermission(req.id, "deny", reason) },
            )
        }

        if (lastFailover != null) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MercuryAccent.copy(alpha = 0.14f))) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = "Failover: ${lastFailover.fromName} → ${lastFailover.toName}",
                            color = MercuryAccent,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = "${lastFailover.reason} Continuando com ${lastFailover.toModel}.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = prompt,
                        onValueChange = { prompt = it },
                        label = { Text("Peça uma tarefa para o Mercury") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = selectedMode == "always_ask",
                            onClick = { selectedMode = "always_ask" },
                            label = { Text("Sempre perguntar") },
                        )
                        FilterChip(
                            selected = selectedMode == "full_autonomy",
                            onClick = { selectedMode = "full_autonomy" },
                            label = { Text("Liberdade total") },
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = includeScreenshot, onCheckedChange = { includeScreenshot = it })
                            Text("Anexar tela", style = MaterialTheme.typography.bodySmall)
                        }
                        if (running) {
                            OutlinedButton(onClick = onStopTask) {
                                Text("Parar tudo", color = MercuryDanger)
                            }
                        } else {
                            Button(
                                enabled = prompt.isNotBlank(),
                                onClick = {
                                    onStartTask(prompt, selectedMode, includeScreenshot)
                                    prompt = ""
                                },
                            ) {
                                Text("Executar")
                            }
                        }
                    }
                }
            }
        }

        if (activeTask != null) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Status: ${activeTask.status} ${activeTask.activeProviderName?.let { "• $it" } ?: ""}",
                        style = MaterialTheme.typography.labelLarge,
                        color = MercuryOk,
                    )
                    if (running) {
                        val nextMode = if (activeTask.mode == "full_autonomy") "always_ask" else "full_autonomy"
                        OutlinedButton(onClick = { onSetTaskMode(nextMode) }) {
                            Text(if (activeTask.mode == "full_autonomy") "Voltar a perguntar" else "Liberar tarefa")
                        }
                    }
                }
            }

            items(activeTask.steps, key = { it.id }) { step ->
                val accent = when (step.type) {
                    "failover" -> MercuryAccent
                    "permission" -> MercuryWarn
                    "error" -> MercuryDanger
                    "assistant_message" -> MercuryOk
                    else -> MercuryMuted
                }
                Card(colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(step.title, color = accent, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                        if (!step.detail.isNullOrBlank()) {
                            Text(
                                text = step.detail,
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = if (step.type == "tool_call" || step.type == "tool_result") FontFamily.Monospace else FontFamily.Default,
                                color = MercuryMuted,
                            )
                        }
                    }
                }
            }
        }
    }
}
