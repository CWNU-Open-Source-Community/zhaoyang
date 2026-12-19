package cn.cwnu.campus.loginverify

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/** Only display data crosses into the bundled UI. Credentials and signed task URLs stay native. */
internal object NativeSnapshot {
    private fun obj(vararg pairs: Pair<String, Any?>) = JSONObject().apply { pairs.forEach { (key, value) -> put(key, value ?: JSONObject.NULL) } }
    private fun array(values: Iterable<Any>) = JSONArray().apply { values.forEach(::put) }
    fun create(campus: CampusUiState, timetable: TimetableUiState, learning: LearningUiState): JSONObject {
        val card = campus.snapshot
        val selectedLearning = learning.snapshots.find { it.accountId == learning.accountId }
        val report = learning.syncResult
        val displayedAccount = selectedLearning?.accountId
        val scopedStale = report?.stale.orEmpty().filter { it.accountId == displayedAccount }
        val hasScopedResult = report != null && (report.savedByAccount.containsKey(displayedAccount) || scopedStale.isNotEmpty())
        return obj(
            "campus" to obj("state" to if (card != null) "connected" else "disconnected", "message" to campus.message,
                "updatedAt" to card?.updatedAt, "sessionAvailable" to (card != null),
                "student" to card?.let { obj("displayName" to it.name, "department" to it.department, "studentNumberMasked" to it.maskedNumber, "campusName" to "") },
                "card" to card?.let { obj("balanceFen" to it.balanceFen, "statusText" to it.status) },
                "electricity" to null, "transactions" to null,
                "capabilities" to obj("qr" to (card != null), "transactions" to (card != null), "electricity" to (card != null))),
            "campusPending" to campus.busy,
            "timetable" to timetable.data?.let(::timetable), "timetableLoading" to timetable.loading,
            "timetableMessage" to timetable.message,
            "timetableClearScope" to obj("accounts" to timetable.terms.distinctBy { it.accountId }.size, "terms" to timetable.terms.size),
            "learningClearScope" to obj("accounts" to learning.snapshots.size, "courses" to learning.snapshots.sumOf { it.courses.size }),
            "learning" to selectedLearning?.let(::learning), "learningAccountId" to selectedLearning?.accountId,
            "learningCourseCollectedAt" to JSONObject().apply { selectedLearning?.courses?.forEach { put(JSONArray(listOf(it.id, it.classId)).toString(), Instant.ofEpochMilli(it.collectedAt).toString()) } },
            "learningSyncResult" to if (hasScopedResult && report != null) obj(
                "saved" to (report.savedByAccount[displayedAccount] ?: 0), "failures" to scopedStale.size,
                "stale" to array(scopedStale.map { JSONArray(listOf(it.courseId, it.classId)).toString() })
            ) else null,
            "learningLoading" to learning.loading, "learningMessage" to when {
                report == null -> learning.message
                selectedLearning == null -> "本次同步未产生可显示的本机记录，请重试。"
                !hasScopedResult -> "当前显示所选账户的本机记录，本次没有更新此账户。"
                else -> "当前显示所选账户本次同步结果。"
            },
            "electricity" to obj("state" to "official", "message" to null, "updatedAt" to null, "balanceFen" to null, "roomLabel" to "官方电费"),
            "services" to obj("state" to "ready", "message" to null, "items" to array(listOf(
                "wallet" to "充值", "scan" to "扫一扫", "bill" to "账单", "shield" to "挂失补卡", "library" to "图书馆预约",
                "electricity" to "电费充值", "registration" to "缴费服务", "lab" to "实训室预约"
            ).map { (id, title) -> obj("id" to id, "title" to title, "state" to "ready", "href" to null) })),
        )
    }

    private fun timetable(data: TimetableImport): JSONObject = obj(
        "schemaVersion" to 1, "source" to "cwnu-jwxt", "accountKey" to data.accountId,
        "importedAt" to data.importedAt, "currentWeek" to AcademicDates.currentWeek(data.semester),
        "semester" to data.semester.let { obj("id" to it.id, "name" to it.name, "startDate" to it.startDate, "endDate" to it.endDate, "weekCount" to it.weekCount) },
        "courses" to array(data.courses.map { obj("id" to it.id, "code" to it.code, "name" to it.name, "credits" to it.credits,
            "teachers" to JSONArray(it.teachers), "state" to it.state, "published" to it.published) }),
        "sessions" to array(data.sessions.map { obj("id" to it.id, "courseId" to it.courseId, "groupId" to it.groupId,
            "date" to it.date, "week" to it.week, "weekday" to it.weekday, "startUnit" to it.startUnit, "endUnit" to it.endUnit,
            "startTime" to it.startTime, "endTime" to it.endTime, "room" to it.room, "teachers" to JSONArray(it.teachers), "kind" to it.kind) }),
        "units" to array(data.units.map { obj("index" to it.index, "startTime" to it.startTime, "endTime" to it.endTime) }),
    )

    private fun learning(data: LearningSnapshot): JSONObject = obj(
        "schemaVersion" to 1, "source" to "chaoxing", "accountKey" to data.accountId, "nativeAccountId" to data.accountId,
        "collectedAt" to Instant.ofEpochMilli(data.courses.maxOfOrNull { it.collectedAt } ?: 0).toString(),
        "courses" to array(data.courses.map { course -> obj("id" to course.id, "classId" to course.classId, "name" to course.name, "complete" to true,
            "tasks" to array(course.tasks.map { task -> obj("id" to task.id, "title" to task.title, "statusText" to task.statusText,
                "deadline" to null, "deadlineText" to task.deadlineText, "timeText" to task.timeText, "url" to null) })) }),
    )
}
