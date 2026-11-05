package cn.cwnu.campus.loginverify

import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId
import java.time.LocalTime
import org.json.JSONObject

internal enum class WaterStep {
    AUTHORIZING, AUTHORIZED, STARTING, ACTIVE, STOPPING, STOPPED, COLLECTING,
    AWAIT_SETTLEMENT, SETTLING, SETTLED_AWAIT_CLEAR, CLEARING, COMPLETE, UNCERTAIN
}

/** Durable identity of one attempt. Restoring this record never executes a command. */
internal data class WaterJournal(
    val code: String, val ownerGuid: String, val ownerUid: Long, val walletGuid: String,
    val projectNo: Long, val deviceGuid: String, val deviceNo: Long,
    val deviceOrderNo: String, val deposit: String, val drinking: Boolean,
    val step: WaterStep, val consumeGuid: String = "", val recordHex: String = "",
    val statusHex: String = "", val orderGuid: String = "", val settledAmount: String = "",
) {
    fun json(): String = JSONObject().apply {
        put("version", 1); put("code", code); put("ownerGuid", ownerGuid); put("ownerUid", ownerUid); put("walletGuid", walletGuid)
        put("projectNo", projectNo); put("deviceGuid", deviceGuid); put("deviceNo", deviceNo); put("deviceOrderNo", deviceOrderNo)
        put("deposit", deposit); put("drinking", drinking); put("step", step.name); put("consumeGuid", consumeGuid)
        put("recordHex", recordHex); put("statusHex", statusHex); put("orderGuid", orderGuid); put("settledAmount", settledAmount)
    }.toString()
    companion object {
        fun parse(text: String): WaterJournal {
            val j = JSONObject(text)
            require(j.getInt("version") == 1)
            val result = WaterJournal(j.getString("code"), j.getString("ownerGuid"), j.getLong("ownerUid"), j.getString("walletGuid"),
                j.getLong("projectNo"), j.getString("deviceGuid"), j.getLong("deviceNo"), j.getString("deviceOrderNo"), j.getString("deposit"),
                j.getBoolean("drinking"), WaterStep.valueOf(j.getString("step")), j.getString("consumeGuid"), j.getString("recordHex"),
                j.getString("statusHex"), j.getString("orderGuid"), j.getString("settledAmount"))
            require(LifePolicy.parseCode(result.code)?.provider == LifeProvider.XIAODING && result.ownerUid > 0 && result.projectNo > 0)
            require(result.ownerGuid.isNotBlank() && result.walletGuid.isNotBlank() && result.deviceGuid.isNotBlank())
            require(result.deviceOrderNo.matches(Regex("[0-9]{14}")) && BigDecimal(result.deposit).signum() > 0)
            return result
        }
    }
}

internal object XiaodingWaterSafety {
    /** 1 inside/no published schedule; 0 outside but advisory; -1 outside and disabled. */
    fun businessHours(device: JSONObject, now: Instant = Instant.now()): Int {
        val raw = device.optString("waterSupply")
        if (raw.isBlank()) return 1
        val local = now.atZone(ZoneId.of("Asia/Shanghai"))
        val day = JSONObject(raw).optJSONObject(local.toLocalDate().toString()) ?: return 1
        val current = local.toLocalTime().withSecond(0).withNano(0)
        val within = (1..5).any { i ->
            val begin = day.optString("beginTime$i"); val end = day.optString("endTime$i")
            if (begin.isBlank() || end.isBlank()) false else {
                val from = LocalTime.parse(begin).withSecond(0).withNano(0)
                val to = LocalTime.parse(end).withSecond(0).withNano(0)
                if (from > to) current >= from || current <= to else current >= from && current <= to
            }
        }
        return if (within) 1 else if (day.optInt("isDisable") == 1) -1 else 0
    }
    fun verifyStatus(status: XiaodingProtocol.DeviceStatus, projectNo: Long, deviceNo: Long? = null) {
        require(projectNo > 0 && status.projectNo == projectNo) { "蓝牙设备所属项目与当前账号项目不一致" }
        if (deviceNo != null) require(status.deviceNo == deviceNo) { "设备内部编号已变化，请使用官方应用核对" }
    }
    fun verifyRecord(journal: WaterJournal, record: XiaodingProtocol.Consumption) {
        require(record.projectNo == journal.projectNo && record.deviceNo == journal.deviceNo && record.userUid == journal.ownerUid) { "设备消费记录不属于当前账号和设备，不能结算或清除" }
        require(XiaodingProtocol.hex(record.timeId) == journal.deviceOrderNo.substring(2)) { "设备记录与本次用水编号不一致，不能结算或清除" }
        require(record.accountType == 2 && record.milliYuan > 0) { "设备未返回有效的本人钱包消费金额，请保留记录并用官方应用处理" }
    }
    fun mayAuthorize(existing: WaterJournal?): Boolean = existing == null || existing.step == WaterStep.COMPLETE
    fun maySettle(journal: WaterJournal): Boolean = journal.step == WaterStep.AWAIT_SETTLEMENT && journal.recordHex.isNotBlank() && journal.consumeGuid.isNotBlank() && journal.orderGuid.isBlank()
    fun mayStopAndCollect(journal: WaterJournal): Boolean = journal.step !in setOf(WaterStep.SETTLING, WaterStep.SETTLED_AWAIT_CLEAR, WaterStep.CLEARING, WaterStep.COMPLETE)
    fun mayClear(journal: WaterJournal): Boolean = journal.step in setOf(WaterStep.SETTLED_AWAIT_CLEAR, WaterStep.CLEARING) &&
        journal.orderGuid.isNotBlank() && journal.settledAmount.toBigDecimalOrNull()?.signum() == 1 && journal.recordHex.isNotBlank()
}
