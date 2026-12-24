# Mercury

**Mercury** é um monorepo aberto composto por dois aplicativos que permitem controlar seu computador **Linux (Debian)** à distância e delegar tarefas para um **agente de IA com failover automático entre múltiplas APIs de LLM**, controle granular de permissões e **Wake-on-LAN**.

```text
Mercury/
├── desktop-electron/   # Host Electron + TypeScript (Debian Linux)
├── android-kotlin/     # Cliente Android em Kotlin + Jetpack Compose
├── docs/
│   ├── protocol.md            # Especificação WebSocket/REST v1
│   ├── wake-on-lan-debian.md  # Como ativar Wake-on-LAN no Debian
│   └── tunneling.md           # Acesso externo via Tailscale, WireGuard ou Cloudflare Tunnel
└── scripts/
    └── install-debian.sh      # Instala dependências Linux (xdotool, wmctrl, scrot, etc.)
```

## Recursos principais

1. **Controle remoto completo do Debian**
   - Visualização/streaming da tela, cliques esquerdo/direito/duplo, rolagem, digitação e atalhos (`Ctrl+C`, `Ctrl+V`, `Alt+Tab`, `Super`, `Ctrl+Alt+T`).
   - Listagem, foco e fechamento de janelas abertas e abertura de aplicativos.
   - Execução de comandos no terminal bash com saída em tempo real e timeout.
2. **Agente IA com as mesmas capacidades**
   - Ferramentas para capturar tela, controlar mouse e teclado, gerenciar janelas, abrir apps, rodar terminal e ler/gravar arquivos.
3. **Sistema de permissões e autonomia**
   - **Sempre pedir permissão (padrão):** toda ação mutável/sensível pausa e envia pedido de aprovação para o PC e o celular (**Permitir 1x**, **Liberar tarefa inteira** ou **Negar com motivo**).
   - **Liberdade total nesta tarefa:** o agente executa de ponta a ponta sem interromper, mantendo log passo a passo e botão de **Parada de emergência**.
4. **Failover contínuo entre LLMs via API**
   - Adicione **qualquer API** (URL base, protocolo `gemini` ou `openai-compatible`, modelo, API key, headers extras, timeout).
   - Já vem com templates para **Google Gemini**, **OpenRouter** (qualquer ID de modelo), **NVIDIA Build** (`integrate.api.nvidia.com/v1`) e **API personalizada** (Ollama, LM Studio, Groq, etc.).
   - Quando uma API atinge HTTP `429`, cota esgotada, erro `5xx`, timeout ou limite de contexto, a próxima da fila recebe o **histórico canônico completo** e continua exatamente de onde a anterior parou.
5. **Wake-on-LAN (acordar PC remotamente)**
   - O app Electron detecta MAC, IP local e broadcast automaticamente.
   - O app Kotlin envia o *Magic Packet* UDP (102 bytes) direto para acordar a máquina.
6. **Pronto para rede local agora e tunelamento depois**
   - Funciona via LAN (`ws://`) com token de pareamento autenticado por `timingSafeEqual` e já suporta `wss://` (Tailscale, WireGuard ou Cloudflare Tunnel).

## Como rodar o Host Electron (Debian)

```bash
chmod +x scripts/install-debian.sh
./scripts/install-debian.sh

cd desktop-electron
npm install
npm run build
npm start
```

Para rodar sem interface gráfica (ex.: daemon / `systemd`):

```bash
cd desktop-electron
npm run dev:headless
```

Testes e checagem de tipos:

```bash
cd desktop-electron
npm run typecheck
npm test
```

## Como compilar o App Android (Kotlin)

Abra a pasta `android-kotlin/` no **Android Studio** (JDK 17+, Android SDK 35) ou use o Gradle diretamente:

```bash
cd android-kotlin
gradle testDebugUnitTest assembleDebug
```

> Copie o **JSON de pareamento** exibido na aba **Visão Geral** do Mercury Desktop e toque em **Colar JSON** na aba **PCs** do app Android.

## Documentação

- [Protocolo WebSocket/REST v1](docs/protocol.md)
- [Configurando Wake-on-LAN no Debian](docs/wake-on-lan-debian.md)
- [Tunelamento para outras redes (Tailscale / Cloudflare Tunnel)](docs/tunneling.md)

## Licença

[MIT](LICENSE)
