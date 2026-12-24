# Acesso remoto fora da rede local (Tunelamento)

O **Mercury** foi projetado para rodar primeiro na sua **rede local (LAN)** e migrar facilmente para outras redes usando criptografia (`wss://` / TLS) sem alterar o código dos apps.

## Opção 1 (Recomendada): Tailscale ou WireGuard

1. Instale o Tailscale no Debian e no Android:
   - No Debian: `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`
   - No Android: instale o app oficial do Tailscale e entre na mesma conta.
2. No app **Mercury Desktop**, mantenha o servidor ouvindo em `0.0.0.0:4545` (ou no IP da interface `tailscale0` para restringir só à VPN).
3. No app **Mercury Android**, troque apenas o **Host** pelo IP Tailscale do seu Debian (ex.: `100.x.y.z`).
4. O tráfego já trafega criptografado ponto a ponto pelo WireGuard do Tailscale.

## Opção 2: Cloudflare Tunnel (`wss://`)

Ideal se você não quiser instalar VPN no celular:
1. No app **Mercury Desktop**, mude o endereço de bind para `127.0.0.1` (somente local).
2. Configure o `cloudflared` apontando `https://mercury.seudominio.com` -> `http://127.0.0.1:4545`.
3. No app **Mercury Android**:
   - **Host:** `mercury.seudominio.com`
   - **Porta:** `443`
   - **Usar TLS (`wss://`):** **Ativado**
   - **Token:** o token de pareamento gerado pelo Mercury Desktop.

## Recomendações de segurança

- Sempre mantenha o **token de pareamento** longo (o Mercury gera 32 bytes aleatórios em hex).
- Não exponha a porta `4545` diretamente na internet pública sem TLS + firewall.
- Use o modo **Sempre pedir permissão** como padrão para tarefas sensíveis com a IA.
- No Debian com `ufw`, libere a porta apenas para a LAN ou interface da VPN:
  ```bash
  sudo ufw allow from 192.168.0.0/16 to any port 4545 proto tcp
  ```
