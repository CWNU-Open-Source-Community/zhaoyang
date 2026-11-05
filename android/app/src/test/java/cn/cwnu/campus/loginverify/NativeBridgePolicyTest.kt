package cn.cwnu.campus.loginverify

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class NativeBridgePolicyTest {
    @Test fun shellServesBundledAssetsAndBlocksRemoteResources() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        var called = false
        val shell = CampusWebShell(context) { _, _ -> called = true }
        fun request(address: String) = object : WebResourceRequest {
            override fun getUrl(): Uri = Uri.parse(address)
            override fun isForMainFrame() = true
            override fun isRedirect() = false
            override fun hasGesture() = false
            override fun getMethod() = "GET"
            override fun getRequestHeaders(): Map<String, String> = emptyMap()
        }
        val client = shell.webView.webViewClient
        assertEquals(403, client.shouldInterceptRequest(shell.webView, request("https://mobile.cwnu.edu.cn/plat/pay"))!!.statusCode)
        val bundled = client.shouldInterceptRequest(shell.webView, request(NativeBridgePolicy.ENTRY))!!
        assertTrue(bundled.data.bufferedReader().use { it.readText() }.contains("<div id=\"root\"></div>"))
        assertTrue(bundled.responseHeaders["Content-Security-Policy"]!!.contains("connect-src 'none'"))
        assertFalse(shell.webView.settings.allowFileAccess)
        assertFalse(shell.webView.settings.allowContentAccess)
        assertFalse(called)
        shell.destroy()
    }
    @Test fun onlyBundledMainDocumentCanCallNativeOperations() {
        assertTrue(NativeBridgePolicy.acceptsMessage(NativeBridgePolicy.ORIGIN, true, NativeBridgePolicy.ENTRY))
        assertFalse(NativeBridgePolicy.acceptsMessage(NativeBridgePolicy.ORIGIN, false, NativeBridgePolicy.ENTRY))
        for (untrusted in listOf("https://mobile.cwnu.edu.cn", "https://appassets.androidplatform.net.evil.test", "http://appassets.androidplatform.net", "https://user@appassets.androidplatform.net", "null"))
            assertFalse(untrusted, NativeBridgePolicy.acceptsMessage(untrusted, true, NativeBridgePolicy.ENTRY))
        for (document in listOf("https://mobile.cwnu.edu.cn/plat/shouyeUser", "file:///android_asset/web/index.html", "${NativeBridgePolicy.ORIGIN}/assets/academic-import.js", "${NativeBridgePolicy.ENTRY}?redirect=1"))
            assertFalse(document, NativeBridgePolicy.acceptsMessage(NativeBridgePolicy.ORIGIN, true, document))
    }
    @Test fun assetsCannotLoadRemoteOrEscapePackagedWebDirectory() {
        assertTrue(NativeBridgePolicy.isAsset("${NativeBridgePolicy.ORIGIN}/assets/web/assets/app.js"))
        for (url in listOf("https://evil.test/app.js", "http://127.0.0.1:5178", "file:///etc/passwd", "${NativeBridgePolicy.ORIGIN}/assets/learning-import.js", "${NativeBridgePolicy.ORIGIN}/assets/web/../notice-sources.json", "${NativeBridgePolicy.ORIGIN}/assets/web/%2e%2e/a")) assertFalse(url, NativeBridgePolicy.isAsset(url))
    }
    @Test fun noGenericNetworkFileOrTokenMethodExists() {
        val valid = NativeBridgePolicy.parse("""{"id":"1","method":"getState","params":{}}""")
        assertEquals("getState", valid.method)
        for (method in listOf("fetch", "readFile", "getToken", "evaluateJavascript", "startWater"))
            assertThrows(IllegalArgumentException::class.java) { NativeBridgePolicy.parse("""{"id":"1","method":"$method","params":{}}""") }
        assertThrows(IllegalArgumentException::class.java) { NativeBridgePolicy.parse("""{"id":"1","method":"getState","params":{"url":"https://evil.test"}}""") }
        assertThrows(IllegalArgumentException::class.java) { NativeBridgePolicy.parse("""{"id":"1","method":"openCampusCode","params":{"token":"x"}}""") }
    }
    @Test fun snapshotsContainRoomDataButNoSignedTaskUrlsOrCredentials() {
        val learning = LearningUiState(loading = false, accountId = "local-hash", snapshots = listOf(LearningSnapshot("local-hash", listOf(
            LearningCourse("course", "class", "测试课程", listOf(LearningTask("task", "测试作业", "未交", "https://mooc1.chaoxing.com/task?enc=SECRET_SENTINEL&cpi=PRIVATE_ACCOUNT")), 1_700_000_000_000)
        ))))
        val output = NativeSnapshot.create(CampusUiState(), TimetableUiState(loading = false), learning)
        val text = output.toString()
        assertFalse(text.contains("SECRET_SENTINEL")); assertFalse(text.contains("PRIVATE_ACCOUNT")); assertFalse(text.contains("access_token"))
        assertEquals("测试作业", output.getJSONObject("learning").getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0).getString("title"))
        assertTrue(output.getJSONObject("learning").getJSONArray("courses").getJSONObject(0).getJSONArray("tasks").getJSONObject(0).isNull("url"))
    }
    @Test fun officialAndPublicViewsHaveSeparateNavigationPolicies() {
        assertTrue(OfficialFeaturePolicy.allowsCampus("https://mobile.cwnu.edu.cn/plat/pay"))
        assertTrue(OfficialFeaturePolicy.allowsPublic("https://scswiki.com/"))
        assertFalse(OfficialFeaturePolicy.allowsPublic("https://scswiki.com.evil.test/"))
        assertFalse(OfficialFeaturePolicy.allowsPublic("javascript:alert(1)"))
        assertFalse(OfficialFeaturePolicy.bootstrap("https://mobile.cwnu.edu.cn.evil.test/plat/shouyeUser"))
        assertFalse(OfficialFeaturePolicy.bootstrap("https://mobile.cwnu.edu.cn/plat/pay"))
    }
    @Test fun publicNoticesKeepExactSchoolHostAndRealDates() {
        val source = JSONObject().put("id", "academic").put("name", "教务处").put("kind", "academic").put("url", "https://jwc.cwnu.edu.cn/index/tzgg.htm")
        val html = """<ul><li id="line_u1_0"><a href="../info/1001/2001.htm" title="测试通知">测试通知</a><span>2026-11-05</span></li></ul>"""
        val parsed = NativeNoticeRepository.parse(html, source, source.getString("url"))
        assertEquals("2026-11-05", parsed.first.single().getString("date"))
        assertEquals("https://jwc.cwnu.edu.cn/info/1001/2001.htm", parsed.first.single().getString("url"))
        assertNull(NativeNoticeRepository.schoolUrl("https://jwc.cwnu.edu.cn.evil.test/info/1/2.htm"))
        assertNull(NativeNoticeRepository.date("2026-02-31"))
    }
}
