package cn.cwnu.campus.loginverify

import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.spec.SecretKeySpec

/** Independently implemented KL BLE wire format, checked against official Android 8.8.19. */
internal object XiaodingProtocol {
    val SERVICE: UUID = UUID.fromString("0000ff00-0000-1000-8000-00805f9b34fb")
    val NOTIFY: UUID = UUID.fromString("0000ff01-0000-1000-8000-00805f9b34fb")
    val WRITE: UUID = UUID.fromString("0000ff02-0000-1000-8000-00805f9b34fb")
    val CCCD: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    const val QUERY = 0x23
    const val START = 0x21
    const val STOP = 0x22
    const val COLLECT = 0xfb
    const val CLEAR = 0xfa
    data class Frame(val command: Int, val payload: ByteArray)
    /** GATT write callbacks and peripheral notifications may arrive in either order. */
    class CompletionGate {
        private var written = false
        private var reply: Frame? = null
        fun writesFinished() { written = true }
        fun received(frame: Frame) { if (reply == null) reply = frame }
        fun takeReady(): Frame? {
            if (!written) return null
            val result = reply ?: return null
            reply = null; written = false
            return result
        }
    }
    data class DeviceStatus(val projectNo: Long, val deviceNo: Long, val userUid: Long, val challenge: ByteArray, val version: String, val charge: Int, val tac: ByteArray, val raw: ByteArray) {
        val supportsStart get() = version in setOf("", "10", "20")
    }
    data class Consumption(val timeId: ByteArray, val projectNo: Long, val deviceNo: Long, val userUid: Long, val accountType: Int, val useCount: Long, val milliYuan: Long, val raw: ByteArray)
    data class Tariff(val rateCode: Int, val rateOne: Long, val rateTwo: Long, val rateThree: Long, val measureMode: Int, val minChargeUnit: Int, val autoDisconnectSeconds: Int)
    fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02X".format(it.toInt() and 255) }
    fun unhex(text: String): ByteArray {
        require(text.length % 2 == 0 && text.matches(Regex("[0-9A-Fa-f]*")))
        return text.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    }
    fun encode(command: Int, payload: ByteArray = byteArrayOf(0)): ByteArray {
        require(command in setOf(QUERY, START, STOP, COLLECT, CLEAR) && payload.size in 1..128)
        val binary = ByteArray(payload.size + 8)
        binary[0] = 0x60; binary[1] = ((payload.size + 3) shr 8).toByte(); binary[2] = (payload.size + 3).toByte()
        binary[3] = 0x80.toByte(); binary[4] = command.toByte(); binary[5] = 0
        payload.copyInto(binary, 6)
        binary[binary.lastIndex - 1] = binary.sliceArray(3 until binary.size - 2).sumOf { it.toInt() and 255 }.toByte()
        binary[binary.lastIndex] = 0x16
        return ("#" + hex(binary).lowercase(Locale.ROOT) + "\n").toByteArray(Charsets.US_ASCII)
    }
    fun decode(wire: ByteArray): Frame {
        require(wire.size in 20..274 && wire.first() == '#'.code.toByte() && wire.last() == 10.toByte()) { "设备帧边界不正确" }
        val binary = unhex(wire.copyOfRange(1, wire.size - 1).toString(Charsets.US_ASCII))
        require(binary.size >= 9 && binary.last() == 0x16.toByte()) { "设备帧长度不正确" }
        val payloadLength = ((binary[1].toInt() and 255) shl 8 or (binary[2].toInt() and 255)) - 3
        require(payloadLength > 0 && payloadLength + 8 == binary.size) { "设备帧长度不匹配" }
        val sum = binary.sliceArray(3 until binary.size - 2).sumOf { it.toInt() and 255 } and 255
        require(sum == (binary[binary.lastIndex - 1].toInt() and 255)) { "设备帧校验失败" }
        val command = binary[4].toInt() and 255
        require(command in setOf(QUERY, START, STOP, COLLECT, CLEAR)) { "未知设备响应" }
        return Frame(command, binary.copyOfRange(6, binary.size - 2))
    }
    fun requireAck(frame: Frame, expected: Int) { require(frame.command == expected && frame.payload.firstOrNull() == 0x80.toByte()) { "设备未确认操作" } }
    private fun uint(bytes: ByteArray, offset: Int, length: Int = 4): Long = bytes.copyOfRange(offset, offset + length).fold(0L) { n, v -> (n shl 8) or (v.toLong() and 255) }
    fun status(frame: Frame): DeviceStatus {
        requireAck(frame, QUERY)
        val p = frame.payload
        require(p.size in setOf(23, 28, 48, 49)) { "设备状态版本暂不支持（长度 ${p.size}）" }
        val legacy = p.size == 23 || p.size == 28
        val charge = p[if (legacy) 19 else 28].toInt() and 255
        val version = if (legacy) "" else hex(p.copyOfRange(19, 20))
        return DeviceStatus(uint(p, 1), uint(p, 5), uint(p, 9), p.copyOfRange(13, 19), version, charge,
            p.copyOfRange(if (legacy) 21 else 24, if (legacy) 23 else 28), p.copyOf())
    }
    fun consumption(frame: Frame): Consumption {
        requireAck(frame, COLLECT)
        val p = frame.payload
        require(p.size == 42 || p.size in 62..128) { "设备消费记录版本暂不支持" }
        return Consumption(p.copyOfRange(1, 7), uint(p, 7), uint(p, 11), uint(p, 15), p[19].toInt() and 255,
            if (p.size >= 62) uint(p, 20) else 0, uint(p, 28), p.copyOf())
    }
    private fun number(value: Long, bytes: Int): ByteArray {
        require(value >= 0 && (bytes == 8 || value < (1L shl (bytes * 8)))) { "设备数字超出范围" }
        return ByteArray(bytes) { i -> (value shr ((bytes - i - 1) * 8)).toByte() }
    }
    private fun cipher(data: ByteArray, key: ByteArray, triple: Boolean = false): ByteArray {
        require(data.size % 8 == 0)
        val algorithm = if (triple) "DESede" else "DES"
        return Cipher.getInstance("$algorithm/ECB/NoPadding").run { init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, algorithm)); doFinal(data) }
    }
    private val transportKey = unhex("53853699E3D698AA")
    private fun verification(status: DeviceStatus, money: Long, time: ByteArray, cardAccount: Boolean = false): ByteArray {
        val secret = unhex(if (cardAccount) "C7ED9ECC9CAEC3A4" else "96EFF2EAD3CA84EB")
        val key16 = status.challenge + unhex("55AA") + secret
        val key24 = key16 + key16.copyOfRange(0, 8)
        val tac = if (status.tac.size == 4) status.tac else status.tac + byteArrayOf(3, 4)
        val encrypted = cipher(tac + number(money, 4) + time + byteArrayOf(0, 0), key24, true)
        return encrypted.copyOfRange(6, 10) + (encrypted.sumOf { it.toInt() and 255 } and 255).toByte()
    }
    /** The caller must obtain and persist an official consume/open authorization before invoking this. */
    fun start(status: DeviceStatus, tariff: Tariff, deviceOrderNo: String, userUid: Long, depositMilliYuan: Long): ByteArray {
        require(status.supportsStart && status.charge == 0 && status.projectNo > 0 && userUid > 0 && depositMilliYuan > 0)
        require(deviceOrderNo.matches(Regex("[0-9]{14}"))) { "平台用水时间编号无效" }
        val time = unhex(deviceOrderNo.substring(2))
        val prefix = time + number(status.projectNo, 4) + number(userUid, 4) + number(2, 1) + number(10000, 4) + number(depositMilliYuan, 4) +
            number(tariff.rateCode.toLong(), 1) + number(tariff.rateOne, 4) + number(tariff.rateTwo, 4) + number(tariff.rateThree, 4) +
            number(0, 2) + number(0, 2) + number(tariff.measureMode.toLong(), 1) + number(tariff.minChargeUnit.toLong(), 1) + number(tariff.autoDisconnectSeconds.toLong(), 2)
        val payload = if (status.version == "20") {
            cipher(prefix + unhex("22") + verification(status, depositMilliYuan, time) + ByteArray(6), transportKey)
        } else {
            val nonce = status.tac.copyOfRange(0, 2) + byteArrayOf(3, 4, 5, 6, 7, 8)
            val proof = cipher(nonce, status.challenge + unhex("55AA")).copyOfRange(0, 4)
            val plain = prefix + proof
            if (status.version == "10") cipher(plain, transportKey) else plain
        }
        return encode(START, payload)
    }
    fun clear(status: DeviceStatus, record: Consumption): ByteArray {
        require(record.projectNo == status.projectNo && record.deviceNo == status.deviceNo && record.userUid > 0)
        var payload = record.timeId + number(record.projectNo, 4) + number(record.deviceNo, 4) + number(record.userUid, 4) + number(record.useCount, 4)
        if (status.version == "20") payload += number(record.milliYuan, 4) + byteArrayOf(if (record.accountType == 1) 2 else 0) + verification(status, record.milliYuan, record.timeId, record.accountType == 1)
        return encode(CLEAR, payload)
    }
    class Decoder {
        private val pending = ByteArrayOutputStream()
        fun append(part: ByteArray): List<Frame> {
            val frames = mutableListOf<Frame>()
            for (b in part) {
                if (b == '#'.code.toByte()) pending.reset()
                if (pending.size() == 0 && b != '#'.code.toByte()) continue
                pending.write(b.toInt())
                require(pending.size() <= 274) { "设备响应过长" }
                if (b == 10.toByte()) { val wire = pending.toByteArray(); pending.reset(); frames.add(decode(wire)) }
            }
            return frames
        }
        fun reset() = pending.reset()
    }
}
