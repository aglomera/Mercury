package com.mercury.remote.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mercury.remote.data.model.PermissionRequest
import com.mercury.remote.ui.theme.MercuryDanger
import com.mercury.remote.ui.theme.MercuryMuted
import com.mercury.remote.ui.theme.MercurySurfaceAlt
import com.mercury.remote.ui.theme.MercuryWarn

@Composable
fun PermissionCard(
    request: PermissionRequest,
    onAllowOnce: () -> Unit,
    onAllowTask: () -> Unit,
    onDeny: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var denyReason by remember(request.id) { mutableStateOf("") }

    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MercuryWarn.copy(alpha = 0.1f)),
        border = BorderStroke(1.dp, MercuryWarn.copy(alpha = 0.7f)),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Permissão solicitada",
                    style = MaterialTheme.typography.titleSmall,
                    color = MercuryWarn,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = "Risco: ${request.risk.uppercase()}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MercuryWarn,
                )
            }

            Text(
                text = request.summary,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
            )

            Card(
                colors = CardDefaults.cardColors(containerColor = MercurySurfaceAlt),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = request.args.toString(),
                    fontFamily = FontFamily.Monospace,
                    style = MaterialTheme.typography.bodySmall,
                    color = MercuryMuted,
                    modifier = Modifier.padding(10.dp),
                )
            }

            OutlinedTextField(
                value = denyReason,
                onValueChange = { denyReason = it },
                label = { Text("Motivo se negar (opcional)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Button(
                    onClick = onAllowOnce,
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Permitir 1x")
                }
                OutlinedButton(
                    onClick = onAllowTask,
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Liberar tarefa")
                }
            }

            OutlinedButton(
                onClick = { onDeny(denyReason) },
                colors = ButtonDefaults.outlinedButtonColors(contentColor = MercuryDanger),
                border = BorderStroke(1.dp, MercuryDanger.copy(alpha = 0.6f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Negar ação")
            }
        }
    }
}
