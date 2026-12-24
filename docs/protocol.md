# Mercury Protocol Specification (v1)

O **Mercury** utiliza **HTTP + WebSocket** sobre rede local (`ws://host:porta/ws`) e está pronto para tunelamento seguro (`wss://seu-dominio/ws` via Tailscale, WireGuard ou Cloudflare Tunnel).

## Autenticação

- **WebSocket:** Envie o token via query string (`?token=<TOKEN>`) **ou** envie como primeiro frame em até 5 segundos:
  ```json
  { "type": "auth", "payload": { "token": "<TOKEN>", "clientName": "Pixel Debian Client", "platform": "android" } }
  ```
- **HTTP:** Header `Authorization: Bearer <TOKEN>` (usado para `GET /api/health` público sem segredos, `GET /api/status` autenticado, e `GET /api/pairing` apenas via interface local).
- A comparação do token no servidor utiliza `crypto.timingSafeEqual`.

## Envelope de Mensagens (JSON)

### Cliente -> Host (Request / Command)

```json
{
  "id": "req-uuid-123",
  "type": "terminal.exec",
  "payload": { "command": "ls -la" }
}
```

### Host -> Cliente (Response)

```json
{
  "type": "response",
  "replyTo": "req-uuid-123",
  "ok": true,
  "data": { ... },
  "error": null
}
```

### Host -> Cliente (Server Push Event)

```json
{
  "type": "event",
  "event": "llm.failover",
  "timestamp": "2026-12-24T05:30:00.000Z",
  "data": { ... }
}
```

## Comandos Suportados (`type`)

| Categoria | Comando | Payload principal |
| :--- | :--- | :--- |
| Sessão | `auth` | `{ token, clientName, platform }` |
| Sessão | `ping` | `{}` |
| Sistema | `system.status` | `{}` (retorna capacidades Linux, rede/WoL, modo padrão, tarefa ativa, provedor LLM ativo) |
| Sistema | `system.pairing_info` | `{}` (IPs, MAC, broadcast, porta, token — apenas para pareamento autorizado) |
| Tela | `screen.capture` | `{ quality?: 30-95, maxWidth?: number }` |
| Tela | `screen.stream.start` | `{ fps?: 1-10, quality?: 30-90, maxWidth?: number }` |
| Tela | `screen.stream.stop` | `{}` |
| Mouse | `input.mouse_move` | `{ x, y, normalized?: boolean }` |
| Mouse | `input.mouse_click` | `{ x?, y?, button?: "left"\|"right"\|"middle", clicks?: 1\|2, normalized?: boolean }` |
| Mouse | `input.mouse_drag` | `{ fromX, fromY, toX, toY, button?: "left", normalized?: boolean }` |
| Mouse | `input.mouse_scroll` | `{ deltaX?: number, deltaY: number }` |
| Teclado | `input.key_type` | `{ text: string }` |
| Teclado | `input.key_press` | `{ keys: string[] }` (ex.: `["ctrl", "shift", "t"]`, `["Return"]`, `["Super"]`) |
| Apps/Janelas | `windows.list` | `{}` |
| Apps/Janelas | `windows.focus` | `{ id: string }` |
| Apps/Janelas | `windows.close` | `{ id: string }` |
| Apps/Janelas | `apps.launch` | `{ command: string, args?: string[] }` |
| Terminal | `terminal.exec` | `{ command: string, cwd?: string, timeoutMs?: number }` |
| Terminal | `terminal.start` | `{ cwd?: string }` (cria/reaproveita sessão interativa) |
| Terminal | `terminal.input` | `{ sessionId: string, data: string }` |
| Terminal | `terminal.interrupt` | `{ sessionId: string }` |
| Terminal | `terminal.close` | `{ sessionId: string }` |
| Agente IA | `agent.start` | `{ prompt: string, mode?: "always_ask"\|"full_autonomy", includeScreenshot?: boolean }` |
| Agente IA | `agent.stop` | `{ taskId?: string }` (parada de emergência) |
| Agente IA | `agent.state` | `{}` |
| Agente IA | `agent.set_mode` | `{ mode: "always_ask"\|"full_autonomy", scope?: "task"\|"global" }` |
| Permissões | `permission.list` | `{}` |
| Permissões | `permission.respond` | `{ requestId: string, decision: "allow_once"\|"allow_task"\|"deny", reason?: string }` |
| LLMs | `llm.list` | `{}` (retorna provedores sem expor `apiKey` bruta, apenas `apiKeyMasked` e `hasApiKey`) |
| LLMs | `llm.upsert` | `{ provider: LlmProviderInput }` (deixar `apiKey` vazio ao editar mantém a chave salva) |
| LLMs | `llm.delete` | `{ id: string }` |
| LLMs | `llm.reorder` | `{ ids: string[] }` |
| LLMs | `llm.test` | `{ id: string }` |

## Eventos Enviados pelo Host (`event`)

- `screen.frame`: `{ mimeType, width, height, base64, capturedAt }`
- `terminal.output`: `{ sessionId, stream: "stdout"\|"stderr"\|"system", text, cwd }`
- `terminal.exit`: `{ sessionId, exitCode, signal }`
- `agent.updated`: `{ task }` (snapshot atualizado com mensagens, passos, status e modo)
- `agent.step`: `{ taskId, step }`
- `llm.failover`: `{ taskId, fromProviderId, fromName, fromModel, toProviderId, toName, toModel, reason, statusCode, timestamp }`
- `permission.requested`: `{ request }`
- `permission.resolved`: `{ requestId, decision, reason?, resolvedAt }`
- `llm.config_changed`: `{ providers }`
- `system.log`: `{ entry }`

## Failover entre LLMs

Todos os adaptadores (`gemini` e `openai-compatible`) compartilham um histórico **canônico** no `AgentRunner`:
- Mensagens `system`, `user`, `assistant` (com `toolCalls`) e `tool` (com `toolCallId`, `name`, `content` e imagem opcional).
- Ao receber erro recuperável de limite/cota/disponibilidade (ex.: HTTP `429`, `quota exceeded`, `rate limit`, `RESOURCE_EXHAUSTED`, `500/502/503/504`, `timeout`, ou estouro de contexto), o `FailoverRouter` marca um *cooldown* no provedor que falhou, emite `llm.failover` e reenvia exatamente o mesmo estado canônico para o próximo provedor habilitado na fila para continuar de onde o anterior parou.

## Wake-on-LAN (WoL)

O app Android envia um **Magic Packet** UDP (102 bytes: `6 x 0xFF` seguidos de `16 x MAC`) para o endereço de broadcast da sub-rede (ex.: `192.168.1.255`) ou IP direcionado na porta `9` (ou `7`).
