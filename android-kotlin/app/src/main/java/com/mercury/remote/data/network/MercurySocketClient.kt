package com.mercury.remote.data.network

import com.mercury.remote.data.model.DeviceProfile
import com.mercury.remote.data.model.RpcEnvelope
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

enum class ConnectionState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    ERROR,
}

class MercurySocketClient {
    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private var socket: WebSocket? = null
    private val pending = ConcurrentHashMap<String, CompletableDeferred<RpcEnvelope>>()

    private val _connectionState = MutableStateFlow(ConnectionState.DISCONNECTED)
    val connectionState: StateFlow<ConnectionState> = _connectionState

    private val _lastError = MutableStateFlow<String?>(null)
    val lastError: StateFlow<String?> = _lastError

    private val _events = MutableSharedFlow<RpcEnvelope>(extraBufferCapacity = 64)
    val events: SharedFlow<RpcEnvelope> = _events

    fun connect(profile: DeviceProfile, clientName: String = "Mercury Android") {
        disconnect()
        _connectionState.value = ConnectionState.CONNECTING
        _lastError.value = null

        val request = Request.Builder()
            .url(profile.webSocketUrl())
            .build()

        socket = client.newWebSocket(
            request,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    val authId = "auth-${UUID.randomUUID().toString().take(8)}"
                    val deferred = CompletableDeferred<RpcEnvelope>()
                    pending[authId] = deferred

                    val frame = buildJsonObject {
                        put("id", authId)
                        put("type", "auth")
                        put(
                            "payload",
                            buildJsonObject {
                                put("token", profile.token)
                                put("clientName", clientName)
                                put("platform", "android")
                            },
                        )
                    }
                    webSocket.send(frame.toString())
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val envelope = runCatching {
                        json.decodeFromString(RpcEnvelope.serializer(), text)
                    }.getOrNull() ?: return

                    if (envelope.type == "response" && envelope.replyTo != null) {
                        if (envelope.replyTo.startsWith("auth-")) {
                            if (envelope.ok) {
                                _connectionState.value = ConnectionState.CONNECTED
                                _lastError.value = null
                                // Surface initial status snapshot to listeners
                                envelope.data?.let { data ->
                                    _events.tryEmit(
                                        RpcEnvelope(
                                            type = "event",
                                            event = "auth.ready",
                                            data = data,
                                        ),
                                    )
                                }
                            } else {
                                _connectionState.value = ConnectionState.ERROR
                                _lastError.value = envelope.error ?: "Token inválido."
                            }
                        }
                        pending.remove(envelope.replyTo)?.complete(envelope)
                        return
                    }

                    if (envelope.type == "event") {
                        _events.tryEmit(envelope)
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    _connectionState.value = ConnectionState.ERROR
                    _lastError.value = t.message ?: "Falha de conexão com o computador."
                    failAllPending(t.message ?: "Conexão perdida.")
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    if (_connectionState.value != ConnectionState.ERROR) {
                        _connectionState.value = ConnectionState.DISCONNECTED
                    }
                    failAllPending("Conexão encerrada ($code): $reason")
                }
            },
        )
    }

    fun disconnect() {
        socket?.close(1000, "Client disconnected")
        socket = null
        _connectionState.value = ConnectionState.DISCONNECTED
        failAllPending("Desconectado.")
    }

    suspend fun call(
        type: String,
        payload: JsonObject = JsonObject(emptyMap()),
        timeoutMs: Long = 35_000,
    ): Result<JsonElement?> = withContext(Dispatchers.IO) {
        val ws = socket ?: return@withContext Result.failure(IllegalStateException("Não conectado ao computador."))
        val id = UUID.randomUUID().toString()
        val deferred = CompletableDeferred<RpcEnvelope>()
        pending[id] = deferred

        val message = buildJsonObject {
            put("id", id)
            put("type", type)
            put("payload", payload)
        }

        if (!ws.send(message.toString())) {
            pending.remove(id)
            return@withContext Result.failure(IllegalStateException("Falha ao enviar comando."))
        }

        runCatching {
            val response = withTimeout(timeoutMs) { deferred.await() }
            if (!response.ok) {
                throw IllegalStateException(response.error ?: "Erro ao executar $type.")
            }
            response.data
        }.also {
            pending.remove(id)
        }
    }

    private fun failAllPending(reason: String) {
        val err = IllegalStateException(reason)
        pending.values.forEach { it.completeExceptionally(err) }
        pending.clear()
    }
}
