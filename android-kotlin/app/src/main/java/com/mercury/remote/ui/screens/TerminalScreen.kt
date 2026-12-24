package com.mercury.remote.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.ui.unit.dp
import com.mercury.remote.ui.theme.MercuryBg
import com.mercury.remote.ui.theme.MercuryOk

@Composable
fun TerminalScreen(
    output: String,
    running: Boolean,
    onExec: (String) -> Unit,
    onClear: () -> Unit,
) {
    var command by remember { mutableStateOf("") }
    val scroll = rememberScrollState()
    val presets = listOf("ls -la", "df -h", "free -h", "ip addr", "ps aux | head -n 15", "uptime")

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(presets) { cmd ->
                OutlinedButton(onClick = { onExec(cmd) }) { Text(cmd) }
            }
            item {
                OutlinedButton(onClick = onClear) { Text("Limpar") }
            }
        }

        Card(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            colors = CardDefaults.cardColors(containerColor = MercuryBg),
        ) {
            Text(
                text = output,
                fontFamily = FontFamily.Monospace,
                color = MercuryOk,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(scroll)
                    .padding(12.dp),
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = command,
                onValueChange = { command = it },
                label = { Text("Comando bash no Debian") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            Button(
                enabled = !running && command.isNotBlank(),
                onClick = {
                    onExec(command)
                    command = ""
                },
            ) {
                Text(if (running) "..." else "Rodar")
            }
        }
    }
}
