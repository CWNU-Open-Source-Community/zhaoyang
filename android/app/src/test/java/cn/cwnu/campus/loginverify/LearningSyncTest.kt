package cn.cwnu.campus.loginverify

import android.os.Looper
import android.webkit.WebView
import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [31])
class LearningSyncTest {
    private fun entry(id: String) = "https://mooc1-1.chaoxing.com/mooc-ans/visit/stucoursemiddle?courseid=$id&clazzid=201&cpi=301&vc=1&ismooc2=1&v=2"
    private fun home(id: String) = "https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu?courseid=$id&clazzid=201&cpi=301"
    private fun list(id: String) = "https://mooc1.chaoxing.com/mooc2/work/list?courseId=$id&classId=201&cpi=301"
    private val task = "https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=101&classId=201&cpi=301&workId=401&answerId=501&enc=synthetic"
    private fun directory() = JSONObject().put("state", "directory").put("data", JSONObject().put("accountKey", "301").put("courses",
        org.json.JSONArray(listOf("101", "102").map { JSONObject().put("courseId", it).put("classId", "201").put("accountKey", "301").put("url", entry(it)) })))
    private fun land(web: WebView, url: String) {
        web.loadUrl(url)
        val client = Shadows.shadowOf(web).webViewClient
        client.onPageStarted(web, url, null); client.onPageFinished(web, url)
        Shadows.shadowOf(Looper.getMainLooper()).idle()
    }
    private fun respond(web: WebView, value: JSONObject) = Shadows.shadowOf(web).lastEvaluatedJavascriptCallback.onReceiveValue(JSONObject.quote(value.toString()))

    @Test fun batchFollowsActualLinksReadsPreviewTimeAndKeepsOneFailedCourseOutOfResults() {
        var result: LearningBatch? = null
        val progress = mutableListOf<String>()
        val session = LearningWebSession(ApplicationProvider.getApplicationContext(), { result = it }, { progress.add(it) })
        try {
            val web = session.container.getChildAt(0) as WebView
            Shadows.shadowOf(web).performNoPageLoadClientCallbacks()
            session.resume()
            land(web, "https://mooc1-1.chaoxing.com/visit/interaction")
            respond(web, directory())
            assertEquals(entry("101"), Shadows.shadowOf(web).lastLoadedUrl)
            land(web, home("101"))
            respond(web, JSONObject().put("state", "context").put("data", JSONObject().put("courseId", "101").put("classId", "201").put("accountKey", "301")
                .put("name", "合成课程1").put("workListUrl", list("101"))))
            land(web, list("101"))
            val data = JSONObject("""{"schemaVersion":1,"source":"chaoxing","accountKey":"301","collectedAt":"2026-11-02T08:00:00.000Z",
                "courses":[{"id":"101","classId":"201","name":"合成课程1","complete":true,"tasks":[
                {"id":"401","title":"合成作业","statusText":"未交","deadline":null,"url":"$task"}]}]}""")
            val tasks = data.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks")
            val secondTask = task.replace("workId=401", "workId=402").replace("answerId=501", "answerId=502")
            tasks.put(JSONObject(tasks.getJSONObject(0).toString()).put("id", "402").put("title", "合成作业2").put("url", secondTask))
            respond(web, JSONObject().put("state", "ready").put("data", data))
            assertEquals(task, Shadows.shadowOf(web).lastLoadedUrl)
            land(web, "https://mooc1.chaoxing.com/mooc-ans/mooc2/work/preview?courseId=101&classId=201&cpi=301&workId=401&enc=synthetic")
            respond(web, JSONObject().put("state", "metadata").put("data", JSONObject().put("deadlineText", "10-29 15:49").put("timeText", "作答时间:10-25 15:48至10-29 15:49")))
            assertEquals(secondTask, Shadows.shadowOf(web).lastLoadedUrl)
            land(web, "https://mooc1.chaoxing.com/mooc-ans/mooc2/work/preview?courseId=101&classId=201&cpi=301&workId=402&enc=synthetic")
            respond(web, JSONObject().put("state", "error"))
            assertEquals(entry("102"), Shadows.shadowOf(web).lastLoadedUrl)
            land(web, home("102"))
            respond(web, JSONObject().put("state", "error"))
            val finished = result!!
            assertEquals(2, finished.total)
            assertEquals(1, finished.reads.size)
            assertEquals(1, finished.failures.size)
            val saved = LearningParser.parse(finished.reads.single().text, finished.reads.single().identity)
            assertEquals("10-29 15:49", saved.courses.single().tasks.first().deadlineText)
            assertEquals("未交", saved.courses.single().tasks.last().statusText)
            assertNull(saved.courses.single().tasks.last().deadlineText)
            assertTrue(progress.any { it.contains("2/2") })
        } finally { session.destroy() }
    }

    @Test fun pausedSessionIgnoresAnAlreadyPendingDirectoryCallback() {
        var result: LearningBatch? = null
        val session = LearningWebSession(ApplicationProvider.getApplicationContext(), { result = it }, {})
        try {
            val web = session.container.getChildAt(0) as WebView
            Shadows.shadowOf(web).performNoPageLoadClientCallbacks()
            session.resume(); land(web, "https://mooc1-1.chaoxing.com/visit/interaction")
            session.pause(); respond(web, directory())
            assertEquals("https://mooc1-1.chaoxing.com/visit/interaction", Shadows.shadowOf(web).lastLoadedUrl)
            assertNull(result)
        } finally { session.destroy() }
    }
}
