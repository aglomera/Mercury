package com.mercury.remote.data.model

import kotlinx.serialization.Serializable
import java.util.UUID

@Serializable
data class DeviceProfile(
    val id: String = UUID.randomUUID().toString(),
    val deviceName: String = "Meu Debian",
    val host: String = "",
    val port: Int = 4545,
    val token: String = "",
    val mac: String = "",
    val broadcast: String = "255.255.255.255",
    val wolPort: Int = 9,
    val useTls: Boolean = false,
) {
    fun webSocketUrl(): String {
        val scheme = if (useTls) "wss" else "ws"
        val cleanHost = host.trim()
        return "$scheme://$cleanHost:$port/ws"
    }
}
