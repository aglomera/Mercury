package com.mercury.remote.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.StopCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mercury.remote.data.network.ConnectionState
import com.mercury.remote.ui.theme.MercuryAccent
import com.mercury.remote.ui.theme.MercuryDanger
import com.mercury.remote.ui.theme.MercuryMuted
import com.mercury.remote.ui.theme.MercuryOk
import com.mercury.remote.ui.theme.MercurySurface
import com.mercury.remote.ui.theme.MercuryWarn

@Composable
fun StatusHeader(
    deviceName: String,
    connectionState: ConnectionState,
    activeModelLabel: String?,
    agentRunning: Boolean,
    onEmergencyStop: () -> Unit,
) {
    val dotColor = when (connectionState) {
        ConnectionState.CONNECTED -> MercuryOk
        ConnectionState.CONNECTING -> MercuryWarn
        ConnectionState.ERROR -> MercuryDanger
        ConnectionState.DISCONNECTED -> MercuryMuted
    }
    val statusText = when (connectionState) {
        ConnectionState.CONNECTED -> "Online"
        ConnectionState.CONNECTING -> "Conectando..."
        ConnectionState.ERROR -> "Erro"
        ConnectionState.DISCONNECTED -> "Offline"
    }

    Surface(color = MercurySurface) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(dotColor),
                )
                Text(
                    text = "Mercury • $deviceName",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = activeModelLabel ?: statusText,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (activeModelLabel != null) MercuryAccent else dotColor,
                )
                if (agentRunning) {
                    IconButton(onClick = onEmergencyStop) {
                        Icon(
                            imageVector = Icons.Default.StopCircle,
                            contentDescription = "Parar agente",
                            tint = MercuryDanger,
                        )
                    }
                }
            }
        }
    }
}
