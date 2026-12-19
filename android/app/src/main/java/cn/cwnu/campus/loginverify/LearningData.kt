package cn.cwnu.campus.loginverify

import org.json.JSONObject
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

internal data class LearningTask(val id: String, val title: String, val statusText: String, val url: String, val deadlineText: String? = null, val timeText: String? = null)
internal data class LearningCourse(val id: String, val classId: String, val name: String, val tasks: List<LearningTask>, val collectedAt: Long)
internal data class LearningSnapshot(val accountId: String, val courses: List<LearningCourse>)
internal data class LearningRead(val text: String, val identity: LearningIdentity)
internal data class LearningBatch(val reads: List<LearningRead>, val failures: List<String>, val total: Int, val failedScopes: List<LearningIdentity> = emptyList())

internal data class LearningCourseScope(val accountId: String, val courseId: String, val classId: String)
internal data class LearningSyncResult(
    val savedByAccount: Map<String, Int>,
    val stale: Set<LearningCourseScope>,
)

internal object LearningParser {
    fun accountId(account: String): String = MessageDigest.getInstance("SHA-256")
        .digest(("chaoxing:" + account).toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    fun parse(text: String, expected: LearningIdentity? = null): LearningSnapshot {
        require(text.length <= 8_000_000)
        val root = JSONObject(text)
        require(root.get("schemaVersion") is Number && root.getDouble("schemaVersion") == 1.0 && root.string("source") == "chaoxing")
        val account = root.identifier("accountKey")
        if (expected != null) require(account == expected.accountKey)
        val collectedAt = timestamp(root.string("collectedAt"))
        require(collectedAt > 0 && collectedAt <= System.currentTimeMillis() + 600_000)
        val entries = root.getJSONArray("courses")
        require(entries.length() in 1..500 && (expected == null || entries.length() == 1))
        val courses = (0 until entries.length()).map { index ->
            val value = entries.getJSONObject(index)
            val courseId = value.identifier("id")
            val classId = value.identifier("classId")
            if (expected != null) require(courseId == expected.courseId && classId == expected.classId)
            require(value.get("complete") == true)
            val identity = LearningIdentity(courseId, classId, account)
            val tasks = value.getJSONArray("tasks")
            require(tasks.length() <= 1_000)
            val parsed = (0 until tasks.length()).map { i ->
                val task = tasks.getJSONObject(i)
                require(task.has("deadline") && task.isNull("deadline"))
                val taskId = task.identifier("id")
                val url = task.string("url", 8_000)
                require(LearningPolicy.identity(url) == identity && LearningPolicy.taskId(url) == taskId)
                LearningTask(taskId, task.string("title", 500), task.string("statusText", 100), url,
                    task.optionalText("deadlineText", 80), task.optionalText("timeText", 160))
            }
            require(parsed.map { it.id }.distinct().size == parsed.size)
            LearningCourse(courseId, classId, value.string("name", 300), parsed, collectedAt)
        }
        require(courses.map { it.id to it.classId }.distinct().size == courses.size)
        return LearningSnapshot(accountId(account), courses)
    }

    private fun JSONObject.string(key: String, max: Int = 500): String {
        val value = get(key)
        require(value is String && value.isNotBlank() && value.length <= max && value.none { it.code < 32 })
        return value
    }
    private fun JSONObject.identifier(key: String): String = string(key, 160).also { require(LearningPolicy.validId(it)) }
    private fun JSONObject.optionalText(key: String, max: Int): String? = if (!has(key) || isNull(key)) null else string(key, max)
    private fun timestamp(value: String): Long {
        val pattern = when {
            Regex("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z").matches(value) -> "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"
            Regex("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z").matches(value) -> "yyyy-MM-dd'T'HH:mm:ss'Z'"
            else -> error("Invalid collection time")
        }
        val formatter = SimpleDateFormat(pattern, Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("UTC"); isLenient = false }
        val date = formatter.parse(value) ?: error("Invalid collection time")
        require(formatter.format(date) == value)
        return date.time
    }
}
