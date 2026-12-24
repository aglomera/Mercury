package com.mercury.remote.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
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
import com.mercury.remote.data.model.DeviceProfile
import com.mercury.remote.data.network.ConnectionState
import com.mercury.remote.ui.theme.MercuryDanger
import com.mercury.remote.ui.theme.MercuryMuted
import com.mercury.remote.ui.theme.MercuryOk
import com.mercury.remote.ui.theme.MercurySurfaceAlt

@Composable
fun DevicesScreen(
    devices: List<DeviceProfile>,
    selectedDevice: DeviceProfile?,
    connectionState: ConnectionState,
    connectionError: String?,
    onConnect: (DeviceProfile) -> Unit,
    onDisconnect: () -> Unit,
    onWake: (DeviceProfile) -> Unit,
    onSave: (DeviceProfile) -> Unit,
    onImportJson: (String) -> Boolean,
    onDelete: (String) -> Unit,
) {
    var showAddDialog by remember { mutableStateOf(false) }
    var showImportDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text("Meus Computadores", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Rede local ou túnel wss:// • Wake-on-LAN", style = MaterialTheme.typography.bodySmall, color = MercuryMuted)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedButton(onClick = { showImportDialog = true }) {
                    Text("Colar JSON")
                }
                Button(onClick = { showAddDialog = true }) {
                    Icon(Icons.Default.Add, contentDescription = null)
                }
            }
        }

        if (!connectionError.isNullOrBlank()) {
            Card(colors = CardDefaults.cardColors(containerColor = MercuryDanger.copy(alpha = 0.14f))) {
                Text(
                    text = connectionError,
                    color = MercuryDanger,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(12.dp),
                )
            }
        }

        if (devices.isEmpty()) {
            Card(colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Nenhum computador salvo", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Abra o Mercury Desktop no Debian, copie o JSON de pareamento e toque em \"Colar JSON\" ou adicione manualmente.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MercuryMuted,
                    )
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(devices, key = { it.id }) { device ->
                    val isCurrent = selectedDevice?.id == device.id && connectionState == ConnectionState.CONNECTED
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(device.deviceName, fontWeight = FontWeight.Bold)
                                    Text(
                                        text = "${if (device.useTls) "wss" else "ws"}://${device.host}:${device.port}/ws",
                                        style = MaterialTheme.typography.bodySmall,
                                        fontFamily = FontFamily.Monospace,
                                        color = if (isCurrent) MercuryOk else MercuryMuted,
                                    )
                                    if (device.mac.isNotBlank()) {
                                        Text(
                                            text = "MAC WoL: ${device.mac} (${device.broadcast}:${device.wolPort})",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MercuryMuted,
                                        )
                                    }
                                }
                                IconButton(onClick = { onDelete(device.id) }) {
                                    Icon(Icons.Default.Delete, contentDescription = "Remover", tint = MercuryMuted)
                                }
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (isCurrent) {
                                    OutlinedButton(onClick = onDisconnect, modifier = Modifier.weight(1f)) {
                                        Text("Desconectar")
                                    }
                                } else {
                                    Button(onClick = { onConnect(device) }, modifier = Modifier.weight(1f)) {
                                        Text("Conectar")
                                    }
                                }
                                OutlinedButton(onClick = { onWake(device) }, modifier = Modifier.weight(1f)) {
                                    Icon(Icons.Default.PowerSettingsNew, contentDescription = null)
                                    Spacer(Modifier.padding(2.dp))
                                    Text("Acordar PC")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showImportDialog) {
        var raw by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showImportDialog = false },
            title = { Text("Importar pareamento JSON") },
            text = {
                OutlinedTextField(
                    value = raw,
                    onValueChange = { raw = it },
                    label = { Text("Cole o JSON do Mercury Desktop") },
                    minLines = 5,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = { if (onImportJson(raw)) showImportDialog = false }) {
                    Text("Importar")
                }
            },
            dismissButton = {
                TextButton(onClick = { showImportDialog = false }) { Text("Cancelar") }
            },
        )
    }

    if (showAddDialog) {
        AddDeviceDialog(
            onDismiss = { showAddDialog = false },
            onSave = {
                onSave(it)
                showAddDialog = false
            },
        )
    }
}

@Composable
private fun AddDeviceDialog(
    onDismiss: () -> Unit,
    onSave: (DeviceProfile) -> Unit,
) {
    var name by remember { mutableStateOf("Meu Debian") }
    var host by remember { mutableStateOf("192.168.1.") }
    var port by remember { mutableStateOf("4545") }
    var token by remember { mutableStateOf("") }
    var mac by remember { mutableStateOf("") }
    var broadcast by remember { mutableStateOf("192.168.1.255") }
    var wolPort by remember { mutableStateOf("9") }
    var useTls by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Adicionar computador") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(name, { name = it }, label = { Text("Nome") }, singleLine = true)
                OutlinedTextField(host, { host = it }, label = { Text("IP LAN / Domínio do túnel") }, singleLine = true)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(port, { port = it }, label = { Text("Porta") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(wolPort, { wolPort = it }, label = { Text("WoL UDP") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(token, { token = it }, label = { Text("Token de pareamento") }, singleLine = true)
                OutlinedTextField(mac, { mac = it }, label = { Text("MAC (AA:BB:CC:DD:EE:FF)") }, singleLine = true)
                OutlinedTextField(broadcast, { broadcast = it }, label = { Text("IP Broadcast WoL") }, singleLine = true)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = useTls, onCheckedChange = { useTls = it })
                    Text("Usar TLS (wss:// para túnel)", style = MaterialTheme.typography.bodySmall)
                }
                Spacer(Modifier.height(2.dp))
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        DeviceProfile(
                            deviceName = name.trim().ifBlank { "Debian" },
                            host = host.trim(),
                            port = port.toIntOrNull() ?: 4545,
                            token = token.trim(),
                            mac = mac.trim(),
                            broadcast = broadcast.trim().ifBlank { "255.255.255.255" },
                            wolPort = wolPort.toIntOrNull() ?: 9,
                            useTls = useTls,
                        ),
                    )
                },
            ) { Text("Salvar") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
    )
}
