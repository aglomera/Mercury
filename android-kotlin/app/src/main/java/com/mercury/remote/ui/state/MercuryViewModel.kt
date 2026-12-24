package com.mercury.remote.ui.state

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mercury.remote.data.model.AgentTaskSnapshot
import com.mercury.remote.data.model.DeviceProfile
import com.mercury.remote.data.model.FailoverEvent
import com.mercury.remote.data.model.LlmProviderInput
import com.mercury.remote.data.model.LlmProviderPublic
import com.mercury.remote.data.model.PairingPayload
import com.mercury.remote.data.model.PermissionRequest
import com.mercury.remote.data.model.ScreenFrame
import com.mercury.remote.data.model.SystemStatus
import com.mercury.remote.data.model.TerminalExecResult
import com.mercury.remote.data.model.WindowInfo
import com.mercury.remote.data.network.ConnectionState
import com.mercury.remote.data.network.MercurySocketClient
import com.mercury.remote.data.storage.DevicePreferences
import com.mercury.remote.data.wol.WakeOnLanSender
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

data class MercuryUiState(
    val devices: List<DeviceProfile> = emptyList(),
    val selectedDevice: DeviceProfile? = null,
    val connectionState: ConnectionState = ConnectionState.DISCONNECTED,
    val connectionError: String? = null,
    val hostStatus: SystemStatus? = null,
    val screenBitmap: Bitmap? = null,
    val screenWidth: Int = 0,
    val screenHeight: Int = 0,
    val streamingScreen: Boolean = false,
    val windows: List<WindowInfo> = emptyList(),
    val terminalOutput: String = "Pronto para comandos no Debian.\n",
    val terminalRunning: Boolean = false,
    val activeTask: AgentTaskSnapshot? = null,
    val pendingPermissions: List<PermissionRequest> = emptyList(),
    val lastFailover: FailoverEvent? = null,
    val providers: List<LlmProviderPublic> = emptyList(),
    val snackMessage: String? = null,
)

class MercuryViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = DevicePreferences(application)
    private val socket = MercurySocketClient()
    private val json = socket.json

    private val _uiState = MutableStateFlow(MercuryUiState())
    val uiState: StateFlow<MercuryUiState> = _uiState.asStateFlow()

    init {
        observePreferences()
        observeSocket()
    }

    private fun observePreferences() {
        viewModelScope.launch {
            prefs.devicesFlow.collect { list ->
                _uiState.update { current ->
                    val selected = list.firstOrNull { it.id == current.selectedDevice?.id } ?: list.firstOrNull()
                    current.copy(devices = list, selectedDevice = selected)
                }
            }
        }
        viewModelScope.launch {
            prefs.selectedDeviceIdFlow.collect { selectedId ->
                if (!selectedId.isNullOrBlank()) {
                    _uiState.update { current ->
                        current.copy(selectedDevice = current.devices.firstOrNull { it.id == selectedId } ?: current.selectedDevice)
                    }
                }
            }
        }
    }

    private fun observeSocket() {
        viewModelScope.launch {
            socket.connectionState.collect { state ->
                _uiState.update { it.copy(connectionState = state) }
            }
        }
        viewModelScope.launch {
            socket.lastError.collect { err ->
                _uiState.update { it.copy(connectionError = err) }
            }
        }
        viewModelScope.launch {
            socket.events.collect { envelope ->
                val dataObj = envelope.data?.let { runCatching { it.jsonObject }.getOrNull() }
                when (envelope.event) {
                    "auth.ready" -> {
                        val statusEl = dataObj?.get("status")
                        if (statusEl != null) {
                            val status = runCatching { json.decodeFromJsonElement<SystemStatus>(statusEl) }.getOrNull()
                            if (status != null) {
                                _uiState.update {
                                    it.copy(
                                        hostStatus = status,
                                        activeTask = status.activeTask,
                                        pendingPermissions = status.pendingPermissions,
                                        providers = status.providers,
                                        streamingScreen = status.streamingScreen,
                                    )
                                }
                            }
                        }
                        refreshWindows()
                        captureScreenOnce()
                    }

                    "screen.frame" -> {
                        val frame = envelope.data?.let {
                            runCatching { json.decodeFromJsonElement<ScreenFrame>(it) }.getOrNull()
                        } ?: return@collect
                        val bitmap = decodeBase64Bitmap(frame.base64) ?: return@collect
                        _uiState.update {
                            it.copy(screenBitmap = bitmap, screenWidth = frame.width, screenHeight = frame.height)
                        }
                    }

                    "terminal.output" -> {
                        val text = dataObj?.get("text")?.jsonPrimitive?.content ?: return@collect
                        _uiState.update { it.copy(terminalOutput = (it.terminalOutput + text).takeLast(24_000)) }
                    }

                    "agent.updated" -> {
                        val taskEl = dataObj?.get("task") ?: return@collect
                        val task = runCatching { json.decodeFromJsonElement<AgentTaskSnapshot>(taskEl) }.getOrNull()
                            ?: return@collect
                        _uiState.update { it.copy(activeTask = task) }
                    }

                    "permission.requested" -> {
                        val reqEl = dataObj?.get("request") ?: return@collect
                        val req = runCatching { json.decodeFromJsonElement<PermissionRequest>(reqEl) }.getOrNull()
                            ?: return@collect
                        _uiState.update { state ->
                            val updated = state.pendingPermissions.filterNot { it.id == req.id } + req
                            state.copy(pendingPermissions = updated, snackMessage = "Permissão solicitada: ${req.summary}")
                        }
                    }

                    "permission.resolved" -> {
                        val reqId = dataObj?.get("requestId")?.jsonPrimitive?.content ?: return@collect
                        _uiState.update { state ->
                            state.copy(pendingPermissions = state.pendingPermissions.filterNot { it.id == reqId })
                        }
                    }

                    "llm.failover" -> {
                        val ev = envelope.data?.let {
                            runCatching { json.decodeFromJsonElement<FailoverEvent>(it) }.getOrNull()
                        } ?: return@collect
                        _uiState.update {
                            it.copy(
                                lastFailover = ev,
                                snackMessage = "Failover: ${ev.fromName} → ${ev.toName} (${ev.toModel})",
                            )
                        }
                        refreshProviders()
                    }

                    "llm.config_changed" -> {
                        val listEl = dataObj?.get("providers") ?: return@collect
                        val list = runCatching { json.decodeFromJsonElement<List<LlmProviderPublic>>(listEl) }.getOrNull()
                            ?: return@collect
                        _uiState.update { it.copy(providers = list) }
                    }
                }
            }
        }
    }

    private suspend fun decodeBase64Bitmap(base64: String): Bitmap? = withContext(Dispatchers.Default) {
        runCatching {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }

    fun clearSnack() {
        _uiState.update { it.copy(snackMessage = null) }
    }

    fun saveDevice(profile: DeviceProfile) {
        viewModelScope.launch {
            prefs.saveDevice(profile)
            _uiState.update { it.copy(snackMessage = "Computador '${profile.deviceName}' salvo.") }
        }
    }

    fun importPairingJson(rawJson: String): Boolean {
        return runCatching {
            val payload = json.decodeFromString(PairingPayload.serializer(), rawJson.trim())
            val profile = payload.toDeviceProfile()
            require(profile.host.isNotBlank() && profile.token.isNotBlank()) { "JSON incompleto (host ou token ausente)." }
            saveDevice(profile)
            true
        }.getOrElse { err ->
            _uiState.update { it.copy(snackMessage = "JSON inválido: ${err.message}") }
            false
        }
    }

    fun deleteDevice(id: String) {
        viewModelScope.launch {
            if (_uiState.value.selectedDevice?.id == id) {
                socket.disconnect()
            }
            prefs.deleteDevice(id)
        }
    }

    fun connect(profile: DeviceProfile) {
        viewModelScope.launch {
            prefs.selectDevice(profile.id)
            _uiState.update { it.copy(selectedDevice = profile) }
            socket.connect(profile)
        }
    }

    fun disconnect() {
        socket.disconnect()
    }

    fun wakeDevice(profile: DeviceProfile) {
        if (profile.mac.isBlank()) {
            _uiState.update { it.copy(snackMessage = "Informe o endereço MAC do computador para usar Wake-on-LAN.") }
            return
        }
        viewModelScope.launch {
            val target = profile.broadcast.ifBlank { "255.255.255.255" }
            val result = WakeOnLanSender.send(profile.mac, target, profile.wolPort)
            _uiState.update {
                it.copy(snackMessage = result.getOrElse { e -> "Erro ao enviar WoL: ${e.message}" })
            }
        }
    }

    fun captureScreenOnce() {
        viewModelScope.launch {
            val res = socket.call(
                "screen.capture",
                buildJsonObject {
                    put("quality", 65)
                    put("maxWidth", 1080)
                },
            )
            res.onSuccess { el ->
                val frame = el?.let { runCatching { json.decodeFromJsonElement<ScreenFrame>(it) }.getOrNull() }
                val bmp = frame?.let { decodeBase64Bitmap(it.base64) }
                if (frame != null && bmp != null) {
                    _uiState.update {
                        it.copy(screenBitmap = bmp, screenWidth = frame.width, screenHeight = frame.height)
                    }
                }
            }.onFailure { err ->
                _uiState.update { it.copy(snackMessage = err.message) }
            }
        }
    }

    fun toggleScreenStream() {
        val next = !_uiState.value.streamingScreen
        viewModelScope.launch {
            val type = if (next) "screen.stream.start" else "screen.stream.stop"
            val payload = if (next) {
                buildJsonObject {
                    put("fps", 2)
                    put("quality", 55)
                    put("maxWidth", 960)
                }
            } else {
                buildJsonObject { }
            }
            socket.call(type, payload)
                .onSuccess { _uiState.update { it.copy(streamingScreen = next) } }
                .onFailure { err -> _uiState.update { it.copy(snackMessage = err.message) } }
        }
    }

    fun clickNormalized(x: Float, y: Float, button: String = "left", clicks: Int = 1) {
        viewModelScope.launch {
            socket.call(
                "input.mouse_click",
                buildJsonObject {
                    put("x", x.toDouble())
                    put("y", y.toDouble())
                    put("button", button)
                    put("clicks", clicks)
                    put("normalized", true)
                },
            )
            captureScreenOnce()
        }
    }

    fun scroll(deltaY: Int) {
        viewModelScope.launch {
            socket.call(
                "input.mouse_scroll",
                buildJsonObject { put("deltaY", deltaY) },
            )
        }
    }

    fun typeText(text: String) {
        if (text.isEmpty()) return
        viewModelScope.launch {
            socket.call("input.key_type", buildJsonObject { put("text", text) })
        }
    }

    fun pressHotkey(keys: List<String>) {
        viewModelScope.launch {
            val arr: JsonArray = buildJsonArray { keys.forEach { add(JsonPrimitive(it)) } }
            socket.call("input.key_press", buildJsonObject { put("keys", arr) })
        }
    }

    fun refreshWindows() {
        viewModelScope.launch {
            socket.call("windows.list").onSuccess { el ->
                val list = el?.let { runCatching { json.decodeFromJsonElement<List<WindowInfo>>(it) }.getOrNull() }.orEmpty()
                _uiState.update { it.copy(windows = list) }
            }
        }
    }

    fun focusWindow(id: String) {
        viewModelScope.launch {
            socket.call("windows.focus", buildJsonObject { put("id", id) })
                .onSuccess { _uiState.update { it.copy(snackMessage = "Janela focada.") } }
        }
    }

    fun closeWindow(id: String) {
        viewModelScope.launch {
            socket.call("windows.close", buildJsonObject { put("id", id) })
                .onSuccess { refreshWindows() }
        }
    }

    fun launchApp(command: String) {
        if (command.isBlank()) return
        viewModelScope.launch {
            val parts = command.trim().split(Regex("\\s+"))
            val executable = parts.first()
            val args = parts.drop(1)
            socket.call(
                "apps.launch",
                buildJsonObject {
                    put("command", executable)
                    put("args", buildJsonArray { args.forEach { add(JsonPrimitive(it)) } })
                },
            ).onSuccess {
                _uiState.update { it.copy(snackMessage = "App iniciado: $executable") }
                refreshWindows()
            }.onFailure { err ->
                _uiState.update { it.copy(snackMessage = "Erro ao abrir app: ${err.message}") }
            }
        }
    }

    fun execTerminal(command: String) {
        if (command.isBlank()) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    terminalRunning = true,
                    terminalOutput = it.terminalOutput + "\n$ $command\n",
                )
            }
            socket.call(
                "terminal.exec",
                buildJsonObject { put("command", command) },
                timeoutMs = 60_000,
            ).onSuccess { el ->
                val res = el?.let { runCatching { json.decodeFromJsonElement<TerminalExecResult>(it) }.getOrNull() }
                val block = buildString {
                    if (!res?.stdout.isNullOrBlank()) append(res?.stdout)
                    if (!res?.stderr.isNullOrBlank()) append("\n[stderr] ${res?.stderr}")
                    append("\n[exit=${res?.exitCode}]\n")
                }
                _uiState.update {
                    it.copy(
                        terminalRunning = false,
                        terminalOutput = (it.terminalOutput + block).takeLast(24_000),
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        terminalRunning = false,
                        terminalOutput = (it.terminalOutput + "\n[erro] ${err.message}\n").takeLast(24_000),
                    )
                }
            }
        }
    }

    fun clearTerminal() {
        _uiState.update { it.copy(terminalOutput = "Terminal limpo.\n") }
    }

    fun startAgentTask(prompt: String, mode: String, includeScreenshot: Boolean) {
        if (prompt.isBlank()) return
        viewModelScope.launch {
            socket.call(
                "agent.start",
                buildJsonObject {
                    put("prompt", prompt.trim())
                    put("mode", mode)
                    put("includeScreenshot", includeScreenshot)
                },
            ).onSuccess { el ->
                val task = el?.let { runCatching { json.decodeFromJsonElement<AgentTaskSnapshot>(it) }.getOrNull() }
                _uiState.update { it.copy(activeTask = task, lastFailover = null) }
            }.onFailure { err ->
                _uiState.update { it.copy(snackMessage = err.message) }
            }
        }
    }

    fun stopAgent() {
        viewModelScope.launch {
            socket.call("agent.stop")
                .onSuccess { _uiState.update { it.copy(snackMessage = "Parada de emergência enviada.") } }
        }
    }

    fun setTaskMode(mode: String) {
        viewModelScope.launch {
            socket.call(
                "agent.set_mode",
                buildJsonObject {
                    put("mode", mode)
                    put("scope", "task")
                },
            )
        }
    }

    fun respondPermission(requestId: String, decision: String, reason: String = "") {
        viewModelScope.launch {
            socket.call(
                "permission.respond",
                buildJsonObject {
                    put("requestId", requestId)
                    put("decision", decision)
                    if (reason.isNotBlank()) put("reason", reason.trim())
                },
            )
        }
    }

    fun refreshProviders() {
        viewModelScope.launch {
            socket.call("llm.list").onSuccess { el ->
                val list = el?.let { runCatching { json.decodeFromJsonElement<List<LlmProviderPublic>>(it) }.getOrNull() }.orEmpty()
                _uiState.update { it.copy(providers = list) }
            }
        }
    }

    fun upsertProvider(input: LlmProviderInput) {
        viewModelScope.launch {
            val encoded = json.decodeFromString(
                kotlinx.serialization.json.JsonObject.serializer(),
                json.encodeToString(input),
            )
            socket.call("llm.upsert", buildJsonObject { put("provider", encoded) })
                .onSuccess {
                    refreshProviders()
                    _uiState.update { it.copy(snackMessage = "API '${input.name}' salva.") }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(snackMessage = err.message) }
                }
        }
    }

    fun deleteProvider(id: String) {
        viewModelScope.launch {
            socket.call("llm.delete", buildJsonObject { put("id", id) })
                .onSuccess { refreshProviders() }
        }
    }

    fun moveProvider(index: Int, delta: Int) {
        val current = _uiState.value.providers.map { it.id }.toMutableList()
        val target = index + delta
        if (target !in current.indices) return
        val item = current.removeAt(index)
        current.add(target, item)
        viewModelScope.launch {
            socket.call(
                "llm.reorder",
                buildJsonObject { put("ids", buildJsonArray { current.forEach { add(JsonPrimitive(it)) } }) },
            ).onSuccess { refreshProviders() }
        }
    }

    fun testProvider(id: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(snackMessage = "Testando conexão com LLM...") }
            socket.call("llm.test", buildJsonObject { put("id", id) }, timeoutMs = 45_000)
                .onSuccess { el ->
                    val obj = el?.jsonObject
                    val ok = obj?.get("ok")?.jsonPrimitive?.content == "true"
                    val msg = if (ok) {
                        "OK (${obj?.get("latencyMs")?.jsonPrimitive?.content}ms)"
                    } else {
                        "Erro: ${obj?.get("error")?.jsonPrimitive?.content}"
                    }
                    _uiState.update { it.copy(snackMessage = msg) }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(snackMessage = "Falha no teste: ${err.message}") }
                }
        }
    }

    override fun onCleared() {
        socket.disconnect()
        super.onCleared()
    }
}
