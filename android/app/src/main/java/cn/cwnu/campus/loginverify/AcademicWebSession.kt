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

/** Reads normalized timetable JSON only. Credentials and cookies stay in the school's WebView. */
@SuppressLint("SetJavaScriptEnabled")
internal class AcademicWebSession(
    private val context: Context,
    private val onData: (String) -> Unit,
    private val onStatus: (String) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private val windows = mutableListOf<WebView>()
    val container = FrameLayout(context)
    private var foreground = false
    private var destroyed = false
    private var delivered = false
    private var polling = false
    private var injected = false
    private var generation = 0
    private var remaining = 90
    private var deadline = 0L
    private val tick = Runnable { poll(generation) }
    private val active get() = windows.lastOrNull()
    private val asset by lazy { context.assets.open("academic-import.js").bufferedReader().use { it.readText() } }

    init { show(createWindow()); active?.loadUrl(AcademicPolicy.VPN_ENTRY) }

    private fun createWindow(): WebView = WebView(context).apply {
        WebView.setWebContentsDebuggingEnabled(false)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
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
                if (destroyed || view !== active || !this@AcademicWebSession.foreground || !isUserGesture || windows.size >= 4) return false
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
                val blocked = !AcademicPolicy.allowsNavigation(request.url.toString())
                if (blocked && request.isForMainFrame) onStatus("已停止非学校 HTTPS 页面跳转。请使用学校门户的教务入口。")
                return blocked
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (AcademicPolicy.allowsNavigation(request.url.toString())) return null
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (view !== active) return
                stopPolling()
                injected = false
                remaining = 90
                deadline = 0
                if (!AcademicPolicy.allowsNavigation(url)) {
                    view.stopLoading()
                    onStatus("页面地址不属于学校 HTTPS 域名。")
                } else onStatus(if (AcademicPolicy.allowsCapture(url)) "已进入学生课表，正在读取当前学期…" else "请完成学校认证，进入教务系统的“学生课表”。")
            }
            override fun onPageFinished(view: WebView, url: String?) { if (view === active) startPolling() }
            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                if (view !== active) return
                if (AcademicPolicy.allowsCapture(url)) startPolling() else { stopPolling(); injected = false }
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                handler.cancel()
                if (view === active) { stopPolling(); onStatus("学校页面证书校验失败，连接已取消。") }
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (view === active && request.isForMainFrame) { stopPolling(); onStatus("学校页面未能加载，请检查网络后重试或返回学校门户。") }
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (view === active && request.isForMainFrame) { stopPolling(); onStatus("学校页面暂时不可用，可稍后重试。") }
            }
        }
    }

    private fun show(view: WebView) {
        container.removeAllViews()
        windows.add(view)
        container.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    fun goBack(): Boolean {
        val view = active ?: return false
        if (view.canGoBack()) { stopPolling(); view.goBack(); return true }
        if (windows.size > 1) { closeTop(); return true }
        return false
    }

    private fun closeTop() {
        stopPolling()
        injected = false
        remaining = 90
        deadline = 0
        dispose(windows.removeAt(windows.lastIndex))
        container.removeAllViews()
        active?.let { container.addView(it); startPolling() }
    }

    fun portal() { stopPolling(); active?.loadUrl(AcademicPolicy.PORTAL_URL) }
    fun retry() {
        stopPolling()
        remaining = 90
        deadline = 0
        injected = false
        if (AcademicPolicy.allowsCapture(active?.url)) startPolling()
        else { onStatus("请先进入教务系统的“学生课表”，再点击检查导入。"); active?.reload() }
    }

    fun resume() { if (!destroyed) { foreground = true; active?.onResume(); deadline = 0; startPolling() } }
    fun pause() { foreground = false; stopPolling(); windows.forEach { it.onPause() } }

    private fun startPolling() {
        if (destroyed || delivered || polling || !foreground || !AcademicPolicy.allowsCapture(active?.url)) return
        if (deadline == 0L) deadline = SystemClock.elapsedRealtime() + 90_000
        if (remaining <= 0 || SystemClock.elapsedRealtime() >= deadline) {
            onStatus("读取超时，请确认学生课表已加载，再点击“检查导入”。")
            return
        }
        polling = true
        handler.post(tick)
    }
    private fun stopPolling() { generation++; polling = false; handler.removeCallbacks(tick) }

    private fun poll(current: Int) {
        val view = active ?: return
        if (current != generation || destroyed || delivered || !foreground || !AcademicPolicy.allowsCapture(view.url)) return
        if (remaining-- <= 0 || SystemClock.elapsedRealtime() >= deadline) { stopPolling(); onStatus("读取超时，可点击“检查导入”重试。"); return }
        val script = try {
            if (!injected) "$GUARD\nif (document.readyState === 'loading' || !document.querySelector('#allSemesters') || typeof window.jQuery?.ajax !== 'function') return JSON.stringify({state:'waiting'});\n$asset\n;window.CwnuAcademicImport = CwnuAcademicImport; return window.CwnuAcademicImport.start();})()"
            else "$GUARD return window.CwnuAcademicImport.poll();})()"
        } catch (_: Exception) { stopPolling(); onStatus("课表导入组件无法读取，请重新安装应用。"); return }
        view.evaluateJavascript(script) { result ->
            if (current != generation || destroyed || delivered || !foreground || active !== view || !AcademicPolicy.allowsCapture(view.url)) return@evaluateJavascript
            val payload = try { (JSONTokener(result ?: "null").nextValue() as? String)?.let { JSONObject(it) } } catch (_: Exception) { null }
            if (payload?.optString("state") in listOf("loading", "ready", "error")) injected = true
            when (payload?.optString("state")) {
                "ready" -> {
                    val data = payload.optJSONObject("data")
                    if (data == null) { stopPolling(); onStatus("学校返回的课表数据不完整，可重试读取。"); return@evaluateJavascript }
                    delivered = true
                    stopPolling()
                    onData(data.toString())
                }
                "error" -> {
                    stopPolling()
                    // The page's error string can contain student identifiers or URLs. Keep it out of native UI/logs.
                    onStatus("当前课表读取失败。请确认已进入本人学生课表并选择学期，再点击“检查导入”。")
                }
                else -> handler.postDelayed(tick, 1_000)
            }
        }
    }

    fun destroy() {
        if (destroyed) return
        destroyed = true
        foreground = false
        stopPolling()
        windows.forEach(::dispose)
        windows.clear()
        container.removeAllViews()
    }
    private fun dispose(view: WebView) {
        view.stopLoading()
        (view.parent as? ViewGroup)?.removeView(view)
        view.webChromeClient = null
        view.webViewClient = WebViewClient()
        view.destroy()
    }

    private companion object {
        val GUARD = """(() => {
            const p = location.pathname;
            const capture = (location.hostname === 'jwxt.cwnu.edu.cn' && (p === '/student/for-std/course-table' || p === '/student/for-std/course-table/')) ||
              (location.hostname === 'webvpn.cwnu.edu.cn' && (p === '${AcademicPolicy.VPN_ACADEMIC}student/for-std/course-table' || p === '${AcademicPolicy.VPN_ACADEMIC}student/for-std/course-table/'));
            if (window !== window.top || location.protocol !== 'https:' || (location.port !== '' && location.port !== '443') || !capture) return null;
        """.trimIndent()
    }
}
