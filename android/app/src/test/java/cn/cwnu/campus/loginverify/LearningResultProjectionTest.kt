package cn.cwnu.campus.loginverify

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class LearningResultProjectionTest {
    @Test fun onlyStaleKeysForSelectedLocalAccountReachTheShell() {
        val account = "local-fixture"
        val first = LearningCourseScope(account, "course", "class")
        val foreign = LearningCourseScope("different-account", "other", "group")
        val cached = LearningSnapshot(account, listOf(LearningCourse("course", "class", "合成课程", emptyList(), 1234567890000)))
        val other = LearningSnapshot("different-account", emptyList())
        val state = LearningUiState(loading = false, snapshots = listOf(other, cached), accountId = account,
            syncResult = LearningSyncResult(mapOf(account to 2), setOf(first, foreign)))
        val shell = NativeSnapshot.create(CampusUiState(), TimetableUiState(), state)
        val result = shell.getJSONObject("learningSyncResult")
        assertEquals(2, result.getInt("saved"))
        assertEquals(1, result.getInt("failures"))
        assertEquals(1, result.getJSONArray("stale").length())
        assertEquals("[\"course\",\"class\"]", result.getJSONArray("stale").getString(0))
        assertFalse(result.toString().contains("different-account"))
        assertEquals("2009-02-13T23:31:30Z", shell.getJSONObject("learningCourseCollectedAt").getString("[\"course\",\"class\"]"))
        val switched = NativeSnapshot.create(CampusUiState(), TimetableUiState(), state.copy(accountId = "different-account"))
        val second = switched.getJSONObject("learningSyncResult")
        assertEquals(0, second.getInt("saved"))
        assertEquals(1, second.getInt("failures"))
        assertEquals("[\"other\",\"group\"]", second.getJSONArray("stale").getString(0))
        val failedOnly = state.copy(syncResult = LearningSyncResult(emptyMap(), setOf(first)))
        val related = NativeSnapshot.create(CampusUiState(), TimetableUiState(), failedOnly)
        assertEquals(1, related.getJSONObject("learningSyncResult").getInt("failures"))
        val unrelated = NativeSnapshot.create(CampusUiState(), TimetableUiState(), failedOnly.copy(accountId = other.accountId))
        assertTrue(unrelated.isNull("learningSyncResult"))
        assertFalse(unrelated.getString("learningMessage").contains("失败"))
    }
}
