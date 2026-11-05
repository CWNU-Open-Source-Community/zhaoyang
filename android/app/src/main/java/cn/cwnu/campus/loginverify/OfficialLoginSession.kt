package cn.cwnu.campus.loginverify

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Handler
import android.os.Looper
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
import org.json.JSONObject
import org.json.JSONTokener
import java.io.ByteArrayInputStream

/** No JavaScript interface is exposed. A bounded foreground poll reads only the known school page. */
@SuppressLint("SetJavaScriptEnabled")
internal class OfficialLoginSession(
    context: Context,
    private val onToken: (String) -> Unit,
    private val onStatus: (String) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private var foreground = false
    private var destroyed = false
    private var delivered = false
    private var polling = false
    private var generation = 0
    private var remaining = 45
    private var deadline = 0L
    private val tick = Runnable { poll(generation) }

    val webView = WebView(context).apply {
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
            setSupportMultipleWindows(false)
            setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val blocked = !LoginPolicy.allowsNavigation(request.url.toString())
                if (blocked && request.isForMainFrame) onStatus("此验证版仅支持学校官方登录页面，已停止外部跳转。")
                return blocked
            }

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (LoginPolicy.allowsNavigation(request.url.toString())) return null
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                stopPolling()
                if (!LoginPolicy.allowsNavigation(url)) {
                    view.stopLoading()
                    onStatus("页面地址不属于支持的学校官方登录域名。")
                } else onStatus(if (LoginPolicy.allowsCapture(url)) "已返回学校页面，正在接收登录结果…" else "请在学校官方页面完成统一认证。")
            }

            override fun onPageFinished(view: WebView, url: String?) { startPolling() }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                if (LoginPolicy.allowsCapture(url)) startPolling() else stopPolling()
            }

            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                handler.cancel()
                stopPolling()
                onStatus("学校页面证书校验失败，连接已取消。")
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) {
                    stopPolling()
                    onStatus("学校登录页面未能加载，请检查网络后重新打开登录。")
                }
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) {
                    stopPolling()
                    onStatus("学校登录页面暂时不可用，请稍后重新打开登录。")
                }
            }
        }
        loadUrl(LoginPolicy.LOGIN_URL)
    }

    fun resume() {
        if (destroyed) return
        foreground = true
        webView.onResume()
        startPolling()
    }

    fun pause() {
        foreground = false
        stopPolling()
        if (!destroyed) webView.onPause()
    }

    fun checkAgain() {
        stopPolling()
        remaining = 45
        deadline = 0
        if (LoginPolicy.allowsCapture(webView.url)) {
            onStatus("正在检查学校登录结果…")
            startPolling()
        } else onStatus("请先在学校官方页面完成统一认证。")
    }

    private fun startPolling() {
        if (destroyed || delivered || polling || !foreground || !LoginPolicy.allowsCapture(webView.url)) return
        if (deadline == 0L) deadline = SystemClock.elapsedRealtime() + 45_000
        if (remaining <= 0 || SystemClock.elapsedRealtime() >= deadline) {
            onStatus("尚未收到有效登录结果；完成认证后可点击“检查登录结果”。")
            return
        }
        polling = true
        handler.post(tick)
    }

    private fun stopPolling() {
        generation++
        polling = false
        handler.removeCallbacks(tick)
    }

    private fun poll(current: Int) {
        if (current != generation || destroyed || delivered || !foreground || !LoginPolicy.allowsCapture(webView.url)) {
            stopPolling()
            return
        }
        if (remaining-- <= 0 || SystemClock.elapsedRealtime() >= deadline) {
            stopPolling()
            onStatus("尚未收到有效登录结果；完成认证后可点击“检查登录结果”。")
            return
        }
        webView.evaluateJavascript(CAPTURE_SCRIPT) { result ->
            if (current != generation || destroyed || delivered || !foreground || !LoginPolicy.allowsCapture(webView.url)) return@evaluateJavascript
            val candidate = try {
                val text = JSONTokener(result ?: "null").nextValue() as? String
                val payload = text?.let { JSONObject(it) }
                payload?.takeIf { LoginPolicy.allowsCapture(it.optString("url")) }
                    ?.optString("token")?.takeIf(LoginPolicy::acceptsToken)
            } catch (_: Exception) { null }
            if (candidate != null) {
                delivered = true
                stopPolling()
                CookieManager.getInstance().flush()
                onToken(candidate)
            } else handler.postDelayed(tick, 1_000)
        }
    }

    fun destroy() {
        if (destroyed) return
        destroyed = true
        foreground = false
        stopPolling()
        webView.stopLoading()
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.webChromeClient = null
        webView.webViewClient = WebViewClient()
        webView.destroy()
    }

    private companion object {
        val CAPTURE_SCRIPT = """
            (() => {
              if (window !== window.top || location.protocol !== 'https:' ||
                  location.hostname !== 'mobile.cwnu.edu.cn' ||
                  (location.port !== '' && location.port !== '443') ||
                  (location.pathname !== '/plat/shouyeUser' &&
                   location.pathname !== '/plat/shouyeUser/')) return null;
              const token = sessionStorage.getItem('access_token');
              return token ? JSON.stringify({url: location.href, token: token}) : null;
            })()
        """.trimIndent()
    }
}
