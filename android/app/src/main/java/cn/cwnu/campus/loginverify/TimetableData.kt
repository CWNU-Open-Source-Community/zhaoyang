package cn.cwnu.campus.loginverify

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal data class AcademicTerm(val id: String, val name: String, val startDate: String, val endDate: String, val weekCount: Int)
internal data class AcademicCourse(val id: String, val code: String, val name: String, val credits: Double?, val teachers: List<String>, val state: String, val published: Boolean)
internal data class AcademicSession(val id: String, val courseId: String, val groupId: String, val date: String, val week: Int, val weekday: Int,
    val startUnit: Int, val endUnit: Int, val startTime: String, val endTime: String, val room: String?, val teachers: List<String>, val kind: String)
internal data class AcademicUnit(val index: Int, val startTime: String, val endTime: String)
internal data class TimetableImport(val accountId: String, val importedAt: Long, val semester: AcademicTerm, val currentWeek: Int,
    val courses: List<AcademicCourse>, val sessions: List<AcademicSession>, val units: List<AcademicUnit>) {
    val publishedSessions get() = sessions.filter { s -> courses.any { it.id == s.courseId && it.published } }
    val unscheduledCourses get() = courses.filter { c -> sessions.none { it.courseId == c.id } }
}

/** Dates, rather than compressed week descriptions, determine the visible day. */
internal object AcademicDates {
    private fun formatter() = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply { isLenient = false; timeZone = TimeZone.getTimeZone("UTC") }
    fun day(value: String): Long {
        require(Regex("\\d{4}-\\d{2}-\\d{2}").matches(value)) { "课表日期格式无效。" }
        val parsed = formatter().parse(value) ?: error("课表日期无效。")
        require(formatter().format(parsed) == value) { "课表日期无效。" }
        return parsed.time / 86_400_000
    }
    fun text(day: Long): String = formatter().format(Date(day * 86_400_000))
    fun today(nowMillis: Long = System.currentTimeMillis()): Long = day(
        SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("Asia/Shanghai") }.format(Date(nowMillis)))
    fun currentWeek(term: AcademicTerm): Int = ((today() - day(term.startDate)) / 7 + 1).toInt().coerceIn(1, term.weekCount)
}

internal object TimetableParser {
    fun parse(text: String): TimetableImport {
        require(text.length <= 8_000_000) { "课表数据过大，请缩小学期范围。" }
        val root = JSONObject(text)
        require(root.integer("schemaVersion") == 1 && root.string("source") == "cwnu-jwxt") { "不支持的教务数据格式。" }
        val account = root.string("accountKey", 200)
        val accountId = MessageDigest.getInstance("SHA-256").digest(account.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
        val imported = root.number("importedAt").toLong()
        require(imported > 0 && imported <= System.currentTimeMillis() + 600_000) { "课表更新时间无效。" }
        val term = root.getJSONObject("semester").let {
            AcademicTerm(it.string("id"), it.string("name"), it.string("startDate"), it.string("endDate"), it.integer("weekCount"))
        }
        val firstDay = AcademicDates.day(term.startDate)
        val lastDay = AcademicDates.day(term.endDate)
        require(term.weekCount in 1..60 && lastDay >= firstDay && lastDay - firstDay < 420) { "学期范围无效。" }
        val currentWeek = root.integer("currentWeek")
        require(currentWeek in 0..term.weekCount) { "当前周次无效。" }
        val courses = root.getJSONArray("courses").objects(2_000).map {
            val credits = if (it.isNull("credits")) null else it.number("credits").toDouble()
            require(credits == null || credits.isFinite() && credits in 0.0..100.0) { "课程学分无效。" }
            require(it.get("published") is Boolean) { "课程发布状态缺失。" }
            AcademicCourse(it.string("id"), it.string("code", allowEmpty = true), it.string("name"), credits,
                it.getJSONArray("teachers").strings(), it.string("state", allowEmpty = true), it.getBoolean("published"))
        }
        require(courses.map { it.id }.distinct().size == courses.size) { "课程标识重复。" }
        val units = root.getJSONArray("units").objects(40).map {
            AcademicUnit(it.integer("index"), it.time("startTime"), it.time("endTime")).also { u ->
                require(u.index in 1..40 && u.startTime < u.endTime) { "作息时间无效。" }
            }
        }.sortedBy { it.index }
        require(units.isNotEmpty() && units.map { it.index }.distinct().size == units.size) { "作息表缺失或重复。" }
        require(units.zipWithNext().all { (a, b) -> a.endTime <= b.startTime }) { "作息时间重叠。" }
        val sessions = root.getJSONArray("sessions").objects(30_000).map {
            AcademicSession(it.string("id"), it.string("courseId"), it.string("groupId", allowEmpty = true), it.string("date"),
                it.integer("week"), it.integer("weekday"), it.integer("startUnit"), it.integer("endUnit"),
                it.time("startTime"), it.time("endTime"), if (it.isNull("room")) null else it.string("room", allowEmpty = true).ifBlank { null },
                it.getJSONArray("teachers").strings(), it.string("kind", allowEmpty = true)).also { s ->
                require(courses.any { c -> c.id == s.courseId }) { "排课关联的课程缺失。" }
                require(AcademicDates.day(s.date) in firstDay..lastDay && s.week in 1..term.weekCount && s.weekday in 1..7) { "排课日期或周次超出学期。" }
                require(s.startUnit <= s.endUnit && units.any { u -> u.index == s.startUnit && u.startTime == s.startTime } &&
                    units.any { u -> u.index == s.endUnit && u.endTime == s.endTime } && s.startTime < s.endTime) { "排课节次与学校作息表不一致。" }
            }
        }
        require(sessions.map { it.id }.distinct().size == sessions.size) { "排课记录标识重复。" }
        return TimetableImport(accountId, imported, term, currentWeek, courses, sessions, units)
    }

    private fun JSONObject.string(key: String, max: Int = 500, allowEmpty: Boolean = false): String {
        val value = get(key)
        require(value is String && value.length <= max && (allowEmpty || value.isNotBlank()) && value.none { it.code < 32 }) { "课表文本字段无效。" }
        return value
    }
    private fun JSONObject.number(key: String): Number {
        val value = get(key)
        require(value is Number && value.toDouble().isFinite()) { "课表数值字段无效。" }
        return value
    }
    private fun JSONObject.integer(key: String): Int {
        val value = number(key).toDouble()
        require(value == value.toInt().toDouble()) { "课表整数值无效。" }
        return value.toInt()
    }
    private fun JSONObject.time(key: String): String = string(key).also {
        require(Regex("(?:[01]\\d|2[0-3]):[0-5]\\d").matches(it)) { "课表时间格式无效。" }
    }
    private fun JSONArray.objects(max: Int): List<JSONObject> {
        require(length() <= max) { "课表记录过多。" }
        return (0 until length()).map { getJSONObject(it) }
    }
    private fun JSONArray.strings(): List<String> {
        require(length() <= 50) { "教师名单过长。" }
        return (0 until length()).map { i ->
            val value = get(i)
            require(value is String && value.length in 1..300 && value.none { it.code < 32 }) { "教师姓名字段无效。" }
            value
        }
    }
}
