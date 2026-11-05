package cn.cwnu.campus.loginverify

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class TimetableDataTest {
    @Test fun campusTodayChangesAtShanghaiMidnightOnAnOverseasPhone() {
        val original = java.util.TimeZone.getDefault()
        try {
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("America/Los_Angeles"))
            val campusMidnight = AcademicDates.day("2026-11-02") * 86_400_000 - 8 * 3_600_000
            assertEquals("2026-11-01", AcademicDates.text(AcademicDates.today(campusMidnight - 1)))
            assertEquals("2026-11-02", AcademicDates.text(AcademicDates.today(campusMidnight)))
        } finally { java.util.TimeZone.setDefault(original) }
    }

    private fun json() = JSONObject("""
        {"schemaVersion":1,"source":"cwnu-jwxt","accountKey":"synthetic-account-A","importedAt":1700000000000,
        "semester":{"id":"term-test","name":"合成测试学期","startDate":"2026-09-07","endDate":"2027-01-24","weekCount":20},"currentWeek":9,
        "courses":[{"id":"c1","code":"CODE1","name":"合成已排课程","credits":2,"teachers":["测试教师"],"state":"SCHEDULED","published":true},
        {"id":"c2","code":"CODE2","name":"合成未排课程","credits":null,"teachers":[],"state":"NOT_SCHEDULED","published":true}],
        "sessions":[{"id":"s1","courseId":"c1","groupId":"g1","date":"2026-09-09","week":1,"weekday":3,"startUnit":1,"endUnit":2,
        "startTime":"08:00","endTime":"09:35","room":null,"teachers":["测试教师"],"kind":"NORMAL"}],
        "units":[{"index":1,"startTime":"08:00","endTime":"08:45"},{"index":2,"startTime":"08:50","endTime":"09:35"}]}
    """.trimIndent())

    private fun rejects(block: (JSONObject) -> Unit) {
        val input = json().also(block)
        try { TimetableParser.parse(input.toString()); fail("Expected invalid import to fail") } catch (_: Exception) { }
    }

    @Test fun preservesUnscheduledCoursesMissingRoomAndActualDates() {
        val input = json()
        input.getJSONArray("sessions").getJSONObject(0).put("week", 2).put("weekday", 1) // A legitimate reschedule can retain academic metadata.
        val data = TimetableParser.parse(input.toString())
        assertEquals(2, data.courses.size)
        assertEquals("c2", data.unscheduledCourses.single().id)
        assertNull(data.sessions.single().room)
        assertEquals("2026-09-09", data.publishedSessions.single().date)
        assertFalse(data.accountId.contains("synthetic-account"))
        assertEquals(64, data.accountId.length)
        input.getJSONArray("courses").getJSONObject(0).put("published", false)
        val unpublished = TimetableParser.parse(input.toString())
        assertEquals(1, unpublished.sessions.size)
        assertTrue(unpublished.publishedSessions.isEmpty())
    }

    @Test fun rejectsCorruptAssociationsDatesUnitsAndDuplicateRecords() {
        rejects { it.getJSONArray("sessions").getJSONObject(0).put("courseId", "missing") }
        rejects { it.getJSONArray("sessions").getJSONObject(0).put("date", "2026-02-30") }
        rejects { it.getJSONArray("sessions").getJSONObject(0).put("startTime", "08:01") }
        rejects { it.getJSONArray("sessions").put(it.getJSONArray("sessions").getJSONObject(0)) }
        rejects { it.getJSONArray("courses").put(it.getJSONArray("courses").getJSONObject(0)) }
        rejects { it.put("units", JSONArray()) }
        rejects { it.put("currentWeek", "9") }
        rejects { it.getJSONArray("courses").getJSONObject(0).put("published", "true") }
    }

    @Test fun roomReplacesOnlyOneAccountSemesterRejectsStaleAndRollsBackFailure() {
        val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), TimetableDatabase::class.java).allowMainThreadQueries().build()
        val repository = TimetableRepository(ApplicationProvider.getApplicationContext(), db)
        try {
            val first = TimetableParser.parse(json().toString())
            repository.replace(first)
            val other = TimetableParser.parse(json().put("accountKey", "synthetic-account-B").toString())
            repository.replace(other)
            assertEquals(2, repository.terms().size)
            assertEquals(1, repository.read(first.accountId, first.semester.id)!!.sessions.size)
            val replacement = first.copy(importedAt = first.importedAt + 1, courses = listOf(first.courses[1]), sessions = emptyList())
            repository.replace(replacement)
            assertTrue(repository.read(first.accountId, first.semester.id)!!.sessions.isEmpty())
            assertEquals(1, repository.read(other.accountId, other.semester.id)!!.sessions.size)
            try { repository.replace(first); fail("Expected stale import rejection") } catch (_: IllegalStateException) { }
            assertEquals(replacement.importedAt, repository.read(first.accountId, first.semester.id)!!.importedAt)
            val broken = first.copy(importedAt = first.importedAt + 2, sessions = listOf(first.sessions.single().copy(courseId = "missing-course")))
            try { repository.replace(broken); fail("Expected foreign key rejection") } catch (_: android.database.sqlite.SQLiteConstraintException) { }
            val retained = repository.read(first.accountId, first.semester.id)!!
            assertEquals(replacement.importedAt, retained.importedAt)
            assertEquals("c2", retained.courses.single().id)
            assertEquals(2, repository.terms().size)
            repository.clear()
            assertTrue(repository.terms().isEmpty())
        } finally { repository.close() }
    }
}
