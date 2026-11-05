package cn.cwnu.campus.loginverify

import java.time.Instant
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class XiaodingWaterStateTest {
    private fun journal(step: WaterStep = WaterStep.AWAIT_SETTLEMENT) = WaterJournal("KLCXKJ-Water,B,C47F00000001", "owner", 42, "wallet", 7, "water-meter", 9,
        "20261103120000", "1.00", false, step, "consume", "8001", "8002")
    private fun record(uid: Long = 42, device: Long = 9, money: Long = 123, time: String = "261103120000") = XiaodingProtocol.Consumption(
        XiaodingProtocol.unhex(time), 7, device, uid, 2, 10000, money, ByteArray(62))
    @Test fun pendingJournalPreventsNewAuthorizationAcrossEveryUnfinishedStep() {
        assertTrue(XiaodingWaterSafety.mayAuthorize(null))
        WaterStep.entries.forEach { step -> assertEquals(step.name, step == WaterStep.COMPLETE, XiaodingWaterSafety.mayAuthorize(journal(step))) }
    }
    @Test fun onlyCollectedUnsettledRecordCanBeSubmittedAndTimeoutNeverPermitsRepeat() {
        assertTrue(XiaodingWaterSafety.maySettle(journal()))
        assertFalse(XiaodingWaterSafety.maySettle(journal(WaterStep.SETTLING)))
        assertFalse(XiaodingWaterSafety.maySettle(journal().copy(consumeGuid = "")))
        assertFalse(XiaodingWaterSafety.maySettle(journal().copy(orderGuid = "paid-order")))
        assertFalse(XiaodingWaterSafety.mayStopAndCollect(journal(WaterStep.SETTLING)))
        assertFalse(XiaodingWaterSafety.mayStopAndCollect(journal(WaterStep.SETTLED_AWAIT_CLEAR)))
        assertFalse(XiaodingWaterSafety.mayStopAndCollect(journal(WaterStep.CLEARING)))
    }
    @Test fun serverConfirmedPositiveOrderIsRequiredForDeviceClear() {
        val ready = journal(WaterStep.SETTLED_AWAIT_CLEAR).copy(orderGuid = "paid-order", settledAmount = "0.123")
        assertTrue(XiaodingWaterSafety.mayClear(ready))
        assertTrue(XiaodingWaterSafety.mayClear(ready.copy(step = WaterStep.CLEARING)))
        assertFalse(XiaodingWaterSafety.mayClear(ready.copy(orderGuid = "")))
        assertFalse(XiaodingWaterSafety.mayClear(ready.copy(settledAmount = "0")))
        assertFalse(XiaodingWaterSafety.mayClear(ready.copy(step = WaterStep.SETTLING)))
        assertFalse(XiaodingWaterSafety.mayClear(ready.copy(recordHex = "")))
    }
    @Test fun otherUserOtherDeviceOtherTimeAndZeroAmountNeverSettleOrClear() {
        XiaodingWaterSafety.verifyRecord(journal(), record())
        for (invalid in listOf(record(uid = 43), record(device = 10), record(money = 0), record(time = "261103120001"), record().copy(accountType = 1), record().copy(projectNo = 8)))
            assertThrows(IllegalArgumentException::class.java) { XiaodingWaterSafety.verifyRecord(journal(), invalid) }
    }
    @Test fun restoringJournalPreservesUncertainStageAndExactRecordIdentity() {
        val original = journal(WaterStep.SETTLING)
        val restored = WaterJournal.parse(original.json())
        assertEquals(original, restored)
        assertFalse(XiaodingWaterSafety.mayAuthorize(restored)); assertFalse(XiaodingWaterSafety.maySettle(restored)); assertFalse(XiaodingWaterSafety.mayClear(restored))
        assertThrows(IllegalArgumentException::class.java) { WaterJournal.parse(original.json().replace("C47F00000001", "000000000000")) }
    }
    @Test fun publishedHoursRespectCrossMidnightAndDisabledOutsideTimes() {
        val day = JSONObject().put("beginTime1", "23:00:00").put("endTime1", "02:00:00").put("isDisable", 1)
        val device = JSONObject().put("waterSupply", JSONObject().put("2026-11-03", day).toString())
        assertEquals(1, XiaodingWaterSafety.businessHours(device, Instant.parse("2026-11-02T17:00:00Z")))
        assertEquals(-1, XiaodingWaterSafety.businessHours(device, Instant.parse("2026-11-03T04:00:00Z")))
        day.put("isDisable", 0); device.put("waterSupply", JSONObject().put("2026-11-03", day).toString())
        assertEquals(0, XiaodingWaterSafety.businessHours(device, Instant.parse("2026-11-03T04:00:00Z")))
    }
}
