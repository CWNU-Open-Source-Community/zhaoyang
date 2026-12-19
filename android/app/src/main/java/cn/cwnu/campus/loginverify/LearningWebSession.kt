package cn.cwnu.campus.loginverify

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject
import org.json.JSONTokener
import java.io.ByteArrayInputStream

/** The verified directory, course lists and preview headers share the official WebView login. */
@SuppressLint("SetJavaScriptEnabled")
internal class LearningWebSession(
    private val context: Context,
    private val onComplete: (LearningBatch) -> Unit,
    private val onStatus: (String) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private val windows = mutableListOf<WebView>()
    val container = FrameLayout(context)
    private var isForeground = false
    private var destroyed = false
    private var delivered = false
    private var polling = false
    private var injected = false
    private var generation = 0
    private var remaining = 90
    private var deadline = 0L
    private var courseContext: LearningContext? = null
    private data class Target(val identity: LearningIdentity, val url: String)
    private var targets = emptyList<Target>()
    private var courseIndex = -1
    private val reads = mutableListOf<LearningRead>()
    private val failures = mutableListOf<String>()
    private val failedScopes = mutableListOf<LearningIdentity>()
    private val currentTarget get() = targets.getOrNull(courseIndex)
    private var pendingData: JSONObject? = null
    private var metadataIndices = emptyList<Int>()
    private var metadataIndex = -1
    private var courseDeadline = 0L
    private var courseTimeRemaining = 90_000L
    private val courseTimeout = Runnable { if (pendingData != null) finishCourse() else failCourse() }
    private val metadataTimeout = Runnable { finishMetadata(null) }
    private val tick = Runnable { poll(generation) }
    private val active get() = windows.lastOrNull()
    private val asset by lazy { context.assets.open("learning-import.js").bufferedReader().use { it.readText() } }

    init { show(createWindow()); active?.loadUrl(LearningPolicy.ENTRY) }

    private fun createWindow(): WebView = WebView(context).apply {
        WebView.setWebContentsDebuggingEnabled(false)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            // The verified selectors belong to the PC site. Keep this WebView's real Chromium version.
            userAgentString = WebSettings.getDefaultUserAgent(context)
                .replace(Regex("\\([^)]*Android[^)]*\\)"), "(X11; Linux x86_64)")
                .replace("Version/4.0 ", "").replace(" Mobile ", " ")
            useWideViewPort = true
            loadWithOverviewMode = true
            allowFileAccess = false
            allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(true)
            setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                if (destroyed || view !== active || !this@LearningWebSession.isForeground || !isUserGesture || windows.size >= 4) return false
                val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
                stopPolling()
                injected = false
                show(createWindow())
                transport.webView = active
                resultMsg.sendToTarget()
                return true
            }
            override fun onCloseWindow(window: WebView) { if (window === active && windows.size > 1) closeTop() }
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val blocked = if (request.isForMainFrame) !allowsNavigation(request.url.toString()) else !LearningPolicy.allowsResource(request.url.toString())
                if (blocked && request.isForMainFrame && pendingData != null) {
                    val oldIndex = metadataIndex
                    val oldGeneration = generation
                    handler.post { if (isForeground && generation == oldGeneration && pendingData != null && metadataIndex == oldIndex) finishMetadata(null) }
                } else if (blocked && request.isForMainFrame) onStatus("已停止不支持的页面跳转。")
                return blocked
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (LearningPolicy.allowsResource(request.url.toString())) return null
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (view !== active) return
                stopPolling(); injected = false; remaining = 90; deadline = 0
                if (!allowsNavigation(url)) {
                    view.stopLoading()
                    if (isForeground) { if (pendingData != null) finishMetadata(null) else fail() }
                    return
                }
                if (!isForeground) return
                val identity = LearningPolicy.identity(url, home = LearningPolicy.isHome(url))
                if ((LearningPolicy.isHome(url) || LearningPolicy.isWorkList(url)) && currentTarget != null && identity != currentTarget?.identity) { view.stopLoading(); failCourse(); return }
                if (identity != courseContext?.identity) courseContext = null
                progress()
            }
            override fun onPageFinished(view: WebView, url: String?) { if (view === active) startPolling() }
            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                if (view !== active) return
                if (canCapture(url)) startPolling() else { stopPolling(); injected = false }
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                handler.cancel()
                if (view === active && isForeground && currentRequest(error.url)) { stopPolling(); fail() }
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (view === active && isForeground && request.isForMainFrame && currentRequest(request.url.toString())) { stopPolling(); fail() }
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (view === active && isForeground && request.isForMainFrame && currentRequest(request.url.toString())) { stopPolling(); fail() }
            }
        }
    }

    private fun show(view: WebView) {
        container.removeAllViews(); windows.add(view)
        container.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
    fun goBack(): Boolean {
        val view = active ?: return false
        if (view.canGoBack()) { stopPolling(); view.goBack(); return true }
        if (windows.size > 1) { closeTop(); return true }
        return false
    }
    private fun closeTop() {
        stopPolling(); injected = false; remaining = 90; deadline = 0
        dispose(windows.removeAt(windows.lastIndex)); container.removeAllViews()
        active?.let { container.addView(it); startPolling() }
    }
    fun retry() {
        stopPolling(); remaining = 90; deadline = 0; injected = false
        if (canCapture(active?.url)) startPolling() else active?.reload()
    }
    fun resume() {
        if (destroyed || isForeground) return
        isForeground = true; active?.onResume(); deadline = 0
        if (currentTarget != null) {
            courseDeadline = SystemClock.elapsedRealtime() + courseTimeRemaining
            handler.postDelayed(courseTimeout, courseTimeRemaining)
            if (pendingData != null) handler.postDelayed(metadataTimeout, 12_000)
        }
        startPolling()
    }
    fun pause() {
        isForeground = false
        if (courseDeadline > 0) courseTimeRemaining = (courseDeadline - SystemClock.elapsedRealtime()).coerceAtLeast(1)
        stopPolling(); handler.removeCallbacks(courseTimeout); handler.removeCallbacks(metadataTimeout); windows.forEach { it.onPause() }
    }
    private fun startPolling() {
        if (destroyed || delivered || polling || !isForeground || !canCapture(active?.url)) return
        if (deadline == 0L) deadline = SystemClock.elapsedRealtime() + 90_000
        if (remaining <= 0 || SystemClock.elapsedRealtime() >= deadline) { fail(); return }
        polling = true; handler.post(tick)
    }
    private fun stopPolling() { generation++; polling = false; handler.removeCallbacks(tick) }

    private fun poll(current: Int) {
        val view = active ?: return
        if (current != generation || destroyed || delivered || !isForeground || !canCapture(view.url)) return
        if (remaining-- <= 0 || SystemClock.elapsedRealtime() >= deadline) { stopPolling(); fail(); return }
        val script = try {
            if (!injected) "$GUARD\n$asset\n;window.CwnuLearningImport = CwnuLearningImport; return window.CwnuLearningImport.start(${contextJson()});})()"
            else "$GUARD return window.CwnuLearningImport.poll();})()"
        } catch (_: Exception) { stopPolling(); onStatus("学习通导入组件无法读取，请重新安装应用。"); return }
        view.evaluateJavascript(script) { result ->
            if (current != generation || destroyed || delivered || !isForeground || active !== view || !canCapture(view.url)) return@evaluateJavascript
            val payload = try { (JSONTokener(result ?: "null").nextValue() as? String)?.let { JSONObject(it) } } catch (_: Exception) { null }
            if (payload != null) injected = true
            when (payload?.optString("state")) {
                "navigate" -> {
                    val url = payload.optString("url")
                    if (!LearningPolicy.isInteraction(url)) { fail(); return@evaluateJavascript }
                    stopPolling(); view.loadUrl(url)
                }
                "directory" -> {
                    try {
                        val data = payload.getJSONObject("data")
                        val account = data.getString("accountKey")
                        val entries = data.getJSONArray("courses")
                        require(entries.length() in 1..500)
                        val found = (0 until entries.length()).map { i ->
                            val item = entries.getJSONObject(i)
                            val url = item.getString("url")
                            require(LearningPolicy.isCourseEntry(url))
                            val identity = LearningPolicy.identity(url, home = true) ?: error("Missing course identity")
                            require(identity.accountKey == account && item.getString("courseId") == identity.courseId && item.getString("classId") == identity.classId)
                            Target(identity, url)
                        }
                        require(found.map { it.identity }.distinct().size == found.size)
                        if (targets.isEmpty()) { targets = found; courseIndex = -1; nextCourse() }
                        else if (currentTarget?.identity?.accountKey == account) active?.loadUrl(currentTarget?.url ?: LearningPolicy.ENTRY)
                        else fail()
                    } catch (_: Exception) { fail() }
                }
                "context" -> {
                    val data = payload.optJSONObject("data")
                    val identity = LearningPolicy.identity(view.url, home = true)
                    if (data == null || identity == null || data.optString("courseId") != identity.courseId || data.optString("classId") != identity.classId || data.optString("accountKey") != identity.accountKey) {
                        fail(); return@evaluateJavascript
                    }
                    val name = data.optString("name").take(300).takeIf { it.none { c -> c.code < 32 } }.orEmpty()
                    if (currentTarget == null || identity != currentTarget?.identity) { fail(); return@evaluateJavascript }
                    courseContext = LearningContext(identity, name)
                    progress()
                    val url = data.optString("workListUrl")
                    if (url.isNotBlank()) {
                        if (!LearningPolicy.isWorkList(url) || LearningPolicy.identity(url) != identity) { fail(); return@evaluateJavascript }
                        stopPolling(); view.loadUrl(url)
                    } else handler.postDelayed(tick, 1_000)
                }
                "ready" -> {
                    val data = payload.optJSONObject("data")
                    val expected = currentTarget?.identity
                    if (data == null || expected == null) { fail(); return@evaluateJavascript }
                    try {
                        LearningParser.parse(data.toString(), expected)
                        pendingData = data
                        val tasks = data.getJSONArray("courses").getJSONObject(0).getJSONArray("tasks")
                        metadataIndices = (0 until tasks.length()).filter { tasks.getJSONObject(it).getString("statusText") == "未交" }
                        metadataIndex = -1
                        nextMetadata()
                    } catch (_: Exception) { failCourse() }
                }
                "metadata" -> finishMetadata(payload.optJSONObject("data"))
                "error" -> fail()
                else -> handler.postDelayed(tick, 1_000)
            }
        }
    }
    private fun contextJson(): String {
        val identity = currentTarget?.identity
        val value = identity?.let { JSONObject().put("courseId", it.courseId).put("classId", it.classId).put("accountKey", it.accountKey).put("name", courseContext?.name.orEmpty()) }
        metadataTask()?.let { value?.put("workId", it.getString("id"))?.put("title", it.getString("title")) }
        return JSONObject().put("sync", true).put("course", value ?: JSONObject.NULL).toString()
    }
    private fun metadataTask(): JSONObject? = pendingData?.getJSONArray("courses")?.getJSONObject(0)?.getJSONArray("tasks")?.let { tasks ->
        metadataIndices.getOrNull(metadataIndex)?.let { tasks.getJSONObject(it) }
    }
    private fun canCapture(url: String?): Boolean = LearningPolicy.allowsCapture(url) || pendingData != null && LearningPolicy.isPreview(url)
    private fun allowsNavigation(url: String?): Boolean {
        val task = metadataTask() ?: return LearningPolicy.allowsNavigation(url)
        val identity = currentTarget?.identity ?: return false
        return LearningPolicy.identity(url) == identity && ((LearningPolicy.isTask(url) && LearningPolicy.taskId(url) == task.optString("id")) ||
            (LearningPolicy.isPreview(url) && LearningPolicy.previewTaskId(url) == task.optString("id")))
    }
    private fun currentRequest(url: String?): Boolean = currentTarget?.let {
        if (pendingData != null) allowsNavigation(url) else LearningPolicy.identity(url, LearningPolicy.isHome(url) || LearningPolicy.isCourseEntry(url)) == it.identity
    } ?: true
    private fun nextCourse() {
        stopPolling(); handler.removeCallbacks(courseTimeout); handler.removeCallbacks(metadataTimeout)
        pendingData = null; metadataIndices = emptyList(); metadataIndex = -1; courseContext = null
        courseIndex++
        if (courseIndex >= targets.size) {
            delivered = true; courseDeadline = 0
            CookieManager.getInstance().flush()
            onComplete(LearningBatch(reads.toList(), failures.toList(), targets.size, failedScopes.toList())); return
        }
        courseTimeRemaining = 90_000; courseDeadline = SystemClock.elapsedRealtime() + courseTimeRemaining
        if (isForeground) handler.postDelayed(courseTimeout, courseTimeRemaining)
        progress(); active?.loadUrl(currentTarget!!.url)
    }
    private fun progress() {
        if (currentTarget == null) onStatus("请完成学习通登录，登录后将自动同步目录可见课程。")
        else onStatus("正在同步 ${courseIndex + 1}/${targets.size} · ${courseContext?.name?.ifBlank { null } ?: "课程 ${currentTarget!!.identity.courseId}"}" +
            if (pendingData != null) " · 读取作业时间 ${metadataIndex + 1}/${metadataIndices.size}" else " · 已完成 ${reads.size}，失败 ${failures.size}")
    }
    private fun failCourse() {
        if (currentTarget == null) { stopPolling(); onStatus("课程目录读取失败，可点击重试。原有本机数据保留。"); return }
        failedScopes.add(currentTarget!!.identity)
        failures.add(courseContext?.name?.ifBlank { null } ?: "课程 ${currentTarget!!.identity.courseId}")
        nextCourse()
    }
    private fun nextMetadata() {
        stopPolling(); handler.removeCallbacks(metadataTimeout)
        metadataIndex++
        val task = metadataTask()
        if (task == null) { finishCourse(); return }
        progress()
        if (isForeground) handler.postDelayed(metadataTimeout, 12_000)
        active?.loadUrl(task.getString("url"))
    }
    private fun finishMetadata(data: JSONObject?) {
        val task = metadataTask() ?: return
        handler.removeCallbacks(metadataTimeout)
        val deadlineText = data?.optString("deadlineText")?.takeIf { it.isNotBlank() && it != "null" && it.length <= 80 && it.none { c -> c.code < 32 } }
        val timeText = data?.optString("timeText")?.takeIf { it.isNotBlank() && it != "null" && it.length <= 160 && it.none { c -> c.code < 32 } }
        if (deadlineText != null) task.put("deadlineText", deadlineText)
        if (timeText != null) task.put("timeText", timeText)
        nextMetadata()
    }
    private fun finishCourse() {
        val data = pendingData
        val expected = currentTarget?.identity
        if (data != null && expected != null) reads.add(LearningRead(data.toString(), expected))
        else { failCourse(); return }
        nextCourse()
    }
    private fun fail() { stopPolling(); if (pendingData != null) finishMetadata(null) else failCourse() }
    fun destroy() {
        if (destroyed) return
        destroyed = true; isForeground = false; stopPolling(); courseContext = null
        handler.removeCallbacks(courseTimeout); handler.removeCallbacks(metadataTimeout); pendingData = null; reads.clear(); targets = emptyList()
        windows.forEach(::dispose); windows.clear(); container.removeAllViews()
    }
    private fun dispose(view: WebView) {
        view.stopLoading(); (view.parent as? ViewGroup)?.removeView(view)
        view.webChromeClient = null; view.webViewClient = WebViewClient(); view.destroy()
    }
    private companion object {
        val GUARD = """(() => {
            const p = location.pathname, h = location.hostname;
            const allowed = (h === 'i.chaoxing.com' && p === '/base') || (h === 'mooc1-1.chaoxing.com' && p === '/visit/interaction') ||
                (h === 'mooc2-ans.chaoxing.com' && p === '/mooc2-ans/mycourse/stu') || (h === 'mooc1.chaoxing.com' && (p === '/mooc2/work/list' || p === '/mooc-ans/mooc2/work/preview'));
            if (window !== window.top || location.protocol !== 'https:' || (location.port !== '' && location.port !== '443') || !allowed) return null;
        """.trimIndent()
    }
}
