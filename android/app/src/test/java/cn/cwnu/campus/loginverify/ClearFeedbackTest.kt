package cn.cwnu.campus.loginverify

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class ClearFeedbackTest {
    @Test fun bridgeFailurePreservesSyncFeedbackAndReleasesTheBusyState() {
        val report = LearningSyncResult(mapOf("sample" to 1), emptySet())
        val tasks = LearningUiState(syncResult = report, message = "上次同步结果")
        val schedule = TimetableUiState(week = 4, message = "课表校验失败")

        val failedTasks = tasks.afterClear(success = false, reportToScreen = false)
        val failedSchedule = schedule.afterClear(success = false, reportToScreen = false)
        assertEquals(tasks.copy(loading = false), failedTasks)
        assertSame(report, failedTasks.syncResult)
        assertEquals(schedule.copy(loading = false), failedSchedule)
    }

    @Test fun bridgeSuccessDoesNotPublishAnotherNotificationAlongsideTheReceipt() {
        val tasks = LearningUiState(accountId = "sample", message = "正在同步")
            .afterClear(success = true, reportToScreen = false)
        val schedule = TimetableUiState(week = 4, message = "正在同步")
            .afterClear(success = true, reportToScreen = false)
        assertNull(tasks.accountId)
        assertEquals(1, schedule.week)
        assertFalse(tasks.loading || schedule.loading)
        assertEquals("", tasks.message)
        assertEquals("", schedule.message)
    }

    @Test fun nativeScreensStillReportBothOutcomes() {
        for (success in listOf(false, true)) {
            val expected = if (success) "已清除" else "清理失败"
            assertTrue(TimetableUiState().afterClear(success, reportToScreen = true).message.contains(expected))
            assertTrue(LearningUiState().afterClear(success, reportToScreen = true).message.contains(expected))
        }
    }
}
