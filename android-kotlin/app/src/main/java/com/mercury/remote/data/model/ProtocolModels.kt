package com.mercury.remote.data.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

@Serializable
data class LlmProviderPublic(
    val id: String = "",
    val name: String = "",
    val preset: String = "custom",
    val kind: String = "openai-compatible",
    val baseUrl: String = "",
    val model: String = "",
    val enabled: Boolean = true,
    val priority: Int = 0,
    val timeoutMs: Long = 60_000,
    val maxTokens: Int? = 4096,
    val hasApiKey: Boolean = false,
    val apiKeyMasked: String = "",
    val cooldownUntil: Long? = null,
    val lastError: String? = null,
)

@Serializable
data class LlmProviderInput(
    val id: String? = null,
    val name: String,
    val preset: String = "custom",
    val kind: String = "openai-compatible",
    val baseUrl: String,
    val model: String,
    val apiKey: String? = null,
    val enabled: Boolean = true,
    val timeoutMs: Long = 60_000,
    val maxTokens: Int = 4096,
)

@Serializable
data class WindowInfo(
    val id: String = "",
    val title: String = "",
    val desktop: String = "0",
    val pid: Int? = null,
    val wmClass: String? = null,
)

@Serializable
data class ScreenFrame(
    val mimeType: String = "image/jpeg",
    val width: Int = 0,
    val height: Int = 0,
    val base64: String = "",
    val capturedAt: String = "",
)

@Serializable
data class PermissionRequest(
    val id: String = "",
    val taskId: String = "",
    val toolName: String = "",
    val summary: String = "",
    val args: JsonObject = JsonObject(emptyMap()),
    val risk: String = "medium",
    val createdAt: String = "",
)

@Serializable
data class FailoverEvent(
    val taskId: String = "",
    val fromProviderId: String = "",
    val fromName: String = "",
    val fromModel: String = "",
    val toProviderId: String = "",
    val toName: String = "",
    val toModel: String = "",
    val reason: String = "",
    val statusCode: Int? = null,
    val timestamp: String = "",
)

@Serializable
data class AgentStep(
    val id: String = "",
    val type: String = "",
    val title: String = "",
    val detail: String? = null,
    val providerName: String? = null,
    val model: String? = null,
    val timestamp: String = "",
)

@Serializable
data class AgentTaskSnapshot(
    val id: String = "",
    val prompt: String = "",
    val status: String = "idle",
    val mode: String = "always_ask",
    val activeProviderId: String? = null,
    val activeProviderName: String? = null,
    val activeModel: String? = null,
    val failovers: List<FailoverEvent> = emptyList(),
    val steps: List<AgentStep> = emptyList(),
    val startedAt: String = "",
    val finishedAt: String? = null,
    val finalAnswer: String? = null,
    val error: String? = null,
)

@Serializable
data class TerminalExecResult(
    val command: String = "",
    val cwd: String = "",
    val stdout: String = "",
    val stderr: String = "",
    val exitCode: Int? = null,
    val timedOut: Boolean = false,
)

@Serializable
data class SystemStatus(
    val deviceName: String = "Mercury Host",
    val version: String = "0.1.0",
    val bindHost: String = "0.0.0.0",
    val port: Int = 4545,
    val wolPort: Int = 9,
    val defaultMode: String = "always_ask",
    val connectedClients: Int = 0,
    val activeTask: AgentTaskSnapshot? = null,
    val pendingPermissions: List<PermissionRequest> = emptyList(),
    val providers: List<LlmProviderPublic> = emptyList(),
    val streamingScreen: Boolean = false,
)

@Serializable
data class RpcEnvelope(
    val type: String = "",
    val replyTo: String? = null,
    val ok: Boolean = false,
    val event: String? = null,
    val timestamp: String? = null,
    val data: JsonElement? = null,
    val error: String? = null,
)

@Serializable
data class PairingPayload(
    val deviceName: String = "Meu Debian",
    val host: String = "",
    val port: Int = 4545,
    val token: String = "",
    val mac: String = "",
    val broadcast: String = "255.255.255.255",
    val wolPort: Int = 9,
    val useTls: Boolean = false,
) {
    fun toDeviceProfile(): DeviceProfile = DeviceProfile(
        deviceName = deviceName,
        host = host,
        port = port,
        token = token,
        mac = mac,
        broadcast = broadcast,
        wolPort = wolPort,
        useTls = useTls,
    )
}
