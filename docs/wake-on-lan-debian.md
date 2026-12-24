# Como ativar Wake-on-LAN (WoL) no Debian

Para acordar seu computador remotamente pelo app **Mercury Android**, a placa de rede e a BIOS/UEFI precisam aceitar o *Magic Packet*.

## 1. Ative na BIOS/UEFI

Reinicie o computador e entre na BIOS/UEFI. Procure opções como:
- **Wake on LAN** / **Wake on PCI-E** / **Power On by PCI-E** -> `Enabled`
- Desative **ErP Ready** / **Deep Sleep** (pois desligam a energia da placa Ethernet)

> Dica: WoL funciona de forma muito mais confiável via cabo **Ethernet**. Em Wi-Fi, apenas algumas placas suportam *WoWLAN*.

## 2. Identifique sua interface de rede

```bash
ip addr
```

Anote o nome da interface (ex.: `enp3s0` ou `eth0`) e o endereço MAC (`link/ether aa:bb:cc:dd:ee:ff`).

## 3. Instale o `ethtool` e verifique suporte

```bash
sudo apt update && sudo apt install -y ethtool
sudo ethtool enp3s0 | grep -i wake
```

- `Supports Wake-on: ... g` significa que a placa suporta *Magic Packet*.
- `Wake-on: g` significa que já está ativo.

Se estiver `d` (desativado), ative agora:

```bash
sudo ethtool -s enp3s0 wol g
```

## 4. Torne permanente após reiniciar

### Opção A: NetworkManager (Debian Desktop com GNOME/KDE/XFCE)

```bash
nmcli connection show
sudo nmcli connection modify "Conexão cabeada 1" 802-3-ethernet.wake-on-lan magic
```

### Opção B: Serviço `systemd`

Crie `/etc/systemd/system/wol.service`:

```ini
[Unit]
Description=Enable Wake-on-LAN on enp3s0
After=network-online.target

[Service]
Type=oneshot
ExecStart=/sbin/ethtool -s enp3s0 wol g

[Install]
WantedBy=multi-user.target
```

Ative:

```bash
sudo systemctl enable --now wol.service
```

## 5. Como acordar fora de casa no futuro (outras redes)

O *Magic Packet* é um pacote de camada 2 / UDP broadcast que não atravessa a internet sozinho. Quando você configurar acesso remoto fora da rede local:
- **Mais confiável (recomendado):** Use um dispositivo sempre ligado na LAN (ex.: Raspberry Pi ou roteador com OpenWrt) conectado na sua VPN **Tailscale/WireGuard** e envie o pacote WoL a partir dele.
- **Port forwarding no roteador:** Redirecione uma porta UDP (ex.: `9`) para o broadcast da sub-rede ou para um IP estático configurado com entrada ARP estática no roteador.
