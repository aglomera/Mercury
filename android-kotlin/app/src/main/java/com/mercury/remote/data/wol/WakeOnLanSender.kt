package com.mercury.remote.data.wol

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress

object WakeOnLanSender {

    fun parseMac(macAddress: String): ByteArray {
        val hex = macAddress
            .trim()
            .replace(":", "")
            .replace("-", "")
            .replace(".", "")
        require(hex.length == 12 && hex.all { it.isDigit() || it.lowercaseChar() in 'a'..'f' }) {
            "Endereço MAC inválido: '$macAddress'. Use o formato AA:BB:CC:DD:EE:FF."
        }
        return ByteArray(6) { idx ->
            hex.substring(idx * 2, idx * 2 + 2).toInt(16).toByte()
        }
    }

    fun buildMagicPacket(macAddress: String): ByteArray {
        val macBytes = parseMac(macAddress)
        val packet = ByteArray(6 + 16 * macBytes.size) // 102 bytes
        for (i in 0 until 6) {
            packet[i] = 0xFF.toByte()
        }
        for (i in 0 until 16) {
            System.arraycopy(macBytes, 0, packet, 6 + i * 6, 6)
        }
        return packet
    }

    suspend fun send(
        macAddress: String,
        targetIp: String = "255.255.255.255",
        port: Int = 9,
        repeat: Int = 3,
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val magicPacket = buildMagicPacket(macAddress)
            val resolvedIp = if (targetIp.isBlank()) "255.255.255.255" else targetIp.trim()
            val address = InetAddress.getByName(resolvedIp)
            val clampedPort = port.coerceIn(1, 65535)

            DatagramSocket().use { socket ->
                socket.broadcast = true
                val datagram = DatagramPacket(magicPacket, magicPacket.size, address, clampedPort)
                repeat(repeat.coerceIn(1, 5)) {
                    socket.send(datagram)
                }
            }
            "Magic Packet enviado (${repeat}x) para $macAddress via $resolvedIp:$clampedPort"
        }
    }
}
