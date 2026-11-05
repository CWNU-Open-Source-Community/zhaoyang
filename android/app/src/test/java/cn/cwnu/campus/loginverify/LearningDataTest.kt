package cn.cwnu.campus.loginverify

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class LearningDataTest {
    private val expected = LearningIdentity("101", "201", "301")
    private val taskUrl = "https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=101&classId=201&cpi=301&workId=401&answerId=501&enc=synthetic"
    private fun json() = JSONObject("""{"schemaVersion":1,"source":"chaoxing","accountKey":"301","collectedAt":"2026-11-02T08:00:00.000Z",
        "courses":[{"id":"101","classId":"201","name":"合成课程","complete":true,"tasks":[
        {"id":"401","title":"合成作业","statusText":"待批阅","deadline":null,"url":"$taskUrl"}]}]}""")
    private fun rejects(block: (JSONObject) -> Unit) {
        try { LearningParser.parse(json().also(block).toString(), expected); fail("Expected invalid import rejection") } catch (_: Exception) { }
    }

    @Test fun syncDeepLinkAcceptsOnlyTheFixedAction() {
        assertTrue(LearningPolicy.isSyncLink("cwnu://learning/sync"))
        for (url in listOf("https://learning/sync", "cwnu://learning/sync?url=https://evil.test", "cwnu://person@learning/sync",
            "cwnu://learning:443/sync", "cwnu://learning/sync/other", "cwnu://learning/sync#fragment", "cwnu://learning/%73ync")) {
            assertFalse(url, LearningPolicy.isSyncLink(url))
        }
    }

    @Test fun optionalDeadlineTextStaysRawAndBounded() {
        val input = json()
        val task = input.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0)
        task.put("deadlineText", "10-29 15:49").put("timeText", "作答时间:10-25 15:48至10-29 15:49")
        val parsed = LearningParser.parse(input.toString(), expected).courses.single().tasks.single()
        assertEquals("10-29 15:49", parsed.deadlineText)
        assertEquals("作答时间:10-25 15:48至10-29 15:49", parsed.timeText)
        assertNull(LearningParser.parse(json().toString(), expected).courses.single().tasks.single().deadlineText)
        rejects { it.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0).put("deadlineText", "x".repeat(81)) }
    }

    @Test fun migrationAddsNullableTimeColumnsWithoutDeletingOldTasks() {
        val helper = FrameworkSQLiteOpenHelperFactory().create(SupportSQLiteOpenHelper.Configuration.builder(ApplicationProvider.getApplicationContext())
            .name(null).callback(object : SupportSQLiteOpenHelper.Callback(1) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL("CREATE TABLE learning_tasks (id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL)")
                    db.execSQL("INSERT INTO learning_tasks (id,title) VALUES ('synthetic-id','synthetic-title')")
                }
                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            }).build())
        try {
            val db = helper.writableDatabase
            LearningRepository.MIGRATION_1_2.migrate(db)
            db.query("SELECT title,deadlineText,timeText FROM learning_tasks").use {
                assertTrue(it.moveToFirst()); assertEquals("synthetic-title", it.getString(0)); assertTrue(it.isNull(1)); assertTrue(it.isNull(2))
            }
        } finally { helper.close() }
    }

    @Test fun exactHttpsPagesAndTaskLinksStaySeparateFromSchoolPolicies() {
        assertTrue(LearningPolicy.allowsCapture("https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu"))
        assertTrue(LearningPolicy.allowsCapture("https://mooc1.chaoxing.com/mooc2/work/list"))
        assertFalse(LearningPolicy.allowsCapture(taskUrl))
        assertFalse(LearningPolicy.allowsNavigation(taskUrl))
        assertFalse(LearningPolicy.allowsCapture("https://mooc1.chaoxing.com/mooc2/work/list/other"))
        for (url in listOf(taskUrl.replace("https:", "http:"), taskUrl.replace("mooc1.chaoxing.com", "mooc1.chaoxing.com.evil.test"),
            taskUrl.replace("mooc1.chaoxing.com", "person@mooc1.chaoxing.com"), taskUrl + "#fragment", taskUrl + "&enc=duplicate",
            taskUrl.replace("answerId=501", "answerId="), taskUrl.replace("/mooc-ans/mooc2/work/task", "/mooc-ans/mooc2/work/%74ask"))) {
            assertFalse(url, LearningPolicy.isTask(url))
        }
        assertEquals(expected, LearningPolicy.identity(taskUrl))
        assertFalse(LoginPolicy.allowsNavigation(LearningPolicy.ENTRY))
        assertFalse(AcademicPolicy.allowsNavigation(LearningPolicy.ENTRY))
    }

    @Test fun parserBindsAccountCourseClassAndKeepsStatusWithoutInventingDeadline() {
        val snapshot = LearningParser.parse(json().toString(), expected)
        assertEquals(64, snapshot.accountId.length)
        assertEquals("待批阅", snapshot.courses.single().tasks.single().statusText)
        rejects { it.put("accountKey", "other") }
        rejects { it.getJSONArray("courses").getJSONObject(0).put("classId", "other") }
        rejects { it.getJSONArray("courses").getJSONObject(0).put("complete", false) }
        rejects { it.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0).put("url", taskUrl + "&courseId=other") }
        rejects { it.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0).put("deadline", "2026-11-30") }
        rejects { it.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").put(it.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0)) }
        val unknown = json().also { it.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0).put("statusText", "未知状态原文") }
        assertEquals("未知状态原文", LearningParser.parse(unknown.toString(), expected).courses.single().tasks.single().statusText)
    }

    @Test fun roomMergesCoursesSeparatesAccountsAndRollsBackInvalidReplacement() {
        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), LearningDatabase::class.java).allowMainThreadQueries().build()
        val repository = LearningRepository(ApplicationProvider.getApplicationContext(), db)
        try {
            val first = LearningParser.parse(json().toString(), expected)
            val firstCourse = first.courses.single()
            repository.merge(first)
            val second = first.copy(courses = listOf(firstCourse.copy(id = "102", tasks = emptyList())))
            repository.merge(second)
            val other = first.copy(accountId = "synthetic-other-account")
            repository.merge(other)
            val saved = repository.read()
            assertEquals(2, saved.size)
            assertEquals(2, saved.single { it.accountId == first.accountId }.courses.size)
            val replacement = first.copy(courses = listOf(firstCourse.copy(collectedAt = firstCourse.collectedAt + 1, tasks = emptyList())))
            repository.merge(replacement)
            assertEquals(2, repository.read().single { it.accountId == first.accountId }.courses.size)
            assertEquals(1, repository.read().single { it.accountId == other.accountId }.courses.single().tasks.size)
            try { repository.merge(first); fail("Expected stale rejection") } catch (_: IllegalStateException) { }
            val duplicate = firstCourse.tasks.single()
            val broken = first.copy(courses = listOf(firstCourse.copy(collectedAt = firstCourse.collectedAt + 2, tasks = listOf(duplicate, duplicate))))
            try { repository.merge(broken); fail("Expected duplicate key rejection") } catch (_: android.database.sqlite.SQLiteConstraintException) { }
            assertTrue(repository.read().single { it.accountId == first.accountId }.courses.single { it.id == "101" }.tasks.isEmpty())
            repository.clear()
            assertTrue(repository.read().isEmpty())
        } finally { repository.close() }
    }
}
