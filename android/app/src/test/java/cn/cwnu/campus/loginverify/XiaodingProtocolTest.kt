package cn.cwnu.campus.loginverify

import org.junit.Assert.*
import org.junit.Test

class XiaodingProtocolTest {
    private fun bytes(value: String) = XiaodingProtocol.unhex(value)
    private fun uint(target: ByteArray, at: Int, value: Long) { for (i in 0..3) target[at + i] = (value shr (24 - i * 8)).toByte() }
    private fun query(version: String = "", charge: Int = 0): XiaodingProtocol.DeviceStatus {
        val p = ByteArray(if (version.isEmpty()) 23 else 49)
        p[0] = 0x80.toByte(); uint(p, 1, 7); uint(p, 5, 9); uint(p, 9, 42)
        bytes("010203040506").copyInto(p, 13)
        if (version.isEmpty()) { p[19] = charge.toByte(); bytes("0708").copyInto(p, 21) }
        else { p[19] = version.toInt(16).toByte(); bytes("0708090A").copyInto(p, 24); p[28] = charge.toByte() }
        return XiaodingProtocol.status(XiaodingProtocol.Frame(XiaodingProtocol.QUERY, p))
    }
    @Test fun commandFramesMatchCheckedOfficialWireFormat() {
        assertEquals("#60000480230000a316\n", XiaodingProtocol.encode(XiaodingProtocol.QUERY).toString(Charsets.US_ASCII))
        assertEquals("#60000480220000a216\n", XiaodingProtocol.encode(XiaodingProtocol.STOP).toString(Charsets.US_ASCII))
        assertEquals("#60000480fb00007b16\n", XiaodingProtocol.encode(XiaodingProtocol.COLLECT).toString(Charsets.US_ASCII))
    }
    @Test fun peripheralReplyBeforeLastWriteCallbackDoesNotReleasePacketQueue() {
        val gate = XiaodingProtocol.CompletionGate()
        val frame = XiaodingProtocol.Frame(XiaodingProtocol.STOP, bytes("80"))
        gate.received(frame)
        assertNull(gate.takeReady())
        gate.writesFinished()
        assertSame(frame, gate.takeReady())
        assertNull(gate.takeReady())
    }
    @Test fun lastWriteCallbackBeforePeripheralReplyWaitsForDeviceAcknowledgement() {
        val gate = XiaodingProtocol.CompletionGate()
        val frame = XiaodingProtocol.Frame(XiaodingProtocol.STOP, bytes("80"))
        gate.writesFinished()
        assertNull(gate.takeReady())
        gate.received(frame)
        assertSame(frame, gate.takeReady())
        assertNull(gate.takeReady())
    }
    @Test fun fragmentedNotificationsAndCoalescedFramesStayDistinct() {
        val first = XiaodingProtocol.encode(XiaodingProtocol.QUERY, query().raw)
        val second = XiaodingProtocol.encode(XiaodingProtocol.STOP, bytes("80"))
        val decoder = XiaodingProtocol.Decoder()
        val frames = (first + second).toList().chunked(7).flatMap { decoder.append(it.toByteArray()) }
        assertEquals(listOf(XiaodingProtocol.QUERY, XiaodingProtocol.STOP), frames.map { it.command })
        assertEquals(7L, XiaodingProtocol.status(frames.first()).projectNo)
        XiaodingProtocol.requireAck(frames.last(), XiaodingProtocol.STOP)
    }
    @Test fun malformedLengthChecksumUnknownCommandAndNegativeAcknowledgementFail() {
        val good = XiaodingProtocol.encode(XiaodingProtocol.STOP, bytes("80"))
        val bad = good.copyOf().also { it[14] = '1'.code.toByte() }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.decode(bad) }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.decode("#600005802200802216\n".toByteArray()) }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.encode(0xf8) }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.requireAck(XiaodingProtocol.Frame(XiaodingProtocol.START, bytes("00")), XiaodingProtocol.START) }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.requireAck(XiaodingProtocol.Frame(XiaodingProtocol.START, bytes("80")), XiaodingProtocol.STOP) }
    }
    @Test fun queryVersionAndAllNumericIdentitiesAreParsedBeforeControl() {
        val legacy = query()
        assertEquals(7L, legacy.projectNo); assertEquals(9L, legacy.deviceNo); assertEquals(42L, legacy.userUid)
        assertArrayEquals(bytes("010203040506"), legacy.challenge)
        assertArrayEquals(bytes("0708"), legacy.tac)
        assertTrue(legacy.supportsStart)
        assertEquals("20", query("20").version); assertArrayEquals(bytes("0708090A"), query("20").tac)
        assertFalse(query("30").supportsStart)
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.status(XiaodingProtocol.Frame(XiaodingProtocol.QUERY, ByteArray(24))) }
    }
    @Test fun startPacketBindsOrderProjectUserDepositAndTariff() {
        val tariff = XiaodingProtocol.Tariff(1, 12, 24, 36, 0, 10, 10)
        val packet = XiaodingProtocol.decode(XiaodingProtocol.start(query(), tariff, "20261103120000", 42, 1000))
        assertEquals(XiaodingProtocol.START, packet.command)
        assertEquals(48, packet.payload.size)
        assertEquals("261103120000000000070000002A0200002710000003E8010000000C000000180000002400000000000A000A", XiaodingProtocol.hex(packet.payload.copyOfRange(0, 44)))
        // Independent OpenSSL/Node DES-EDE3(K,K,K) vector for the documented KL DES challenge.
        assertEquals("D611F76A", XiaodingProtocol.hex(packet.payload.copyOfRange(44, 48)))
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.start(query(charge = 1), tariff, "20261103120000", 42, 1000) }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.start(query("30"), tariff, "20261103120000", 42, 1000) }
        assertThrows(IllegalArgumentException::class.java) { XiaodingProtocol.start(query(), tariff, "not-a-time", 42, 1000) }
    }
    @Test fun encryptedVariantsHaveCheckedPayloadSizesAndDoNotExposePlainRates() {
        val tariff = XiaodingProtocol.Tariff(1, 12, 24, 36, 0, 10, 10)
        for ((version, length) in listOf("10" to 48, "20" to 56)) {
            val frame = XiaodingProtocol.decode(XiaodingProtocol.start(query(version), tariff, "20261103120000", 42, 1000))
            assertEquals(length, frame.payload.size)
            assertNotEquals("261103120000", XiaodingProtocol.hex(frame.payload.copyOfRange(0, 6)))
        }
    }
    @Test fun consumptionCapturesMilliYuanAndExactMetadataForSettlement() {
        val payload = ByteArray(62)
        payload[0] = 0x80.toByte(); bytes("261103120000").copyInto(payload, 1)
        uint(payload, 7, 7); uint(payload, 11, 9); uint(payload, 15, 42); payload[19] = 2
        uint(payload, 20, 10000); uint(payload, 28, 123)
        val record = XiaodingProtocol.consumption(XiaodingProtocol.Frame(XiaodingProtocol.COLLECT, payload))
        assertEquals(123L, record.milliYuan); assertEquals(42L, record.userUid); assertEquals(10000L, record.useCount)
        assertArrayEquals(payload, record.raw)
        assertEquals(22, XiaodingProtocol.decode(XiaodingProtocol.clear(query(), record)).payload.size)
        assertEquals(32, XiaodingProtocol.decode(XiaodingProtocol.clear(query("20"), record)).payload.size)
    }
}
