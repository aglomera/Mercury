package com.mercury.remote

import com.mercury.remote.data.model.DeviceProfile
import com.mercury.remote.data.model.FailoverEvent
import com.mercury.remote.data.model.PairingPayload
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class ProtocolModelsTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun buildsLanAndTunneledWebSocketUrls() {
        val lan = DeviceProfile(host = "192.168.1.42", port = 4545, useTls = false)
        assertEquals("ws://192.168.1.42:4545/ws", lan.webSocketUrl())

        val tunnel = DeviceProfile(host = "mercury.example.com", port = 443, useTls = true)
        assertEquals("wss://mercury.example.com:443/ws", tunnel.webSocketUrl())
    }

    @Test
    fun decodesPairingPayloadAndFailoverEvent() {
        val pairingRaw = """
            {
              "deviceName": "Debian-Lab",
              "host": "192.168.0.15",
              "port": 4545,
              "token": "abc123",
              "mac": "AA:BB:CC:DD:EE:FF",
              "broadcast": "192.168.0.255",
              "wolPort": 9,
              "useTls": false
            }
        """.trimIndent()
        val pairing = json.decodeFromString(PairingPayload.serializer(), pairingRaw).toDeviceProfile()
        assertEquals("Debian-Lab", pairing.deviceName)
        assertEquals("AA:BB:CC:DD:EE:FF", pairing.mac)
        assertEquals("192.168.0.255", pairing.broadcast)

        val failoverRaw = """
            {
              "taskId": "task-1",
              "fromProviderId": "preset-gemini",
              "fromName": "Google Gemini",
              "fromModel": "gemini-2.5-flash",
              "toProviderId": "preset-openrouter",
              "toName": "OpenRouter",
              "toModel": "anthropic/claude-sonnet-4",
              "reason": "HTTP 429",
              "statusCode": 429,
              "timestamp": "2026-12-24T05:30:00Z"
            }
        """.trimIndent()
        val ev = json.decodeFromString(FailoverEvent.serializer(), failoverRaw)
        assertEquals("OpenRouter", ev.toName)
        assertEquals(429, ev.statusCode)
    }
}
