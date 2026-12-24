package com.mercury.remote

import com.mercury.remote.data.wol.WakeOnLanSender
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class WakeOnLanSenderTest {

    @Test
    fun parsesMacWithColonDashOrDotSeparators() {
        val expected = byteArrayOf(0xAA.toByte(), 0xBB.toByte(), 0xCC.toByte(), 0x11, 0x22, 0x33)
        assertArrayEquals(expected, WakeOnLanSender.parseMac("AA:BB:CC:11:22:33"))
        assertArrayEquals(expected, WakeOnLanSender.parseMac("aa-bb-cc-11-22-33"))
        assertArrayEquals(expected, WakeOnLanSender.parseMac("aabb.cc11.2233"))
    }

    @Test
    fun buildsExact102ByteMagicPacket() {
        val mac = byteArrayOf(0x01, 0x23, 0x45, 0x67, 0x89.toByte(), 0xAB.toByte())
        val packet = WakeOnLanSender.buildMagicPacket("01:23:45:67:89:AB")
        assertEquals(102, packet.size)

        for (i in 0 until 6) {
            assertEquals(0xFF.toByte(), packet[i])
        }
        for (rep in 0 until 16) {
            val slice = packet.copyOfRange(6 + rep * 6, 6 + (rep + 1) * 6)
            assertArrayEquals(mac, slice)
        }
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsInvalidMac() {
        WakeOnLanSender.buildMagicPacket("ZZ:BB:CC:11:22:33")
    }
}
